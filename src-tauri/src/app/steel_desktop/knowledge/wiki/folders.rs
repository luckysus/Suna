use super::*;

#[derive(Deserialize, Default)]
#[serde(default)]
struct FolderQuery {
    parent_id: String,
    page_types: String,
}

#[derive(Deserialize)]
struct FolderCreate {
    #[serde(default)]
    parent_id: String,
    name: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FolderUpdate {
    parent_id: String,
    name: Option<String>,
    move_parent: bool,
}

#[derive(Deserialize)]
struct MovePage {
    slug: String,
    expected_revision: u64,
    #[serde(default)]
    folder_id: String,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(&format!("{PATH}/folders"), get(list).post(create))
        .route(
            &format!("{PATH}/folders/{{folder}}"),
            put(update).delete(remove),
        )
        .route(&format!("{PATH}/move-page"), put(move_page))
}

pub(super) fn ensure(
    conn: &Connection,
    library: KnowledgeBaseId,
    path: &str,
) -> Result<(), ApiError> {
    let mut current = String::new();
    for part in path.split('/').filter(|part| !part.is_empty()) {
        if !current.is_empty() {
            current.push('/');
        }
        current.push_str(part);
        conn.execute("INSERT OR IGNORE INTO steel_desktop_wiki_folders(id, library_id, path) VALUES (?1, ?2, ?3)",
            params![Uuid::new_v4().to_string(), library.to_string(), current])?;
    }
    Ok(())
}

pub(in crate::app::steel_desktop::knowledge) fn all(
    conn: &Connection,
    library: KnowledgeBaseId,
) -> Result<Vec<(String, String)>, ApiError> {
    let mut stmt = conn.prepare(
        "SELECT id, path FROM steel_desktop_wiki_folders WHERE library_id = ?1 ORDER BY path",
    )?;
    let rows = stmt
        .query_map([library.to_string()], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

fn path_of(conn: &Connection, library: KnowledgeBaseId, id: &str) -> Result<String, ApiError> {
    if id.is_empty() {
        return Ok(String::new());
    }
    conn.query_row(
        "SELECT path FROM steel_desktop_wiki_folders WHERE library_id = ?1 AND id = ?2",
        params![library.to_string(), id],
        |row| row.get(0),
    )
    .optional()?
    .ok_or_else(|| ApiError::missing("找不到此 Wiki 目录。"))
}

fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |(parent, _)| parent)
}

fn basename(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or_default()
}

fn within(path: &str, root: &str) -> bool {
    path == root
        || path
            .strip_prefix(root)
            .is_some_and(|tail| tail.starts_with('/'))
}

fn join(parent: &str, name: &str) -> Result<String, ApiError> {
    let name = name.trim();
    if name.is_empty() || name.contains('/') {
        return Err(ApiError::invalid("请输入有效的 Wiki 目录名称。"));
    }
    let path = if parent.is_empty() {
        name.into()
    } else {
        format!("{parent}/{name}")
    };
    validate_folder(&path)?;
    Ok(path)
}

async fn list(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Query(input): Query<FolderQuery>,
) -> Result<Json<Value>, ApiError> {
    let conn = &chat.lock()?.conn;
    let entries = filtered(
        conn,
        library,
        &PageQuery {
            types: input.page_types,
            ..PageQuery::default()
        },
    )?;
    let parent_path = path_of(conn, library, &input.parent_id)?;
    let folders = all(conn, library)?;
    let visible: Vec<_> = folders.iter().filter(|(_, path)| parent(path) == parent_path).map(|(id, path)| {
        json!({"id": id, "parent_id": input.parent_id, "name": basename(path), "path": path, "has_children": folders.iter().any(|(_, child)| parent(child) == path),
            "page_count": entries.iter().filter(|page| within(&page.folder, path)).count()})
    }).collect();
    Ok(Json(
        json!({"folders": visible, "total": entries.len(), "unclassified": entries.iter().filter(|page| page.folder.is_empty()).count()}),
    ))
}

async fn create(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<FolderCreate>,
) -> Result<StatusCode, ApiError> {
    let conn = &chat.lock()?.conn;
    require_library(conn, library)?;
    let path = join(&path_of(conn, library, &input.parent_id)?, &input.name)?;
    let changed = conn.execute("INSERT OR IGNORE INTO steel_desktop_wiki_folders(id, library_id, path) VALUES (?1, ?2, ?3)",
        params![Uuid::new_v4().to_string(), library.to_string(), path])?;
    if changed == 0 {
        return Err(ApiError::conflict("已有同名 Wiki 目录。"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn update(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
    Json(input): Json<FolderUpdate>,
) -> Result<StatusCode, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    require_library(&tx, library)?;
    let old = path_of(&tx, library, &id.to_string())?;
    let destination = if input.move_parent {
        path_of(&tx, library, &input.parent_id)?
    } else {
        parent(&old).to_owned()
    };
    if within(&destination, &old) {
        return Err(ApiError::conflict("不能将目录移动到自身或子目录。"));
    }
    let new = join(
        &destination,
        input.name.as_deref().unwrap_or_else(|| basename(&old)),
    )?;
    if new == old {
        return Ok(StatusCode::NO_CONTENT);
    }
    let existing = all(&tx, library)?;
    for (folder_id, path) in existing.iter().filter(|(_, path)| within(path, &old)) {
        let next = format!("{new}{}", &path[old.len()..]);
        validate_folder(&next)?;
        if existing.iter().any(|(_, path)| *path == next) {
            return Err(ApiError::conflict("目标已存在同名 Wiki 目录。"));
        }
        tx.execute(
            "UPDATE steel_desktop_wiki_folders SET path = ?2 WHERE id = ?1",
            params![folder_id, next],
        )?;
    }
    move_pages(&tx, library, &old, Some(&new))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

fn move_pages(
    conn: &Connection,
    library: KnowledgeBaseId,
    from: &str,
    to: Option<&str>,
) -> Result<(), ApiError> {
    for mut page in pages(conn, library, false)?
        .into_iter()
        .filter(|page| within(&page.folder, from))
    {
        page.folder = to.map_or_else(String::new, |to| {
            format!("{to}{}", &page.folder[from.len()..])
        });
        page.revision += 1;
        page.updated_at = Utc::now().to_rfc3339();
        store(conn, library, &page)?;
    }
    Ok(())
}

async fn remove(
    State(chat): State<Arc<ChatState>>,
    Path((library, id)): Path<(KnowledgeBaseId, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    require_library(&tx, library)?;
    let old = path_of(&tx, library, &id.to_string())?;
    move_pages(&tx, library, &old, None)?;
    for (id, _) in all(&tx, library)?
        .into_iter()
        .filter(|(_, path)| within(path, &old))
    {
        tx.execute("DELETE FROM steel_desktop_wiki_folders WHERE id = ?1", [id])?;
    }
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn move_page(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
    Json(input): Json<MovePage>,
) -> Result<Json<Value>, ApiError> {
    let mut db = chat.lock()?;
    let tx = db.conn.transaction()?;
    let mut page = find_slug(&tx, library, &input.slug)?
        .ok_or_else(|| ApiError::missing("找不到此 Wiki 页面。"))?;
    verify_revision(&page, input.expected_revision)?;
    page.folder = path_of(&tx, library, &input.folder_id)?;
    page.revision += 1;
    page.updated_at = Utc::now().to_rfc3339();
    store(&tx, library, &page)?;
    tx.commit()?;
    Ok(Json(json!({"id": page.id, "revision": page.revision})))
}
