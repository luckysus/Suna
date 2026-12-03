# Suna 桌面知识库接口

接口由 Rust 提供，路径前缀为 `/api/desktop/knowledge`。原版钢铁智能体的知识库页面通过 `steel-frontend/src/desktop/knowledge.ts` 接入。适配层负责把 `ready` 转为页面的 `completed`，并把 Rust 的原文位置转换为界面识别的引用类型。

## 知识库和文档

| 路径 | 方法 | 请求与结果 |
| --- | --- | --- |
| `/capabilities` | GET | 返回内置解析器、支持的扩展名和可用检索模式 |
| `/storage-usage` | GET | 返回活动文档的原文字节数 `used_bytes` |
| `/libraries` | GET、POST | 读取知识库列表，或以 `name` 和 `description` 创建并返回知识库 |
| `/libraries/{library}` | GET、PUT、DELETE | 读取、更新名称和描述、归档知识库 |
| `/libraries/{library}/preferences` | PATCH | 可更新 `pinned`、`favorite`，或用 `visit: true` 记录访问时间 |
| `/libraries/{library}/duplicate` | POST | 创建同描述的空库，返回新知识库 |
| `/libraries/{library}/folders` | POST | 按 `path` 创建目录，成功返回 204 |
| `/libraries/{library}/documents` | GET、POST | 分页列出文档，或上传一个原始文件 |
| `/libraries/{library}/documents/{document}` | GET、PATCH | 读取文档，或设置 `folder`、`display_name`、`tags` |
| `/libraries/{library}/documents/{document}/file` | GET | 返回原始文件字节 |
| `/libraries/{library}/documents/{document}/chunks` | GET | 按 `offset`、`limit`、`keyword` 或 `chunk_id` 读取片段和原文 `sha256` |
| `/libraries/{library}/documents/{document}/reparse` | POST | 对已完成或失败的文档重新解析，返回文档状态 |
| `/libraries/{library}/documents/{document}/metadata` | GET、PUT | 读取 `revision` 和 `metadata`，更新需同时提供 `expected_revision` |
| `/libraries/{library}/documents/tags` | PUT | 用 `ids` 和 `tags` 批量替换文档标签 |
| `/libraries/{library}/documents/remove` | POST | 归档 `ids` 中的文档，返回 `deleted` |
| `/libraries/{library}/documents/download` | POST | 按 `ids` 下载原文 ZIP，合计上限 100 MiB |
| `/libraries/{library}/tags` | GET、POST | 列出标签，或以 `name`、可选 `color` 和 `sort_order` 创建标签 |
| `/libraries/{library}/tags/{tag}` | PUT、DELETE | 更新或移除标签，移除使用中的标签需显式提供 `force=true` |
| `/libraries/{library}/search` | POST | 对当前库检索 `query`，`limit` 取 1–50，`mode` 取 `keyword`、`vector` 或 `hybrid`，可设 `threshold`，返回实际模式、得分、`matches` 和 `elapsed_ms` |

知识库和文档 ID 使用 UUID。文档列表的参数包括 `page`、`per_page`、`keyword`、`status`、`extension`、`tags`、`source`、`from`、`until`、`sort` 和 `ascending`。`per_page` 取 1–100。`from`、`until` 使用 `YYYY-MM-DD`，包含边界日期。`tags` 使用逗号分隔的标签 ID，多选要求文档包含所有所选标签。响应同时提供 `items`、`total`、`page`、`page_count`、`folders`、`extensions` 和 `tag_ids`。

上传以原始文件为请求体，查询参数为 `filename` 和 `request_id`。单文件限 100 MiB。相同请求 ID、知识库、文件名和字节再次提交时返回同一文档，内容或归属不同返回 409。处理中可读取 `processing`，成功后为 `ready`，解析失败后为 `failed` 并提供 `error_message`。已有片段按文档内序号重新入库。文档 ID 对应的原始字节在原文生命周期内固定，预览可用 SHA-256 核对版本。

本地存储升级时把原有知识库资料归入默认库，原件、文档 ID 和分块索引继续使用。附件仍按会话隔离。归档知识库或文档会把资料从目录和检索范围移除，原始字节继续供历史聊天引用读取。文档级归档在批量操作中以事务提交。

## 鉴权与错误

桌面管理请求使用 `x-steel-desktop-token`。访客、REST API Key 和 MCP 发布各自使用 `Authorization: Bearer`。三类密钥只保存哈希，权限和有效期在请求时检查。服务监听回环地址，限制 `Host` 与 `Origin`，首次启动选取端口并保存供重启复用。

业务错误采用 `{code, detail}`。无效输入为 400 `invalid_input`，密钥错误为 401 `unauthorized`，超出授权范围为 403 `forbidden`，资源缺失或归属不匹配为 404 `not_found`，命名、状态、幂等键或版本冲突为 409 `conflict`。超出请求频率为 429 `rate_limited`，模型服务错误为 502 `upstream_error`。HTTP 框架拒绝语法无效或超过请求上限的输入。

## Wiki 与图谱

| 路径 | 方法 | 请求与结果 |
| --- | --- | --- |
| `/libraries/{library}/wiki` | GET、POST | 分页、关键词或正则搜索，或创建含来源的 Wiki 页面 |
| `/libraries/{library}/wiki/{page}` | GET、PUT、DELETE | 读取页面和反链，按 `expected_revision` 编辑或归档 |
| `/libraries/{library}/wiki/{page}/revisions` | GET | 分页查看历史版本，支持读取单个版本、差异和恢复 |
| `/libraries/{library}/wiki/{page}/source-chunks` | GET | 读取对应的来源片段和指纹 |
| `/libraries/{library}/wiki/folders` | GET、POST | 读取目录或创建，子路由支持重命名、移动与删除 |
| `/libraries/{library}/wiki/generate` | POST | 根据选定来源生成一个页面 |
| `/libraries/{library}/wiki/compile` | POST | 增量编译当前库或指定文档，返回后台任务 |
| `/libraries/{library}/wiki/issues` | GET | 检查并列出失效引用和来源问题，支持标记处理状态 |
| `/libraries/{library}/graph/wiki` | GET | 从已发布 Wiki 及其链接返回节点和边，支持方向、层数和邻居分页 |
| `/libraries/{library}/graph/folders` | GET | 按 Wiki 目录聚合链接关系 |
| `/libraries/{library}/graph/entities` | GET、POST | 读取实体图谱或提交增量抽取任务 |
| `/libraries/{library}/jobs` | GET | 查看编译和抽取进度。`/jobs/{job}/cancel` 和 `/jobs/{job}/resume` 接受 POST |

Wiki 修订、归档和来源同库校验在 Rust 端完成。生成可用已配置的对话模型，未配置时生成明确标注原文片段的摘录页。图谱实体抽取使用对话模型和已保存的实体、关系类型。抽取结果中的关系必须引用可回查的原文。桌面退出时未完成的编译和抽取任务可在后台任务面板继续。

## FAQ 与 Embedding

FAQ 知识库使用 `/libraries/{library}/faq` 管理标准问、答案、相似问法、反例、标签、启用和推荐状态。`/faq/preview` 校验 Excel、CSV 或 JSON 转换后的数据，`/faq/jobs` 提交追加、替换和重建索引。替换需提交预览返回的 `expected_snapshot`。更新与索引在同一事务提交。CSV 和 JSON 均可导出。`/faq/search` 使用 `vector` 选择向量或关键词模式，反例完全匹配时排除该条目。

`/embedding-model` 管理桌面 Embedding 模型，`/embedding-model/test` 测试连接，`/libraries/{library}/vector-index` 读取覆盖情况或构建索引。Embedding 服务采用 OpenAI 兼容接口，可配置本机服务。模型密钥保存在系统凭据库。文档和 FAQ 的向量保存在本机 SQLite，模型或正文改变时为当前内容重建索引。纯向量模式要求启用并配置 Embedding，混合模式若缺少向量能力则返回实际关键词模式和原因。

## 共享与 MCP

`/libraries/{library}/visibility` 管理公开范围，`/documents/{document}/visibility` 管理文档私有状态。`/libraries/{library}/members` 管理查看者、编辑者和管理员。`/spaces` 管理空间，`/libraries/{library}/space-shares` 向空间授予查看或编辑权限。独立成员授权与空间授权可叠加，空间权限取库授权和成员角色中较窄的一项。

访客在运行 Suna 的电脑上打开 `/shared-knowledge`，使用签发的密钥访问授权库。查看者可阅读和下载授权文档，编辑者可维护共享 Wiki 与 FAQ，管理员可用访客 API 管理库成员。公开库对已有共享凭据的访客开放。私有文档及其派生的 Wiki 页面不对访客、MCP 客户端或 REST API Key 开放。

`/mcp-publications` 管理发布、令牌有效期、轮换与撤销。发布的知识库、工具和限速独立配置。连接地址为 `/api/mcp/knowledge/{publication}`，支持 Streamable HTTP 的初始化、通知、工具列表和调用。默认工具用于读取和检索，写入及归档需显式授权。`/agents` 管理可选的只读问答 Agent，绑定发布时取两者工具授权的交集。`/api-keys` 签发单独的 REST 密钥，作用于 `/api/knowledge-access/libraries` 下的检索、文档和知识库管理接口。[MCP Streamable HTTP 规范](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
