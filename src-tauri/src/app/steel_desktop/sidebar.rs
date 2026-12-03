use super::{
    api::ApiError,
    chat::{ChatState, WORKSPACE},
};
use crate::agent::profiles::{self, AgentProfile};
use crate::storage::repositories::{agents, settings};
use axum::{
    extract::{Path, State},
    routing::get,
    Json, Router,
};
use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Arc;

const SETTINGS_KEY: &str = "steel_desktop.sidebar";

#[derive(Serialize, Deserialize)]
#[serde(default)]
struct SidebarSettings {
    display_name: String,
    collapsed: bool,
    theme: Option<Theme>,
}

impl Default for SidebarSettings {
    fn default() -> Self {
        Self {
            display_name: "本机用户".into(),
            collapsed: false,
            theme: None,
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SettingsUpdate {
    display_name: Option<String>,
    collapsed: Option<bool>,
    theme: Option<Theme>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
enum Theme {
    WarmWhite,
    Charcoal,
    WarmOrange,
    InkBlue,
    System,
}

#[derive(Serialize)]
struct Member {
    id: String,
    name: String,
    description: String,
    role_prompt: String,
    enabled: bool,
    builtin: bool,
}

impl From<AgentProfile> for Member {
    fn from(profile: AgentProfile) -> Self {
        Self {
            id: profile.id,
            name: profile.name,
            description: profile.description,
            role_prompt: profile.system_prompt,
            enabled: profile.enabled,
            builtin: profile.preset,
        }
    }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MemberUpdate {
    name: Option<String>,
    description: Option<String>,
    role_prompt: Option<String>,
    enabled: Option<bool>,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route("/api/auth/me", get(auth_me))
        .route(
            "/api/desktop/sidebar/settings",
            get(get_settings).patch(update_settings),
        )
        .route("/api/agent/members", get(list_members).post(create_member))
        .route(
            "/api/agent/members/{id}",
            get(get_member).patch(update_member),
        )
}

fn read_settings(conn: &Connection) -> Result<SidebarSettings, ApiError> {
    settings::get(conn, WORKSPACE, SETTINGS_KEY)
        .map_err(ApiError::storage)?
        .map(|value| serde_json::from_str(&value).map_err(ApiError::storage))
        .transpose()
        .map(Option::unwrap_or_default)
}

async fn auth_me(State(chat): State<Arc<ChatState>>) -> Result<Json<Value>, ApiError> {
    let local = read_settings(&chat.lock()?.conn)?;
    Ok(Json(json!({
        "authenticated": true, "username": local.display_name, "role": "user"
    })))
}

async fn get_settings(
    State(chat): State<Arc<ChatState>>,
) -> Result<Json<SidebarSettings>, ApiError> {
    Ok(Json(read_settings(&chat.lock()?.conn)?))
}

async fn update_settings(
    State(chat): State<Arc<ChatState>>,
    Json(update): Json<SettingsUpdate>,
) -> Result<Json<SidebarSettings>, ApiError> {
    let mut db = chat.lock()?;
    let mut local = read_settings(&db.conn)?;
    if let Some(name) = update.display_name {
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 40 || name.chars().any(char::is_control) {
            return Err(ApiError::invalid("显示名称应包含 1–40 个字，且应为单行。"));
        }
        local.display_name = name.to_owned();
    }
    if let Some(collapsed) = update.collapsed {
        local.collapsed = collapsed;
    }
    if let Some(theme) = update.theme {
        local.theme = Some(theme);
    }
    let value = serde_json::to_string(&local).map_err(ApiError::storage)?;
    settings::set(&mut db.conn, WORKSPACE, SETTINGS_KEY, &value).map_err(ApiError::storage)?;
    Ok(Json(local))
}

fn members(conn: &Connection) -> Result<Vec<AgentProfile>, ApiError> {
    let profiles = profiles::list(conn, WORKSPACE).map_err(ApiError::storage)?;
    Ok(profiles
        .into_iter()
        .filter_map(|mut profile| {
            if !profile.preset {
                return Some(profile);
            }
            let (id, name, description) = match profile.id.as_str() {
                "literature" => (
                    "literature_evidence_agent",
                    "文献证据",
                    "核读文献和附件，整理可追溯的证据。",
                ),
                "data" => (
                    "production_data_agent",
                    "生产数据",
                    "解释已提供的实测数据，核对单位、口径与筛选条件。",
                ),
                "material" => (
                    "materials_design_agent",
                    "材料设计",
                    "比较材料和成分候选，整理实验验证思路。",
                ),
                "optimization" => (
                    "process_optimization_agent",
                    "工艺优化",
                    "梳理工艺目标、硬约束及待验证的候选方案。",
                ),
                _ => return None,
            };
            profile.id = id.into();
            profile.name = name.into();
            profile.description = description.into();
            Some(profile)
        })
        .collect())
}

fn find_member(conn: &Connection, id: &str) -> Result<AgentProfile, ApiError> {
    members(conn)?
        .into_iter()
        .find(|member| member.id == id)
        .ok_or_else(|| ApiError::missing("找不到此智能体。"))
}

pub(super) fn enabled_member(conn: &Connection, id: &str) -> Result<AgentProfile, ApiError> {
    let member = find_member(conn, id)?;
    if !member.enabled {
        return Err(ApiError::conflict("该智能体已停用，请重新选择。"));
    }
    Ok(member)
}

async fn list_members(State(chat): State<Arc<ChatState>>) -> Result<Json<Value>, ApiError> {
    let profiles: Vec<_> = members(&chat.lock()?.conn)?
        .into_iter()
        .map(Member::from)
        .collect();
    Ok(Json(json!({ "members": profiles })))
}

async fn get_member(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<String>,
) -> Result<Json<Member>, ApiError> {
    Ok(Json(find_member(&chat.lock()?.conn, &id)?.into()))
}

async fn create_member(
    State(chat): State<Arc<ChatState>>,
    Json(update): Json<MemberUpdate>,
) -> Result<Json<Member>, ApiError> {
    let db = chat.lock()?;
    if agents::count(&db.conn, WORKSPACE).map_err(ApiError::storage)? >= 90 {
        return Err(ApiError::invalid("本机智能体数量已达上限。"));
    }
    let profile = AgentProfile {
        id: agents::new_id(),
        name: String::new(),
        description: String::new(),
        system_prompt: String::new(),
        enabled: false,
        status: String::new(),
        preset: false,
        provider_id: None,
        tool_ids: Vec::new(),
        permission_restrictions: Default::default(),
        limits: Default::default(),
    };
    Ok(Json(save_member(&db.conn, profile, update)?.into()))
}

async fn update_member(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<String>,
    Json(update): Json<MemberUpdate>,
) -> Result<Json<Member>, ApiError> {
    let db = chat.lock()?;
    let profile = find_member(&db.conn, &id)?;
    if profile.preset {
        return Err(ApiError::conflict("系统内置智能体请复制后编辑。"));
    }
    Ok(Json(save_member(&db.conn, profile, update)?.into()))
}

fn save_member(
    conn: &Connection,
    mut profile: AgentProfile,
    update: MemberUpdate,
) -> Result<AgentProfile, ApiError> {
    if let Some(name) = update.name {
        profile.name = name;
    }
    if let Some(description) = update.description {
        profile.description = description;
    }
    if let Some(prompt) = update.role_prompt {
        profile.system_prompt = prompt;
    }
    if let Some(enabled) = update.enabled {
        profile.enabled = enabled;
    }
    if profile.name.trim().is_empty()
        || profile.description.trim().is_empty()
        || profile.system_prompt.trim().is_empty()
        || profile.name.trim().chars().any(char::is_control)
    {
        return Err(ApiError::invalid("请补全单行名称、简介和角色说明。"));
    }
    let profile = profile.validate().map_err(ApiError::invalid)?;
    profiles::save(conn, WORKSPACE, profile).map_err(ApiError::storage)
}
