use super::*;

#[derive(Deserialize, Default)]
#[serde(default)]
struct RevisionQuery {
    offset: usize,
    limit: Option<usize>,
}

#[derive(Deserialize)]
struct Compare {
    previous: u64,
    revision: u64,
}

#[derive(Deserialize)]
struct Revert {
    revision: u64,
    expected_revision: u64,
}

#[derive(Deserialize)]
struct Keep {
    keep: usize,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(&format!("{PATH}/{{page}}/revisions"), get(list))
        .route(
            &format!("{PATH}/{{page}}/revisions/{{revision}}"),
            get(read),
        )
        .route(&format!("{PATH}/{{page}}/revisions/cleanup"), post(cleanup))
        .route(&format!("{PATH}/{{page}}/diff"), get(diff))
        .route(&format!("{PATH}/{{page}}/revert"), post(revert))
}

pub(super) fn entry(conn: &Connection, id: Uuid, revision: u64) -> Result<Page, ApiError> {
    conn.query_row(
        "SELECT body FROM steel_desktop_wiki_revisions WHERE page_id = ?1 AND revision = ?2",
        params![id.to_string(), revision],
        |row| from_json(row, 0),
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("找不到此 Wiki 修订版本。"))
}

async fn list(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Query(input): Query<RevisionQuery>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    page(conn, library, id)?;
    let mut stmt = conn.prepare("SELECT revision, json_extract(body, '$.title'), json_extract(body, '$.edit_source'), json_extract(body, '$.updated_at'),
        lead(revision) OVER (ORDER BY revision DESC) FROM steel_desktop_wiki_revisions WHERE page_id = ?1 ORDER BY revision DESC")?;
    let entries = stmt.query_map([id.to_string()], |row| Ok(json!({"revision": row.get::<_, u64>(0)?, "title": row.get::<_, String>(1)?,
        "edit_source": row.get::<_, String>(2)?, "created_at": row.get::<_, String>(3)?, "previous_revision": row.get::<_, Option<u64>>(4)?})))?
        .collect::<Result<Vec<_>, _>>()?;
    let (revisions, total, next) = paginate(
        entries,
        input.offset,
        input.limit.unwrap_or(50).clamp(1, 100),
    );
    Ok(Json(
        json!({"revisions": revisions, "total": total, "next_offset": next}),
    ))
}

async fn read(
    State(chat): State<Arc<ChatState>>,
    Path((library, id, revision)): Path<(KnowledgeBaseId, Uuid, u64)>,
) -> Result<Json<Page>, ApiError> {
    let conn = &chat.lock()?.conn;
    page(conn, library, id)?;
    Ok(Json(entry(conn, id, revision)?))
}

async fn diff(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Query(input): Query<Compare>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    page(conn, library, id)?;
    let old = (input.previous > 0)
        .then(|| entry(conn, id, input.previous))
        .transpose()?;
    let new = entry(conn, id, input.revision)?;
    let before = old.as_ref().map_or_else(|| json!({"title": "", "slug": "", "folder": "", "summary": "", "content": ""}),
        |page| json!({"title": page.title, "slug": page.slug, "folder": page.folder, "summary": page.summary, "content": page.content}));
    let after = json!({"title": new.title, "slug": new.slug, "folder": new.folder, "summary": new.summary, "content": new.content});
    let a: Vec<_> = old
        .as_ref()
        .map_or("", |page| &page.content)
        .lines()
        .collect();
    let b: Vec<_> = new.content.lines().collect();
    let prefix = a.iter().zip(&b).take_while(|(l, r)| l == r).count();
    let suffix = a[prefix..]
        .iter()
        .rev()
        .zip(b[prefix..].iter().rev())
        .take_while(|(l, r)| l == r)
        .count();
    let (a_end, b_end) = (a.len() - suffix, b.len() - suffix);
    let kind = match (prefix == a_end, prefix == b_end) {
        (true, true) => "equal",
        (true, false) => "insert",
        (false, true) => "delete",
        _ => "replace",
    };
    Ok(Json(
        json!({"previous": input.previous, "revision": input.revision, "before": before, "after": after, "changes": [
            {"kind": kind, "before_start": prefix, "before_end": a_end, "after_start": prefix, "after_end": b_end}
        ]}),
    ))
}

async fn revert(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Query(input): Query<Revert>,
) -> Result<StatusCode, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let current = page(&tx, library, id)?;
    verify_revision(&current, input.expected_revision)?;
    let mut restored = entry(&tx, id, input.revision)?;
    restored.revision = current.revision + 1;
    restored.edit_source = "rollback".into();
    restored.updated_at = Utc::now().to_rfc3339();
    store(&tx, library, &restored)?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn cleanup(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Query(input): Query<Keep>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    page(conn, library, id)?;
    if !(1..=1000).contains(&input.keep) {
        return Err(ApiError::invalid("必须保留 1–1000 个历史版本。"));
    }
    conn.execute("DELETE FROM steel_desktop_wiki_revisions WHERE page_id = ?1 AND revision NOT IN (
        SELECT revision FROM steel_desktop_wiki_revisions WHERE page_id = ?1 ORDER BY revision DESC LIMIT ?2)", params![id.to_string(), input.keep])?;
    Ok(StatusCode::NO_CONTENT)
}
