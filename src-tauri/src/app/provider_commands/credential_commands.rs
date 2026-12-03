use super::credentials::{
    delete_auxiliary_secret, list_credential_fields, set_auxiliary_secret, CredentialFieldView,
};
use super::debug_profile::{debug_provider, ProviderDebugInput, ProviderDebugResult};
use super::logic::profile_credential;
use crate::db::{current_workspace_id, with_conn, DbState};
use crate::storage::repositories::provider_profiles;
use crate::storage::secrets::{SecretState, SecretValue};
use uuid::Uuid;

#[tauri::command]
pub fn list_provider_credential_fields(
    db: tauri::State<DbState>,
    secrets: tauri::State<SecretState>,
    profile_id: String,
) -> Result<Vec<CredentialFieldView>, String> {
    let id = Uuid::parse_str(&profile_id)
        .map_err(|error| format!("invalid provider profile ID: {error}"))?;
    with_conn(&db, |connection| {
        list_credential_fields(connection, current_workspace_id(), secrets.store(), id)
    })
}

#[tauri::command]
pub fn set_provider_auxiliary_secret(
    secrets: tauri::State<SecretState>,
    profile_id: String,
    credential_name: String,
    value: String,
) -> Result<crate::storage::secrets::SecretStatus, String> {
    let id = Uuid::parse_str(&profile_id)
        .map_err(|error| format!("invalid provider profile ID: {error}"))?;
    if credential_name.trim() == "api_key" {
        return Err("use secret_set for api_key".to_string());
    }
    let value = SecretValue::new(value).map_err(|error| error.to_string())?;
    set_auxiliary_secret(secrets.store(), id, credential_name.trim(), value)
}

#[tauri::command]
pub fn delete_provider_auxiliary_secret(
    secrets: tauri::State<SecretState>,
    profile_id: String,
    credential_name: String,
) -> Result<crate::storage::secrets::SecretStatus, String> {
    let id = Uuid::parse_str(&profile_id)
        .map_err(|error| format!("invalid provider profile ID: {error}"))?;
    if credential_name.trim() == "api_key" {
        return Err("use secret_delete for api_key".to_string());
    }
    delete_auxiliary_secret(secrets.store(), id, credential_name.trim())
}

#[tauri::command]
pub async fn debug_provider_profile(
    db: tauri::State<'_, DbState>,
    secrets: tauri::State<'_, SecretState>,
    payload: ProviderDebugInput,
) -> Result<ProviderDebugResult, String> {
    let id = Uuid::parse_str(payload.profile_id.trim())
        .map_err(|error| format!("invalid provider profile ID: {error}"))?;
    let record = with_conn(&db, |connection| {
        provider_profiles::get_record(connection, current_workspace_id(), id)?
            .ok_or_else(|| "provider profile not found".to_string())
    })?;
    let credential =
        profile_credential(&record.profile, record.secret_generation, secrets.store())?;
    Ok(debug_provider(record, payload, credential).await)
}
