use super::{stored, StoredProfile};
use crate::providers::profiles::{
    ProviderCapability, ProviderKind, ProviderProfile, ProviderProfileRecord,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use std::str::FromStr;
use uuid::Uuid;

pub fn list_default_capabilities(
    conn: &Connection,
    workspace_id: &str,
) -> Result<std::collections::HashMap<String, String>, String> {
    let mut statement = conn
        .prepare("SELECT capability, profile_id FROM provider_defaults WHERE workspace_id = ?1")
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map(params![workspace_id], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
        })
        .map_err(|error| error.to_string())?;
    rows.collect::<Result<std::collections::HashMap<_, _>, _>>()
        .map_err(|error| error.to_string())
}

pub fn set_default(
    conn: &mut Connection,
    workspace_id: &str,
    capability: ProviderCapability,
    profile_id: Option<Uuid>,
) -> Result<(), String> {
    let transaction = conn.transaction().map_err(|error| error.to_string())?;
    let Some(profile_id) = profile_id else {
        transaction
            .execute(
                "DELETE FROM provider_defaults WHERE workspace_id = ?1 AND capability = ?2",
                params![workspace_id, capability.as_str()],
            )
            .map_err(|error| error.to_string())?;
        return transaction.commit().map_err(|error| error.to_string());
    };
    let kind = transaction
        .query_row(
            "SELECT kind FROM provider_profiles
             WHERE workspace_id = ?1 AND id = ?2 AND enabled = 1",
            params![workspace_id, profile_id.to_string()],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "enabled provider profile not found".to_string())?;
    if !ProviderKind::from_str(&kind)?.supports(capability) {
        return Err("provider does not support this capability".to_string());
    }
    transaction
        .execute(
            "INSERT INTO provider_defaults (workspace_id, capability, profile_id, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(workspace_id, capability)
             DO UPDATE SET profile_id = excluded.profile_id, updated_at = excluded.updated_at",
            params![
                workspace_id,
                capability.as_str(),
                profile_id.to_string(),
                Utc::now().to_rfc3339()
            ],
        )
        .map_err(|error| error.to_string())?;
    transaction.commit().map_err(|error| error.to_string())
}

pub fn get_default(
    conn: &Connection,
    workspace_id: &str,
    capability: ProviderCapability,
) -> Result<Option<ProviderProfile>, String> {
    get_default_record(conn, workspace_id, capability)
        .map(|record| record.map(|record| record.profile))
}

pub fn get_default_record(
    conn: &Connection,
    workspace_id: &str,
    capability: ProviderCapability,
) -> Result<Option<ProviderProfileRecord>, String> {
    conn.query_row(
        "SELECT p.id, p.kind, p.display_name, p.base_url, p.model_id, p.secret_ref, p.enabled,
                p.revision, p.secret_generation, p.model_type, p.source, p.status, p.metadata_json
         FROM provider_defaults d
         JOIN provider_profiles p
           ON p.workspace_id = d.workspace_id AND p.id = d.profile_id
         WHERE d.workspace_id = ?1 AND d.capability = ?2 AND p.enabled = 1",
        params![workspace_id, capability.as_str()],
        stored,
    )
    .optional()
    .map_err(|error| error.to_string())?
    .map(StoredProfile::into_record)
    .transpose()
}
