use super::*;
use axum::routing::put;

const MANAGE: &str = "/api/desktop/knowledge/api-keys";
const ACCESS: &str = "/api/knowledge-access/libraries";

#[derive(Deserialize, Serialize)]
struct Settings {
    name: String,
    capabilities: Vec<String>,
    knowledge_base_ids: Vec<KnowledgeBaseId>,
    all_knowledge_bases: bool,
    enabled: bool,
    expires_in_days: u32,
    requests_per_minute: u32,
}

#[derive(Deserialize)]
struct Input {
    #[serde(flatten)]
    settings: Settings,
    expected_revision: u64,
}

#[derive(Serialize)]
struct Key {
    id: String,
    revision: u64,
    #[serde(flatten)]
    settings: Settings,
    token_prefix: String,
    expires_at: i64,
}

const SELECT: &str =
    "SELECT id, revision, settings, token_prefix, expires_at FROM steel_desktop_knowledge_api_keys";

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(MANAGE, get(list).post(create))
        .route(&format!("{MANAGE}/{{key}}"), put(update).delete(remove))
        .route(&format!("{MANAGE}/{{key}}/rotate"), post(rotate))
        .route(ACCESS, get(catalog).post(new_library))
        .route(
            &format!("{ACCESS}/{{library}}"),
            put(rename_library).delete(archive_library),
        )
        .route(&format!("{ACCESS}/{{library}}/search"), post(search))
        .route(
            &format!("{ACCESS}/{{library}}/documents"),
            get(list_docs).post(add_doc),
        )
        .route(
            &format!("{ACCESS}/{{library}}/documents/{{document}}"),
            get(read_doc).put(update_doc).delete(remove_doc),
        )
}

fn row(row: &Row<'_>) -> rusqlite::Result<Key> {
    Ok(Key {
        id: row.get(0)?,
        revision: row.get(1)?,
        settings: from_json(row, 2)?,
        token_prefix: row.get(3)?,
        expires_at: row.get(4)?,
    })
}

fn read(conn: &Connection, id: Uuid) -> Result<Key, ApiError> {
    conn.query_row(&format!("{SELECT} WHERE id = ?1"), [id.to_string()], row)
        .optional()?
        .ok_or_else(|| ApiError::missing("找不到此 API Key。"))
}

fn validate(conn: &Connection, mut settings: Settings) -> Result<Settings, ApiError> {
    settings.name = settings.name.trim().into();
    let mut seen = HashSet::new();
    settings.knowledge_base_ids.retain(|id| seen.insert(*id));
    settings.capabilities.sort_unstable();
    settings.capabilities.dedup();
    if settings.name.is_empty()
        || settings.name.chars().count() > 100
        || settings.capabilities.is_empty()
        || settings
            .capabilities
            .iter()
            .any(|capability| !matches!(capability.as_str(), "retrieve" | "ingest" | "manage_kbs"))
        || (!settings.all_knowledge_bases && settings.knowledge_base_ids.is_empty())
        || settings.knowledge_base_ids.len() > 200
        || !(1..=365).contains(&settings.expires_in_days)
        || !(1..=600).contains(&settings.requests_per_minute)
    {
        return Err(ApiError::invalid(
            "API Key 的名称、授权范围、有效期或限速无效。",
        ));
    }
    for id in &settings.knowledge_base_ids {
        require_library(conn, *id)?;
    }
    Ok(settings)
}

fn deadline(settings: &Settings) -> i64 {
    (Utc::now() + chrono::Duration::days(i64::from(settings.expires_in_days))).timestamp()
}

async fn list(State(chat): State<Arc<ChatState>>) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let mut stmt = conn.prepare(&format!("{SELECT} ORDER BY id"))?;
    let keys = stmt.query_map([], row)?.collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({"api_keys": keys})))
}

async fn create(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<Input>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let conn = &chat.lock()?.conn;
    let settings = validate(conn, input.settings)?;
    let id = Uuid::new_v4();
    let token = shares::clear_token();
    conn.execute("INSERT INTO steel_desktop_knowledge_api_keys(id, revision, settings, token_hash, token_prefix, expires_at) VALUES (?1, 1, ?2, ?3, ?4, ?5)",
        params![id.to_string(), serde_json::to_string(&settings).map_err(ApiError::storage)?, shares::token_hash(&token), &token[..8], deadline(&settings)])?;
    Ok((
        StatusCode::CREATED,
        Json(json!({"key":read(conn,id)?,"token":token})),
    ))
}

async fn update(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
    Json(input): Json<Input>,
) -> Result<Json<Key>, ApiError> {
    let conn = &chat.lock()?.conn;
    if read(conn, id)?.revision != input.expected_revision {
        return Err(ApiError::conflict("API Key 已更新，请刷新后重试。"));
    }
    let settings = validate(conn, input.settings)?;
    conn.execute("UPDATE steel_desktop_knowledge_api_keys SET revision = revision + 1, settings = ?2 WHERE id = ?1",
        params![id.to_string(),serde_json::to_string(&settings).map_err(ApiError::storage)?])?;
    Ok(Json(read(conn, id)?))
}

async fn remove(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    read(conn, id)?;
    conn.execute(
        "DELETE FROM steel_desktop_knowledge_api_keys WHERE id = ?1",
        [id.to_string()],
    )?;
    Ok(StatusCode::NO_CONTENT)
}

async fn rotate(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
    Query(input): Query<Expected>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let current = read(conn, id)?;
    if current.revision != input.expected_revision {
        return Err(ApiError::conflict("API Key 已更新，请刷新后重试。"));
    }
    let token = shares::clear_token();
    conn.execute("UPDATE steel_desktop_knowledge_api_keys SET revision = revision + 1, token_hash = ?2, token_prefix = ?3, expires_at = ?4 WHERE id = ?1",
        params![id.to_string(),shares::token_hash(&token),&token[..8],deadline(&current.settings)])?;
    Ok(Json(json!({"token":token})))
}

fn authorize_key(
    conn: &Connection,
    headers: &HeaderMap,
    capability: &str,
    library: Option<KnowledgeBaseId>,
) -> Result<Key, ApiError> {
    let key = conn
        .query_row(
            &format!("{SELECT} WHERE token_hash = ?1"),
            [shares::token_hash(shares::bearer(headers)?)],
            row,
        )
        .optional()?
        .ok_or_else(|| ApiError::unauthorized("API Key 无效。"))?;
    let now = Utc::now().timestamp();
    if !key.settings.enabled || key.expires_at <= now {
        return Err(ApiError::forbidden("API Key 已停用或到期。"));
    }
    if !key
        .settings
        .capabilities
        .iter()
        .any(|value| value == capability)
        || library.is_some_and(|id| {
            !key.settings.all_knowledge_bases && !key.settings.knowledge_base_ids.contains(&id)
        })
    {
        return Err(ApiError::forbidden("此 API Key 没有该操作或知识库的权限。"));
    }
    let changed = conn.execute("UPDATE steel_desktop_knowledge_api_keys SET minute_count = CASE WHEN minute_bucket = ?2 THEN minute_count + 1 ELSE 1 END,
        minute_bucket = ?2 WHERE id = ?1 AND (minute_bucket <> ?2 OR minute_count < ?3)", params![key.id, now.div_euclid(60), key.settings.requests_per_minute])?;
    if changed == 0 {
        return Err(ApiError::rate_limited("API Key 已达到每分钟请求上限。"));
    }
    Ok(key)
}

async fn catalog(
    State(chat): State<Arc<ChatState>>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let key = authorize_key(conn, &headers, "retrieve", None)?;
    let mut stmt = conn
        .prepare("SELECT id FROM steel_desktop_libraries WHERE archived_at IS NULL ORDER BY id")?;
    let ids = stmt.query_map([], |row| row.get::<_, String>(0))?;
    let mut libraries = Vec::new();
    for id in ids {
        let id = id?.parse().map_err(ApiError::storage)?;
        if key.settings.all_knowledge_bases || key.settings.knowledge_base_ids.contains(&id) {
            let item = library(conn, id)?;
            libraries.push(json!({"id":id,"name":item.name,"description":item.description,"kind":item.options.kind}));
        }
    }
    Ok(Json(json!({"libraries":libraries})))
}

async fn new_library(
    State(chat): State<Arc<ChatState>>,
    headers: HeaderMap,
    Json(input): Json<LibraryInput>,
) -> Result<(StatusCode, Json<Library>), ApiError> {
    let mut db = chat.lock()?;
    let key = authorize_key(&db.conn, &headers, "manage_kbs", None)?;
    if !key.settings.all_knowledge_bases {
        return Err(ApiError::forbidden("创建知识库需要全部知识库管理权限。"));
    }
    let (name, description) = validate_input(&input)?;
    let tx = db.conn.transaction()?;
    let record = create_library(
        &tx,
        name,
        description,
        input.options.as_ref().unwrap_or(&LibraryOptions::default()),
    )?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(record)))
}

async fn rename_library(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    headers: HeaderMap,
    Json(input): Json<LibraryInput>,
) -> Result<Json<Library>, ApiError> {
    let mut db = chat.lock()?;
    authorize_key(&db.conn, &headers, "manage_kbs", Some(id))?;
    let (name, description) = validate_input(&input)?;
    let tx = db.conn.transaction()?;
    require_library(&tx, id)?;
    if name_taken(&tx, name, Some(id))? {
        return Err(ApiError::conflict("已有同名知识库。"));
    }
    knowledge::rename_knowledge_base(&tx, WORKSPACE, id, name).map_err(ApiError::storage)?;
    tx.execute(
        "UPDATE steel_desktop_libraries SET description=?2 WHERE id=?1",
        params![id.to_string(), description],
    )?;
    let record = library(&tx, id)?;
    tx.commit()?;
    Ok(Json(record))
}

async fn archive_library(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    headers: HeaderMap,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    authorize_key(conn, &headers, "manage_kbs", Some(id))?;
    require_library(conn, id)?;
    conn.execute(
        "UPDATE steel_desktop_libraries SET archived_at=?2 WHERE id=?1",
        params![id.to_string(), Utc::now().to_rfc3339()],
    )?;
    Ok(StatusCode::NO_CONTENT)
}

fn access(
    chat: &ChatState,
    headers: &HeaderMap,
    library: KnowledgeBaseId,
    capability: &str,
    name: &str,
    mut input: Arguments,
) -> Result<Json<Value>, ApiError> {
    authorize_key(&chat.lock()?.conn, headers, capability, Some(library))?;
    input.knowledge_base_id = Some(library);
    Ok(Json(execute_local(
        chat,
        &[library],
        ToolCall {
            name: name.into(),
            arguments: input,
        },
    )?))
}

async fn search(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    headers: HeaderMap,
    Json(input): Json<Arguments>,
) -> Result<Json<Value>, ApiError> {
    access(&chat, &headers, id, "retrieve", "search_knowledge", input)
}

async fn list_docs(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    headers: HeaderMap,
    Query(input): Query<Arguments>,
) -> Result<Json<Value>, ApiError> {
    access(&chat, &headers, id, "retrieve", "list_documents", input)
}

async fn read_doc(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: HeaderMap,
    Query(mut input): Query<Arguments>,
) -> Result<Json<Value>, ApiError> {
    input.document_id = Some(id);
    access(&chat, &headers, library, "retrieve", "read_document", input)
}

async fn add_doc(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    headers: HeaderMap,
    Json(input): Json<Arguments>,
) -> Result<Json<Value>, ApiError> {
    access(&chat, &headers, id, "ingest", "add_document", input)
}

async fn update_doc(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: HeaderMap,
    Json(mut input): Json<Arguments>,
) -> Result<Json<Value>, ApiError> {
    input.document_id = Some(id);
    access(&chat, &headers, library, "ingest", "update_document", input)
}

async fn remove_doc(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: HeaderMap,
) -> Result<Json<Value>, ApiError> {
    access(
        &chat,
        &headers,
        library,
        "ingest",
        "delete_document",
        Arguments {
            document_id: Some(id),
            ..Arguments::default()
        },
    )
}
