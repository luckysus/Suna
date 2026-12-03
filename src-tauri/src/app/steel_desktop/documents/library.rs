use super::*;

use chrono::NaiveDate;
use std::{
    collections::BTreeMap,
    io::{Cursor, Write},
    time::Instant,
};

const PATH: &str = "/api/desktop/knowledge/libraries/{library}/documents";
const EXTRA_COLUMNS: &str =
    "folder, coalesce(display_name, file_name), coalesce(updated_at, created_at),
    (SELECT json_group_array(json_object('id', t.id, 'name', t.name, 'color', t.color))
     FROM steel_desktop_document_tags dt JOIN steel_desktop_tags t ON t.id = dt.tag_id
     WHERE dt.document_id = steel_desktop_documents.id),
    CASE WHEN coalesce((SELECT private FROM steel_desktop_document_visibility v WHERE v.document_id = steel_desktop_documents.id), 0) THEN 'private' ELSE 'inherit' END";

#[derive(Serialize, Deserialize)]
struct DocumentTag {
    id: u64,
    name: String,
    color: String,
}

#[derive(Serialize)]
pub(super) struct LibraryDocument {
    #[serde(flatten)]
    pub(super) document: Document,
    folder: String,
    display_name: String,
    updated_at: String,
    tags: Vec<DocumentTag>,
    access_mode: String,
}

#[derive(Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
struct ListQuery {
    keyword: String,
    status: Option<Status>,
    extension: String,
    tags: String,
    source: Option<SourceKind>,
    from: Option<NaiveDate>,
    until: Option<NaiveDate>,
    sort: Sort,
    ascending: bool,
    page: Option<usize>,
    per_page: Option<usize>,
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum Status {
    Processing,
    Ready,
    Failed,
}

impl Status {
    fn as_str(&self) -> &'static str {
        match self {
            Self::Processing => "processing",
            Self::Ready => "ready",
            Self::Failed => "failed",
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
enum SourceKind {
    File,
    Other,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Sort {
    #[default]
    Created,
    Updated,
    Name,
    Size,
    Status,
}

#[derive(Serialize)]
struct DocumentPage {
    items: Vec<LibraryDocument>,
    total: usize,
    page: usize,
    page_count: usize,
    folders: Vec<String>,
    extensions: Vec<String>,
    tag_ids: Vec<u64>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct UploadQuery {
    filename: String,
    request_id: Uuid,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DocumentUpdate {
    folder: Option<String>,
    display_name: Option<String>,
    tags: Option<Vec<u64>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct DocumentSelection {
    ids: Vec<Uuid>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct BatchTags {
    ids: Vec<Uuid>,
    tags: Vec<u64>,
}

#[derive(Deserialize, Serialize, Default)]
#[serde(deny_unknown_fields)]
struct Metadata {
    title: String,
    summary: String,
    authors: String,
    year: Option<u16>,
    doi: String,
    questions: Vec<String>,
    custom_metadata: BTreeMap<String, Value>,
}

#[derive(Serialize)]
struct DocumentMetadata {
    revision: u64,
    metadata: Metadata,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct MetadataUpdate {
    expected_revision: u64,
    metadata: Metadata,
}

#[derive(Serialize)]
struct Removed {
    deleted: usize,
}

#[derive(Deserialize, Default)]
#[serde(default, deny_unknown_fields)]
struct ChunkQuery {
    offset: usize,
    limit: Option<usize>,
    keyword: String,
    chunk_id: Option<i64>,
}

#[derive(Serialize)]
struct ChunkPage {
    chunks: Vec<Source>,
    total: usize,
    sha256: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SearchInput {
    query: String,
    limit: Option<usize>,
    #[serde(default)]
    mode: SearchMode,
    threshold: Option<f32>,
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum SearchMode {
    #[default]
    Keyword,
    Vector,
    Hybrid,
}

#[derive(Serialize)]
struct SearchHit {
    source: Source,
    sha256: String,
    score: f32,
    vector_score: Option<f32>,
    lexical_score: Option<f32>,
}

#[derive(Serialize)]
struct SearchResult {
    matches: Vec<SearchHit>,
    elapsed_ms: u128,
    mode: SearchMode,
    degraded_reason: Option<String>,
}

pub(in crate::app::steel_desktop) fn library_routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(
            PATH,
            get(list_documents).post(upload.layer(DefaultBodyLimit::max(MAX_FILE_BYTES))),
        )
        .route(
            &format!("{PATH}/{{document}}"),
            get(get_document).patch(update_document),
        )
        .route(&format!("{PATH}/{{document}}/file"), get(raw_file))
        .route(
            &format!("{PATH}/{{document}}/metadata"),
            get(get_metadata).put(update_metadata),
        )
        .route(&format!("{PATH}/{{document}}/chunks"), get(chunks))
        .route(&format!("{PATH}/{{document}}/reparse"), post(reparse))
        .route(&format!("{PATH}/remove"), post(remove))
        .route(&format!("{PATH}/download"), post(download))
        .route(&format!("{PATH}/tags"), axum::routing::put(batch_tags))
        .route(
            "/api/desktop/knowledge/libraries/{library}/search",
            post(search_library),
        )
        .layer(DefaultBodyLimit::max(192 * 1024))
}

fn row(value: &Row<'_>) -> rusqlite::Result<LibraryDocument> {
    Ok(LibraryDocument {
        document: document_row(value)?,
        folder: value.get(11)?,
        display_name: value.get(12)?,
        updated_at: value.get(13)?,
        tags: serde_json::from_str(&value.get::<_, String>(14)?)
            .map_err(|error| invalid_column(14, error))?,
        access_mode: value.get(15)?,
    })
}

pub(super) fn load(
    conn: &Connection,
    library: KnowledgeBaseId,
    id: Uuid,
) -> Result<LibraryDocument, ApiError> {
    knowledge::require_library(conn, library)?;
    conn.query_row(
        &format!(
            "SELECT {VIEW_COLUMNS}, {EXTRA_COLUMNS} FROM steel_desktop_documents
          WHERE id = ?1 AND library_id = ?2 AND deleted_at IS NULL"
        ),
        params![id.to_string(), library.to_string()],
        row,
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("此知识库中找不到该文档。"))
}

fn extension(document: &LibraryDocument) -> String {
    document
        .document
        .file_name
        .rsplit_once('.')
        .map_or(String::new(), |(_, ext)| ext.to_ascii_lowercase())
}

async fn list_documents(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Query(query): Query<ListQuery>,
) -> Result<Json<DocumentPage>, ApiError> {
    let per_page = query.per_page.unwrap_or(20);
    if !(1..=100).contains(&per_page)
        || query.page == Some(0)
        || query.keyword.chars().count() > 512
        || matches!((query.from, query.until), (Some(from), Some(until)) if from > until)
    {
        return Err(ApiError::invalid("列表分页或筛选条件无效。"));
    }
    let db = chat.lock()?;
    let conn = &db.conn;
    knowledge::require_library(conn, library)?;
    let mut statement = conn.prepare(&format!(
        "SELECT {VIEW_COLUMNS}, {EXTRA_COLUMNS} FROM steel_desktop_documents
         WHERE library_id = ?1 AND deleted_at IS NULL"
    ))?;
    let mut items: Vec<_> = statement
        .query_map([library.to_string()], row)?
        .collect::<Result<_, _>>()?;
    let mut folders: Vec<_> = conn
        .prepare("SELECT path FROM steel_desktop_folders WHERE library_id = ?1")?
        .query_map([library.to_string()], |row| row.get::<_, String>(0))?
        .collect::<Result<_, _>>()?;
    folders.extend(
        items
            .iter()
            .filter(|item| !item.folder.is_empty())
            .map(|item| item.folder.clone()),
    );
    folders.sort_unstable();
    folders.dedup();
    let mut extensions: Vec<_> = items.iter().map(extension).collect();
    extensions.sort_unstable();
    extensions.dedup();
    let mut tag_ids: Vec<_> = items
        .iter()
        .flat_map(|item| item.tags.iter().map(|tag| tag.id))
        .collect();
    tag_ids.sort_unstable();
    tag_ids.dedup();
    let tags = if query.tags.is_empty() {
        Vec::new()
    } else {
        query
            .tags
            .split(',')
            .map(str::parse::<u64>)
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| ApiError::invalid("标签筛选条件无效。"))?
    };
    let keyword = query.keyword.trim().to_lowercase();
    let from = query.from.map(|date| date.to_string());
    let until = query.until.map(|date| date.to_string());
    items.retain(|item| {
        let date = item.document.created_at.get(..10).unwrap_or_default();
        !matches!(query.source, Some(SourceKind::Other))
            && tags
                .iter()
                .all(|id| item.tags.iter().any(|tag| tag.id == *id))
            && (keyword.is_empty()
                || item.display_name.to_lowercase().contains(&keyword)
                || item.document.file_name.to_lowercase().contains(&keyword))
            && (query.extension.is_empty() || extension(item) == query.extension)
            && query
                .status
                .as_ref()
                .is_none_or(|status| item.document.status == status.as_str())
            && from.as_ref().is_none_or(|from| date >= from.as_str())
            && until.as_ref().is_none_or(|until| date <= until.as_str())
    });
    items.sort_by(|a, b| {
        let order = match query.sort {
            Sort::Created => a.document.created_at.cmp(&b.document.created_at),
            Sort::Updated => a.updated_at.cmp(&b.updated_at),
            Sort::Name => a.display_name.cmp(&b.display_name),
            Sort::Size => a.document.file_size.cmp(&b.document.file_size),
            Sort::Status => a.document.status.cmp(&b.document.status),
        };
        let order = if query.ascending {
            order
        } else {
            order.reverse()
        };
        order.then(a.document.id.cmp(&b.document.id))
    });
    let total = items.len();
    let page_count = total.div_ceil(per_page).max(1);
    let page = query.page.unwrap_or(1).min(page_count);
    let items = items
        .into_iter()
        .skip((page - 1) * per_page)
        .take(per_page)
        .collect();
    Ok(Json(DocumentPage {
        items,
        total,
        page,
        page_count,
        folders,
        extensions,
        tag_ids,
    }))
}

async fn upload(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Query(query): Query<UploadQuery>,
    bytes: Bytes,
) -> Result<Json<LibraryDocument>, ApiError> {
    let target = UploadTarget::Library {
        id: library,
        request: query.request_id,
    };
    let document = upload_document(chat.clone(), target, query.filename, bytes).await?;
    Ok(Json(load(&chat.lock()?.conn, library, document.id)?))
}

async fn get_document(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<Json<LibraryDocument>, ApiError> {
    Ok(Json(load(&chat.lock()?.conn, library, id)?))
}

async fn update_document(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Json(input): Json<DocumentUpdate>,
) -> Result<Json<LibraryDocument>, ApiError> {
    let folder = input
        .folder
        .as_deref()
        .map(knowledge::validate_folder)
        .transpose()?;
    let mut db = chat.lock()?;
    let conn = db.conn.transaction()?;
    let current = load(&conn, library, id)?;
    let name = input.display_name.as_deref().map(str::trim);
    if let Some(name) = name {
        let format = file_type(name)?;
        if format != file_type(&current.document.file_name)? {
            return Err(ApiError::invalid("重命名时请保留原文件格式。"));
        }
    }
    conn.execute(
        "UPDATE steel_desktop_documents SET folder = coalesce(?2, folder), display_name = coalesce(?3, display_name),
         updated_at = ?4 WHERE id = ?1",
        params![id.to_string(), folder, name, Utc::now().to_rfc3339()],
    )?;
    if let Some(tags) = input.tags {
        knowledge::replace_document_tags(&conn, library, id, &tags)?;
    }
    let updated = load(&conn, library, id)?;
    conn.commit()?;
    Ok(Json(updated))
}

fn selection(mut ids: Vec<Uuid>) -> Result<Vec<Uuid>, ApiError> {
    let mut seen = HashSet::new();
    ids.retain(|id| seen.insert(*id));
    if ids.is_empty() || ids.len() > 100 {
        return Err(ApiError::invalid("请选择 1–100 份文档。"));
    }
    Ok(ids)
}

async fn remove(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<DocumentSelection>,
) -> Result<Json<Removed>, ApiError> {
    let ids = selection(input.ids)?;
    let mut db = chat.lock()?;
    let transaction = db.conn.transaction()?;
    knowledge::require_library(&transaction, library)?;
    let now = Utc::now().to_rfc3339();
    for id in &ids {
        let entry = load(&transaction, library, *id)?;
        if entry.document.status == "processing" {
            return Err(ApiError::conflict("请等待所选文档解析完成后再删除。"));
        }
        transaction.execute(
            "UPDATE steel_desktop_documents SET deleted_at = ?2 WHERE id = ?1",
            params![id.to_string(), now],
        )?;
    }
    transaction.commit()?;
    Ok(Json(Removed { deleted: ids.len() }))
}

async fn batch_tags(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<BatchTags>,
) -> Result<StatusCode, ApiError> {
    let ids = selection(input.ids)?;
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    for id in ids {
        load(&tx, library, id)?;
        knowledge::replace_document_tags(&tx, library, id, &input.tags)?;
        tx.execute(
            "UPDATE steel_desktop_documents SET updated_at = ?2 WHERE id = ?1",
            params![id.to_string(), Utc::now().to_rfc3339()],
        )?;
    }
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn download(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<DocumentSelection>,
) -> Result<Response, ApiError> {
    let ids = selection(input.ids)?;
    let archive = tokio::task::spawn_blocking(move || {
        let db = chat.lock()?;
        let documents = ids
            .into_iter()
            .map(|id| load(&db.conn, library, id))
            .collect::<Result<Vec<_>, _>>()?;
        if documents
            .iter()
            .map(|doc| doc.document.file_size)
            .sum::<u64>()
            > MAX_FILE_BYTES as u64
        {
            return Err(ApiError::invalid("一次最多下载合计 100 MiB 的原文。"));
        }
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        let mut names = HashSet::new();
        for (index, doc) in documents.into_iter().enumerate() {
            let mut name = doc.display_name;
            while !names.insert(name.to_lowercase()) {
                name = format!("{}-{name}", index + 1);
            }
            let bytes: Vec<u8> = db.conn.query_row(
                "SELECT file_bytes FROM steel_desktop_documents WHERE id = ?1",
                [doc.document.id.to_string()],
                |row| row.get(0),
            )?;
            zip.start_file(name, options).map_err(ApiError::storage)?;
            zip.write_all(&bytes).map_err(ApiError::storage)?;
        }
        zip.finish()
            .map(|file| file.into_inner())
            .map_err(ApiError::storage)
    })
    .await
    .map_err(ApiError::storage)??;
    Ok((
        [
            (header::CONTENT_TYPE, "application/zip"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=knowledge-documents.zip",
            ),
        ],
        archive,
    )
        .into_response())
}

fn metadata(
    conn: &Connection,
    library: KnowledgeBaseId,
    id: Uuid,
) -> Result<DocumentMetadata, ApiError> {
    let document = load(conn, library, id)?;
    let data = conn
        .query_row(
            "SELECT revision, content FROM steel_desktop_document_metadata WHERE document_id = ?1",
            [id.to_string()],
            |row| Ok((row.get::<_, u64>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()?;
    if let Some((revision, content)) = data {
        return Ok(DocumentMetadata {
            revision,
            metadata: serde_json::from_str(&content).map_err(ApiError::storage)?,
        });
    }
    Ok(DocumentMetadata {
        revision: 0,
        metadata: Metadata {
            title: document.display_name,
            ..Metadata::default()
        },
    })
}

async fn get_metadata(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<Json<DocumentMetadata>, ApiError> {
    Ok(Json(metadata(&chat.lock()?.conn, library, id)?))
}

async fn update_metadata(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Json(mut input): Json<MetadataUpdate>,
) -> Result<Json<DocumentMetadata>, ApiError> {
    let value = &mut input.metadata;
    value.title = value.title.trim().to_owned();
    if value.title.is_empty()
        || value.title.chars().count() > 200
        || value.summary.chars().count() > 10_000
        || value.authors.chars().count() > 1000
        || value.doi.chars().count() > 500
        || value
            .year
            .is_some_and(|year| !(1000..=2200).contains(&year))
        || value.questions.len() > 100
        || value
            .questions
            .iter()
            .any(|question| question.chars().count() > 500)
        || value.custom_metadata.len() > 100
        || value.custom_metadata.iter().any(|(key, entry)| {
            key.trim().is_empty()
                || key.chars().count() > 100
                || entry.is_array()
                || entry.is_object()
        })
    {
        return Err(ApiError::invalid("文档元数据无效。"));
    }
    let conn = &chat.lock()?.conn;
    let current = metadata(conn, library, id)?;
    if current.revision != input.expected_revision {
        return Err(ApiError::conflict("文档元数据已更新，请刷新后重试。"));
    }
    let revision = current.revision + 1;
    conn.execute("INSERT INTO steel_desktop_document_metadata(document_id, revision, content) VALUES (?1, ?2, ?3)
        ON CONFLICT(document_id) DO UPDATE SET revision = excluded.revision, content = excluded.content",
        params![id.to_string(), revision, serde_json::to_string(value).map_err(ApiError::storage)?])?;
    Ok(Json(DocumentMetadata {
        revision,
        metadata: input.metadata,
    }))
}

async fn reparse(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<Json<LibraryDocument>, ApiError> {
    retry(chat.clone(), None, Some(library), id).await?;
    Ok(Json(load(&chat.lock()?.conn, library, id)?))
}

async fn raw_file(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<Response, ApiError> {
    file(chat, id, None, Some(library)).await
}

fn content_hash(conn: &Connection, id: Uuid) -> Result<String, ApiError> {
    let id = id.to_string();
    let existing: Option<String> = conn.query_row(
        "SELECT content_sha256 FROM steel_desktop_documents WHERE id = ?1",
        [&id],
        |row| row.get(0),
    )?;
    if let Some(existing) = existing {
        return Ok(existing);
    }
    let content: Vec<u8> = conn.query_row(
        "SELECT file_bytes FROM steel_desktop_documents WHERE id = ?1",
        [&id],
        |row| row.get(0),
    )?;
    let digest = format!("{:x}", Sha256::digest(&content));
    conn.execute(
        "UPDATE steel_desktop_documents SET content_sha256 = ?2 WHERE id = ?1",
        params![id, digest],
    )?;
    Ok(digest)
}

async fn chunks(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Query(query): Query<ChunkQuery>,
) -> Result<Json<ChunkPage>, ApiError> {
    let limit = query.limit.unwrap_or(30);
    if !(1..=100).contains(&limit)
        || query.offset > MAX_CHUNKS
        || query.keyword.chars().count() > 512
    {
        return Err(ApiError::invalid("分块分页或筛选条件无效。"));
    }
    tokio::task::spawn_blocking(move || {
        let db = chat.lock()?;
        let conn = &db.conn;
        load(conn, library, id)?;
        let id_text = id.to_string();
        let filter =
            "WHERE d.id = ?1 AND (?2 IS NULL OR c.id = ?2) AND instr(lower(c.text), lower(?3)) > 0";
        let total = conn.query_row(
            &format!("SELECT count(*) FROM {SOURCE_JOIN} {filter}"),
            params![id_text, query.chunk_id, query.keyword],
            |row| row.get(0),
        )?;
        if query.chunk_id.is_some() && total == 0 {
            return Err(ApiError::missing("找不到对应的原文片段。"));
        }
        let mut statement = conn.prepare(&format!(
            "SELECT {SOURCE_COLUMNS} FROM {SOURCE_JOIN} {filter}
            ORDER BY c.ordinal LIMIT ?4 OFFSET ?5"
        ))?;
        let chunks = statement
            .query_map(
                params![id_text, query.chunk_id, query.keyword, limit, query.offset],
                source_row,
            )?
            .collect::<Result<_, _>>()?;
        Ok(Json(ChunkPage {
            chunks,
            total,
            sha256: content_hash(conn, id)?,
        }))
    })
    .await
    .map_err(ApiError::storage)?
}

async fn search_library(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<SearchInput>,
) -> Result<Json<SearchResult>, ApiError> {
    let limit = input.limit.unwrap_or(10);
    if !(1..=50).contains(&limit)
        || input.query.trim().is_empty()
        || input.query.chars().count() > 512
        || input
            .threshold
            .is_some_and(|value| !(-10.0..=10.0).contains(&value))
    {
        return Err(ApiError::invalid(
            "请输入 1–512 个字符，结果数须在 1–50 之间。",
        ));
    }
    let start = Instant::now();
    let (mut mode, mut degraded_reason) = (input.mode, None);
    let mut vectors = Vec::new();
    if mode != SearchMode::Keyword {
        match knowledge::vectors::rank(&chat, library, &input.query, (limit * 3).min(150)).await {
            Ok(matches) => vectors = matches,
            Err(error) if mode == SearchMode::Hybrid => {
                mode = SearchMode::Keyword;
                degraded_reason = Some(error.to_string());
            }
            Err(error) => return Err(error),
        }
    }
    tokio::task::spawn_blocking(move || {
        let db = chat.lock()?;
        let conn = &db.conn;
        knowledge::require_library(conn, library)?;
        let mut ranked = std::collections::HashMap::<i64, (f32, Option<f32>, Option<f32>)>::new();
        if mode != SearchMode::Vector {
            for (rank, source) in
                library_keyword(conn, library, &input.query, (limit * 3).min(150))?
                    .into_iter()
                    .enumerate()
            {
                let lexical = 61.0 / (61 + rank) as f32;
                ranked.insert(
                    source.chunk_id,
                    (
                        if mode == SearchMode::Hybrid {
                            lexical / 2.0
                        } else {
                            lexical
                        },
                        None,
                        Some(lexical),
                    ),
                );
            }
        }
        for (rank, (id, score)) in vectors.into_iter().enumerate() {
            let entry = ranked.entry(id).or_default();
            entry.1 = Some(score);
            entry.0 += if mode == SearchMode::Hybrid {
                30.5 / (61 + rank) as f32
            } else {
                score
            };
        }
        let mut ranked: Vec<_> = ranked.into_iter().collect();
        ranked.sort_unstable_by(|a, b| b.1 .0.total_cmp(&a.1 .0).then(a.0.cmp(&b.0)));
        let mut matches = Vec::new();
        let mut source_stmt = conn.prepare(&format!(
            "SELECT {SOURCE_COLUMNS} FROM {SOURCE_JOIN}
            WHERE c.id = ?1 AND d.library_id = ?2 AND d.status = 'ready' AND d.deleted_at IS NULL"
        ))?;
        for (id, (score, vector_score, lexical_score)) in ranked {
            if matches.len() == limit {
                break;
            }
            if input.threshold.is_some_and(|minimum| score < minimum) {
                continue;
            }
            if let Some(source) = source_stmt
                .query_row(params![id, library.to_string()], source_row)
                .optional()?
            {
                matches.push(SearchHit {
                    sha256: content_hash(conn, source.document_id)?,
                    source,
                    score,
                    vector_score,
                    lexical_score,
                });
            }
        }
        Ok(Json(SearchResult {
            matches,
            elapsed_ms: start.elapsed().as_millis(),
            mode,
            degraded_reason,
        }))
    })
    .await
    .map_err(ApiError::storage)?
}
