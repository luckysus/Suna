use super::*;
use axum::http::StatusCode;
use reqwest::{Client, RequestBuilder};

const BASE: &str = "/api/desktop/knowledge/libraries";
const EVIDENCE: &str = "42CrMo 经油淬获得马氏体。";

struct Desktop {
    address: String,
    token: String,
    client: Client,
    task: tokio::task::JoinHandle<()>,
}

impl Drop for Desktop {
    fn drop(&mut self) {
        self.task.abort();
    }
}

async fn serve(
    make_router: impl FnOnce(&str, &str) -> Router,
) -> Result<Desktop, Box<dyn std::error::Error>> {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await?;
    let host = listener.local_addr()?.to_string();
    let token = Uuid::new_v4().simple().to_string();
    let app = make_router(&host, &token);
    let task = tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    Ok(Desktop {
        address: format!("http://{host}"),
        token,
        client: crate::providers::http::build_no_redirect_client(&Default::default())?,
        task,
    })
}

impl Desktop {
    fn request(&self, method: Method, path: &str) -> RequestBuilder {
        self.client
            .request(method, format!("{}{path}", self.address))
            .header("x-steel-desktop-token", &self.token)
    }
    fn guest(&self, method: Method, path: &str, key: &str) -> RequestBuilder {
        self.client
            .request(method, format!("{}{path}", self.address))
            .bearer_auth(key)
    }
}

async fn payload(request: RequestBuilder) -> Value {
    let response = request.send().await.expect("local request");
    let status = response.status();
    let text = response.text().await.expect("response body");
    assert!(status.is_success(), "{status} {text}");
    if text.is_empty() {
        Value::Null
    } else {
        serde_json::from_str(&text).expect(&text)
    }
}

fn field<'a>(value: &'a Value, field: &str) -> &'a str {
    value[field]
        .as_str()
        .unwrap_or_else(|| panic!("{field} in {value}"))
}

#[tokio::test]
async fn binds_wiki_graph_faq_embeddings_shares_and_mcp() -> Result<(), Box<dyn std::error::Error>>
{
    let state = Arc::new(ChatState::open(std::path::Path::new(":memory:"))?);
    let desktop = serve(|host, token| {
        routes(state).layer(middleware::from_fn_with_state(
            Access {
                authority: host.into(),
                origin: format!("http://{host}"),
                token: token.into(),
            },
            authorize,
        ))
    })
    .await?;
    let inference = serve(|_, _| Router::new()
        .route("/v1/embeddings", post(|Json(body): Json<Value>| async move {
            assert_eq!(body["model"], "steel-embedding-fixture");
            let data = body["input"].as_array().unwrap().iter().enumerate().rev().map(|(i, text)| {
                let high = text.as_str().unwrap().contains("42CrMo") || text == "unique-semantic-test";
                json!({"index": i, "embedding": if high {[1.0, 0.0]} else {[0.0, 1.0]}})
            }).collect::<Vec<_>>();
            Json(json!({"data": data}))
        }))
        .route("/v1/chat/completions", post(|Json(body): Json<Value>| async move {
            assert_eq!(body["model"], "steel-graph-fixture");
            let evidence = body["messages"].as_array().unwrap().last().unwrap()["content"].as_str().unwrap();
            let text = if evidence.contains(EVIDENCE) {json!({ "entities": [{"name":"42CrMo","type":"材料"},{"name":"马氏体","type":"组织"},{"name":"虚构实体","type":"材料"}],
                "relations": [{"source":"42CrMo","target":"马氏体","label":"形成","evidence":EVIDENCE}]}).to_string()}
                else {json!({"entities":[],"relations":[]}).to_string()};
            let data = json!({"choices": [{"index":0,"delta":{"content":text}}]});
            ([(header::CONTENT_TYPE,"text/event-stream")], format!("data: {data}\n\ndata: [DONE]\n\n"))
        }))).await?;

    let document_lib = payload(desktop.request(Method::POST, BASE).json(&json!({"name":"钢材档案", "options":{"wiki_enabled":true,"graph_enabled":true,"vector_enabled":true}}))).await;
    let id = field(&document_lib, "id");
    let base = format!("{BASE}/{id}");
    let upload = |name: &str| {
        format!(
            "{base}/documents?filename={name}&request_id={}",
            Uuid::new_v4()
        )
    };
    let main = payload(
        desktop
            .request(Method::POST, &upload("42CrMo.txt"))
            .body(EVIDENCE),
    )
    .await;
    let doc = field(&main, "id");
    let hidden = payload(
        desktop
            .request(Method::POST, &upload("internal.txt"))
            .body("only privately visible specimen secret"),
    )
    .await;
    let private_id = field(&hidden, "id");
    payload(
        desktop
            .request(
                Method::PUT,
                &format!("{base}/documents/{private_id}/visibility"),
            )
            .json(&json!({"access_mode":"private"})),
    )
    .await;

    let target = payload(
        desktop
            .request(Method::POST, &format!("{base}/wiki"))
            .json(&json!({"slug":"heat-treatment","title":"热处理","content":"工艺索引。"})),
    )
    .await;
    let target_id = field(&target, "page_id");
    let created = payload(desktop.request(Method::POST, &format!("{base}/wiki")).json(&json!({"slug":"steel","title":"42CrMo 资料","content":"查阅 [[heat-treatment|热处理]]。","document_ids":[doc]}))).await;
    let page = field(&created, "page_id");
    let private_page = payload(desktop.request(Method::POST, &format!("{base}/wiki")).json(&json!({"slug":"internal","title":"内部记录","content":"内部内容。","document_ids":[private_id]}))).await;
    let private_page_id = field(&private_page, "page_id");
    let graph = payload(desktop.request(
        Method::GET,
        &format!("{base}/graph/wiki?center=steel&direction=out"),
    ))
    .await;
    assert_eq!(graph["edges"][0]["source"], "steel");
    assert_eq!(graph["edges"][0]["target"], "heat-treatment");
    let page_view =
        payload(desktop.request(Method::GET, &format!("{base}/wiki/{target_id}"))).await;
    assert_eq!(page_view["backlinks"][0]["id"], page);
    let edit = json!({"slug":"steel","title":"42CrMo 修订版","content":"查阅 [[heat-treatment]]。","document_ids":[doc],"expected_revision":1});
    assert_eq!(
        payload(
            desktop
                .request(Method::PUT, &format!("{base}/wiki/{page}"))
                .json(&edit)
        )
        .await["revision"],
        2
    );
    assert_eq!(
        desktop
            .request(Method::PUT, &format!("{base}/wiki/{page}"))
            .json(&edit)
            .send()
            .await?
            .status(),
        StatusCode::CONFLICT
    );
    let diff = payload(desktop.request(
        Method::GET,
        &format!("{base}/wiki/{page}/diff?previous=1&revision=2"),
    ))
    .await;
    assert_eq!(diff["before"]["title"], "42CrMo 资料");
    let sources =
        payload(desktop.request(Method::GET, &format!("{base}/wiki/{page}/source-chunks"))).await;
    assert_eq!(sources["chunks"][0]["document_id"], doc);

    let provider = format!("{}/v1", inference.address);
    payload(
        desktop
            .request(Method::PUT, "/api/desktop/knowledge/embedding-model")
            .json(&json!({"base_url":provider,"model":"steel-embedding-fixture"})),
    )
    .await;
    let result = payload(
        desktop
            .request(Method::POST, &format!("{base}/search"))
            .json(
                &json!({"query":"unique-semantic-test","mode":"vector","limit":1,"threshold":0.95}),
            ),
    )
    .await;
    assert_eq!(result["mode"], "vector");
    assert_eq!(result["matches"][0]["source"]["document_id"], doc);
    let index = payload(desktop.request(Method::GET, &format!("{base}/vector-index"))).await;
    assert_eq!(index["indexed"], index["total"]);
    let hybrid = payload(
        desktop
            .request(Method::POST, &format!("{base}/search"))
            .json(&json!({"query":"42CrMo","mode":"hybrid","limit":1})),
    )
    .await;
    assert_eq!(hybrid["mode"], "hybrid");
    assert_eq!(hybrid["matches"][0]["source"]["document_id"], doc);

    payload(
        desktop
            .request(Method::PUT, "/api/agent/settings/chat-model")
            .json(&json!({"base_url":provider,"model":"steel-graph-fixture"})),
    )
    .await;
    let job = payload(desktop.request(Method::POST, &format!("{base}/graph/entities"))).await;
    let job_id = field(&job["job"], "id");
    let mut completed = false;
    for _ in 0..60 {
        let jobs = payload(desktop.request(Method::GET, &format!("{base}/jobs"))).await;
        let job = jobs["jobs"]
            .as_array()
            .unwrap()
            .iter()
            .find(|job| job["id"] == job_id)
            .unwrap();
        if job["status"] != "running" {
            assert_eq!(job["status"], "completed", "{job}");
            completed = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    assert!(completed, "entity extraction did not finish");
    let graph = payload(desktop.request(Method::GET, &format!("{base}/graph/entities"))).await;
    assert_eq!(graph["nodes"].as_array().unwrap().len(), 2);
    assert_eq!(graph["edges"][0]["evidence"], EVIDENCE);

    let faq = payload(
        desktop
            .request(Method::POST, BASE)
            .json(&json!({"name":"热处理 FAQ","options":{"kind":"faq","vector_enabled":true}})),
    )
    .await;
    let faq_id = field(&faq, "id");
    let faq_base = format!("{BASE}/{faq_id}/faq");
    let item = json!({"question":"42CrMo 淬火后是什么组织","answers":["马氏体"],"similar_questions":["42CrMo 油淬组织"],"negative_questions":["42CrMo 退火组织"]});
    payload(desktop.request(Method::POST, &faq_base).json(&item)).await;
    let found = payload(
        desktop
            .request(Method::POST, &format!("{faq_base}/search"))
            .json(&json!({"query":"42CrMo 油淬组织"})),
    )
    .await;
    assert_eq!(found["matches"][0]["content"], "马氏体");
    let semantic = payload(
        desktop
            .request(Method::POST, &format!("{faq_base}/search"))
            .json(&json!({"query":"unique-semantic-test","vector":true,"threshold":0.95})),
    )
    .await;
    assert_eq!(semantic["mode"], "vector");
    assert_eq!(semantic["matches"][0]["content"], "马氏体");
    assert_eq!(
        payload(
            desktop
                .request(Method::POST, &format!("{faq_base}/search"))
                .json(&json!({"query":"42CrMo 退火组织"}))
        )
        .await["matches"],
        json!([])
    );
    let preview = payload(
        desktop
            .request(Method::POST, &format!("{faq_base}/preview"))
            .json(&json!({"content":"question,answers\nSteel,\"[\"\"steel answer\"\"]\"\n"})),
    )
    .await;
    assert_eq!(preview["total"], 1);
    let job_input = json!({"action":"import","mode":"replace","entries":preview["entries"],"expected_snapshot":preview["expected_snapshot"]});
    payload(
        desktop
            .request(Method::POST, &format!("{faq_base}/jobs"))
            .json(&job_input),
    )
    .await;
    assert_eq!(
        desktop
            .request(Method::POST, &format!("{faq_base}/jobs"))
            .json(&job_input)
            .send()
            .await?
            .status(),
        StatusCode::CONFLICT
    );

    let guest = payload(
        desktop
            .request(Method::POST, &format!("{base}/members"))
            .json(&json!({"username":"share-test","role":"viewer"})),
    )
    .await;
    let key = field(&guest, "token");
    let shared = format!("/api/shared-knowledge/libraries/{id}");
    let share = payload(desktop.guest(Method::GET, &shared, key)).await;
    assert_eq!(share["documents"].as_array().unwrap().len(), 1);
    assert_eq!(
        desktop
            .guest(
                Method::GET,
                &format!("{shared}/wiki/{private_page_id}"),
                key
            )
            .send()
            .await?
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        desktop
            .guest(
                Method::GET,
                &format!("{shared}/documents/{private_id}/file"),
                key
            )
            .send()
            .await?
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        desktop
            .guest(Method::PUT, &format!("{shared}/wiki/{page}"), key)
            .json(&edit)
            .send()
            .await?
            .status(),
        StatusCode::FORBIDDEN
    );
    let space = payload(
        desktop
            .request(Method::POST, "/api/desktop/knowledge/spaces")
            .json(&json!({"name":"测试共享空间"})),
    )
    .await;
    let space_id = field(&space["space"], "id");
    payload(
        desktop
            .request(
                Method::PUT,
                &format!("/api/desktop/knowledge/spaces/{space_id}/members"),
            )
            .json(&json!({"username":"share-test","role":"editor"})),
    )
    .await;
    payload(
        desktop
            .request(Method::PUT, &format!("{base}/space-shares/{space_id}"))
            .json(&json!({"permission":"editor"})),
    )
    .await;
    assert_eq!(
        payload(desktop.guest(Method::GET, &shared, key)).await["role"],
        "editor"
    );
    payload(desktop.request(Method::DELETE, &format!("{base}/space-shares/{space_id}"))).await;
    payload(
        desktop
            .request(Method::POST, &format!("{base}/members"))
            .json(&json!({"username":"share-test","role":"viewer","remove":true})),
    )
    .await;
    assert_eq!(
        desktop
            .guest(Method::GET, &shared, key)
            .send()
            .await?
            .status(),
        StatusCode::FORBIDDEN
    );

    let publication = payload(desktop.request(Method::POST,"/api/desktop/knowledge/mcp-publications").json(&json!({"name":"测试发布","knowledge_base_ids":[id],
        "allowed_tools":["list_documents","wiki_graph","read_document","add_document","update_document","delete_document"],"enabled":true,"requests_per_minute":60,
        "default_agent_id":"supervisor","expires_in_days":1}))).await;
    let endpoint = field(&publication["publication"], "endpoint_path");
    let token = field(&publication, "token");
    let rpc = |method: &str, params: Value| {
        desktop
            .guest(Method::POST, endpoint, token)
            .header("accept", "application/json, text/event-stream")
            .json(&json!({"jsonrpc":"2.0","id":1,"method":method,"params":params}))
    };
    let handshake = payload(rpc("initialize", json!({"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"desktop-test","version":"1"}}))).await;
    assert_eq!(handshake["result"]["protocolVersion"], "2025-11-25");
    assert_eq!(
        payload(rpc("tools/list", json!({}))).await["result"]["tools"]
            .as_array()
            .unwrap()
            .len(),
        6
    );
    let documents = payload(rpc(
        "tools/call",
        json!({"name":"list_documents","arguments":{"knowledge_base_id":id}}),
    ))
    .await;
    let documents: Value = serde_json::from_str(field(&documents["result"]["content"][0], "text"))?;
    assert_eq!(documents["documents"].as_array().unwrap().len(), 1);
    let write = payload(rpc("tools/call",json!({"name":"add_document","arguments":{"title":"MCP 测试文档","content":"保存新的试验记录。"}}))).await;
    assert_eq!(write["result"]["isError"], false);
    let document: Value = serde_json::from_str(field(&write["result"]["content"][0], "text"))?;
    let replacement = payload(rpc("tools/call",json!({"name":"update_document","arguments":{"document_id":document["document_id"],"expected_revision":1,"title":"修订记录","content":"修订后的试验记录。"}}))).await;
    assert_eq!(replacement["result"]["isError"], false);
    let document: Value =
        serde_json::from_str(field(&replacement["result"]["content"][0], "text"))?;
    assert_eq!(document["revision"], 2);
    assert_eq!(payload(rpc("tools/call",json!({"name":"read_document","arguments":{"knowledge_base_id":faq_id,"document_id":doc}}))).await["result"]["isError"],true);
    let rest = payload(desktop.request(Method::POST,"/api/desktop/knowledge/api-keys").json(&json!({"name":"独立检索密钥","capabilities":["retrieve"],
        "knowledge_base_ids":[id],"all_knowledge_bases":false,"enabled":true,"expires_in_days":1,"requests_per_minute":60,"expected_revision":0}))).await;
    let rest_token = field(&rest, "token");
    let rest_base = "/api/knowledge-access/libraries";
    assert_eq!(
        payload(desktop.guest(Method::GET, rest_base, rest_token)).await["libraries"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        desktop
            .guest(
                Method::GET,
                &format!("{rest_base}/{faq_id}/documents"),
                rest_token
            )
            .send()
            .await?
            .status(),
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        desktop
            .guest(
                Method::POST,
                &format!("{rest_base}/{id}/documents"),
                rest_token
            )
            .json(&json!({"title":"No write", "content":"fixture"}))
            .send()
            .await?
            .status(),
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        desktop
            .guest(
                Method::GET,
                &format!("{rest_base}/{id}/documents/{private_id}"),
                rest_token
            )
            .send()
            .await?
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        desktop
            .guest(Method::GET, rest_base, token)
            .send()
            .await?
            .status(),
        StatusCode::UNAUTHORIZED
    );
    let agent=payload(desktop.request(Method::POST,"/api/desktop/knowledge/agents").json(&json!({"name":"只读验收助理","description":"测试绑定","role_prompt":"使用授权的钢材资料。","tools":["list_documents"],"max_rounds":2,"mcp_publishable":true,"expected_revision":0}))).await;
    let names = payload(desktop.request(Method::GET, "/api/desktop/knowledge/mcp-agents")).await;
    assert!(names["agents"]
        .as_array()
        .unwrap()
        .iter()
        .any(|item| item["id"] == agent["id"]));
    let rotated = format!(
        "/api/desktop/knowledge/mcp-publications/{}/rotate-token",
        field(&publication["publication"], "id")
    );
    payload(
        desktop
            .request(Method::POST, &rotated)
            .json(&json!({"expected_revision":1,"expires_in_days":1})),
    )
    .await;
    assert_eq!(
        rpc("tools/list", json!({})).send().await?.status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        desktop
            .request(Method::POST, endpoint)
            .json(&json!({"jsonrpc":"2.0","id":1,"method":"ping"}))
            .send()
            .await?
            .status(),
        StatusCode::UNAUTHORIZED
    );
    Ok(())
}
