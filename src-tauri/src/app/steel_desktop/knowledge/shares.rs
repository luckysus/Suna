use super::*;
use axum::{
    http::{header, HeaderMap},
    response::{IntoResponse, Response},
    routing::put,
};
use serde_json::Value;
use sha2::{Digest, Sha256};

const ROOT: &str = "/api/desktop/knowledge";
const SHARED: &str = "/api/shared-knowledge/libraries";

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Visibility {
    Private,
    Public,
}

#[derive(Deserialize)]
struct VisibilityInput {
    access_mode: Visibility,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum DocumentMode {
    Inherit,
    Private,
}

#[derive(Deserialize)]
struct DocumentVisibility {
    access_mode: DocumentMode,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum MemberRole {
    Viewer,
    Editor,
    Manager,
    Admin,
}

impl MemberRole {
    fn library(&self) -> Result<&'static str, ApiError> {
        match self {
            Self::Viewer => Ok("viewer"),
            Self::Editor => Ok("editor"),
            Self::Manager => Ok("manager"),
            _ => Err(ApiError::invalid("成员角色无效。")),
        }
    }
    fn space(&self) -> Result<&'static str, ApiError> {
        match self {
            Self::Viewer => Ok("viewer"),
            Self::Editor => Ok("editor"),
            Self::Admin => Ok("admin"),
            _ => Err(ApiError::invalid("空间成员角色无效。")),
        }
    }
}

#[derive(Deserialize)]
struct MemberInput {
    username: String,
    role: MemberRole,
    #[serde(default)]
    remove: bool,
}

#[derive(Deserialize)]
struct RotateUser {
    username: String,
}

#[derive(Deserialize)]
struct NewSpace {
    name: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Permission {
    Viewer,
    Editor,
}

#[derive(Deserialize)]
struct SpaceShare {
    permission: Permission,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(
            &format!("{ROOT}/libraries/{{library}}/visibility"),
            put(set_visibility),
        )
        .route(
            &format!("{ROOT}/libraries/{{library}}/members"),
            get(list_library_members).post(change_library_member),
        )
        .route(
            &format!("{ROOT}/libraries/{{library}}/documents/{{document}}/visibility"),
            put(set_document_visibility),
        )
        .route(&format!("{ROOT}/share-users/rotate"), post(rotate_user))
        .route(
            &format!("{ROOT}/spaces"),
            get(list_spaces).post(create_space),
        )
        .route(
            &format!("{ROOT}/spaces/{{space}}/members"),
            get(list_space_members).put(change_space_member),
        )
        .route(
            &format!("{ROOT}/spaces/{{space}}/members/{{user}}"),
            axum::routing::delete(remove_space_member),
        )
        .route(
            &format!("{ROOT}/spaces/{{space}}/libraries"),
            get(space_catalog),
        )
        .route(
            &format!("{ROOT}/libraries/{{library}}/space-shares"),
            get(list_space_shares),
        )
        .route(
            &format!("{ROOT}/libraries/{{library}}/space-shares/{{space}}"),
            put(set_space_share).delete(remove_space_share),
        )
        .route(SHARED, get(guest_catalog))
        .route(&format!("{SHARED}/{{library}}"), get(guest_library))
        .route(
            &format!("{SHARED}/{{library}}/documents/{{document}}"),
            get(guest_document),
        )
        .route(
            &format!("{SHARED}/{{library}}/documents/{{document}}/file"),
            get(guest_file),
        )
        .route(
            &format!("{SHARED}/{{library}}/wiki/{{page}}"),
            get(guest_page).put(wiki::guest_update),
        )
        .route(
            &format!("{SHARED}/{{library}}/wiki"),
            post(wiki::guest_create),
        )
        .route(
            &format!("{SHARED}/{{library}}/faq"),
            post(faq::guest_create),
        )
        .route(
            &format!("{SHARED}/{{library}}/faq/{{entry}}"),
            put(faq::guest_update),
        )
        .route(
            &format!("{SHARED}/{{library}}/members"),
            get(guest_members).post(guest_member_change),
        )
        .layer(DefaultBodyLimit::max(512 * 1024))
}

pub(super) fn clear_token() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

pub(super) fn token_hash(token: &str) -> String {
    format!("{:x}", Sha256::digest(token.as_bytes()))
}

pub(super) fn bearer(headers: &HeaderMap) -> Result<&str, ApiError> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|header| header.to_str().ok())
        .and_then(|header| header.split_once(' '))
        .filter(|(scheme, _)| scheme.eq_ignore_ascii_case("bearer"))
        .map(|(_, token)| token)
        .filter(|token| token.len() == 64 && token.bytes().all(|byte| byte.is_ascii_hexdigit()));
    token.ok_or_else(|| ApiError::unauthorized("请提供有效的访问密钥。"))
}

fn validate_name(name: &str) -> Result<&str, ApiError> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 100 || name.chars().any(char::is_control) {
        return Err(ApiError::invalid("请输入有效的空间名称或用户名。"));
    }
    Ok(name)
}

fn user(conn: &Connection, username: &str) -> Result<(i64, Option<String>), ApiError> {
    let username = validate_name(username)?;
    let existing = conn
        .query_row(
            "SELECT id FROM steel_desktop_share_users WHERE username = ?1",
            [username],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(id) = existing {
        return Ok((id, None));
    }
    let token = clear_token();
    let id = conn.query_row(
        "INSERT INTO steel_desktop_share_users(username, token_hash) VALUES (?1, ?2) RETURNING id",
        params![username, token_hash(&token)],
        |row| row.get(0),
    )?;
    Ok((id, Some(token)))
}

fn authenticate(conn: &Connection, headers: &HeaderMap) -> Result<i64, ApiError> {
    conn.query_row(
        "SELECT id FROM steel_desktop_share_users WHERE token_hash = ?1",
        [token_hash(bearer(headers)?)],
        |row| row.get(0),
    )
    .optional()?
    .ok_or_else(|| ApiError::unauthorized("此共享访问密钥无效或已轮换。"))
}

fn level(conn: &Connection, library: KnowledgeBaseId, user: i64) -> Result<u8, ApiError> {
    require_library(conn, library)?;
    let level = conn.query_row("SELECT max(
        coalesce((SELECT CASE role WHEN 'manager' THEN 3 WHEN 'editor' THEN 2 ELSE 1 END FROM steel_desktop_library_members WHERE library_id = ?1 AND user_id = ?2), 0),
        coalesce((SELECT max(CASE WHEN s.permission = 'editor' AND m.role IN ('editor', 'admin') THEN 2 ELSE 1 END) FROM steel_desktop_share_space_libraries s
            JOIN steel_desktop_share_space_members m ON m.space_id = s.space_id WHERE s.library_id = ?1 AND m.user_id = ?2), 0),
        coalesce((SELECT mode = 'public' FROM steel_desktop_library_visibility WHERE library_id = ?1), 0))",
        params![library.to_string(), user], |row| row.get(0))?;
    Ok(level)
}

pub(super) fn require_role(
    conn: &Connection,
    library: KnowledgeBaseId,
    headers: &HeaderMap,
    minimum: u8,
) -> Result<u8, ApiError> {
    let level = level(conn, library, authenticate(conn, headers)?)?;
    if level < minimum {
        return Err(ApiError::forbidden("当前共享身份没有此操作权限。"));
    }
    Ok(level)
}

fn role(level: u8) -> &'static str {
    match level {
        3 => "manager",
        2 => "editor",
        _ => "viewer",
    }
}

async fn set_visibility(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<VisibilityInput>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let mode = match input.access_mode {
        Visibility::Private => "private",
        Visibility::Public => "public",
    };
    conn.execute("INSERT INTO steel_desktop_library_visibility(library_id, mode) VALUES (?1, ?2) ON CONFLICT(library_id) DO UPDATE SET mode = excluded.mode",
        params![library.to_string(), mode])?;
    Ok(StatusCode::NO_CONTENT)
}

pub(super) fn check_document(
    conn: &Connection,
    library: KnowledgeBaseId,
    document: Uuid,
) -> Result<(), ApiError> {
    let visible = conn.query_row("SELECT EXISTS(SELECT 1 FROM steel_desktop_documents d LEFT JOIN steel_desktop_document_visibility v ON v.document_id = d.id
        WHERE d.library_id = ?1 AND d.id = ?2 AND d.deleted_at IS NULL AND coalesce(v.private, 0) = 0)", params![library.to_string(), document.to_string()], |row| row.get::<_, bool>(0))?;
    if !visible {
        return Err(ApiError::missing("此授权范围内找不到该文档。"));
    }
    Ok(())
}

async fn set_document_visibility(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Json(input): Json<DocumentVisibility>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let changed = conn.execute("INSERT INTO steel_desktop_document_visibility(document_id, private)
        SELECT id, ?3 FROM steel_desktop_documents WHERE library_id = ?1 AND id = ?2 AND deleted_at IS NULL
        ON CONFLICT(document_id) DO UPDATE SET private = excluded.private", params![library.to_string(), id.to_string(), matches!(input.access_mode, DocumentMode::Private)])?;
    if changed == 0 {
        return Err(ApiError::missing("找不到该文档。"));
    }
    Ok(StatusCode::NO_CONTENT)
}

fn members(conn: &Connection, table: &str, column: &str, id: &str) -> Result<Value, ApiError> {
    let mut stmt = conn.prepare(&format!("SELECT u.id, u.username, m.role FROM {table} m JOIN steel_desktop_share_users u ON u.id = m.user_id
        WHERE m.{column} = ?1 ORDER BY u.username"))?;
    let members = stmt.query_map([id], |row| Ok(json!({"user_id": row.get::<_, i64>(0)?, "username": row.get::<_, String>(1)?, "role": row.get::<_, String>(2)?})))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(json!({"members": members}))
}

async fn list_library_members(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    Ok(Json(members(
        conn,
        "steel_desktop_library_members",
        "library_id",
        &library.to_string(),
    )?))
}

fn change_member(
    conn: &Connection,
    library: KnowledgeBaseId,
    input: MemberInput,
) -> Result<Value, ApiError> {
    let role = input.role.library()?;
    let name = validate_name(&input.username)?;
    if input.remove {
        conn.execute("DELETE FROM steel_desktop_library_members WHERE library_id = ?1 AND user_id IN (SELECT id FROM steel_desktop_share_users WHERE username = ?2)",
            params![library.to_string(), name])?;
        return Ok(json!({"ok": true}));
    }
    let (id, token) = user(conn, name)?;
    conn.execute(
        "INSERT INTO steel_desktop_library_members(library_id, user_id, role) VALUES (?1, ?2, ?3)
        ON CONFLICT(library_id, user_id) DO UPDATE SET role = excluded.role",
        params![library.to_string(), id, role],
    )?;
    Ok(json!({"user_id": id, "username": name, "role": role, "token": token}))
}

async fn change_library_member(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<MemberInput>,
) -> Result<Json<Value>, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    require_library(&tx, library)?;
    let updated = change_member(&tx, library, input)?;
    tx.commit()?;
    Ok(Json(updated))
}

async fn rotate_user(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<RotateUser>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let token = clear_token();
    if conn.execute(
        "UPDATE steel_desktop_share_users SET token_hash = ?2 WHERE username = ?1",
        params![validate_name(&input.username)?, token_hash(&token)],
    )? == 0
    {
        return Err(ApiError::missing("未找到该共享用户。"));
    }
    Ok(Json(json!({"username": input.username, "token": token})))
}

fn require_space(conn: &Connection, space: Uuid) -> Result<(), ApiError> {
    if !conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM steel_desktop_share_spaces WHERE id = ?1)",
        [space.to_string()],
        |row| row.get::<_, bool>(0),
    )? {
        return Err(ApiError::missing("找不到此共享空间。"));
    }
    Ok(())
}

fn space_json(id: String, name: String) -> Value {
    json!({"id": id, "name": name, "owner_user_id": 0, "role": "admin"})
}

async fn list_spaces(State(chat): State<Arc<ChatState>>) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let mut stmt = conn.prepare("SELECT id, name FROM steel_desktop_share_spaces ORDER BY name")?;
    let spaces = stmt
        .query_map([], |row| Ok(space_json(row.get(0)?, row.get(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({"spaces": spaces})))
}

async fn create_space(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<NewSpace>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let name = validate_name(&input.name)?.to_owned();
    let id = Uuid::new_v4().to_string();
    if chat.lock()?.conn.execute(
        "INSERT OR IGNORE INTO steel_desktop_share_spaces(id, name) VALUES (?1, ?2)",
        params![id, name],
    )? == 0
    {
        return Err(ApiError::conflict("已有同名共享空间。"));
    }
    Ok((
        StatusCode::CREATED,
        Json(json!({"space": space_json(id, name)})),
    ))
}

async fn list_space_members(
    State(chat): State<Arc<ChatState>>,
    Path(space): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_space(conn, space)?;
    Ok(Json(members(
        conn,
        "steel_desktop_share_space_members",
        "space_id",
        &space.to_string(),
    )?))
}

async fn change_space_member(
    State(chat): State<Arc<ChatState>>,
    Path(space): Path<Uuid>,
    Json(input): Json<MemberInput>,
) -> Result<Json<Value>, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    require_space(&tx, space)?;
    let role = input.role.space()?;
    let (user, token) = user(&tx, &input.username)?;
    tx.execute(
        "INSERT INTO steel_desktop_share_space_members(space_id, user_id, role) VALUES (?1, ?2, ?3)
        ON CONFLICT(space_id, user_id) DO UPDATE SET role = excluded.role",
        params![space.to_string(), user, role],
    )?;
    tx.commit()?;
    Ok(Json(
        json!({"user_id": user, "username": input.username, "role": role, "token": token}),
    ))
}

async fn remove_space_member(
    State(chat): State<Arc<ChatState>>,
    Path((space, user)): Path<(Uuid, i64)>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_space(conn, space)?;
    conn.execute(
        "DELETE FROM steel_desktop_share_space_members WHERE space_id = ?1 AND user_id = ?2",
        params![space.to_string(), user],
    )?;
    Ok(StatusCode::NO_CONTENT)
}

async fn space_catalog(
    State(chat): State<Arc<ChatState>>,
    Path(space): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_space(conn, space)?;
    let mut stmt = conn.prepare("SELECT k.id, k.name, l.description, sl.permission FROM steel_desktop_share_space_libraries sl JOIN steel_desktop_libraries l ON l.id = sl.library_id
        JOIN knowledge_bases k ON k.id = l.id WHERE sl.space_id = ?1 AND l.archived_at IS NULL ORDER BY k.name")?;
    let catalog = stmt
        .query_map([space.to_string()], |row| {
            Ok(
                json!({"id": row.get::<_, String>(0)?, "name": row.get::<_, String>(1)?,
        "description": row.get::<_, String>(2)?, "permission": row.get::<_, String>(3)?}),
            )
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({"knowledge_bases": catalog})))
}

async fn list_space_shares(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let mut stmt = conn.prepare("SELECT s.id, s.name, sl.permission FROM steel_desktop_share_space_libraries sl
        JOIN steel_desktop_share_spaces s ON s.id = sl.space_id WHERE sl.library_id = ?1 ORDER BY s.name")?;
    let shares = stmt
        .query_map([library.to_string()], |row| {
            Ok(
                json!({"space_id": row.get::<_, String>(0)?, "space_name": row.get::<_, String>(1)?,
        "permission": row.get::<_, String>(2)?, "shared_by": 0}),
            )
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({"shares": shares})))
}

async fn set_space_share(
    State(chat): State<Arc<ChatState>>,
    Path((library, space)): Path<(KnowledgeBaseId, Uuid)>,
    Json(input): Json<SpaceShare>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    require_space(conn, space)?;
    let permission = match input.permission {
        Permission::Viewer => "viewer",
        Permission::Editor => "editor",
    };
    conn.execute("INSERT INTO steel_desktop_share_space_libraries(library_id, space_id, permission) VALUES (?1, ?2, ?3)
        ON CONFLICT(space_id, library_id) DO UPDATE SET permission = excluded.permission", params![library.to_string(), space.to_string(), permission])?;
    Ok(StatusCode::NO_CONTENT)
}

async fn remove_space_share(
    State(chat): State<Arc<ChatState>>,
    Path((library, space)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    require_space(conn, space)?;
    conn.execute(
        "DELETE FROM steel_desktop_share_space_libraries WHERE library_id = ?1 AND space_id = ?2",
        params![library.to_string(), space.to_string()],
    )?;
    Ok(StatusCode::NO_CONTENT)
}

async fn guest_catalog(
    State(chat): State<Arc<ChatState>>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let user = authenticate(conn, &headers)?;
    let mut stmt =
        conn.prepare("SELECT id FROM steel_desktop_libraries WHERE archived_at IS NULL")?;
    let ids = stmt.query_map([], |row| row.get::<_, String>(0))?;
    let mut records = Vec::new();
    for id in ids {
        let id: KnowledgeBaseId = id?.parse().map_err(ApiError::storage)?;
        let level = level(conn, id, user)?;
        if level > 0 {
            let info = library(conn, id)?;
            records.push(json!({"id": id, "name": info.name, "description": info.description, "kind": info.options.kind, "role": role(level)}));
        }
    }
    Ok(Json(json!({"libraries": records})))
}

pub(super) fn visible_documents(
    conn: &Connection,
    library: KnowledgeBaseId,
    limit: usize,
) -> Result<Vec<Value>, ApiError> {
    require_library(conn, library)?;
    let mut stmt = conn.prepare("SELECT d.id, coalesce(d.display_name, d.file_name), length(d.file_bytes), d.status FROM steel_desktop_documents d
        LEFT JOIN steel_desktop_document_visibility v ON v.document_id = d.id
        WHERE d.library_id = ?1 AND d.deleted_at IS NULL AND coalesce(v.private,0) = 0 ORDER BY d.created_at DESC LIMIT ?2")?;
    let results = stmt.query_map(params![library.to_string(), limit], |row| Ok(json!({"id": row.get::<_, String>(0)?,
        "name": row.get::<_, String>(1)?, "bytes": row.get::<_, u64>(2)?, "status": row.get::<_, String>(3)?})))?.collect::<Result<_, _>>()?;
    Ok(results)
}

pub(super) fn visible_pages(
    conn: &Connection,
    library: KnowledgeBaseId,
) -> Result<Vec<wiki::Page>, ApiError> {
    let pages = wiki::pages(conn, library, true)?;
    let hidden = conn.prepare("SELECT d.id FROM steel_desktop_documents d LEFT JOIN steel_desktop_document_visibility v ON v.document_id = d.id
        WHERE d.library_id = ?1 AND d.deleted_at IS NULL AND coalesce(v.private,0) = 0")?.query_map([library.to_string()], |row| row.get::<_, String>(0))?
        .collect::<Result<std::collections::HashSet<_>, _>>()?;
    Ok(pages
        .into_iter()
        .filter(|page| {
            page.sources
                .iter()
                .all(|source| hidden.contains(&source.document_id.to_string()))
        })
        .collect())
}

pub(super) fn check_page(
    conn: &Connection,
    library: KnowledgeBaseId,
    page: Uuid,
) -> Result<wiki::Page, ApiError> {
    let page = wiki::page(conn, library, page)?;
    if !wiki::published(&page) {
        return Err(ApiError::missing("此授权范围内找不到该 Wiki 页面。"));
    }
    for source in &page.sources {
        check_document(conn, library, source.document_id)?;
    }
    Ok(page)
}

async fn guest_library(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let level = require_role(conn, id, &headers, 1)?;
    let item = library(conn, id)?;
    let wiki = visible_pages(conn, id)?
        .iter()
        .take(200)
        .map(wiki::summary)
        .collect::<Vec<_>>();
    Ok(Json(
        json!({"id": id, "name": item.name, "description": item.description, "role": role(level), "kind": item.options.kind,
        "documents": visible_documents(conn, id, 200)?, "wiki": wiki, "faq": faq::public_entries(conn, id, 200)?}),
    ))
}

async fn guest_document(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_role(conn, library, &headers, 1)?;
    check_document(conn, library, id)?;
    let excerpts = documents::library_sources(conn, library, id, 30)?;
    Ok(Json(json!({"document_id": id, "excerpts": excerpts})))
}

async fn guest_file(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: HeaderMap,
) -> Result<Response, ApiError> {
    tokio::task::spawn_blocking(move || {
        let conn = &chat.lock()?.conn;
        require_role(conn, library, &headers, 1)?;
        check_document(conn, library, id)?;
        let bytes: Vec<u8> = conn.query_row(
            "SELECT file_bytes FROM steel_desktop_documents WHERE id = ?1",
            [id.to_string()],
            |row| row.get(0),
        )?;
        Ok((
            [
                (header::CONTENT_TYPE, "application/octet-stream"),
                (header::CONTENT_DISPOSITION, "attachment"),
            ],
            bytes,
        )
            .into_response())
    })
    .await
    .map_err(ApiError::storage)?
}

async fn guest_page(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_role(conn, library, &headers, 1)?;
    let page = check_page(conn, library, id)?;
    Ok(Json(serde_json::to_value(page).map_err(ApiError::storage)?))
}

async fn guest_members(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_role(conn, library, &headers, 3)?;
    Ok(Json(members(
        conn,
        "steel_desktop_library_members",
        "library_id",
        &library.to_string(),
    )?))
}

async fn guest_member_change(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    headers: HeaderMap,
    Json(input): Json<MemberInput>,
) -> Result<Json<Value>, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    require_role(&tx, library, &headers, 3)?;
    let output = change_member(&tx, library, input)?;
    tx.commit()?;
    Ok(Json(output))
}
