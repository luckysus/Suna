mod library;

pub(super) use library::library_routes;

use super::{api::ApiError, chat::ChatState, knowledge};
use crate::rag::{
    chunk::{chunk_document, ChunkPolicy, DocumentChunk},
    index::fts::cjk_index_text,
    ingest::SourceFormat,
    model::{KnowledgeBaseId, SourceLocation},
    parse::{parse_document_bytes, ParseLimits},
};
use axum::{
    body::Bytes,
    extract::{DefaultBodyLimit, Path, Query, State},
    handler::Handler,
    http::{header, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chrono::{Duration, Utc};
use rusqlite::{params, params_from_iter, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{collections::HashSet, sync::Arc};
use uuid::Uuid;

const MAX_FILE_BYTES: usize = 100 * 1024 * 1024;
pub(super) const BUILTIN_EXTENSIONS: &[&str] = &[
    "pdf", "docx", "xls", "xlsx", "csv", "txt", "md", "markdown", "html", "htm", "json",
];
const MAX_CHUNKS: usize = 20_000;
pub(super) const MAX_ATTACHMENTS: usize = 10;
const VIEW_COLUMNS: &str = "id, session_id, file_name, mime_type, length(file_bytes), status,
    error_message, chunk_count, token_count, created_at, expires_at";
const SOURCE_COLUMNS: &str = "c.id, d.id, d.file_name, d.mime_type, c.location, c.text";
const SOURCE_JOIN: &str = "steel_desktop_chunks c JOIN steel_desktop_documents d
    ON c.document_id = d.id";
const ACTIVE_KNOWLEDGE: &str = "d.session_id IS NULL AND d.deleted_at IS NULL AND
    EXISTS(SELECT 1 FROM steel_desktop_libraries l WHERE l.id = d.library_id AND l.archived_at IS NULL)
    AND coalesce((SELECT json_extract(options, '$.keyword_disabled') FROM steel_desktop_library_options o WHERE o.library_id = d.library_id), 0) = 0";

#[derive(Clone, Copy)]
enum UploadTarget {
    Attachment(Uuid),
    LegacyKnowledge,
    Library { id: KnowledgeBaseId, request: Uuid },
}

#[derive(Serialize)]
struct Document {
    id: Uuid,
    session_id: Option<Uuid>,
    file_name: String,
    mime_type: String,
    file_size: u64,
    status: String,
    error_message: String,
    chunk_count: usize,
    token_count: usize,
    created_at: String,
    expires_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct Source {
    pub(super) chunk_id: i64,
    pub(super) document_id: Uuid,
    pub(super) file_name: String,
    pub(super) mime_type: String,
    pub(super) location: SourceLocation,
    pub(super) text: String,
}

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
pub(super) struct AttachmentRef {
    id: Uuid,
}

#[derive(Deserialize)]
struct Upload {
    filename: String,
}

#[derive(Deserialize)]
struct Search {
    query: String,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(
            "/api/agent/sessions/{session}/attachments",
            get(attachments).post(attach.layer(DefaultBodyLimit::max(MAX_FILE_BYTES))),
        )
        .route(
            "/api/agent/sessions/{session}/attachments/{id}",
            axum::routing::delete(remove_attachment),
        )
        .route(
            "/api/agent/sessions/{session}/attachments/{id}/retry",
            post(retry_attachment),
        )
        .route(
            "/api/agent/sessions/{session}/attachments/{id}/file",
            get(attachment_file),
        )
        .route(
            "/api/agent/sessions/{session}/attachments/{id}/content",
            get(attachment_content),
        )
        .route(
            "/api/desktop/knowledge/documents",
            get(knowledge_list).post(import.layer(DefaultBodyLimit::max(MAX_FILE_BYTES))),
        )
        .route(
            "/api/desktop/knowledge/documents/{id}/retry",
            post(retry_import),
        )
        .route("/api/desktop/knowledge/search", get(knowledge_search))
        .route("/api/desktop/documents/{id}/file", get(source_file))
        .route(
            "/api/desktop/documents/{id}/excerpt/{chunk}",
            get(source_excerpt),
        )
}

pub(super) fn initialize(conn: &Connection) -> Result<(), ApiError> {
    conn.execute_batch(include_str!("documents.sql"))?;
    conn.execute(
        "UPDATE steel_desktop_documents SET status = 'failed', error_message = ?1
         WHERE status = 'processing'",
        ["上次退出时解析尚未完成，请重试。"],
    )?;
    Ok(())
}

fn document_row(row: &Row<'_>) -> rusqlite::Result<Document> {
    Ok(Document {
        id: read_uuid(row, 0)?,
        session_id: row
            .get::<_, Option<String>>(1)?
            .map(|text| parse_uuid(text, 1))
            .transpose()?,
        file_name: row.get(2)?,
        mime_type: row.get(3)?,
        file_size: row.get(4)?,
        status: row.get(5)?,
        error_message: row.get(6)?,
        chunk_count: row.get(7)?,
        token_count: row.get(8)?,
        created_at: row.get(9)?,
        expires_at: row.get(10)?,
    })
}

fn read_uuid(row: &Row<'_>, column: usize) -> rusqlite::Result<Uuid> {
    parse_uuid(row.get(column)?, column)
}

fn parse_uuid(text: String, column: usize) -> rusqlite::Result<Uuid> {
    Uuid::parse_str(&text).map_err(|error| invalid_column(column, error))
}

fn invalid_column(
    column: usize,
    error: impl std::error::Error + Send + Sync + 'static,
) -> rusqlite::Error {
    rusqlite::Error::FromSqlConversionFailure(column, rusqlite::types::Type::Text, Box::new(error))
}

fn load_document(conn: &Connection, id: Uuid) -> Result<Document, ApiError> {
    conn.query_row(
        &format!("SELECT {VIEW_COLUMNS} FROM steel_desktop_documents WHERE id = ?1"),
        [id.to_string()],
        document_row,
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("找不到此文件。"))
}

fn list(conn: &Connection, session: Option<Uuid>) -> Result<Vec<Document>, ApiError> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {VIEW_COLUMNS} FROM steel_desktop_documents
         WHERE session_id IS ?1 AND deleted_at IS NULL
           AND (?1 IS NULL OR message_id IS NOT NULL OR expires_at > ?2)
           AND (?1 IS NOT NULL OR EXISTS(SELECT 1 FROM steel_desktop_libraries l
                WHERE l.id = library_id AND l.archived_at IS NULL))
         ORDER BY created_at DESC, id"
    ))?;
    let docs = stmt
        .query_map(
            params![session.map(|id| id.to_string()), Utc::now().to_rfc3339()],
            document_row,
        )?
        .collect::<Result<_, _>>()?;
    Ok(docs)
}

async fn attachments(
    State(chat): State<Arc<ChatState>>,
    Path(session): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(
        json!({ "attachments": list(&chat.lock()?.conn, Some(session))? }),
    ))
}

async fn knowledge_list(
    State(chat): State<Arc<ChatState>>,
) -> Result<Json<Vec<Document>>, ApiError> {
    Ok(Json(list(&chat.lock()?.conn, None)?))
}

fn file_type(filename: &str) -> Result<SourceFormat, ApiError> {
    if filename.is_empty()
        || filename.len() > 255
        || filename
            .chars()
            .any(|ch| ch.is_control() || matches!(ch, '/' | '\\' | ':'))
    {
        return Err(ApiError::invalid("文件名无效。"));
    }
    filename
        .rsplit_once('.')
        .and_then(|(_, ext)| SourceFormat::from_extension(&ext.to_ascii_lowercase()))
        .ok_or_else(|| {
            ApiError::invalid("请选择 PDF、DOCX、XLS/XLSX、CSV、TXT、Markdown、HTML 或 JSON 文件。")
        })
}

async fn attach(
    State(chat): State<Arc<ChatState>>,
    Path(session): Path<Uuid>,
    Query(upload): Query<Upload>,
    bytes: Bytes,
) -> Result<Json<Document>, ApiError> {
    upload_document(
        chat,
        UploadTarget::Attachment(session),
        upload.filename,
        bytes,
    )
    .await
    .map(Json)
}

async fn import(
    State(chat): State<Arc<ChatState>>,
    Query(upload): Query<Upload>,
    bytes: Bytes,
) -> Result<Json<Document>, ApiError> {
    upload_document(chat, UploadTarget::LegacyKnowledge, upload.filename, bytes)
        .await
        .map(Json)
}

async fn upload_document(
    chat: Arc<ChatState>,
    target: UploadTarget,
    filename: String,
    bytes: Bytes,
) -> Result<Document, ApiError> {
    let format = file_type(&filename)?;
    if bytes.is_empty()
        || bytes.len() > MAX_FILE_BYTES
        || matches!(target, UploadTarget::Attachment(id) if id.is_nil())
        || matches!(target, UploadTarget::Library { request, .. } if request.is_nil())
    {
        return Err(ApiError::invalid(
            "请选择有效的上传标识和不超过 100 MiB 的非空文件。",
        ));
    }
    tokio::task::spawn_blocking(move || {
        let now = Utc::now();
        let digest = (!matches!(target, UploadTarget::Attachment(_)))
            .then(|| format!("{:x}", Sha256::digest(&bytes)));
        let id;
        {
            let db = chat.lock()?;
            let (session, library, request) = match target {
                UploadTarget::Attachment(session) => (Some(session), None, Uuid::new_v4()),
                UploadTarget::LegacyKnowledge => (None, Some(knowledge::ensure_default(&db.conn)?), Uuid::new_v4()),
                UploadTarget::Library { id, request } => {
                    knowledge::require_document_library(&db.conn, id)?;
                    (None, Some(id), request)
                }
            };
            id = request;
            if let Some(session) = session {
                let drafts: usize = db.conn.query_row(
                    "SELECT count(*) FROM steel_desktop_documents
                     WHERE session_id = ?1 AND message_id IS NULL AND expires_at > ?2",
                    params![session.to_string(), now.to_rfc3339()],
                    |row| row.get(0),
                )?;
                if drafts >= MAX_ATTACHMENTS {
                    return Err(ApiError::invalid("单轮最多添加 10 份附件。"));
                }
            }
            if let UploadTarget::Library { id: library, .. } = target {
                let existing = db.conn.query_row(
                    "SELECT library_id = ?2 AND file_name = ?3 AND content_sha256 = ?4 AND deleted_at IS NULL
                     FROM steel_desktop_documents WHERE id = ?1",
                    params![id.to_string(), library.to_string(), filename, digest],
                    |row| row.get::<_, Option<bool>>(0),
                ).optional()?;
                if let Some(matches) = existing {
                    return if matches == Some(true) { load_document(&db.conn, id) }
                        else { Err(ApiError::conflict("此上传标识已用于其他文档。")) };
                }
            }
            db.conn.execute(
                "INSERT INTO steel_desktop_documents(id, session_id, file_name, mime_type, file_bytes,
                 status, created_at, expires_at, library_id, content_sha256)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'processing', ?6, ?7, ?8, ?9)",
                params![id.to_string(), session.map(|id| id.to_string()), filename, format.mime_type(),
                    bytes.as_ref(), now.to_rfc3339(), (now + Duration::days(1)).to_rfc3339(),
                    library.map(|id| id.to_string()), digest],
            )?;
        }
        index(&chat, id, format, &bytes)
    }).await.map_err(ApiError::storage)?
}

async fn retry_attachment(
    State(chat): State<Arc<ChatState>>,
    Path((session, id)): Path<(Uuid, Uuid)>,
) -> Result<Json<Document>, ApiError> {
    retry(chat, Some(session), None, id).await.map(Json)
}

async fn retry_import(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Document>, ApiError> {
    retry(chat, None, None, id).await.map(Json)
}

async fn retry(
    chat: Arc<ChatState>,
    session: Option<Uuid>,
    library: Option<KnowledgeBaseId>,
    id: Uuid,
) -> Result<Document, ApiError> {
    tokio::task::spawn_blocking(move || {
        let (bytes, format) = {
            let db = chat.lock()?;
            let document = if let Some(library) = library {
                library::load(&db.conn, library, id)?.document
            } else if session.is_none() {
                db.conn.query_row(
                    &format!("SELECT {VIEW_COLUMNS} FROM steel_desktop_documents WHERE id = ?1
                      AND session_id IS NULL AND deleted_at IS NULL AND EXISTS(
                          SELECT 1 FROM steel_desktop_libraries l WHERE l.id = library_id AND l.archived_at IS NULL)"),
                    [id.to_string()], document_row,
                ).optional()?.ok_or_else(|| ApiError::missing("找不到此文档。"))?
            } else {
                load_document(&db.conn, id)?
            };
            if document.session_id != session {
                return Err(ApiError::missing("找不到此文件。"));
            }
            if document.status != "failed" && !(library.is_some() && document.status == "ready") {
                return Err(ApiError::conflict("此文件当前无法重新解析。"));
            }
            let format = file_type(&document.file_name)?;
            let bytes: Vec<u8> = db.conn.query_row(
                "SELECT file_bytes FROM steel_desktop_documents WHERE id = ?1",
                [id.to_string()],
                |row| row.get(0),
            )?;
            db.conn.execute(
                "UPDATE steel_desktop_documents SET status = 'processing', error_message = '',
                 expires_at = ?2 WHERE id = ?1",
                params![
                    id.to_string(),
                    (Utc::now() + Duration::days(1)).to_rfc3339()
                ],
            )?;
            (bytes, format)
        };
        index(&chat, id, format, &bytes)
    })
    .await
    .map_err(ApiError::storage)?
}

fn index(
    chat: &ChatState,
    id: Uuid,
    format: SourceFormat,
    bytes: &[u8],
) -> Result<Document, ApiError> {
    let result = parse_chunks(format, bytes).and_then(|chunks| {
        let mut db = chat.lock()?;
        let tx = db.conn.transaction()?;
        persist_chunks(&tx, id, &chunks)?;
        tx.commit()?;
        Ok(())
    });
    let db = chat.lock()?;
    if let Err(error) = result {
        db.conn.execute(
            "UPDATE steel_desktop_documents SET status = 'failed', error_message = ?2, updated_at = ?3 WHERE id = ?1",
            params![id.to_string(), error.to_string(), Utc::now().to_rfc3339()],
        )?;
    }
    load_document(&db.conn, id)
}

fn persist_chunks(tx: &Connection, id: Uuid, chunks: &[DocumentChunk]) -> Result<(), ApiError> {
    tx.execute("DELETE FROM knowledge_chunks_fts WHERE workspace_id = 'steel-desktop-documents' AND document_id = ?1", [id.to_string()])?;
    {
        let mut insert = tx.prepare(
                "INSERT INTO steel_desktop_chunks(document_id, ordinal, text, location)
                 VALUES (?1, ?2, ?3, ?4)
                 ON CONFLICT(document_id, ordinal) DO UPDATE SET text = excluded.text, location = excluded.location
                 RETURNING id"
            )?;
        let mut index = tx.prepare(INSERT_FULL_TEXT)?;
        let name = load_document(&tx, id)?.file_name;
        for chunk in chunks {
            let terms = cjk_index_text(&chunk.text);
            let location =
                serde_json::to_string(&chunk.source_location).map_err(ApiError::storage)?;
            let rowid: i64 = insert.query_row(
                params![id.to_string(), chunk.ordinal, chunk.text, location],
                |row| row.get(0),
            )?;
            index.execute(params![id.to_string(), rowid.to_string(), name, terms])?;
        }
    }
    tx.execute(
        "DELETE FROM steel_desktop_chunks WHERE document_id = ?1 AND ordinal >= ?2",
        params![id.to_string(), chunks.len()],
    )?;
    tx.execute(
        "UPDATE steel_desktop_documents SET status = 'ready', chunk_count = ?2, token_count = ?3,
             updated_at = ?4 WHERE id = ?1",
        params![
            id.to_string(),
            chunks.len(),
            chunks.iter().map(|chunk| chunk.token_count).sum::<usize>(),
            Utc::now().to_rfc3339()
        ],
    )?;
    Ok(())
}

pub(super) fn write_manual(
    conn: &Connection,
    library: KnowledgeBaseId,
    title: &str,
    content: &str,
    prior: Option<(Uuid, u64)>,
) -> Result<(Uuid, u64), ApiError> {
    knowledge::require_document_library(conn, library)?;
    let title = title.trim();
    let body = content.trim();
    if title.is_empty()
        || title.len() > 180
        || title.chars().any(char::is_control)
        || body.is_empty()
        || body.len() > 400_000
    {
        return Err(ApiError::invalid("请输入有效的文档标题和 Markdown 正文。"));
    }
    let mut revision = 1;
    if let Some((old, expected)) = prior {
        library::load(conn, library, old)?;
        let value: u64 = conn
            .query_row(
                "SELECT revision FROM steel_desktop_manual_sources WHERE document_id = ?1",
                [old.to_string()],
                |row| row.get(0),
            )
            .optional()?
            .ok_or_else(|| ApiError::conflict("只有手动创建的文档支持编辑正文。"))?;
        if value != expected {
            return Err(ApiError::conflict("已有更新版本，请重新读取文档。"));
        }
        revision = value + 1;
    }
    let chunks = parse_chunks(SourceFormat::Markdown, body.as_bytes())?;
    let filename: String = title
        .chars()
        .map(|character| {
            if matches!(
                character,
                '/' | '\\' | ':' | '?' | '*' | '"' | '<' | '>' | '|'
            ) {
                '_'
            } else {
                character
            }
        })
        .collect();
    let id = Uuid::new_v4();
    let now = Utc::now().to_rfc3339();
    let hash = format!("{:x}", Sha256::digest(body.as_bytes()));
    conn.execute("INSERT INTO steel_desktop_documents(id, file_name, mime_type, file_bytes, status, created_at, expires_at, library_id, content_sha256)
        VALUES (?1, ?2, 'text/markdown', ?3, 'processing', ?4, ?4, ?5, ?6)", params![id.to_string(), format!("{filename}.md"), body.as_bytes(), now, library.to_string(), hash])?;
    conn.execute("INSERT INTO steel_desktop_manual_sources(document_id, title, revision) VALUES (?1, ?2, ?3)", params![id.to_string(), title, revision])?;
    persist_chunks(conn, id, &chunks)?;
    if let Some((old, _)) = prior {
        let old = old.to_string();
        conn.execute("UPDATE steel_desktop_documents SET folder = (SELECT folder FROM steel_desktop_documents WHERE id = ?1) WHERE id = ?2", params![old, id.to_string()])?;
        conn.execute("INSERT INTO steel_desktop_document_visibility(document_id, private) SELECT ?2, private FROM steel_desktop_document_visibility WHERE document_id = ?1", params![old, id.to_string()])?;
        conn.execute("INSERT INTO steel_desktop_document_tags(document_id, tag_id) SELECT ?2, tag_id FROM steel_desktop_document_tags WHERE document_id = ?1", params![old, id.to_string()])?;
        soft_remove(conn, library, old.parse().map_err(ApiError::storage)?)?;
    }
    Ok((id, revision))
}

pub(super) fn soft_remove(
    conn: &Connection,
    library: KnowledgeBaseId,
    id: Uuid,
) -> Result<(), ApiError> {
    let current = library::load(conn, library, id)?;
    if current.document.status == "processing" {
        return Err(ApiError::conflict("请等待文档解析完成后再移除。"));
    }
    conn.execute(
        "UPDATE steel_desktop_documents SET deleted_at = ?2 WHERE id = ?1",
        params![id.to_string(), Utc::now().to_rfc3339()],
    )?;
    Ok(())
}

fn parse_chunks(format: SourceFormat, bytes: &[u8]) -> Result<Vec<DocumentChunk>, ApiError> {
    let parsed = parse_document_bytes(
        bytes,
        format,
        ParseLimits {
            max_source_bytes: MAX_FILE_BYTES as u64,
            max_expanded_bytes: 192 * 1024 * 1024,
            ..Default::default()
        },
    )
    .map_err(|error| {
        log::warn!("desktop document parse: {error}");
        ApiError::invalid(format!(
            "文件解析失败（{}）。请检查格式后重试。",
            error.code()
        ))
    })?;
    let chunks = chunk_document(&parsed, &ChunkPolicy::default()).map_err(ApiError::storage)?;
    if chunks.is_empty() || chunks.iter().all(|chunk| chunk.text.trim().is_empty()) {
        return Err(ApiError::invalid(
            "文件中没有可检索的文本。扫描件请先进行 OCR。",
        ));
    }
    if chunks.len() > MAX_CHUNKS {
        return Err(ApiError::invalid("文档内容过长，请拆分后重新导入。"));
    }
    Ok(chunks)
}

async fn remove_attachment(
    State(chat): State<Arc<ChatState>>,
    Path((session, id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let db = chat.lock()?;
    if db.conn.execute(
        "DELETE FROM steel_desktop_documents WHERE session_id = ?1 AND id = ?2
         AND message_id IS NULL AND status <> 'processing'",
        params![session.to_string(), id.to_string()],
    )? == 0
    {
        return Err(ApiError::conflict("此附件无法移除，请等待解析完成。"));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(super) fn validate_attachments(
    conn: &Connection,
    session: Option<Uuid>,
    attachments: &[AttachmentRef],
) -> Result<Vec<Uuid>, ApiError> {
    if attachments.len() > MAX_ATTACHMENTS {
        return Err(ApiError::invalid("单轮最多添加 10 份附件。"));
    }
    let mut ids = Vec::new();
    let now = Utc::now().to_rfc3339();
    for attachment in attachments {
        let valid: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM steel_desktop_documents WHERE id = ?1 AND session_id = ?2
               AND status = 'ready' AND message_id IS NULL AND expires_at > ?3)",
            params![
                attachment.id.to_string(),
                session.map(|id| id.to_string()),
                now
            ],
            |row| row.get(0),
        )?;
        if !valid || ids.contains(&attachment.id) {
            return Err(ApiError::invalid(
                "附件不可用或尚未解析完成，请检查后重试。",
            ));
        }
        ids.push(attachment.id);
    }
    Ok(ids)
}

pub(super) fn bind_attachments(
    conn: &Connection,
    message: Uuid,
    ids: &[Uuid],
) -> Result<Value, ApiError> {
    if ids.is_empty() {
        return Ok(Value::Null);
    }
    let mut files = Vec::new();
    for id in ids {
        let document = load_document(conn, *id)?;
        conn.execute(
            "UPDATE steel_desktop_documents SET message_id = ?2 WHERE id = ?1",
            params![id.to_string(), message.to_string()],
        )?;
        files.push(json!({"id": id, "name": document.file_name,
            "mime": document.mime_type, "size": document.file_size}));
    }
    Ok(json!({ "files": files }))
}

fn source_row(row: &Row<'_>) -> rusqlite::Result<Source> {
    let location = serde_json::from_str(&row.get::<_, String>(4)?)
        .map_err(|error| invalid_column(4, error))?;
    Ok(Source {
        chunk_id: row.get(0)?,
        document_id: read_uuid(row, 1)?,
        file_name: row.get(2)?,
        mime_type: row.get(3)?,
        location,
        text: row.get(5)?,
    })
}

const INSERT_FULL_TEXT: &str = "INSERT INTO knowledge_chunks_fts
    (workspace_id, knowledge_base_id, document_id, version_id, chunk_id, title_path,
     source_name, grade_aliases, text)
    VALUES ('steel-desktop-documents', 'desktop', ?1, ?1, ?2, '', ?3, '', ?4)";

pub(super) fn match_query(query: &str) -> String {
    let mut seen = HashSet::new();
    cjk_index_text(&query.chars().take(512).collect::<String>())
        .split_whitespace()
        .filter(|term| {
            !matches!(
                *term,
                "什么" | "怎么" | "如何" | "哪些" | "请问" | "这个" | "这份"
            )
        })
        .filter(|term| seen.insert((*term).to_owned()))
        .take(40)
        .map(|term| format!("\"{term}\""))
        .collect::<Vec<_>>()
        .join(" OR ")
}

pub(super) fn library_sources(
    conn: &Connection,
    library: KnowledgeBaseId,
    document: Uuid,
    limit: usize,
) -> Result<Vec<Source>, ApiError> {
    library::load(conn, library, document)?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {SOURCE_COLUMNS} FROM {SOURCE_JOIN} WHERE d.id = ?1 ORDER BY c.ordinal LIMIT ?2"
    ))?;
    let rows = stmt
        .query_map(params![document.to_string(), limit], source_row)?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

pub(super) fn library_keyword(
    conn: &Connection,
    library: KnowledgeBaseId,
    query: &str,
    limit: usize,
) -> Result<Vec<Source>, ApiError> {
    if !knowledge::keywords_enabled(conn, library)? {
        return Ok(Vec::new());
    }
    search(
        conn,
        query,
        "d.library_id = ? AND d.deleted_at IS NULL",
        vec![library.to_string()],
        limit,
    )
}

fn search(
    conn: &Connection,
    query: &str,
    scope_sql: &str,
    scope_params: Vec<String>,
    limit: usize,
) -> Result<Vec<Source>, ApiError> {
    let query = match_query(query);
    if query.is_empty() {
        return Ok(Vec::new());
    }
    let sql = format!(
        "SELECT {SOURCE_COLUMNS} FROM knowledge_chunks_fts
         JOIN steel_desktop_chunks c ON c.id = knowledge_chunks_fts.chunk_id
         JOIN steel_desktop_documents d ON d.id = c.document_id AND d.id = knowledge_chunks_fts.document_id
         WHERE knowledge_chunks_fts MATCH ? AND knowledge_chunks_fts.workspace_id = 'steel-desktop-documents'
           AND d.status = 'ready' AND ({scope_sql})
         ORDER BY bm25(knowledge_chunks_fts), c.id LIMIT ?"
    );
    let params = std::iter::once(query)
        .chain(scope_params)
        .chain(std::iter::once(limit.to_string()));
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt
        .query_map(params_from_iter(params), source_row)?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

async fn knowledge_search(
    State(chat): State<Arc<ChatState>>,
    Query(input): Query<Search>,
) -> Result<Json<Vec<Source>>, ApiError> {
    tokio::task::spawn_blocking(move || {
        Ok(Json(search(
            &chat.lock()?.conn,
            &input.query,
            ACTIVE_KNOWLEDGE,
            vec![],
            20,
        )?))
    })
    .await
    .map_err(ApiError::storage)?
}

pub(super) fn chat_sources(
    conn: &Connection,
    query: &str,
    session: Option<Uuid>,
    attachments: &[Uuid],
    use_knowledge: bool,
) -> Result<Vec<Source>, ApiError> {
    let mut sources = Vec::new();
    if !attachments.is_empty() {
        let placeholders = vec!["?"; attachments.len()].join(", ");
        sources = search(
            conn,
            query,
            &format!("d.id IN ({placeholders})"),
            attachments.iter().map(ToString::to_string).collect(),
            6,
        )?;
        for id in attachments {
            if sources.iter().any(|source| source.document_id == *id) {
                continue;
            }
            let first = conn
                .query_row(
                    &format!(
                        "SELECT {SOURCE_COLUMNS} FROM {SOURCE_JOIN}
                          WHERE d.id = ?1 ORDER BY c.ordinal LIMIT 1"
                    ),
                    [id.to_string()],
                    source_row,
                )
                .optional()?;
            sources.extend(first);
        }
    } else if let Some(session) = session {
        sources = search(
            conn,
            query,
            "d.session_id = ? AND d.message_id IS NOT NULL",
            vec![session.to_string()],
            5,
        )?;
    }
    if use_knowledge {
        sources.extend(search(conn, query, ACTIVE_KNOWLEDGE, vec![], 5)?);
    }
    Ok(sources)
}

pub(super) fn evidence_context(sources: &[Source]) -> String {
    sources
        .iter()
        .enumerate()
        .map(|(index, source)| format!("[文献{}] {}\n{}", index + 1, source.file_name, source.text))
        .collect::<Vec<_>>()
        .join("\n\n")
}

pub(super) fn limit_evidence(sources: &mut Vec<Source>, mut remaining: usize) {
    let count = sources
        .iter()
        .take_while(|source| {
            let cost = source.text.len() + source.file_name.len() + 24;
            if cost > remaining {
                return false;
            }
            remaining -= cost;
            true
        })
        .count();
    sources.truncate(count);
}

async fn attachment_file(
    State(chat): State<Arc<ChatState>>,
    Path((session, id)): Path<(Uuid, Uuid)>,
) -> Result<Response, ApiError> {
    file(chat, id, Some(session), None).await
}

async fn source_file(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<Response, ApiError> {
    file(chat, id, None, None).await
}

async fn file(
    chat: Arc<ChatState>,
    id: Uuid,
    session: Option<Uuid>,
    library: Option<KnowledgeBaseId>,
) -> Result<Response, ApiError> {
    let (media, bytes) = tokio::task::spawn_blocking(move || {
        let db = chat.lock()?;
        let document = if let Some(library) = library {
            library::load(&db.conn, library, id)?.document
        } else {
            load_document(&db.conn, id)?
        };
        if session.is_some() && session != document.session_id {
            return Err(ApiError::missing("找不到此附件。"));
        }
        let bytes: Vec<u8> = db.conn.query_row(
            "SELECT file_bytes FROM steel_desktop_documents WHERE id = ?1",
            [id.to_string()],
            |row| row.get(0),
        )?;
        Ok((document.mime_type, bytes))
    })
    .await
    .map_err(ApiError::storage)??;
    Ok((
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_str(&media).map_err(ApiError::storage)?,
            ),
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment"),
            ),
        ],
        bytes,
    )
        .into_response())
}

async fn attachment_content(
    State(chat): State<Arc<ChatState>>,
    Path((session, id)): Path<(Uuid, Uuid)>,
) -> Result<Json<Value>, ApiError> {
    let db = chat.lock()?;
    if load_document(&db.conn, id)?.session_id != Some(session) {
        return Err(ApiError::missing("找不到此附件。"));
    }
    let mut stmt = db.conn.prepare(
        "SELECT text FROM steel_desktop_chunks WHERE document_id = ?1 ORDER BY ordinal LIMIT 31",
    )?;
    let text = stmt
        .query_map([id.to_string()], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(
        json!({ "content": text.iter().take(30).cloned().collect::<Vec<_>>().join("\n\n"),
        "truncated": text.len() > 30 }),
    ))
}

async fn source_excerpt(
    State(chat): State<Arc<ChatState>>,
    Path((id, chunk)): Path<(Uuid, i64)>,
) -> Result<Json<Vec<Source>>, ApiError> {
    let db = chat.lock()?;
    let ordinal: u32 = db
        .conn
        .query_row(
            "SELECT ordinal FROM steel_desktop_chunks WHERE document_id = ?1 AND id = ?2",
            params![id.to_string(), chunk],
            |row| row.get(0),
        )
        .optional()?
        .ok_or_else(|| ApiError::missing("找不到对应的原文片段。"))?;
    let mut stmt = db.conn.prepare(&format!(
        "SELECT {SOURCE_COLUMNS} FROM {SOURCE_JOIN} WHERE d.id = ?1 AND c.ordinal BETWEEN ?2 AND ?3
         ORDER BY c.ordinal"
    ))?;
    let excerpts = stmt
        .query_map(
            params![id.to_string(), ordinal.saturating_sub(2), ordinal + 2],
            source_row,
        )?
        .collect::<Result<_, _>>()?;
    Ok(Json(excerpts))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_chinese_text_with_exact_location_and_scope() -> Result<(), ApiError> {
        let (mut conn, _) = crate::storage::database::open(std::path::Path::new(":memory:"))?;
        initialize(&conn)?;
        let id = Uuid::new_v4();
        let other = Uuid::new_v4();
        let session = Uuid::new_v4();
        let location = r#"{"kind":"pdf_page","page":3,"bbox":null}"#;
        for (id, scope) in [(id, None), (other, Some(session.to_string()))] {
            conn.execute(
                "INSERT INTO steel_desktop_documents(id, session_id, file_name, mime_type, file_bytes,
                 status, created_at, expires_at) VALUES (?1, ?2, 'Q355B.pdf', 'application/pdf', X'00',
                 'ready', '2026-12-03', '9999-12-31')",
                params![id.to_string(), scope],
            )?;
            let text = "Q355B 钢的屈服强度要求";
            let row = conn
                .prepare(
                    "INSERT INTO steel_desktop_chunks(document_id, ordinal, text, location)
                 VALUES (?1, 0, ?2, ?3)",
                )?
                .insert(params![id.to_string(), text, location])?;
            conn.execute(
                INSERT_FULL_TEXT,
                params![
                    id.to_string(),
                    row.to_string(),
                    "Q355B.pdf",
                    cjk_index_text(text)
                ],
            )?;
        }
        super::knowledge::initialize(&mut conn)?;
        let found = chat_sources(&conn, "这份Q355B的屈服强度是多少？", None, &[], true)?;
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].document_id, id);
        assert_eq!(
            found[0].location,
            SourceLocation::PdfPage {
                page: 3,
                bbox: None
            }
        );
        assert!(chat_sources(&conn, "Q355B", None, &[], false)?.is_empty());
        Ok(())
    }
}
