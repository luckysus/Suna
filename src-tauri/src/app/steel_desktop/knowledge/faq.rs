use super::*;
use crate::rag::{
    index::fts::cjk_index_text,
    ingest::SourceFormat,
    parse::{parse_document_bytes, DocumentBlock, ParseLimits},
};
use axum::{
    extract::Query,
    http::header,
    response::{IntoResponse, Response},
    routing::{delete, patch},
};
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashSet;

const PATH: &str = "/api/desktop/knowledge/libraries/{library}/faq";
mod semantic;
pub(super) use semantic::{index_vectors, vector_counts};
const CSV_FIELDS: &[&str] = &[
    "question",
    "answers",
    "answer_strategy",
    "similar_questions",
    "negative_questions",
    "tag_ids",
    "enabled",
    "recommended",
];

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum AnswerStrategy {
    #[default]
    All,
    Random,
}

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct Entry {
    question: String,
    answers: Vec<String>,
    #[serde(default)]
    answer_strategy: AnswerStrategy,
    #[serde(default)]
    similar_questions: Vec<String>,
    #[serde(default)]
    negative_questions: Vec<String>,
    #[serde(default)]
    tag_ids: Vec<String>,
    #[serde(default = "enabled")]
    enabled: bool,
    #[serde(default)]
    recommended: bool,
}

fn enabled() -> bool {
    true
}

#[derive(Serialize)]
pub(super) struct Faq {
    id: String,
    index_status: &'static str,
    #[serde(flatten)]
    entry: Entry,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct ListQuery {
    offset: usize,
    limit: Option<usize>,
    query: String,
    search_field: String,
    enabled: Option<bool>,
    recommended: Option<bool>,
    tags: String,
}

#[derive(Deserialize)]
struct Selection {
    ids: Vec<Uuid>,
}

#[derive(Deserialize)]
struct PatchEntries {
    ids: Vec<Uuid>,
    enabled: Option<bool>,
    recommended: Option<bool>,
    tag_ids: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct PreviewInput {
    entries: Option<Vec<Entry>>,
    rows: Option<Vec<Vec<Value>>>,
    content: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
enum JobInput {
    Index,
    Import {
        #[serde(default)]
        mode: ImportMode,
        entries: Vec<Entry>,
        expected_snapshot: Option<String>,
    },
}

#[derive(Clone, Copy, Default, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum ImportMode {
    #[default]
    Append,
    Replace,
}

#[derive(Deserialize)]
struct DisplayInput {
    display_status: DisplayStatus,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
enum DisplayStatus {
    Open,
    Close,
}

#[derive(Deserialize)]
struct SearchInput {
    query: String,
    #[serde(default = "ten")]
    limit: usize,
    #[serde(default)]
    threshold: f32,
    #[serde(default)]
    vector: bool,
}

fn ten() -> usize {
    10
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(PATH, get(list).post(create))
        .route(
            &format!("{PATH}/{{entry}}"),
            get(get_entry).put(update).delete(remove),
        )
        .route(&format!("{PATH}/{{entry}}/index"), post(index_entry))
        .route(&format!("{PATH}/entries"), delete(remove_entries))
        .route(&format!("{PATH}/metadata"), patch(patch_entries))
        .route(&format!("{PATH}/search"), post(search))
        .route(&format!("{PATH}/preview"), post(preview))
        .route(&format!("{PATH}/jobs"), post(run_job))
        .route(&format!("{PATH}/import/last-result"), get(last_result))
        .route(
            &format!("{PATH}/import/last-result/display"),
            axum::routing::put(display_result),
        )
        .route(&format!("{PATH}/export-csv"), get(export_csv))
        .route(&format!("{PATH}/export-json"), get(export_json))
        .layer(DefaultBodyLimit::max(10 * 1024 * 1024))
}

fn validate_entry(
    conn: &Connection,
    library: KnowledgeBaseId,
    mut entry: Entry,
) -> Result<Entry, ApiError> {
    entry.question = entry.question.trim().to_owned();
    entry.answers = clean_lines(entry.answers, 5, 30_000)?;
    entry.similar_questions = clean_lines(entry.similar_questions, 100, 2000)?;
    entry.negative_questions = clean_lines(entry.negative_questions, 100, 2000)?;
    if entry.question.is_empty()
        || entry.question.chars().count() > 2000
        || entry.answers.is_empty()
    {
        return Err(ApiError::invalid(
            "每条问答必须有有效的标准问和至少一个答案。",
        ));
    }
    let positives: HashSet<_> = std::iter::once(&entry.question)
        .chain(&entry.similar_questions)
        .map(|item| question_key(item))
        .collect();
    if entry
        .negative_questions
        .iter()
        .any(|item| positives.contains(&question_key(item)))
    {
        return Err(ApiError::invalid("标准问或相似问法不能同时作为反例。"));
    }
    if entry.tag_ids.len() > 20 {
        return Err(ApiError::invalid("问答最多使用 20 个标签。"));
    }
    entry.tag_ids.sort_unstable();
    entry.tag_ids.dedup();
    for tag in &entry.tag_ids {
        let id = tag
            .parse::<i64>()
            .map_err(|_| ApiError::invalid("问答中有无效的标签 ID。"))?;
        let exists = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM steel_desktop_tags WHERE library_id = ?1 AND id = ?2)",
            params![library.to_string(), id],
            |row| row.get::<_, bool>(0),
        )?;
        if !exists {
            return Err(ApiError::invalid("问答标签不属于此知识库。"));
        }
    }
    Ok(entry)
}

fn clean_lines(values: Vec<String>, count: usize, length: usize) -> Result<Vec<String>, ApiError> {
    if values.len() > count
        || values
            .iter()
            .any(|item| item.contains('\0') || item.chars().count() > length)
    {
        return Err(ApiError::invalid("问答内容或条目数量超过上限。"));
    }
    let mut seen = HashSet::new();
    Ok(values
        .into_iter()
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty() && seen.insert(value.clone()))
        .collect())
}

fn faq_options(conn: &Connection, id: KnowledgeBaseId) -> Result<LibraryOptions, ApiError> {
    let options = library_options(conn, id)?;
    if options.kind != LibraryKind::Faq {
        return Err(ApiError::conflict("请在 FAQ 知识库中编辑问答。"));
    }
    Ok(options)
}

fn all(conn: &Connection, library: KnowledgeBaseId) -> Result<Vec<Faq>, ApiError> {
    require_library(conn, library)?;
    let mut statement = conn.prepare("SELECT id, entry FROM steel_desktop_faq WHERE library_id = ?1 ORDER BY updated_at DESC, id")?;
    let entries = statement
        .query_map([library.to_string()], |row| {
            Ok(Faq {
                id: row.get(0)?,
                entry: from_json(row, 1)?,
                index_status: "completed",
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(entries)
}

fn load_entry(conn: &Connection, library: KnowledgeBaseId, id: Uuid) -> Result<Entry, ApiError> {
    conn.query_row(
        "SELECT entry FROM steel_desktop_faq WHERE library_id = ?1 AND id = ?2",
        params![library.to_string(), id.to_string()],
        |row| from_json(row, 0),
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("此知识库中找不到该问答。"))
}

fn index(
    conn: &Connection,
    library: KnowledgeBaseId,
    id: &str,
    entry: &Entry,
    options: &LibraryOptions,
) -> Result<(), ApiError> {
    conn.execute(
        "DELETE FROM steel_desktop_faq_vectors WHERE faq_id = ?1",
        [id],
    )?;
    conn.execute(
        "DELETE FROM steel_desktop_faq_fts WHERE library_id = ?1 AND id = ?2",
        params![library.to_string(), id],
    )?;
    if !entry.enabled {
        return Ok(());
    }
    let mut texts = vec![entry.question.clone()];
    texts.extend(entry.similar_questions.iter().cloned());
    if options.faq_question_mode == FaqQuestionMode::Combined {
        texts = vec![texts.join("\n")];
    }
    let answers =
        (options.faq_index_mode == FaqIndexMode::QuestionAnswer).then(|| entry.answers.join("\n"));
    for mut text in texts {
        if let Some(answers) = &answers {
            text.push('\n');
            text.push_str(answers);
        }
        conn.execute(
            "INSERT INTO steel_desktop_faq_fts(id, library_id, text) VALUES (?1, ?2, ?3)",
            params![id, library.to_string(), cjk_index_text(&text)],
        )?;
    }
    Ok(())
}

pub(super) fn reindex(
    conn: &Connection,
    library: KnowledgeBaseId,
    options: &LibraryOptions,
) -> Result<usize, ApiError> {
    let entries = all(conn, library)?;
    for faq in &entries {
        index(conn, library, &faq.id, &faq.entry, options)?;
    }
    Ok(entries.len())
}

fn save(
    conn: &Connection,
    library: KnowledgeBaseId,
    id: Uuid,
    entry: &Entry,
    options: &LibraryOptions,
) -> Result<(), ApiError> {
    conn.execute("INSERT INTO steel_desktop_faq(id, library_id, entry, updated_at) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT(id) DO UPDATE SET entry = excluded.entry, updated_at = excluded.updated_at WHERE library_id = excluded.library_id",
        params![id.to_string(), library.to_string(), serde_json::to_string(entry).map_err(ApiError::storage)?, Utc::now().to_rfc3339()])?;
    index(conn, library, &id.to_string(), entry, options)
}

async fn list(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Query(query): Query<ListQuery>,
) -> Result<Json<Value>, ApiError> {
    let db = chat.lock()?;
    let mut entries = all(&db.conn, library)?;
    let total_count = entries.len();
    let indexed_count = entries.iter().filter(|faq| faq.entry.enabled).count();
    let keyword = query.query.trim().to_lowercase();
    let tags: Vec<_> = query
        .tags
        .split(',')
        .filter(|tag| !tag.is_empty())
        .collect();
    let includes = |text: &str| text.to_lowercase().contains(&keyword);
    entries.retain(|faq| {
        let value = &faq.entry;
        let question = includes(&value.question);
        let answer = value.answers.iter().any(|v| includes(v));
        let similar = value.similar_questions.iter().any(|v| includes(v));
        query.enabled.is_none_or(|flag| flag == value.enabled)
            && query
                .recommended
                .is_none_or(|flag| flag == value.recommended)
            && tags
                .iter()
                .all(|tag| value.tag_ids.iter().any(|id| id == tag))
            && (keyword.is_empty()
                || match query.search_field.as_str() {
                    "question" | "standard_question" => question,
                    "answer" | "answers" => answer,
                    "similar_question" | "similar_questions" => similar,
                    _ => {
                        question
                            || answer
                            || similar
                            || value.negative_questions.iter().any(|v| includes(v))
                    }
                })
    });
    let total = entries.len();
    let entries: Vec<_> = entries
        .into_iter()
        .skip(query.offset)
        .take(query.limit.unwrap_or(20).clamp(1, 100))
        .collect();
    Ok(Json(
        json!({"entries": entries, "total": total, "total_count": total_count, "indexed_count": indexed_count}),
    ))
}

async fn get_entry(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<Json<Faq>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    Ok(Json(Faq {
        id: id.to_string(),
        entry: load_entry(conn, library, id)?,
        index_status: "completed",
    }))
}

async fn create(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(entry): Json<Entry>,
) -> Result<(StatusCode, Json<Faq>), ApiError> {
    Ok((
        StatusCode::CREATED,
        Json(write_entry(&chat, library, None, entry)?),
    ))
}

async fn update(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Json(entry): Json<Entry>,
) -> Result<Json<Faq>, ApiError> {
    Ok(Json(write_entry(&chat, library, Some(id), entry)?))
}

pub(super) async fn guest_create(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    headers: axum::http::HeaderMap,
    Json(entry): Json<Entry>,
) -> Result<Json<Faq>, ApiError> {
    guest_save(&chat, library, None, &headers, entry).map(Json)
}

pub(super) async fn guest_update(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    headers: axum::http::HeaderMap,
    Json(entry): Json<Entry>,
) -> Result<Json<Faq>, ApiError> {
    guest_save(&chat, library, Some(id), &headers, entry).map(Json)
}

fn guest_save(
    chat: &ChatState,
    library: KnowledgeBaseId,
    id: Option<Uuid>,
    headers: &axum::http::HeaderMap,
    mut entry: Entry,
) -> Result<Faq, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    shares::require_role(&tx, library, headers, 2)?;
    let options = faq_options(&tx, library)?;
    if let Some(id) = id {
        let previous = load_entry(&tx, library, id)?;
        if !previous.enabled {
            return Err(ApiError::missing("此授权范围内找不到该问答。"));
        }
        entry.answers = clean_lines(entry.answers, 5, 30_000)?;
        entry.tag_ids = previous.tag_ids;
        entry.similar_questions = previous.similar_questions;
        entry.negative_questions = previous.negative_questions;
        entry.answer_strategy = previous.answer_strategy;
        entry.recommended = previous.recommended;
    }
    entry.enabled = true;
    let id = id.unwrap_or_else(Uuid::new_v4);
    let entry = validate_entry(&tx, library, entry)?;
    save(&tx, library, id, &entry, &options)?;
    tx.commit()?;
    Ok(Faq {
        id: id.to_string(),
        entry,
        index_status: "completed",
    })
}

fn write_entry(
    chat: &ChatState,
    library: KnowledgeBaseId,
    id: Option<Uuid>,
    entry: Entry,
) -> Result<Faq, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let options = faq_options(&tx, library)?;
    if let Some(id) = id {
        load_entry(&tx, library, id)?;
    }
    let id = id.unwrap_or_else(Uuid::new_v4);
    let entry = validate_entry(&tx, library, entry)?;
    save(&tx, library, id, &entry, &options)?;
    tx.commit()?;
    Ok(Faq {
        id: id.to_string(),
        entry,
        index_status: "completed",
    })
}

async fn index_entry(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let options = faq_options(&tx, library)?;
    index(
        &tx,
        library,
        &id.to_string(),
        &load_entry(&tx, library, id)?,
        &options,
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

fn delete_entries(
    chat: &ChatState,
    library: KnowledgeBaseId,
    ids: Vec<Uuid>,
) -> Result<usize, ApiError> {
    let ids: HashSet<_> = ids.into_iter().collect();
    if ids.is_empty() || ids.len() > 1000 {
        return Err(ApiError::invalid("请选择 1–1000 条问答。"));
    }
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    faq_options(&tx, library)?;
    for id in &ids {
        let count = tx.execute(
            "DELETE FROM steel_desktop_faq WHERE library_id = ?1 AND id = ?2",
            params![library.to_string(), id.to_string()],
        )?;
        if count == 0 {
            return Err(ApiError::missing("此知识库中找不到所选问答。"));
        }
        tx.execute(
            "DELETE FROM steel_desktop_faq_fts WHERE library_id = ?1 AND id = ?2",
            params![library.to_string(), id.to_string()],
        )?;
    }
    tx.commit()?;
    Ok(ids.len())
}

async fn remove(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<StatusCode, ApiError> {
    delete_entries(&chat, library, vec![id])?;
    Ok(StatusCode::NO_CONTENT)
}

async fn remove_entries(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<Selection>,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(
        json!({"deleted": delete_entries(&chat, library, input.ids)?}),
    ))
}

async fn patch_entries(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<PatchEntries>,
) -> Result<Json<Value>, ApiError> {
    if input.ids.is_empty() || input.ids.len() > 1000 {
        return Err(ApiError::invalid("请选择 1–1000 条问答。"));
    }
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let options = faq_options(&tx, library)?;
    let ids: HashSet<_> = input.ids.into_iter().collect();
    for id in &ids {
        let mut entry = load_entry(&tx, library, *id)?;
        if let Some(flag) = input.enabled {
            entry.enabled = flag;
        }
        if let Some(flag) = input.recommended {
            entry.recommended = flag;
        }
        if let Some(tags) = &input.tag_ids {
            entry.tag_ids = tags.clone();
        }
        let entry = validate_entry(&tx, library, entry)?;
        save(&tx, library, *id, &entry, &options)?;
    }
    tx.commit()?;
    Ok(Json(json!({"updated": ids.len()})))
}

fn question_key(text: &str) -> String {
    text.to_lowercase()
        .chars()
        .filter(|ch| ch.is_alphanumeric())
        .collect()
}

pub(super) fn matching(
    conn: &Connection,
    library: KnowledgeBaseId,
    query: &str,
    limit: usize,
    threshold: f32,
) -> Result<Vec<Value>, ApiError> {
    require_library(conn, library)?;
    let key = question_key(query);
    let fts = documents::match_query(query);
    if fts.is_empty() {
        return Ok(Vec::new());
    }
    let indexed_query = cjk_index_text(query);
    let terms: HashSet<_> = indexed_query.split_whitespace().collect();
    let mut stmt = conn.prepare("SELECT f.id, f.entry, steel_desktop_faq_fts.text FROM steel_desktop_faq_fts
        JOIN steel_desktop_faq f ON f.id = steel_desktop_faq_fts.id AND f.library_id = steel_desktop_faq_fts.library_id
        WHERE steel_desktop_faq_fts MATCH ?1 AND f.library_id = ?2 ORDER BY bm25(steel_desktop_faq_fts), f.id LIMIT 1000")?;
    let candidates = stmt.query_map(params![fts, library.to_string()], |row| {
        Ok((
            row.get::<_, String>(0)?,
            from_json::<Entry>(row, 1)?,
            row.get::<_, String>(2)?,
        ))
    })?;
    let mut best = std::collections::HashMap::new();
    for candidate in candidates {
        let (id, entry, text) = candidate?;
        if !entry.enabled
            || entry
                .negative_questions
                .iter()
                .any(|value| question_key(value) == key)
        {
            continue;
        }
        let exact = std::iter::once(&entry.question)
            .chain(&entry.similar_questions)
            .any(|value| question_key(value) == key);
        let found: HashSet<_> = text
            .split_whitespace()
            .filter(|part| terms.contains(part))
            .collect();
        let score = if exact {
            1.0
        } else {
            0.95 * found.len() as f32 / terms.len().max(1) as f32
        };
        if score <= 0.0 || score < threshold {
            continue;
        }
        let item = best.entry(id).or_insert((score, entry));
        item.0 = item.0.max(score);
    }
    let mut results: Vec<_> = best.into_iter().collect();
    results.sort_unstable_by(|a, b| b.1 .0.total_cmp(&a.1 .0).then(a.0.cmp(&b.0)));
    Ok(results.into_iter().take(limit).map(|(id, (score, entry))| {
        let content = match entry.answer_strategy {
            AnswerStrategy::All => entry.answers.join("\n\n"),
            AnswerStrategy::Random => entry.answers[(Uuid::new_v4().as_u128() % entry.answers.len() as u128) as usize].clone(),
        };
        json!({"id": id, "paper_name": entry.question, "content": content, "similarity_score": score})
    }).collect())
}

async fn search(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<SearchInput>,
) -> Result<Json<Value>, ApiError> {
    if input.query.trim().is_empty()
        || input.query.chars().count() > 2000
        || !(1..=50).contains(&input.limit)
        || !(0.0..=1.0).contains(&input.threshold)
    {
        return Err(ApiError::invalid("FAQ 检索问题、相似度或返回条数无效。"));
    }
    let start = std::time::Instant::now();
    let results = if input.vector {
        semantic::matching(&chat, library, &input.query, input.limit, input.threshold).await?
    } else {
        matching(
            &chat.lock()?.conn,
            library,
            &input.query,
            input.limit,
            input.threshold,
        )?
    };
    Ok(Json(
        json!({"matches": results, "mode": if input.vector {"vector"} else {"keyword"}, "elapsed_ms": start.elapsed().as_millis()}),
    ))
}

fn read_rows(rows: Vec<Vec<Value>>) -> Result<Vec<Entry>, ApiError> {
    let mut rows = rows.into_iter();
    let header = rows
        .next()
        .ok_or_else(|| ApiError::invalid("问答文件缺少表头。"))?;
    let headers: Vec<_> = header
        .iter()
        .map(|field| field.as_str().unwrap_or_default().trim())
        .collect();
    if !headers.contains(&"question")
        || !headers.contains(&"answers")
        || headers.iter().copied().collect::<HashSet<_>>().len() != headers.len()
        || headers.iter().any(|item| !CSV_FIELDS.contains(item))
    {
        return Err(ApiError::invalid(
            "需要 question 和 answers 列，且列名必须有效并且唯一。",
        ));
    }
    rows.enumerate()
        .filter(|(_, row)| {
            row.iter()
                .any(|field| !field.is_null() && field.as_str() != Some(""))
        })
        .map(|(nth, row)| {
            let problem = || {
                ApiError::invalid(format!(
                    "第 {} 行问答无效，请检查列数、数组与布尔字段。",
                    nth + 2
                ))
            };
            if row.len() != headers.len() {
                return Err(problem());
            }
            let mut record = Map::new();
            for (key, field) in headers.iter().zip(row) {
                let value = if matches!(*key, "enabled" | "recommended") {
                    match (
                        field.as_bool(),
                        field
                            .as_str()
                            .unwrap_or_default()
                            .trim()
                            .to_lowercase()
                            .as_str(),
                        field.as_u64(),
                    ) {
                        (Some(flag), _, _) => Value::Bool(flag),
                        (_, "true" | "1" | "是", _) | (_, _, Some(1)) => Value::Bool(true),
                        (_, "false" | "0" | "否", _) | (_, _, Some(0)) => Value::Bool(false),
                        (_, "", _) if field.is_null() || field.is_string() => continue,
                        _ => return Err(problem()),
                    }
                } else if matches!(
                    *key,
                    "answers" | "similar_questions" | "negative_questions" | "tag_ids"
                ) {
                    if field.is_array() {
                        field
                    } else if field.as_str().unwrap_or_default().trim().is_empty() {
                        json!([])
                    } else {
                        serde_json::from_str(field.as_str().ok_or_else(problem)?)
                            .map_err(|_| problem())?
                    }
                } else {
                    let text = field.as_str().ok_or_else(problem)?;
                    if *key == "answer_strategy" && text.is_empty() {
                        continue;
                    }
                    if *key == "question" && text.starts_with('\'') && formula_like(&text[1..]) {
                        json!(&text[1..])
                    } else {
                        field
                    }
                };
                record.insert((*key).into(), value);
            }
            serde_json::from_value(Value::Object(record)).map_err(|_| problem())
        })
        .collect()
}

fn checked_entries(
    conn: &Connection,
    library: KnowledgeBaseId,
    entries: Vec<Entry>,
) -> Result<Vec<Entry>, ApiError> {
    if entries.is_empty() || entries.len() > 1000 {
        return Err(ApiError::invalid("每次需导入 1–1000 条问答。"));
    }
    entries
        .into_iter()
        .map(|entry| validate_entry(conn, library, entry))
        .collect()
}

fn snapshot(conn: &Connection, library: KnowledgeBaseId) -> Result<(usize, String), ApiError> {
    let mut stmt = conn.prepare(
        "SELECT id, updated_at FROM steel_desktop_faq WHERE library_id = ?1 ORDER BY id",
    )?;
    let mut hash = Sha256::new();
    let mut count = 0;
    for row in stmt.query_map([library.to_string()], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })? {
        let (id, updated) = row?;
        hash.update(id);
        hash.update(updated);
        count += 1;
    }
    Ok((count, format!("{:x}", hash.finalize())))
}

async fn preview(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<PreviewInput>,
) -> Result<Json<Value>, ApiError> {
    let entries = match (input.entries, input.rows, input.content) {
        (Some(entries), None, None) => entries,
        (None, Some(rows), None) => read_rows(rows)?,
        (None, None, Some(csv)) => {
            let parsed =
                parse_document_bytes(csv.as_bytes(), SourceFormat::Csv, ParseLimits::default())
                    .map_err(|_| ApiError::invalid("CSV 无法读取。"))?;
            let Some(DocumentBlock::Table { rows, .. }) = parsed.blocks.into_iter().next() else {
                return Err(ApiError::invalid("CSV 中没有问答数据。"));
            };
            read_rows(
                rows.into_iter()
                    .map(|row| row.into_iter().map(Value::String).collect())
                    .collect(),
            )?
        }
        _ => return Err(ApiError::invalid("请选择一种问答导入格式。")),
    };
    let conn = &chat.lock()?.conn;
    faq_options(conn, library)?;
    let entries = checked_entries(conn, library, entries)?;
    let (existing_count, expected_snapshot) = snapshot(conn, library)?;
    Ok(Json(
        json!({"total": entries.len(), "entries": entries, "existing_count": existing_count, "expected_snapshot": expected_snapshot}),
    ))
}

async fn run_job(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<JobInput>,
) -> Result<Json<Value>, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let options = faq_options(&tx, library)?;
    let job = match input {
        JobInput::Index => {
            let total = reindex(&tx, library, &options)?;
            finish_job(
                &tx,
                start_job(&tx, library, "faq_index", total)?,
                total,
                None,
            )?
        }
        JobInput::Import {
            mode,
            entries,
            expected_snapshot,
        } => {
            let entries = checked_entries(&tx, library, entries)?;
            if matches!(mode, ImportMode::Replace) {
                if expected_snapshot.as_deref() != Some(&snapshot(&tx, library)?.1) {
                    return Err(ApiError::conflict("问答库已变化，请重新预览后替换。"));
                }
                tx.execute(
                    "DELETE FROM steel_desktop_faq WHERE library_id = ?1",
                    [library.to_string()],
                )?;
                tx.execute(
                    "DELETE FROM steel_desktop_faq_fts WHERE library_id = ?1",
                    [library.to_string()],
                )?;
            }
            let total = entries.len();
            let job = start_job(&tx, library, "faq_import", total)?;
            let mut success = Vec::new();
            for (index, entry) in entries.iter().enumerate() {
                let id = Uuid::new_v4();
                save(&tx, library, id, entry, &options)?;
                success.push(
                    json!({"index": index + 1, "seq_id": id, "standard_question": entry.question}),
                );
            }
            let result = json!({"task_id": job.id, "status": "completed", "display_status": "open", "total_entries": total, "success_count": total,
                "failed_count": 0, "processed": total, "progress": 100, "skipped_count": 0, "import_mode": mode, "success_entries": success, "imported_at": job.created_at});
            tx.execute("INSERT INTO steel_desktop_faq_imports(library_id, result) VALUES (?1, ?2) ON CONFLICT(library_id) DO UPDATE SET result = excluded.result",
                params![library.to_string(), result.to_string()])?;
            finish_job(&tx, job, total, None)?
        }
    };
    tx.commit()?;
    Ok(Json(json!({"job": job})))
}

async fn last_result(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let result = conn
        .query_row(
            "SELECT result FROM steel_desktop_faq_imports WHERE library_id = ?1",
            [library.to_string()],
            |row| from_json::<Value>(row, 0),
        )
        .optional()?;
    Ok(Json(json!({"result": result})))
}

async fn display_result(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<DisplayInput>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let status = match input.display_status {
        DisplayStatus::Open => "open",
        DisplayStatus::Close => "close",
    };
    conn.execute("UPDATE steel_desktop_faq_imports SET result = json_set(result, '$.display_status', ?2) WHERE library_id = ?1", params![library.to_string(), status])?;
    Ok(StatusCode::NO_CONTENT)
}

pub(super) fn public_entries(
    conn: &Connection,
    library: KnowledgeBaseId,
    limit: usize,
) -> Result<Vec<Value>, ApiError> {
    Ok(all(conn, library)?.into_iter().filter(|faq| faq.entry.enabled).take(limit)
        .map(|faq| json!({"id": faq.id, "question": faq.entry.question, "answers": faq.entry.answers})).collect())
}

fn formula_like(value: &str) -> bool {
    value.trim_start().starts_with(['=', '+', '-', '@'])
}

fn file(contents: String, mime: &'static str, name: &'static str) -> Response {
    (
        [
            (header::CONTENT_TYPE, mime),
            (header::CONTENT_DISPOSITION, name),
        ],
        contents,
    )
        .into_response()
}

async fn export_csv(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Response, ApiError> {
    let entries = all(&chat.lock()?.conn, library)?;
    let mut csv = format!("\u{feff}{}\r\n", CSV_FIELDS.join(","));
    for faq in entries {
        let record = serde_json::to_value(faq.entry).map_err(ApiError::storage)?;
        let fields: Vec<_> = CSV_FIELDS
            .iter()
            .map(|name| {
                let value = &record[name];
                let mut text = value
                    .as_str()
                    .map(str::to_owned)
                    .unwrap_or_else(|| value.to_string());
                if formula_like(&text) {
                    text.insert(0, '\'');
                }
                format!("\"{}\"", text.replace('"', "\"\""))
            })
            .collect();
        csv.push_str(&fields.join(","));
        csv.push_str("\r\n");
    }
    Ok(file(
        csv,
        "text/csv; charset=utf-8",
        "attachment; filename=faq.csv",
    ))
}

async fn export_json(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Response, ApiError> {
    let entries: Vec<_> = all(&chat.lock()?.conn, library)?
        .into_iter()
        .map(|faq| faq.entry)
        .collect();
    Ok(file(
        serde_json::to_string_pretty(&entries).map_err(ApiError::storage)?,
        "application/json",
        "attachment; filename=faq.json",
    ))
}
