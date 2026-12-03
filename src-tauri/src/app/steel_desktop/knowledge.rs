use super::{api::ApiError, chat::ChatState, documents};
use crate::{rag::model::KnowledgeBaseId, storage::repositories::knowledge};
use axum::{
    extract::{DefaultBodyLimit, Path, State},
    http::StatusCode,
    routing::{get, post},
    Json, Router,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::Arc;
use uuid::Uuid;

mod faq;
mod graph;
mod mcp;
pub(super) mod shares;
mod tags;
pub(super) mod vectors;
mod wiki;
pub(super) use tags::replace_document_tags;

const WORKSPACE: &str = "steel-desktop-library";
const DEFAULT_ID: &str = "7db0198b-530b-4dab-8da5-79af2e49fdd2";

const LIBRARIES: &str = "SELECT k.id, k.name, l.description, l.pinned, l.favorite, l.last_visited,
    max(k.updated_at, coalesce(max(d.updated_at), k.updated_at)), count(d.id),
    coalesce(sum(d.status = 'ready'), 0), coalesce(sum(d.status = 'processing'), 0),
    coalesce(sum(d.chunk_count), 0),
    (SELECT count(*) FROM steel_desktop_faq f WHERE f.library_id = l.id),
    coalesce((SELECT options FROM steel_desktop_library_options o WHERE o.library_id = l.id), '{}'),
    coalesce((SELECT mode FROM steel_desktop_library_visibility v WHERE v.library_id = l.id), 'private'),
    (SELECT json_group_array(json_object('id', s.id, 'name', s.name, 'permission', sl.permission))
     FROM steel_desktop_share_space_libraries sl JOIN steel_desktop_share_spaces s ON s.id = sl.space_id WHERE sl.library_id = l.id)
    FROM steel_desktop_libraries l JOIN knowledge_bases k ON k.id = l.id
    LEFT JOIN steel_desktop_documents d ON d.library_id = l.id AND d.deleted_at IS NULL
    WHERE l.archived_at IS NULL AND k.workspace_id = ?1";

#[derive(Serialize)]
struct Library {
    id: String,
    name: String,
    description: String,
    pinned: bool,
    favorite: bool,
    last_visited: Option<String>,
    updated_at: String,
    document_count: usize,
    ready_count: usize,
    processing_count: usize,
    chunk_count: usize,
    faq_count: usize,
    options: LibraryOptions,
    access_mode: String,
    shared_spaces: Vec<serde_json::Value>,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum LibraryKind {
    #[default]
    Document,
    Faq,
    Wiki,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum FaqIndexMode {
    #[default]
    QuestionOnly,
    QuestionAnswer,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum FaqQuestionMode {
    Combined,
    #[default]
    Separate,
}

#[derive(Clone, Default, Deserialize, Serialize)]
#[serde(default, deny_unknown_fields)]
struct LibraryOptions {
    kind: LibraryKind,
    wiki_enabled: bool,
    graph_enabled: bool,
    graph: graph::Settings,
    vector_enabled: bool,
    keyword_disabled: bool,
    faq_index_mode: FaqIndexMode,
    faq_question_mode: FaqQuestionMode,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct LibraryInput {
    name: String,
    #[serde(default)]
    description: String,
    options: Option<LibraryOptions>,
}

#[derive(Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct Preferences {
    pinned: Option<bool>,
    favorite: Option<bool>,
    #[serde(default)]
    visit: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct FolderInput {
    path: String,
}

#[derive(Serialize)]
struct StorageUsage {
    used_bytes: u64,
}

#[derive(Serialize)]
struct Capabilities {
    parser: &'static str,
    extensions: &'static [&'static str],
    search_mode: &'static str,
    search_modes: &'static [&'static str],
}

async fn capabilities() -> Json<Capabilities> {
    Json(Capabilities {
        parser: "builtin",
        extensions: documents::BUILTIN_EXTENSIONS,
        search_mode: "keyword",
        search_modes: &["keyword", "vector", "hybrid"],
    })
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route("/api/desktop/knowledge/libraries", get(list).post(create))
        .route(
            "/api/desktop/knowledge/libraries/{library}",
            get(get_library).put(update).delete(archive),
        )
        .route(
            "/api/desktop/knowledge/libraries/{library}/preferences",
            axum::routing::patch(set_preferences),
        )
        .route(
            "/api/desktop/knowledge/libraries/{library}/duplicate",
            post(duplicate),
        )
        .route(
            "/api/desktop/knowledge/libraries/{library}/folders",
            post(create_folder),
        )
        .route("/api/desktop/knowledge/storage-usage", get(storage_usage))
        .route("/api/desktop/knowledge/capabilities", get(capabilities))
        .route("/api/desktop/knowledge/libraries/{library}/jobs", get(jobs))
        .route("/api/desktop/knowledge/jobs/{job}/cancel", post(cancel_job))
        .route("/api/desktop/knowledge/jobs/{job}/resume", post(retry_job))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .merge(faq::routes())
        .merge(graph::routes())
        .merge(mcp::routes())
        .merge(shares::routes())
        .merge(vectors::routes())
        .merge(wiki::routes())
        .merge(tags::routes())
        .merge(documents::library_routes())
}

pub(super) fn initialize(conn: &mut Connection) -> Result<(), ApiError> {
    let tx = conn.transaction()?;
    tx.execute_batch(include_str!("knowledge.sql"))?;
    tx.execute("UPDATE steel_desktop_knowledge_jobs SET status = 'failed', error_message = '应用退出时任务尚未完成。' WHERE status = 'running'", [])?;
    let migrated: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('steel_desktop_documents') WHERE name = 'library_id')",
        [],
        |row| row.get(0),
    )?;
    if !migrated {
        tx.execute_batch(
            "ALTER TABLE steel_desktop_documents ADD COLUMN library_id TEXT REFERENCES steel_desktop_libraries(id);
             ALTER TABLE steel_desktop_documents ADD COLUMN folder TEXT NOT NULL DEFAULT '';
             ALTER TABLE steel_desktop_documents ADD COLUMN display_name TEXT;
             ALTER TABLE steel_desktop_documents ADD COLUMN updated_at TEXT;
             ALTER TABLE steel_desktop_documents ADD COLUMN content_sha256 TEXT;
             ALTER TABLE steel_desktop_documents ADD COLUMN deleted_at TEXT;
             CREATE INDEX steel_desktop_documents_library ON steel_desktop_documents(library_id, created_at DESC);",
        )?;
        let has_documents: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM steel_desktop_documents WHERE session_id IS NULL)",
            [],
            |row| row.get(0),
        )?;
        if has_documents {
            let id = ensure_default(&tx)?;
            tx.execute(
                "UPDATE steel_desktop_documents SET library_id = ?1 WHERE session_id IS NULL",
                [id.to_string()],
            )?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub(super) fn ensure_default(conn: &Connection) -> Result<KnowledgeBaseId, ApiError> {
    let id = DEFAULT_ID.parse().map_err(ApiError::storage)?;
    let now = Utc::now().to_rfc3339();
    let mut name = "本地知识库".to_string();
    let mut suffix = 2;
    while name_taken(conn, &name, Some(id))? {
        name = format!("本地知识库（旧版导入 {suffix}）");
        suffix += 1;
    }
    conn.execute(
        "INSERT INTO knowledge_bases(id, workspace_id, name, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(id) DO NOTHING",
        params![DEFAULT_ID, WORKSPACE, name, now],
    )?;
    conn.execute(
        "INSERT INTO steel_desktop_libraries(id) VALUES (?1) ON CONFLICT(id) DO NOTHING",
        [DEFAULT_ID],
    )?;
    require_library(conn, id)?;
    Ok(id)
}

pub(super) fn require_library(conn: &Connection, id: KnowledgeBaseId) -> Result<(), ApiError> {
    let active: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM steel_desktop_libraries WHERE id = ?1 AND archived_at IS NULL)",
        [id.to_string()],
        |row| row.get(0),
    )?;
    if active {
        Ok(())
    } else {
        Err(ApiError::missing("找不到此知识库。"))
    }
}

fn library_row(row: &Row<'_>) -> rusqlite::Result<Library> {
    Ok(Library {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        pinned: row.get(3)?,
        favorite: row.get(4)?,
        last_visited: row.get(5)?,
        updated_at: row.get(6)?,
        document_count: row.get(7)?,
        ready_count: row.get(8)?,
        processing_count: row.get(9)?,
        chunk_count: row.get(10)?,
        faq_count: row.get(11)?,
        options: from_json(row, 12)?,
        access_mode: row.get(13)?,
        shared_spaces: from_json(row, 14)?,
    })
}

fn from_json<T: serde::de::DeserializeOwned>(row: &Row<'_>, column: usize) -> rusqlite::Result<T> {
    serde_json::from_str(&row.get::<_, String>(column)?).map_err(|error| {
        rusqlite::Error::FromSqlConversionFailure(
            column,
            rusqlite::types::Type::Text,
            Box::new(error),
        )
    })
}

fn library_options(conn: &Connection, id: KnowledgeBaseId) -> Result<LibraryOptions, ApiError> {
    require_library(conn, id)?;
    Ok(conn
        .query_row(
            "SELECT options FROM steel_desktop_library_options WHERE library_id = ?1",
            [id.to_string()],
            |row| from_json(row, 0),
        )
        .optional()?
        .unwrap_or_default())
}

pub(super) fn keywords_enabled(conn: &Connection, id: KnowledgeBaseId) -> Result<bool, ApiError> {
    Ok(!library_options(conn, id)?.keyword_disabled)
}

pub(super) fn require_document_library(
    conn: &Connection,
    id: KnowledgeBaseId,
) -> Result<(), ApiError> {
    if library_options(conn, id)?.kind == LibraryKind::Faq {
        return Err(ApiError::conflict("FAQ 知识库只接受问答条目。"));
    }
    Ok(())
}

fn store_options(conn: &Connection, id: &str, options: &LibraryOptions) -> Result<(), ApiError> {
    options.graph.validate()?;
    conn.execute(
        "INSERT INTO steel_desktop_library_options(library_id, options) VALUES (?1, ?2)
        ON CONFLICT(library_id) DO UPDATE SET options = excluded.options",
        params![
            id,
            serde_json::to_string(options).map_err(ApiError::storage)?
        ],
    )?;
    Ok(())
}

fn library(conn: &Connection, id: KnowledgeBaseId) -> Result<Library, ApiError> {
    conn.query_row(
        &format!("{LIBRARIES} AND l.id = ?2 GROUP BY l.id"),
        params![WORKSPACE, id.to_string()],
        library_row,
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("找不到此知识库。"))
}

async fn list(State(chat): State<Arc<ChatState>>) -> Result<Json<Vec<Library>>, ApiError> {
    let db = chat.lock()?;
    let mut statement = db.conn.prepare(&format!(
        "{LIBRARIES} GROUP BY l.id ORDER BY k.updated_at DESC, k.id"
    ))?;
    let libraries = statement
        .query_map([WORKSPACE], library_row)?
        .collect::<Result<_, _>>()?;
    Ok(Json(libraries))
}

async fn get_library(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
) -> Result<Json<Library>, ApiError> {
    Ok(Json(library(&chat.lock()?.conn, id)?))
}

fn name_taken(
    conn: &Connection,
    name: &str,
    except: Option<KnowledgeBaseId>,
) -> Result<bool, ApiError> {
    Ok(conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM knowledge_bases WHERE workspace_id = ?1 AND name = ?2
         AND id IS NOT ?3)",
        params![WORKSPACE, name, except.map(|id| id.to_string())],
        |row| row.get(0),
    )?)
}

fn validate_input(input: &LibraryInput) -> Result<(&str, &str), ApiError> {
    let name = input.name.trim();
    let description = input.description.trim();
    if name.is_empty()
        || name.chars().count() > 150
        || name.chars().any(char::is_control)
        || description.chars().count() > 4000
        || description.contains('\0')
    {
        return Err(ApiError::invalid("请输入有效的知识库名称和描述。"));
    }
    Ok((name, description))
}

fn create_library(
    conn: &Connection,
    name: &str,
    description: &str,
    options: &LibraryOptions,
) -> Result<Library, ApiError> {
    if name_taken(conn, name, None)? {
        return Err(ApiError::conflict("已有同名知识库。"));
    }
    let id = knowledge::create_knowledge_base(conn, WORKSPACE, name)
        .map_err(ApiError::storage)?
        .id;
    conn.execute(
        "INSERT INTO steel_desktop_libraries(id, description) VALUES (?1, ?2)",
        params![id.to_string(), description],
    )?;
    store_options(conn, &id.to_string(), options)?;
    library(conn, id)
}

async fn create(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<LibraryInput>,
) -> Result<(StatusCode, Json<Library>), ApiError> {
    let (name, description) = validate_input(&input)?;
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let created = create_library(
        &tx,
        name,
        description,
        input.options.as_ref().unwrap_or(&LibraryOptions::default()),
    )?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(created)))
}

async fn update(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    Json(input): Json<LibraryInput>,
) -> Result<Json<Library>, ApiError> {
    let (name, description) = validate_input(&input)?;
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    require_library(&tx, id)?;
    if let Some(options) = &input.options {
        let current = library(&tx, id)?;
        if current.options.kind != options.kind
            && (current.document_count > 0 || current.faq_count > 0)
        {
            return Err(ApiError::conflict("已有内容的知识库不能更换类型。"));
        }
        store_options(&tx, &id.to_string(), options)?;
        if current.options.faq_index_mode != options.faq_index_mode
            || current.options.faq_question_mode != options.faq_question_mode
        {
            faq::reindex(&tx, id, options)?;
        }
    }
    if name_taken(&tx, name, Some(id))? {
        return Err(ApiError::conflict("已有同名知识库。"));
    }
    knowledge::rename_knowledge_base(&tx, WORKSPACE, id, name).map_err(ApiError::storage)?;
    tx.execute(
        "UPDATE steel_desktop_libraries SET description = ?2 WHERE id = ?1",
        params![id.to_string(), description],
    )?;
    let updated = library(&tx, id)?;
    tx.commit()?;
    Ok(Json(updated))
}

async fn duplicate(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
) -> Result<(StatusCode, Json<Library>), ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let source = library(&tx, id)?;
    let prefix: String = source.name.chars().take(130).collect();
    let mut number = 1;
    let mut name = format!("{prefix}（副本）");
    while name_taken(&tx, &name, None)? {
        number += 1;
        name = format!("{prefix}（副本 {number}）");
    }
    let created = create_library(&tx, &name, &source.description, &source.options)?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(created)))
}

#[derive(Serialize)]
struct KnowledgeJob {
    id: Uuid,
    mode: String,
    status: String,
    total: usize,
    completed: usize,
    error_message: String,
    created_at: String,
}

fn start_job(
    conn: &Connection,
    library: KnowledgeBaseId,
    mode: &str,
    total: usize,
) -> Result<KnowledgeJob, ApiError> {
    let job = KnowledgeJob {
        id: Uuid::new_v4(),
        mode: mode.into(),
        status: "running".into(),
        total,
        completed: 0,
        error_message: String::new(),
        created_at: Utc::now().to_rfc3339(),
    };
    conn.execute("INSERT INTO steel_desktop_knowledge_jobs(id, library_id, mode, status, total, created_at) VALUES (?1, ?2, ?3, 'running', ?4, ?5)",
        params![job.id.to_string(), library.to_string(), job.mode, total, job.created_at])?;
    Ok(job)
}

fn finish_job(
    conn: &Connection,
    mut job: KnowledgeJob,
    completed: usize,
    error: Option<&str>,
) -> Result<KnowledgeJob, ApiError> {
    job.completed = completed;
    job.status = if error.is_some() {
        "failed"
    } else {
        "completed"
    }
    .into();
    job.error_message = error.unwrap_or_default().into();
    conn.execute("UPDATE steel_desktop_knowledge_jobs SET status = ?2, completed = ?3, error_message = ?4 WHERE id = ?1 AND status = 'running'",
        params![job.id.to_string(), job.status, job.completed, job.error_message])?;
    Ok(job)
}

fn job_running(conn: &Connection, job: Uuid) -> Result<bool, ApiError> {
    Ok(conn
        .query_row(
            "SELECT status = 'running' FROM steel_desktop_knowledge_jobs WHERE id = ?1",
            [job.to_string()],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or(false))
}

fn active_job(conn: &Connection, library: KnowledgeBaseId, mode: &str) -> Result<bool, ApiError> {
    Ok(conn.query_row("SELECT EXISTS(SELECT 1 FROM steel_desktop_knowledge_jobs WHERE library_id = ?1 AND mode = ?2 AND status = 'running')", params![library.to_string(),mode], |row| row.get(0))?)
}

async fn cancel_job(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    if conn.execute("UPDATE steel_desktop_knowledge_jobs SET status = 'cancelled' WHERE id = ?1 AND status = 'running' AND mode IN ('knowledge_compile','entity_index')", [id.to_string()])? == 0 {
        return Err(ApiError::conflict("该任务当前无法取消。"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn retry_job(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let (library, mode, input) = {
        let conn = &chat.lock()?.conn;
        let (library, mode): (String, String) = conn.query_row("SELECT library_id, mode FROM steel_desktop_knowledge_jobs WHERE id = ?1 AND status IN ('cancelled','failed')",
            [id.to_string()], |row| Ok((row.get(0)?, row.get(1)?))).optional()?.ok_or_else(|| ApiError::conflict("该任务当前无法继续。"))?;
        let mut input: serde_json::Value = conn
            .query_row(
                "SELECT body FROM steel_desktop_knowledge_job_inputs WHERE job_id = ?1",
                [id.to_string()],
                |row| from_json(row, 0),
            )
            .optional()?
            .unwrap_or_else(|| json!({}));
        if let Some(ids) = input
            .get_mut("document_ids")
            .and_then(|ids| ids.as_array_mut())
        {
            let mut stmt = conn.prepare(
                "SELECT document_id FROM steel_desktop_knowledge_job_completed WHERE job_id = ?1",
            )?;
            let done = stmt
                .query_map([id.to_string()], |row| row.get::<_, String>(0))?
                .collect::<Result<std::collections::HashSet<_>, _>>()?;
            ids.retain(|id| id.as_str().is_some_and(|id| !done.contains(id)));
        }
        (library.parse().map_err(ApiError::storage)?, mode, input)
    };
    match mode.as_str() {
        "knowledge_compile" => wiki::resume_compile(chat, library, input).await,
        "entity_index" => graph::rebuild(State(chat), Path(library)).await,
        _ => Err(ApiError::conflict("此任务类型不支持继续执行。")),
    }
}

async fn jobs(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let db = chat.lock()?;
    require_library(&db.conn, id)?;
    let mut stmt = db.conn.prepare("SELECT id, mode, status, total, completed, error_message, created_at FROM steel_desktop_knowledge_jobs WHERE library_id = ?1 ORDER BY created_at DESC LIMIT 80")?;
    let jobs = stmt
        .query_map([id.to_string()], |row| {
            Ok(KnowledgeJob {
                id: row.get::<_, String>(0)?.parse().map_err(|err| {
                    rusqlite::Error::FromSqlConversionFailure(
                        0,
                        rusqlite::types::Type::Text,
                        Box::new(err),
                    )
                })?,
                mode: row.get(1)?,
                status: row.get(2)?,
                total: row.get(3)?,
                completed: row.get(4)?,
                error_message: row.get(5)?,
                created_at: row.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!({"jobs": jobs})))
}

async fn archive(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, id)?;
    conn.execute(
        "UPDATE steel_desktop_libraries SET archived_at = ?2 WHERE id = ?1",
        params![id.to_string(), Utc::now().to_rfc3339()],
    )?;
    Ok(StatusCode::NO_CONTENT)
}

async fn set_preferences(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    Json(input): Json<Preferences>,
) -> Result<Json<Library>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, id)?;
    conn.execute(
        "UPDATE steel_desktop_libraries SET pinned = coalesce(?2, pinned), favorite = coalesce(?3, favorite),
         last_visited = coalesce(?4, last_visited) WHERE id = ?1",
        params![id.to_string(), input.pinned, input.favorite, input.visit.then(|| Utc::now().to_rfc3339())],
    )?;
    Ok(Json(library(conn, id)?))
}

pub(super) fn validate_folder(path: &str) -> Result<&str, ApiError> {
    let path = path.trim();
    if !path.is_empty()
        && (path.chars().count() > 320
            || path.chars().any(|c| c.is_control() || c == '\\')
            || path
                .split('/')
                .any(|part| part.trim() != part || matches!(part, "" | "." | "..")))
    {
        return Err(ApiError::invalid("文件夹路径无效。"));
    }
    Ok(path)
}

async fn create_folder(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<KnowledgeBaseId>,
    Json(input): Json<FolderInput>,
) -> Result<StatusCode, ApiError> {
    let path = validate_folder(&input.path)?;
    if path.is_empty() {
        return Err(ApiError::invalid("请输入文件夹名称。"));
    }
    let conn = &chat.lock()?.conn;
    require_library(conn, id)?;
    conn.execute("INSERT INTO steel_desktop_folders(library_id, path) VALUES (?1, ?2) ON CONFLICT DO NOTHING", params![id.to_string(), path])?;
    Ok(StatusCode::NO_CONTENT)
}

async fn storage_usage(State(chat): State<Arc<ChatState>>) -> Result<Json<StorageUsage>, ApiError> {
    let used_bytes = chat.lock()?.conn.query_row(
        "SELECT coalesce(sum(length(d.file_bytes)), 0) FROM steel_desktop_documents d
         JOIN steel_desktop_libraries l ON d.library_id = l.id
         WHERE l.archived_at IS NULL AND d.deleted_at IS NULL",
        [],
        |row| row.get(0),
    )?;
    Ok(Json(StorageUsage { used_bytes }))
}
