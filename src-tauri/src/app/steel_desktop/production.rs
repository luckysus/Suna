use super::{
    api::ApiError,
    chat::{ChatState, WORKSPACE},
};
use crate::storage::{
    repositories::settings,
    secrets::{KeyringSecretStore, SecretRef, SecretStore, SecretValue},
};
use axum::{
    extract::{Query, State},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{
    postgres::{PgConnectOptions, PgSslMode},
    Connection, FromRow, PgConnection, Postgres, QueryBuilder,
};
use std::{net::IpAddr, str::FromStr, sync::Arc, time::Duration};
use uuid::Uuid;

const SETTING: &str = "steel_desktop.production_connection";
const PAGE_SIZE: i64 = 50;
const MAX_CONDITIONS: usize = 12;

#[derive(Deserialize)]
struct SaveConnection {
    url: String,
    production_schema: String,
    compute_schema: String,
}

#[derive(Serialize, Deserialize)]
struct DataSource {
    key: Uuid,
    production_schema: String,
    compute_schema: String,
}

#[derive(Clone, Copy, Default, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Material {
    #[default]
    NbMicroalloy,
    WearResistant,
}

impl Material {
    fn relation(self, source: &DataSource) -> (&str, &'static str, &'static str) {
        match self {
            Self::NbMicroalloy => (&source.production_schema, "production_data", "id"),
            Self::WearResistant => (
                &source.compute_schema,
                "wear_resistant_training_samples",
                "sample_id",
            ),
        }
    }
}

#[derive(Deserialize)]
struct MaterialQuery {
    #[serde(default)]
    material: Material,
}

#[derive(Deserialize)]
struct Search {
    #[serde(default)]
    material: Material,
    #[serde(default)]
    steel_grade: String,
    #[serde(default)]
    steel_mark: String,
    #[serde(default)]
    filters: Vec<Filter>,
    #[serde(default)]
    page: u32,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
enum Filter {
    Exact {
        column: String,
        value: String,
    },
    Range {
        column: String,
        min: Option<f64>,
        max: Option<f64>,
    },
}

#[derive(FromRow)]
struct Column {
    name: String,
    data_type: String,
}

impl Column {
    fn eligible(&self) -> bool {
        !matches!(
            self.name.as_str(),
            "id" | "sample_id"
                | "created_at"
                | "source_file"
                | "source_sheet"
                | "source_row"
                | "import_batch_id"
                | "row_fingerprint"
                | "raw_values"
                | "quality_flags"
                | "is_training_eligible"
                | "owner_user_id"
                | "visibility"
        )
    }

    fn text(&self) -> bool {
        matches!(
            self.data_type.as_str(),
            "text" | "character" | "character varying"
        )
    }

    fn numeric(&self) -> bool {
        self.text()
            || matches!(
                self.data_type.as_str(),
                "smallint" | "integer" | "bigint" | "numeric" | "real" | "double precision"
            )
    }
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(
            "/api/desktop/production/settings",
            get(get_settings).put(save_settings),
        )
        .route("/api/desktop/production/columns", get(get_columns))
        .route("/api/desktop/production/query", post(query))
}

fn saved(chat: &ChatState) -> Result<Option<DataSource>, ApiError> {
    settings::get(&chat.lock()?.conn, WORKSPACE, SETTING)
        .map_err(ApiError::storage)?
        .map(|value| serde_json::from_str(&value).map_err(ApiError::storage))
        .transpose()
}

fn credential(key: Uuid) -> Result<SecretRef, ApiError> {
    SecretRef::new(key, "steel-desktop-production").map_err(ApiError::storage)
}

fn view(source: Option<&DataSource>) -> Value {
    json!({
        "configured": source.is_some(),
        "production_schema": source.map_or("public", |source| &source.production_schema),
        "compute_schema": source.map_or("compute", |source| &source.compute_schema),
    })
}

async fn get_settings(State(chat): State<Arc<ChatState>>) -> Result<Json<Value>, ApiError> {
    Ok(Json(view(saved(&chat)?.as_ref())))
}

fn schema(value: &str) -> Result<String, ApiError> {
    let value = value.trim();
    let mut bytes = value.bytes();
    if value.len() > 63
        || !bytes
            .next()
            .is_some_and(|ch| ch.is_ascii_alphabetic() || ch == b'_')
        || !bytes.all(|ch| ch.is_ascii_alphanumeric() || ch == b'_')
    {
        return Err(ApiError::invalid(
            "Schema 名称只能使用英文字母、数字和下划线。",
        ));
    }
    Ok(value.to_owned())
}

fn options(url: &str) -> Result<PgConnectOptions, ApiError> {
    let invalid = || ApiError::invalid("请输入有效的 PostgreSQL 连接地址。");
    if url.len() > 2048 {
        return Err(invalid());
    }
    let parsed = reqwest::Url::parse(url).map_err(|_| invalid())?;
    if !matches!(parsed.scheme(), "postgres" | "postgresql")
        || parsed.username().is_empty()
        || parsed.host_str().is_none()
        || parsed.path().len() <= 1
        || parsed.fragment().is_some()
        || parsed
            .query_pairs()
            .any(|(key, _)| !matches!(key.as_ref(), "sslmode" | "sslrootcert"))
    {
        return Err(invalid());
    }
    let options = PgConnectOptions::from_str(url).map_err(|_| invalid())?;
    let host = options.get_host();
    if host.eq_ignore_ascii_case("localhost")
        || host.parse::<IpAddr>().is_ok_and(|addr| addr.is_loopback())
    {
        Ok(options)
    } else {
        Ok(options.ssl_mode(PgSslMode::VerifyFull))
    }
}

async fn connect(options: &PgConnectOptions) -> Result<PgConnection, ApiError> {
    tokio::time::timeout(Duration::from_secs(6), PgConnection::connect_with(options))
        .await
        .map_err(|_| ApiError::invalid("连接生产数据库超时，请检查数据库地址和网络。"))?
        .map_err(|_| ApiError::invalid("无法连接生产数据库，请检查地址、账号和 TLS 证书。"))
}

async fn save_settings(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<SaveConnection>,
) -> Result<Json<Value>, ApiError> {
    let source = DataSource {
        key: Uuid::new_v4(),
        production_schema: schema(&input.production_schema)?,
        compute_schema: schema(&input.compute_schema)?,
    };
    let url = input.url.trim();
    connect(&options(url)?)
        .await?
        .close()
        .await
        .map_err(db_error)?;
    let mut db = chat.lock()?;
    let previous: Option<DataSource> = settings::get(&db.conn, WORKSPACE, SETTING)
        .map_err(ApiError::storage)?
        .map(|value| serde_json::from_str(&value).map_err(ApiError::storage))
        .transpose()?;
    let value = serde_json::to_string(&source).map_err(ApiError::storage)?;
    let key = credential(source.key)?;
    KeyringSecretStore
        .set(&key, &SecretValue::new(url).map_err(ApiError::invalid)?)
        .map_err(ApiError::storage)?;
    if let Err(error) = settings::set(&mut db.conn, WORKSPACE, SETTING, &value) {
        let _ = KeyringSecretStore.delete(&key);
        return Err(ApiError::storage(error));
    }
    if let Some(previous) = previous {
        let _ = KeyringSecretStore.delete(&credential(previous.key)?);
    }
    Ok(Json(view(Some(&source))))
}

async fn data_source(chat: &ChatState) -> Result<(DataSource, PgConnection), ApiError> {
    let source = saved(chat)?.ok_or_else(|| ApiError::invalid("请先配置生产数据源。"))?;
    let secret = KeyringSecretStore
        .get(&credential(source.key)?)
        .map_err(|_| ApiError::invalid("无法读取连接凭据，请重新保存生产数据源。"))?;
    let connection = connect(&options(secret.expose())?).await?;
    Ok((source, connection))
}

fn db_error(error: sqlx::Error) -> ApiError {
    log::warn!(
        "desktop production query: {}",
        error
            .as_database_error()
            .and_then(|error| error.code())
            .as_deref()
            .unwrap_or("connection_or_protocol_error")
    );
    ApiError::invalid("生产数据查询失败，请检查数据表、字段及查询权限。")
}

async fn read_transaction(
    connection: &mut PgConnection,
) -> Result<sqlx::Transaction<'_, Postgres>, ApiError> {
    let mut tx = connection.begin().await.map_err(db_error)?;
    sqlx::query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    sqlx::query("SET LOCAL statement_timeout = '8s'")
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    sqlx::query("SET LOCAL row_security = on")
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    Ok(tx)
}

async fn columns(
    connection: &mut PgConnection,
    schema: &str,
    table: &str,
) -> Result<Vec<Column>, ApiError> {
    let columns = sqlx::query_as(
        "SELECT column_name::text AS name, data_type::text FROM information_schema.columns
         WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position",
    )
    .bind(schema)
    .bind(table)
    .fetch_all(connection)
    .await
    .map_err(db_error)?;
    if columns.is_empty() {
        return Err(ApiError::missing(
            "找不到生产数据表，请检查 Schema 和读取权限。",
        ));
    }
    Ok(columns)
}

async fn get_columns(
    State(chat): State<Arc<ChatState>>,
    Query(input): Query<MaterialQuery>,
) -> Result<Json<Value>, ApiError> {
    let (source, mut connection) = data_source(&chat).await?;
    let (schema, table, _) = input.material.relation(&source);
    let mut tx = read_transaction(&mut connection).await?;
    let columns = columns(&mut tx, schema, table).await?;
    tx.commit().await.map_err(db_error)?;
    Ok(Json(json!({
        "columns": columns.iter().filter(|column| column.eligible())
            .map(|column| json!({"name": column.name, "numeric": column.numeric()})).collect::<Vec<_>>(),
    })))
}

fn quote(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

fn numeric(column: &Column) -> String {
    let name = quote(&column.name);
    if column.text() {
        format!("CASE WHEN length({name}) <= 64 AND {name} ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN {name}::double precision END")
    } else {
        format!("{name}::double precision")
    }
}

fn exact(
    sql: &mut QueryBuilder<'_, Postgres>,
    columns: &[Column],
    names: &[&str],
    value: &str,
) -> Result<(), ApiError> {
    let value = value.trim();
    if value.is_empty() || value.len() > 512 {
        return Err(ApiError::invalid(
            "精确筛选值必须填写，且不能超过 512 字节。",
        ));
    }
    let mut included = names
        .iter()
        .filter(|name| {
            columns
                .iter()
                .any(|column| column.eligible() && column.name == **name)
        })
        .peekable();
    if included.peek().is_none() {
        return Err(ApiError::invalid("当前生产表不支持此筛选字段。"));
    }
    sql.push(" AND (");
    {
        let mut ors = sql.separated(" OR ");
        for name in included {
            ors.push(format!("{}::text = ", quote(name)))
                .push_bind_unseparated(value.to_owned());
        }
    }
    sql.push(")");
    Ok(())
}

fn query_statement<'a>(
    schema: &str,
    table: &str,
    id: &str,
    columns: &[Column],
    input: &Search,
) -> Result<QueryBuilder<'a, Postgres>, ApiError> {
    let returned: Vec<_> = columns.iter().filter(|column| column.eligible()).collect();
    if returned.is_empty() || !columns.iter().any(|column| column.name == id) {
        return Err(ApiError::invalid("生产表缺少可用字段或记录主键。"));
    }
    if input.filters.len() > MAX_CONDITIONS || input.page > 10_000 {
        return Err(ApiError::invalid("筛选条件或页码超出范围。"));
    }
    let selected = returned
        .iter()
        .map(|column| quote(&column.name))
        .collect::<Vec<_>>()
        .join(", ");
    let mut sql = QueryBuilder::new(format!(
        "SELECT row_to_json(result)::text FROM (SELECT {selected} FROM {}.{} WHERE TRUE",
        quote(schema),
        quote(table),
    ));
    if columns.iter().any(|column| column.name == "visibility") {
        sql.push(" AND COALESCE(\"visibility\", 'public') = 'public'");
    } else if columns.iter().any(|column| column.name == "owner_user_id") {
        sql.push(" AND \"owner_user_id\" IS NULL");
    }
    if !input.steel_mark.trim().is_empty() {
        exact(&mut sql, columns, &["出钢记号"], &input.steel_mark)?;
    }
    if !input.steel_grade.trim().is_empty() {
        exact(
            &mut sql,
            columns,
            &["钢级代码", "板坯钢种"],
            &input.steel_grade,
        )?;
    }
    for filter in &input.filters {
        match filter {
            Filter::Exact { column, value } => exact(&mut sql, columns, &[column], value)?,
            Filter::Range { column, min, max } => {
                let column = returned
                    .iter()
                    .find(|field| field.name == *column && field.numeric())
                    .ok_or_else(|| ApiError::invalid("当前生产表不支持此数值范围。"))?;
                if min.is_none() && max.is_none()
                    || min.iter().chain(max).any(|bound| !bound.is_finite())
                    || min.zip(*max).is_some_and(|(lower, upper)| lower > upper)
                {
                    return Err(ApiError::invalid("请输入有效的范围上下限。"));
                }
                let expression = numeric(column);
                if let Some(lower) = min {
                    sql.push(format!(" AND ({expression}) >= "))
                        .push_bind(*lower);
                }
                if let Some(upper) = max {
                    sql.push(format!(" AND ({expression}) <= "))
                        .push_bind(*upper);
                }
            }
        }
    }
    let mut dates = columns.iter().filter(|column| {
        (column.data_type == "date" || column.data_type.starts_with("timestamp"))
            && !matches!(
                column.name.as_str(),
                "created_at" | "updated_at" | "imported_at"
            )
    });
    let date = dates.next().filter(|_| dates.next().is_none());
    sql.push(" ORDER BY ");
    if let Some(date) = date {
        sql.push(format!("{} DESC NULLS LAST, ", quote(&date.name)));
    } else if let Some(count) = returned
        .iter()
        .find(|column| column.name == "出钢记号数量" && column.numeric())
    {
        sql.push(format!("({}) DESC NULLS LAST, ", numeric(count)));
    }
    sql.push(quote(id))
        .push(" LIMIT ")
        .push_bind(PAGE_SIZE + 1)
        .push(" OFFSET ")
        .push_bind(i64::from(input.page) * PAGE_SIZE)
        .push(") AS result");
    Ok(sql)
}

async fn query(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<Search>,
) -> Result<Json<Value>, ApiError> {
    let (source, mut connection) = data_source(&chat).await?;
    let (schema, table, id) = input.material.relation(&source);
    let mut tx = read_transaction(&mut connection).await?;
    let columns = columns(&mut tx, schema, table).await?;
    let rows: Vec<String> = query_statement(schema, table, id, &columns, &input)?
        .build_query_scalar()
        .fetch_all(&mut *tx)
        .await
        .map_err(db_error)?;
    tx.commit().await.map_err(db_error)?;
    let records = rows
        .iter()
        .take(PAGE_SIZE as usize)
        .map(|row| serde_json::from_str::<Value>(row))
        .collect::<Result<Vec<_>, _>>()
        .map_err(ApiError::storage)?;
    Ok(Json(json!({
        "production_columns": columns.iter().filter(|column| column.eligible()).map(|column| &column.name).collect::<Vec<_>>(),
        "production_records": records,
        "has_more": rows.len() > PAGE_SIZE as usize,
    })))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn production_filters_bind_values_and_apply_public_scope() {
        let columns: Vec<_> = ["id", "板坯钢种", "钢级代码", "Nb\"", "visibility"]
            .into_iter()
            .map(|name| Column {
                name: name.to_owned(),
                data_type: "text".to_owned(),
            })
            .collect();
        let input = Search {
            material: Material::NbMicroalloy,
            steel_grade: "Q355B'".to_owned(),
            steel_mark: String::new(),
            filters: vec![Filter::Range {
                column: "Nb\"".to_owned(),
                min: Some(0.03),
                max: None,
            }],
            page: 0,
        };
        let statement =
            query_statement("public", "production_data", "id", &columns, &input).unwrap();
        let sql = statement.sql();
        assert!(sql.contains("COALESCE(\"visibility\", 'public') = 'public'"));
        assert!(sql.contains("\"钢级代码\"::text = $1 OR \"板坯钢种\"::text = $2"));
        assert!(sql.contains("\"Nb\"\"\""));
        assert!(!sql.contains("Q355B"));
        assert!(sql.contains("LIMIT $4 OFFSET $5"));
    }
}
