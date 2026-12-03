use super::{SteelModelListPage, SteelModelSummary};
use rusqlite::{params, Connection};

fn row_to_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<SteelModelSummary> {
    Ok(SteelModelSummary {
        id: row.get(0)?,
        lineage_id: row.get(1)?,
        kind: row.get(2)?,
        version: row.get(3)?,
        source_task_id: row.get(4)?,
        model_sha256: row.get(5)?,
        model_type: row.get(6)?,
        metrics_json: row.get(7)?,
        has_artifact_json: row.get::<_, i64>(8)? != 0,
        has_model_base64: row.get::<_, i64>(9)? != 0,
        is_active: row.get::<_, i64>(10)? != 0,
        created_at: row.get(11)?,
    })
}

const SELECT_MODEL_SUMMARY: &str = "SELECT id, lineage_id, kind, version, source_task_id,
         model_sha256,
         json_extract(manifest_json, '$.model_type'),
         json_extract(manifest_json, '$.metrics'),
         CASE WHEN artifact_json IS NOT NULL THEN 1 ELSE 0 END,
         CASE WHEN model_base64 IS NOT NULL THEN 1 ELSE 0 END,
         is_active, created_at";

pub fn list_all_page(
    connection: &Connection,
    workspace_id: &str,
    limit: usize,
    offset: usize,
) -> Result<SteelModelListPage, String> {
    let limit = limit.clamp(1, 200);
    let offset = offset.max(0);
    let total = connection
        .query_row(
            "SELECT COUNT(*) FROM steel_models WHERE workspace_id = ?1",
            params![workspace_id],
            |row| row.get::<_, i64>(0),
        )
        .map_err(|error| error.to_string())?;
    let mut statement = connection
        .prepare(&format!(
            "{SELECT_MODEL_SUMMARY}
             FROM steel_models
             WHERE workspace_id = ?1
             ORDER BY lineage_id, version DESC, id DESC
             LIMIT ?2 OFFSET ?3"
        ))
        .map_err(|error| error.to_string())?;
    let limit_i64 = i64::try_from(limit).unwrap_or(200);
    let offset_i64 = i64::try_from(offset).unwrap_or(0);
    let rows = statement
        .query_map(params![workspace_id, limit_i64, offset_i64], row_to_summary)
        .map_err(|error| error.to_string())?;
    let items = rows
        .collect::<Result<Vec<_>, _>>()
        .map_err(|error| error.to_string())?;
    let item_count = items.len();
    Ok(SteelModelListPage {
        items,
        total,
        has_more: offset + item_count < total as usize,
    })
}
