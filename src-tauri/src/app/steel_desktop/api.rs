use super::chat::{ChatInput, ChatState, ConversationUpdate};
use super::model::{ModelView, SaveModel};
use axum::{
    extract::{DefaultBodyLimit, Path, Query, Request, State},
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{
        sse::{Event, KeepAlive},
        IntoResponse, Response, Sse,
    },
    routing::{get, post},
    Json, Router,
};
use futures_util::stream;
use serde::Deserialize;
use serde_json::{json, Value};
use std::{collections::VecDeque, convert::Infallible, fmt, sync::Arc, time::Duration};
use tokio::sync::watch;
use uuid::Uuid;

#[cfg(test)]
#[path = "knowledge_features_test.rs"]
mod knowledge_features_test;

#[derive(Debug)]
pub(super) struct ApiError {
    status: StatusCode,
    detail: String,
}

impl ApiError {
    pub(super) fn invalid(detail: impl fmt::Display) -> Self {
        Self {
            status: StatusCode::BAD_REQUEST,
            detail: detail.to_string(),
        }
    }

    pub(super) fn missing(detail: &str) -> Self {
        Self {
            status: StatusCode::NOT_FOUND,
            detail: detail.into(),
        }
    }

    pub(super) fn conflict(detail: &str) -> Self {
        Self {
            status: StatusCode::CONFLICT,
            detail: detail.into(),
        }
    }

    pub(super) fn upstream(detail: &str) -> Self {
        Self {
            status: StatusCode::BAD_GATEWAY,
            detail: detail.into(),
        }
    }

    pub(super) fn unauthorized(detail: &str) -> Self {
        Self {
            status: StatusCode::UNAUTHORIZED,
            detail: detail.into(),
        }
    }

    pub(super) fn forbidden(detail: &str) -> Self {
        Self {
            status: StatusCode::FORBIDDEN,
            detail: detail.into(),
        }
    }

    pub(super) fn rate_limited(detail: &str) -> Self {
        Self {
            status: StatusCode::TOO_MANY_REQUESTS,
            detail: detail.into(),
        }
    }

    pub(super) fn storage(error: impl fmt::Display) -> Self {
        log::error!("steel desktop storage: {error}");
        Self {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            detail: "本地数据操作失败，请检查磁盘和数据目录权限。".into(),
        }
    }
}

impl fmt::Display for ApiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.detail)
    }
}

impl std::error::Error for ApiError {}

impl From<crate::storage::StorageError> for ApiError {
    fn from(error: crate::storage::StorageError) -> Self {
        Self::storage(error)
    }
}

impl From<rusqlite::Error> for ApiError {
    fn from(error: rusqlite::Error) -> Self {
        Self::storage(error)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let code = match self.status {
            StatusCode::BAD_REQUEST => "invalid_input",
            StatusCode::NOT_FOUND => "not_found",
            StatusCode::CONFLICT => "conflict",
            StatusCode::BAD_GATEWAY => "upstream_error",
            StatusCode::UNAUTHORIZED => "unauthorized",
            StatusCode::FORBIDDEN => "forbidden",
            StatusCode::TOO_MANY_REQUESTS => "rate_limited",
            _ => "storage_error",
        };
        (
            self.status,
            Json(json!({ "code": code, "detail": self.detail })),
        )
            .into_response()
    }
}

#[derive(Clone)]
struct Access {
    authority: String,
    origin: String,
    token: String,
}

pub(super) fn router(
    app: tauri::AppHandle,
    chat: Arc<ChatState>,
    authority: String,
    token: String,
) -> Router {
    routes(chat)
        .fallback(move |request: Request| {
            let app = app.clone();
            async move { asset(&app, request) }
        })
        .layer(middleware::from_fn_with_state(
            Access {
                origin: format!("http://{authority}"),
                authority,
                token,
            },
            authorize,
        ))
}

fn routes(chat: Arc<ChatState>) -> Router {
    Router::new()
        .merge(super::sidebar::routes())
        .route(
            "/api/agent/settings/chat-model",
            get(get_model).put(put_model),
        )
        .route("/api/agent/conversation-summaries", get(summaries))
        .route(
            "/api/agent/conversations/{id}",
            get(conversation)
                .patch(update_conversation)
                .delete(delete_conversation),
        )
        .route(
            "/api/agent/conversations/{id}/export",
            get(export_conversation),
        )
        .route("/api/agent/stream", post(start))
        .route("/api/agent/runs/{id}/stream", get(resume))
        .route("/api/agent/runs/{id}/events", get(events))
        .route("/api/agent/runs/{id}/cancel", post(cancel))
        .layer(DefaultBodyLimit::max(64 * 1024))
        .merge(super::documents::routes())
        .merge(super::knowledge::routes())
        .merge(super::production::routes())
        .with_state(chat)
}

#[cfg(test)]
#[tokio::test]
async fn local_knowledge_http_contract() -> Result<(), Box<dyn std::error::Error>> {
    let state = Arc::new(ChatState::open(std::path::Path::new(":memory:"))?);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let authority = listener.local_addr()?.to_string();
    let origin = format!("http://{authority}");
    let token = Uuid::new_v4().to_string();
    let server = routes(state).layer(middleware::from_fn_with_state(
        Access {
            authority,
            origin: origin.clone(),
            token: token.clone(),
        },
        authorize,
    ));
    let server = tokio::spawn(async move { axum::serve(listener, server).await });
    let client = crate::providers::http::build_no_redirect_client(&Default::default())?;
    let root = "/api/desktop/knowledge/libraries";
    let request = |method, path: &str| {
        client
            .request(method, format!("{origin}{path}"))
            .header("x-steel-desktop-token", &token)
    };
    const GET: Method = Method::GET;
    const POST: Method = Method::POST;
    const PATCH: Method = Method::PATCH;
    const PUT: Method = Method::PUT;
    const DELETE: Method = Method::DELETE;

    assert_eq!(
        client.get(format!("{origin}{root}")).send().await?.status(),
        StatusCode::UNAUTHORIZED
    );
    assert!(request(GET, root)
        .send()
        .await?
        .error_for_status()?
        .json::<Vec<Value>>()
        .await?
        .is_empty());
    let create =
        |name: &str| request(POST, root).json(&json!({"name": name, "description": "合同测试"}));
    let created = create("钢材标准").send().await?;
    assert_eq!(created.status(), StatusCode::CREATED);
    let library = created.json::<Value>().await?;
    let base = format!("{root}/{}", library["id"].as_str().unwrap());
    assert_eq!(
        create(" 钢材标准 ").send().await?.status(),
        StatusCode::CONFLICT
    );
    let other = create("其他库")
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    let other = format!("{root}/{}", other["id"].as_str().unwrap());
    let saved = request(PATCH, &format!("{base}/preferences"))
        .json(&json!({"favorite": true, "visit": true}))
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    assert_eq!(saved["favorite"], true);
    assert!(saved["last_visited"].is_string());

    let id = Uuid::new_v4();
    let upload = format!("{base}/documents?filename=Q355B.txt&request_id={id}");
    let corpus = "Q355B 屈服强度检验阈值。\n".repeat(6400);
    for _ in 0..2 {
        let doc = request(POST, &upload)
            .body(corpus.clone())
            .send()
            .await?
            .error_for_status()?
            .json::<Value>()
            .await?;
        assert_eq!(doc["id"], id.to_string());
        assert_eq!(doc["status"], "ready");
    }
    assert_eq!(
        request(POST, &upload)
            .body("different bytes")
            .send()
            .await?
            .status(),
        StatusCode::CONFLICT
    );
    let wrong_scope = format!("{other}/documents/{id}");
    assert_eq!(
        request(GET, &wrong_scope).send().await?.status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        request(GET, &format!("{wrong_scope}/file"))
            .send()
            .await?
            .status(),
        StatusCode::NOT_FOUND
    );
    let document = format!("{base}/documents/{id}");
    let raw = request(GET, &format!("{document}/file"))
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    assert_eq!(raw.as_ref(), corpus.as_bytes());

    let tag = request(POST, &format!("{base}/tags"))
        .json(&json!({"name": "标准"}))
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    let tag_id = tag["id"].as_u64().unwrap();
    request(PATCH, &document)
        .json(&json!({"folder": "板材/标准", "tags": [tag_id]}))
        .send()
        .await?
        .error_for_status()?;
    let filters = format!("{base}/documents?status=ready&extension=txt&tags={tag_id}");
    let listing = request(GET, &filters)
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    assert_eq!(listing["total"], 1);
    assert_eq!(listing["folders"], json!(["板材/标准"]));
    assert_eq!(listing["items"][0]["tags"][0]["id"], tag_id);
    assert_eq!(
        request(DELETE, &format!("{base}/tags/{tag_id}"))
            .send()
            .await?
            .status(),
        StatusCode::CONFLICT
    );

    let details = format!("{document}/metadata");
    let edit = json!({"expected_revision": 0, "metadata": {"title": "Q355B", "summary": "试验摘要", "authors": "", "year": null, "doi": "", "questions": [], "custom_metadata": {}}});
    let edited = request(PUT, &details)
        .json(&edit)
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    assert_eq!(edited["revision"], 1);
    assert_eq!(
        request(PUT, &details).json(&edit).send().await?.status(),
        StatusCode::CONFLICT
    );

    let keyword = json!({"query": "屈服强度", "limit": 2});
    let search = |base: &str| request(POST, &format!("{base}/search")).json(&keyword);
    let hits = search(&base)
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    assert_eq!(hits["matches"].as_array().unwrap().len(), 2);
    let first = &hits["matches"][0];
    assert_eq!(first["source"]["document_id"], id.to_string());
    assert_eq!(first["sha256"].as_str().unwrap().len(), 64);
    let chunks = format!("{document}/chunks?chunk_id={}", first["source"]["chunk_id"]);
    let sources = request(GET, &chunks)
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    assert_eq!(sources["sha256"], first["sha256"]);
    assert_eq!(sources["chunks"][0], first["source"]);
    assert_eq!(
        search(&other)
            .send()
            .await?
            .error_for_status()?
            .json::<Value>()
            .await?["matches"],
        json!([])
    );

    request(POST, &format!("{document}/reparse"))
        .send()
        .await?
        .error_for_status()?;
    let reparsed = request(GET, &chunks)
        .send()
        .await?
        .error_for_status()?
        .json::<Value>()
        .await?;
    assert_eq!(
        reparsed["chunks"][0]["chunk_id"],
        first["source"]["chunk_id"]
    );
    let zip = request(POST, &format!("{base}/documents/download"))
        .json(&json!({"ids": [id]}))
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;
    let mut zip = zip::ZipArchive::new(std::io::Cursor::new(zip))?;
    let mut zipped = String::new();
    std::io::Read::read_to_string(&mut zip.by_name("Q355B.txt")?, &mut zipped)?;
    assert_eq!(zipped, corpus);
    request(POST, &format!("{base}/documents/remove"))
        .json(&json!({"ids": [id]}))
        .send()
        .await?
        .error_for_status()?;
    assert_eq!(
        search(&base)
            .send()
            .await?
            .error_for_status()?
            .json::<Value>()
            .await?["matches"],
        json!([])
    );
    assert_eq!(
        request(DELETE, &base).send().await?.status(),
        StatusCode::NO_CONTENT
    );
    assert_eq!(
        request(GET, &base).send().await?.status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        request(GET, &format!("/api/desktop/documents/{id}/file"))
            .send()
            .await?
            .error_for_status()?
            .bytes()
            .await?
            .as_ref(),
        corpus.as_bytes()
    );
    server.abort();
    Ok(())
}

async fn authorize(State(access): State<Access>, request: Request, next: Next) -> Response {
    let headers = request.headers();
    if headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        != Some(&access.authority)
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    let path = request.uri().path();
    let is_bearer_api = path.starts_with("/api/shared-knowledge/")
        || path.starts_with("/api/mcp/knowledge/")
        || path.starts_with("/api/knowledge-access/");
    let is_api = path.starts_with("/api/");
    if is_api {
        if headers
            .get(header::ORIGIN)
            .is_some_and(|value| value.as_bytes() != access.origin.as_bytes())
        {
            return StatusCode::FORBIDDEN.into_response();
        }
        if !is_bearer_api
            && headers
                .get("x-steel-desktop-token")
                .map(HeaderValue::as_bytes)
                != Some(access.token.as_bytes())
        {
            return StatusCode::UNAUTHORIZED.into_response();
        }
    }
    let mut response = next.run(request).await;
    response.headers_mut().insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    response.headers_mut().insert(
        "cross-origin-resource-policy",
        HeaderValue::from_static("same-origin"),
    );
    if is_api {
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    }
    response
}

fn asset(app: &tauri::AppHandle, request: Request) -> Response {
    if !matches!(*request.method(), Method::GET | Method::HEAD) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let path = request.uri().path().trim_start_matches('/');
    let path = if path.is_empty() || path == "shared-knowledge" {
        "index.html"
    } else {
        path
    };
    if path.split('/').any(|part| {
        matches!(part, "" | "." | "..")
            || !part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
    }) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let Some(asset) = app.asset_resolver().get(path.to_owned()) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    if path != "index.html" && asset.mime_type == "text/html" {
        return StatusCode::NOT_FOUND.into_response();
    }
    let headers = [
        (header::CONTENT_TYPE, asset.mime_type),
        (header::CONTENT_SECURITY_POLICY, "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' blob:; worker-src 'self' blob:; frame-src 'none'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'".into()),
    ];
    if request.method() == Method::HEAD {
        return (headers, ()).into_response();
    }
    (headers, asset.bytes).into_response()
}

async fn get_model(
    State(chat): State<Arc<ChatState>>,
) -> Result<Json<Option<ModelView>>, ApiError> {
    Ok(Json(chat.model()?))
}

async fn put_model(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<SaveModel>,
) -> Result<Json<ModelView>, ApiError> {
    let result = tokio::task::spawn_blocking(move || chat.save_model(input))
        .await
        .map_err(ApiError::storage)??;
    Ok(Json(result))
}

#[derive(Deserialize)]
struct SummaryQuery {
    #[serde(default)]
    q: String,
    limit: Option<u32>,
}

async fn summaries(
    State(chat): State<Arc<ChatState>>,
    Query(input): Query<SummaryQuery>,
) -> Result<Json<Vec<Value>>, ApiError> {
    let summaries =
        tokio::task::spawn_blocking(move || chat.summaries(&input.q, input.limit.unwrap_or(80)))
            .await
            .map_err(ApiError::storage)??;
    static INITIAL_HISTORY: std::sync::Once = std::sync::Once::new();
    INITIAL_HISTORY.call_once(|| log::info!("[desktop] conversation list ready"));
    Ok(Json(summaries))
}

async fn conversation(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(chat.conversation(id)?))
}

async fn update_conversation(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
    Json(input): Json<ConversationUpdate>,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(chat.update_conversation(id, input)?))
}

async fn delete_conversation(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    let deleted = tokio::task::spawn_blocking(move || chat.delete_conversation(id))
        .await
        .map_err(ApiError::storage)??;
    Ok(Json(json!({ "deleted": deleted, "session_id": id })))
}

async fn export_conversation(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, ApiError> {
    let markdown = tokio::task::spawn_blocking(move || chat.export_conversation(id))
        .await
        .map_err(ApiError::storage)??;
    Ok((
        [
            (header::CONTENT_TYPE, "text/markdown; charset=utf-8"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=conversation.md",
            ),
        ],
        markdown,
    ))
}

async fn start(
    State(chat): State<Arc<ChatState>>,
    Json(input): Json<ChatInput>,
) -> Result<Response, ApiError> {
    let id = input.client_request_id;
    let after = input.after_seq;
    let state = chat.clone();
    let changes = tokio::task::spawn_blocking(move || state.start(input))
        .await
        .map_err(ApiError::storage)??;
    Ok(run_stream(chat, id, after, changes))
}

#[derive(Deserialize)]
struct Cursor {
    #[serde(default)]
    after_seq: u64,
}

async fn resume(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
    Query(cursor): Query<Cursor>,
) -> Result<Response, ApiError> {
    let changes = chat.subscribe(id)?;
    Ok(run_stream(chat, id, cursor.after_seq, changes))
}

async fn events(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
    Query(cursor): Query<Cursor>,
) -> Result<Json<Value>, ApiError> {
    let snapshot = chat.snapshot(id, cursor.after_seq)?;
    Ok(Json(
        json!({ "events": snapshot.events, "next_after_seq": snapshot.sequence,
        "settled": snapshot.settled }),
    ))
}

async fn cancel(
    State(chat): State<Arc<ChatState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, ApiError> {
    Ok(Json(chat.cancel(id)?))
}

struct RunStream {
    chat: Arc<ChatState>,
    id: Uuid,
    after: u64,
    changes: Option<watch::Receiver<()>>,
    pending: VecDeque<Event>,
    ended: bool,
}

impl RunStream {
    fn end(&mut self) {
        self.ended = true;
        self.pending.push_back(Event::default().data("[DONE]"));
    }

    fn fail(&mut self, detail: &str) {
        self.pending.push_back(
            Event::default().data(
                json!({
                    "type": "final",
                    "response": { "run_id": self.id, "status": "failed", "detail": detail },
                })
                .to_string(),
            ),
        );
        self.end();
    }
}

fn run_stream(
    chat: Arc<ChatState>,
    id: Uuid,
    after: u64,
    changes: Option<watch::Receiver<()>>,
) -> Response {
    let initial = RunStream {
        chat,
        id,
        after,
        changes,
        pending: VecDeque::new(),
        ended: false,
    };
    let events = stream::unfold(initial, |mut state| async {
        loop {
            if let Some(event) = state.pending.pop_front() {
                return Some((Ok::<_, Infallible>(event), state));
            }
            if state.ended {
                return None;
            }
            match state.chat.snapshot(state.id, state.after) {
                Ok(snapshot) => {
                    state.after = snapshot.sequence;
                    state.pending.extend(
                        snapshot
                            .events
                            .into_iter()
                            .map(|data| Event::default().data(data.to_string())),
                    );
                    if snapshot.settled {
                        state.end();
                    } else if state.changes.is_none() {
                        state.fail("对话中断，未能保存最终状态。");
                    }
                }
                Err(error) => state.fail(&error.detail),
            }
            if state.pending.is_empty() {
                if let Some(changes) = &mut state.changes {
                    if changes.changed().await.is_err() {
                        state.changes = None;
                    }
                }
            }
        }
    });
    Sse::new(events)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(10)))
        .into_response()
}
