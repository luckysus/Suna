use crate::providers::profiles::ProviderProfileRecord;
use crate::storage::repositories::provider_profiles;
use crate::storage::secrets::{status, SecretRef, SecretStatus, SecretStore, SecretValue};
use rusqlite::Connection;
use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
pub struct CredentialFieldView {
    pub name: String,
    pub label: String,
    pub secret: bool,
    pub primary: bool,
    pub configured: bool,
}

fn catalog_credential_fields(provider_id: Option<&str>, kind: &str) -> Vec<(String, String, bool)> {
    let document = super::catalog::list_providers(None).unwrap_or_default();
    let provider = provider_id
        .and_then(|id| document.iter().find(|entry| entry.id == id))
        .or_else(|| document.iter().find(|entry| entry.kind == kind));
    let fields = provider
        .map(|entry| entry.credential_fields.clone())
        .unwrap_or_default();
    if fields.is_empty() {
        return vec![("api_key".to_string(), "API Key".to_string(), true)];
    }
    fields
        .into_iter()
        .map(|field| (field.id, field.label, field.secret))
        .collect()
}

pub fn list_credential_fields(
    connection: &Connection,
    workspace_id: &str,
    store: &dyn SecretStore,
    profile_id: Uuid,
) -> Result<Vec<CredentialFieldView>, String> {
    let record = provider_profiles::get_record(connection, workspace_id, profile_id)?
        .ok_or_else(|| "provider profile not found".to_string())?;
    let provider_id = serde_json::from_str::<serde_json::Value>(&record.metadata_json)
        .ok()
        .and_then(|value| {
            value
                .get("provider_id")
                .and_then(|id| id.as_str().map(str::to_string))
        });
    let fields = catalog_credential_fields(provider_id.as_deref(), record.profile.kind.as_str());
    let mut views = Vec::new();
    for (name, label, secret) in fields {
        let primary = record.profile.secret_ref.as_deref() == Some(name.as_str())
            || (record.profile.secret_ref.is_none() && name == "api_key");
        let configured = if primary && record.profile.secret_ref.is_some() {
            SecretRef::at_generation(
                profile_id,
                record.profile.secret_ref.as_deref().unwrap_or("api_key"),
                record.secret_generation,
            )
            .and_then(|reference| status(store, &reference).map(|value| value.configured))
            .unwrap_or(false)
        } else {
            auxiliary_status(store, profile_id, &name).configured
        };
        views.push(CredentialFieldView {
            name,
            label,
            secret,
            primary,
            configured,
        });
    }
    Ok(views)
}

pub fn auxiliary_status(
    store: &dyn SecretStore,
    profile_id: Uuid,
    credential_name: &str,
) -> SecretStatus {
    let reference =
        SecretRef::at_generation(profile_id, credential_name, 0).map_err(|error| error.to_string());
    match reference {
        Ok(reference) => status(store, &reference).unwrap_or(SecretStatus { configured: false }),
        Err(_) => SecretStatus { configured: false },
    }
}

pub fn set_auxiliary_secret(
    store: &dyn SecretStore,
    profile_id: Uuid,
    credential_name: &str,
    value: SecretValue,
) -> Result<SecretStatus, String> {
    let reference = SecretRef::at_generation(profile_id, credential_name, 0)
        .map_err(|error| error.to_string())?;
    store
        .set(&reference, &value)
        .map_err(|error| error.to_string())?;
    Ok(SecretStatus { configured: true })
}

pub fn delete_auxiliary_secret(
    store: &dyn SecretStore,
    profile_id: Uuid,
    credential_name: &str,
) -> Result<SecretStatus, String> {
    let reference = SecretRef::at_generation(profile_id, credential_name, 0)
        .map_err(|error| error.to_string())?;
    match store.delete(&reference) {
        Ok(()) => Ok(SecretStatus { configured: false }),
        Err(error) if error.is_not_found() => Ok(SecretStatus { configured: false }),
        Err(error) => Err(error.to_string()),
    }
}

pub fn ensure_primary_credential_name(record: &ProviderProfileRecord, name: &str) -> bool {
    if name == "api_key" {
        return true;
    }
    record.profile.secret_ref.as_deref() == Some(name)
}
