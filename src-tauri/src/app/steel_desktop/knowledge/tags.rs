use super::*;
use axum::extract::Query;
use std::collections::HashSet;
use uuid::Uuid;

#[derive(Serialize, Deserialize)]
pub(in crate::app::steel_desktop) struct Tag {
    pub(in crate::app::steel_desktop) id: u64,
    name: String,
    color: String,
    sort_order: i32,
    count: usize,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct TagInput {
    name: Option<String>,
    color: Option<String>,
    sort_order: Option<i32>,
}

#[derive(Deserialize)]
struct RemoveQuery {
    #[serde(default)]
    force: bool,
}

#[derive(Serialize)]
struct RemovedTag {
    deleted_references: usize,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(
            "/api/desktop/knowledge/libraries/{library}/tags",
            get(list).post(create),
        )
        .route(
            "/api/desktop/knowledge/libraries/{library}/tags/{tag}",
            axum::routing::put(update).delete(remove),
        )
        .layer(DefaultBodyLimit::max(4096))
}

fn row(row: &Row<'_>) -> rusqlite::Result<Tag> {
    Ok(Tag {
        id: row.get(0)?,
        name: row.get(1)?,
        color: row.get(2)?,
        sort_order: row.get(3)?,
        count: row.get(4)?,
    })
}

const SELECT: &str = "SELECT t.id, t.name, t.color, t.sort_order, count(d.id)
    FROM steel_desktop_tags t LEFT JOIN steel_desktop_document_tags dt ON dt.tag_id = t.id
    LEFT JOIN steel_desktop_documents d ON dt.document_id = d.id AND d.deleted_at IS NULL
    WHERE t.library_id = ?1";

fn get_tag(conn: &Connection, library: KnowledgeBaseId, id: u64) -> Result<Tag, ApiError> {
    conn.query_row(
        &format!("{SELECT} AND t.id = ?2 GROUP BY t.id"),
        params![library.to_string(), id],
        row,
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("此知识库中找不到该标签。"))
}

fn name_and_color<'a, 'b>(name: &'a str, color: &'b str) -> Result<(&'a str, &'b str), ApiError> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 80 || name.chars().any(char::is_control) {
        return Err(ApiError::invalid("请输入有效的标签名称。"));
    }
    if color.len() != 7
        || !color.starts_with('#')
        || !color[1..].bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err(ApiError::invalid("标签颜色须使用六位十六进制颜色。"));
    }
    Ok((name, color))
}

async fn list(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Json<Vec<Tag>>, ApiError> {
    let db = chat.lock()?;
    require_library(&db.conn, library)?;
    let mut statement = db.conn.prepare(&format!(
        "{SELECT} GROUP BY t.id ORDER BY t.sort_order, t.id"
    ))?;
    let tags = statement
        .query_map([library.to_string()], row)?
        .collect::<Result<_, _>>()?;
    Ok(Json(tags))
}

async fn create(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<TagInput>,
) -> Result<(StatusCode, Json<Tag>), ApiError> {
    let (name, color) = name_and_color(
        input.name.as_deref().unwrap_or_default(),
        input.color.as_deref().unwrap_or("#64748b"),
    )?;
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let id: Option<u64> = conn.query_row("INSERT INTO steel_desktop_tags(library_id, name, color, sort_order) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT(library_id, name) DO NOTHING RETURNING id", params![library.to_string(), name, color, input.sort_order.unwrap_or(0)], |row| row.get(0)).optional()?;
    let id = id.ok_or_else(|| ApiError::conflict("此知识库已有同名标签。"))?;
    Ok((StatusCode::CREATED, Json(get_tag(conn, library, id)?)))
}

async fn update(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, u64)>,
    Json(input): Json<TagInput>,
) -> Result<Json<Tag>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let current = get_tag(conn, library, id)?;
    let (name, color) = name_and_color(
        input.name.as_deref().unwrap_or(&current.name),
        input.color.as_deref().unwrap_or(&current.color),
    )?;
    let changed = conn.execute("UPDATE OR IGNORE steel_desktop_tags SET name = ?2, color = ?3, sort_order = ?4 WHERE id = ?1",
        params![id, name, color, input.sort_order.unwrap_or(current.sort_order)])?;
    if changed == 0 {
        return Err(ApiError::conflict("此知识库已有同名标签。"));
    }
    Ok(Json(get_tag(conn, library, id)?))
}

async fn remove(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, u64)>,
    Query(query): Query<RemoveQuery>,
) -> Result<Json<RemovedTag>, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let tag = get_tag(conn, library, id)?;
    if tag.count > 0 && !query.force {
        return Err(ApiError::conflict("此标签仍被文档使用。"));
    }
    conn.execute("DELETE FROM steel_desktop_tags WHERE id = ?1", [id])?;
    Ok(Json(RemovedTag {
        deleted_references: tag.count,
    }))
}

pub(in crate::app::steel_desktop) fn replace_document_tags(
    conn: &Connection,
    library: KnowledgeBaseId,
    id: Uuid,
    tags: &[u64],
) -> Result<(), ApiError> {
    let tags: HashSet<_> = tags.iter().copied().collect();
    if tags.len() > 50 || tags.iter().any(|tag| *tag > i64::MAX as u64) {
        return Err(ApiError::invalid("标签标识无效或超过 50 个。"));
    }
    conn.execute(
        "DELETE FROM steel_desktop_document_tags WHERE document_id = ?1",
        [id.to_string()],
    )?;
    for tag in tags {
        let changed = conn.execute(
            "INSERT INTO steel_desktop_document_tags(document_id, tag_id)
             SELECT ?1, id FROM steel_desktop_tags WHERE id = ?2 AND library_id = ?3",
            params![id.to_string(), tag, library.to_string()],
        )?;
        if changed == 0 {
            return Err(ApiError::missing("此知识库中找不到所选标签。"));
        }
    }
    Ok(())
}
