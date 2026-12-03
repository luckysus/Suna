use super::api::ApiError;
use super::chat::WORKSPACE;
use crate::providers::{
    configured_chat_provider,
    profiles::{validate_bearer_transport, ProviderKind, ProviderProfile},
    ConfiguredChatProvider,
};
use crate::storage::{
    repositories::settings,
    secrets::{KeyringSecretStore, SecretRef, SecretStore, SecretValue},
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

const CHAT: (&str, &str) = ("steel_desktop.chat_model", "steel-desktop-chat");
const EMBEDDING: (&str, &str) = ("steel_desktop.embedding_model", "steel-desktop-embedding");

#[derive(Deserialize)]
pub(super) struct SaveModel {
    base_url: String,
    model: String,
    api_key: Option<String>,
    #[serde(default)]
    clear_key: bool,
}

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct Model {
    pub(super) base_url: String,
    pub(super) model: String,
    #[serde(default)]
    credential_id: Option<Uuid>,
}

#[derive(Serialize)]
pub(super) struct ModelView {
    base_url: String,
    model: String,
    has_key: bool,
}

impl Model {
    pub(super) fn load(conn: &Connection) -> Result<Option<Self>, ApiError> {
        Self::load_slot(conn, CHAT)
    }

    pub(super) fn load_embedding(conn: &Connection) -> Result<Option<Self>, ApiError> {
        Self::load_slot(conn, EMBEDDING)
    }

    fn load_slot(conn: &Connection, slot: (&str, &str)) -> Result<Option<Self>, ApiError> {
        settings::get(conn, WORKSPACE, slot.0)
            .map_err(ApiError::storage)?
            .map(|payload| serde_json::from_str(&payload).map_err(ApiError::storage))
            .transpose()
    }

    pub(super) fn view(self) -> ModelView {
        ModelView {
            base_url: self.base_url,
            model: self.model,
            has_key: self.credential_id.is_some(),
        }
    }

    fn profile(&self) -> ProviderProfile {
        ProviderProfile {
            id: Uuid::nil(),
            kind: ProviderKind::OpenAiCompatible,
            display_name: self.model.clone(),
            base_url: self.base_url.clone(),
            model_id: Some(self.model.clone()),
            secret_ref: None,
            enabled: true,
        }
    }

    fn credential(id: Uuid, slot: (&str, &str)) -> Result<SecretRef, ApiError> {
        SecretRef::new(id, slot.1).map_err(ApiError::storage)
    }

    fn secret(&self, slot: (&str, &str)) -> Result<Option<SecretValue>, ApiError> {
        self.credential_id
            .map(|id| {
                KeyringSecretStore
                    .get(&Self::credential(id, slot)?)
                    .map_err(|_| ApiError::invalid("无法读取模型密钥，请在模型配置中重新保存。"))
            })
            .transpose()
    }

    pub(super) fn embedding_secret(&self) -> Result<Option<SecretValue>, ApiError> {
        self.secret(EMBEDDING)
    }

    pub(super) fn provider(&self) -> Result<ConfiguredChatProvider, ApiError> {
        configured_chat_provider(self.profile(), self.secret(CHAT)?).map_err(ApiError::invalid)
    }

    pub(super) fn save(conn: &mut Connection, input: SaveModel) -> Result<ModelView, ApiError> {
        Self::save_slot(conn, input, CHAT)
    }

    pub(super) fn save_embedding(
        conn: &mut Connection,
        input: SaveModel,
    ) -> Result<ModelView, ApiError> {
        Self::save_slot(conn, input, EMBEDDING)
    }

    fn save_slot(
        conn: &mut Connection,
        input: SaveModel,
        slot: (&str, &str),
    ) -> Result<ModelView, ApiError> {
        let mut model = Self {
            base_url: input.base_url.trim().trim_end_matches('/').to_owned(),
            model: input.model.trim().to_owned(),
            credential_id: None,
        };
        if model.model.is_empty() || model.model.len() > 256 || model.base_url.len() > 2048 {
            return Err(ApiError::invalid("请填写服务地址和模型名称。"));
        }
        let url = reqwest::Url::parse(&model.base_url)
            .map_err(|_| ApiError::invalid("请输入完整的 HTTP 或 HTTPS 模型地址。"))?;
        if !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(ApiError::invalid("模型地址只能包含主机、端口和路径。"));
        }
        model.profile().validate().map_err(ApiError::invalid)?;
        let previous = Self::load_slot(conn, slot)?;
        let previous_id = previous.as_ref().and_then(|value| value.credential_id);
        let supplied_key = input
            .api_key
            .as_deref()
            .map(str::trim)
            .filter(|key| !key.is_empty());
        let mut new_secret = None;
        if !input.clear_key {
            if let Some(key) = supplied_key {
                if key.len() > 2048 {
                    return Err(ApiError::invalid("模型密钥过长。"));
                }
                let id = Uuid::new_v4();
                new_secret = Some((
                    Self::credential(id, slot)?,
                    SecretValue::new(key).map_err(ApiError::invalid)?,
                ));
                model.credential_id = Some(id);
            } else if previous
                .as_ref()
                .is_some_and(|old| old.base_url == model.base_url)
            {
                model.credential_id = previous_id;
            }
        }
        validate_bearer_transport(&model.base_url, model.credential_id.is_some())
            .map_err(ApiError::invalid)?;
        let serialized = serde_json::to_string(&model).map_err(ApiError::storage)?;
        if let Some((reference, key)) = &new_secret {
            KeyringSecretStore
                .set(reference, key)
                .map_err(ApiError::storage)?;
        }
        if let Err(error) = settings::set(conn, WORKSPACE, slot.0, &serialized) {
            if let Some((reference, _)) = &new_secret {
                let _ = KeyringSecretStore.delete(reference);
            }
            return Err(ApiError::storage(error));
        }
        if let Some(id) = previous_id.filter(|id| Some(*id) != model.credential_id) {
            let _ = KeyringSecretStore.delete(&Self::credential(id, slot)?);
        }
        Ok(model.view())
    }
}
