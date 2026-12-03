use crate::agent::desktop::permission_key_for;
use crate::agent::protocol::PermissionDecision;
use crate::agent::runtime::RuntimeHost;
use crate::db::{current_workspace_id, with_conn, with_conn_mut, DbState};
use crate::permissions::{ParameterScope, PermissionAction, PermissionRule, RuleEffect};
use crate::tools::{ToolId, ToolSource, ToolVersion};
use uuid::Uuid;

#[tauri::command]
pub fn list_permission_rules(db: tauri::State<DbState>) -> Result<Vec<PermissionRule>, String> {
    with_conn(&db, |connection| {
        crate::storage::repositories::permissions::list(connection, current_workspace_id())
    })
}

#[tauri::command]
pub fn revoke_permission_rule(
    db: tauri::State<DbState>,
    state: tauri::State<RuntimeHost>,
    rule_id: String,
) -> Result<(), String> {
    let rule_id = parse_rule_id(&rule_id)?;
    let active_rule = with_conn(&db, |connection| {
        crate::storage::repositories::permissions::list(connection, current_workspace_id())
    })?
    .into_iter()
    .find(|rule| rule.id == rule_id);
    with_conn_mut(&db, |connection| {
        crate::storage::repositories::permissions::revoke(
            connection,
            current_workspace_id(),
            rule_id,
        )
    })?;
    if let Some(rule) = active_rule {
        if rule.effect == RuleEffect::Allow {
            if let ParameterScope::Exact(arguments) = rule.scope {
                // The live resolver is process state; remove the same exact
                // key that was loaded from SQLite so revocation takes effect
                // before the next tool call in this process.
                state.revoke_always_permission_key(&permission_key_for(
                    rule.tool_id.as_str(),
                    &arguments,
                ));
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn resolve_agent_permission(
    db: tauri::State<DbState>,
    state: tauri::State<RuntimeHost>,
    permission_id: String,
    decision: PermissionDecision,
) -> Result<(), String> {
    let permission_id = Uuid::parse_str(permission_id.trim())
        .map_err(|_| "permission_id must be a UUID".to_string())?;
    let request = state.pending_permission(permission_id)?;
    if decision == PermissionDecision::AllowAlways {
        let rule = PermissionRule {
            id: Uuid::new_v4(),
            tool_id: ToolId::new(request.tool_id.clone()).map_err(|error| error.to_string())?,
            tool_version: ToolVersion::parse("1.0.0").map_err(|error| error.to_string())?,
            source: ToolSource::Builtin,
            action: PermissionAction::Execute,
            scope: ParameterScope::Exact(request.arguments.clone()),
            effect: RuleEffect::Allow,
        };
        with_conn_mut(&db, |connection| {
            crate::storage::repositories::permissions::insert(
                connection,
                current_workspace_id(),
                &rule,
            )
        })?;
    }
    state
        .resolve_permission(permission_id, decision)
        .map(|_| ())
}

fn parse_rule_id(value: &str) -> Result<Uuid, String> {
    Uuid::parse_str(value.trim()).map_err(|_| "rule_id must be a UUID".to_string())
}

#[cfg(test)]
mod tests {
    use super::parse_rule_id;
    use uuid::Uuid;

    #[test]
    fn parses_trimmed_rule_ids() {
        let id = Uuid::new_v4();
        assert_eq!(parse_rule_id(&format!(" {id} ")).unwrap(), id);
    }

    #[test]
    fn rejects_invalid_rule_ids() {
        assert!(parse_rule_id("not-a-uuid").is_err());
    }
}
