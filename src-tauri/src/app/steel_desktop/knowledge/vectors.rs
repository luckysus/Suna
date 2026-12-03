use super::*;
use crate::app::steel_desktop::model::{Model, ModelView, SaveModel};
use crate::providers::http::{build_no_redirect_client, HttpClientConfig};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::time::Duration;

pub(super) const BATCH: usize = 24;
pub(super) static INDEX_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Deserialize)]
struct EmbeddingResponse {
    data: Vec<Embedding>,
}

#[derive(Deserialize)]
struct Embedding {
    index: usize,
    embedding: Vec<f32>,
}

#[derive(Serialize)]
struct VectorStatus {
    configured: bool,
    enabled: bool,
    total: usize,
    indexed: usize,
}

pub(super) fn routes() -> Router<Arc<ChatState>> {
    Router::new()
        .route(
            "/api/desktop/knowledge/embedding-model",
            get(model).put(configure),
        )
        .route(
            "/api/desktop/knowledge/embedding-model/test",
            post(test_model),
        )
        .route(
            "/api/desktop/knowledge/libraries/{library}/vector-index",
            get(status).post(rebuild),
        )
        .layer(DefaultBodyLimit::max(8192))
}

async fn model(State(chat): State<Arc<ChatState>>) -> Result<Json<Option<ModelView>>, ApiError> {
    Ok(Json(
        Model::load_embedding(&chat.lock()?.conn)?.map(Model::view),
    ))
}

async fn configure(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<SaveModel>,
) -> Result<Json<ModelView>, ApiError> {
    Ok(Json(Model::save_embedding(&mut chat.lock()?.conn, input)?))
}

pub(super) struct Embedder {
    client: reqwest::Client,
    model: Model,
    pub(super) profile: String,
}

impl Embedder {
    pub(super) fn from_config(model: Model) -> Result<Self, ApiError> {
        let profile = format!(
            "{:x}",
            Sha256::digest(format!("{}\n{}", model.base_url, model.model))
        );
        let client = build_no_redirect_client(&HttpClientConfig {
            request_timeout: Duration::from_secs(40),
            ..Default::default()
        })
        .map_err(ApiError::storage)?;
        Ok(Self {
            client,
            model,
            profile,
        })
    }

    pub(super) async fn embed(&self, text: &[String]) -> Result<Vec<Vec<f32>>, ApiError> {
        let url = if self.model.base_url.ends_with("/embeddings") {
            self.model.base_url.clone()
        } else {
            format!("{}/embeddings", self.model.base_url)
        };
        let mut request = self
            .client
            .post(url)
            .json(&json!({"model": self.model.model, "input": text, "encoding_format": "float"}));
        if let Some(secret) = self.model.embedding_secret()? {
            request = request.bearer_auth(secret.expose());
        }
        let response = request
            .send()
            .await
            .map_err(|_| ApiError::upstream("向量模型请求失败，请检查服务地址和连接。"))?;
        if !response.status().is_success() {
            return Err(ApiError::upstream(
                "向量模型拒绝了请求，请检查模型名称和密钥。",
            ));
        }
        let mut response: EmbeddingResponse = response
            .json()
            .await
            .map_err(|_| ApiError::upstream("向量模型响应格式无效。"))?;
        response.data.sort_unstable_by_key(|item| item.index);
        let dimension = response
            .data
            .first()
            .map(|item| item.embedding.len())
            .unwrap_or_default();
        if response.data.len() != text.len()
            || !(1..=8192).contains(&dimension)
            || response.data.iter().enumerate().any(|(index, item)| {
                index != item.index
                    || item.embedding.len() != dimension
                    || item.embedding.iter().any(|part| !part.is_finite())
            })
        {
            return Err(ApiError::upstream("向量模型返回了无效的向量数量或维度。"));
        }
        response
            .data
            .into_iter()
            .map(|item| normalize(item.embedding))
            .collect()
    }
}

fn normalize(mut vector: Vec<f32>) -> Result<Vec<f32>, ApiError> {
    let norm = vector
        .iter()
        .map(|part| f64::from(*part).powi(2))
        .sum::<f64>()
        .sqrt();
    if !norm.is_finite() || norm == 0.0 {
        return Err(ApiError::upstream("向量模型返回了零向量或无效向量。"));
    }
    for part in &mut vector {
        *part = (f64::from(*part) / norm) as f32;
    }
    Ok(vector)
}

pub(super) fn require_model(
    conn: &Connection,
    library: KnowledgeBaseId,
) -> Result<Model, ApiError> {
    if !library_options(conn, library)?.vector_enabled {
        return Err(ApiError::conflict("请在此知识库的检索设置中开启向量索引。"));
    }
    Model::load_embedding(conn)?.ok_or_else(|| ApiError::conflict("请先配置 Embedding 模型。"))
}

const ACTIVE_SCOPE: &str = "d.library_id = ?1 AND d.status = 'ready' AND d.deleted_at IS NULL";

fn counts(
    conn: &Connection,
    library: KnowledgeBaseId,
    profile: &str,
) -> Result<(usize, usize), ApiError> {
    conn.query_row(&format!("SELECT count(c.id), count(v.chunk_id) FROM steel_desktop_chunks c JOIN steel_desktop_documents d ON d.id = c.document_id
        LEFT JOIN steel_desktop_chunk_vectors v ON v.chunk_id = c.id AND v.profile = ?2 WHERE {ACTIVE_SCOPE}"),
        params![library.to_string(), profile], |row| Ok((row.get(0)?, row.get(1)?))).map_err(Into::into)
}

async fn status(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Json<VectorStatus>, ApiError> {
    let conn = &chat.lock()?.conn;
    let options = library_options(conn, library)?;
    let profile = Model::load_embedding(conn)?
        .map(Embedder::from_config)
        .transpose()?
        .map(|client| client.profile);
    let (total, indexed) = if options.kind == LibraryKind::Faq {
        faq::vector_counts(conn, library, profile.as_deref().unwrap_or(""))?
    } else {
        counts(conn, library, profile.as_deref().unwrap_or(""))?
    };
    Ok(Json(VectorStatus {
        configured: profile.is_some(),
        enabled: options.vector_enabled,
        total,
        indexed,
    }))
}

async fn test_model(State(chat): State<Arc<ChatState>>) -> Result<Json<Value>, ApiError> {
    let model = Model::load_embedding(&chat.lock()?.conn)?
        .ok_or_else(|| ApiError::conflict("请先保存 Embedding 模型。"))?;
    let values = Embedder::from_config(model)?
        .embed(&["Suna Embedding model connection test".into()])
        .await?;
    Ok(Json(json!({"dimension": values[0].len()})))
}

async fn index(
    chat: &ChatState,
    library: KnowledgeBaseId,
    embedding: &Embedder,
) -> Result<(), ApiError> {
    let _guard = INDEX_LOCK.lock().await;
    let mut cursor = 0;
    loop {
        let missing: Vec<(i64, String)> = {
            let db = chat.lock()?;
            require_library(&db.conn, library)?;
            let mut stmt = db.conn.prepare(&format!("SELECT c.id, c.text FROM steel_desktop_chunks c JOIN steel_desktop_documents d ON d.id = c.document_id
                LEFT JOIN steel_desktop_chunk_vectors v ON v.chunk_id = c.id AND v.profile = ?2
                WHERE {ACTIVE_SCOPE} AND v.chunk_id IS NULL AND c.id > ?3 ORDER BY c.id LIMIT ?4"))?;
            let rows = stmt.query_map(
                params![library.to_string(), embedding.profile, cursor, BATCH],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        let Some((last, _)) = missing.last() else {
            return Ok(());
        };
        cursor = *last;
        let input: Vec<_> = missing.iter().map(|(_, text)| text.clone()).collect();
        let vectors = embedding.embed(&input).await?;
        let mut db = chat.lock()?;
        let tx = db.conn.transaction()?;
        require_library(&tx, library)?;
        for ((id, text), vector) in missing.iter().zip(vectors) {
            let bytes: Vec<_> = vector.into_iter().flat_map(f32::to_le_bytes).collect();
            tx.execute("INSERT INTO steel_desktop_chunk_vectors(chunk_id, profile, vector)
                SELECT c.id, ?2, ?3 FROM steel_desktop_chunks c JOIN steel_desktop_documents d ON d.id = c.document_id
                WHERE c.id = ?1 AND c.text = ?4 AND d.library_id = ?5 AND d.deleted_at IS NULL AND d.status = 'ready'
                ON CONFLICT(chunk_id) DO UPDATE SET profile = excluded.profile, vector = excluded.vector",
                params![id, embedding.profile, bytes, text, library.to_string()])?;
        }
        tx.commit()?;
    }
}

async fn rebuild(
    State(chat): State<Arc<ChatState>>,
    Path(library): Path<KnowledgeBaseId>,
) -> Result<Json<VectorStatus>, ApiError> {
    let model = require_model(&chat.lock()?.conn, library)?;
    let embedding = Embedder::from_config(model)?;
    let kind = library_options(&chat.lock()?.conn, library)?.kind;
    if kind == LibraryKind::Faq {
        faq::index_vectors(&chat, library, &embedding).await?;
    } else {
        index(&chat, library, &embedding).await?;
    }
    status(State(chat), Path(library)).await
}

pub(super) fn similarity(query: &[f32], bytes: &[u8]) -> Result<f32, ApiError> {
    if bytes.len() != query.len() * 4 {
        return Err(ApiError::upstream(
            "向量模型维度已变化，请使用一致的索引模型。",
        ));
    }
    let score = query
        .iter()
        .zip(bytes.chunks_exact(4))
        .map(|(left, right)| left * f32::from_le_bytes(right.try_into().unwrap()))
        .sum::<f32>();
    Ok(score.clamp(-1.0, 1.0))
}

pub(in crate::app::steel_desktop) async fn rank(
    chat: &ChatState,
    library: KnowledgeBaseId,
    query: &str,
    limit: usize,
) -> Result<Vec<(i64, f32)>, ApiError> {
    let model = require_model(&chat.lock()?.conn, library)?;
    let embedding = Embedder::from_config(model)?;
    index(chat, library, &embedding).await?;
    let query = embedding
        .embed(&[query.to_owned()])
        .await?
        .pop()
        .ok_or_else(|| ApiError::upstream("向量模型没有返回查询向量。"))?;
    let db = chat.lock()?;
    require_library(&db.conn, library)?;
    let mut stmt = db.conn.prepare(&format!("SELECT v.chunk_id, v.vector FROM steel_desktop_chunk_vectors v
        JOIN steel_desktop_chunks c ON c.id = v.chunk_id JOIN steel_desktop_documents d ON d.id = c.document_id
        WHERE {ACTIVE_SCOPE} AND v.profile = ?2"))?;
    let rows = stmt.query_map(params![library.to_string(), embedding.profile], |row| {
        Ok((row.get::<_, i64>(0)?, row.get::<_, Vec<u8>>(1)?))
    })?;
    let mut scores = Vec::new();
    for row in rows {
        let (id, bytes) = row?;
        if bytes.len() != query.len() * 4 {
            return Err(ApiError::upstream(
                "向量模型维度已变化，请使用一致的索引模型。",
            ));
        }
        let score = query
            .iter()
            .zip(bytes.chunks_exact(4))
            .map(|(left, right)| left * f32::from_le_bytes(right.try_into().unwrap()))
            .sum::<f32>();
        scores.push((id, score.clamp(-1.0, 1.0)));
    }
    scores.sort_unstable_by(|a, b| b.1.total_cmp(&a.1).then(a.0.cmp(&b.0)));
    scores.truncate(limit);
    Ok(scores)
}
