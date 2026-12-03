import { API_BASE } from "./api";
import { knowledgeRequest } from "./knowledgeWorkspace";

export const mcpToolLabels = {
  list_knowledge_bases: "查看授权知识库", search_knowledge: "检索知识", list_documents: "文档列表",
  read_document: "阅读文档", list_faq: "阅读问答", list_wiki_pages: "Wiki 目录", search_wiki: "Wiki 搜索",
  read_wiki_page: "阅读 Wiki", read_wiki_sources: "回溯 Wiki 来源", wiki_graph: "Wiki 图谱",
  grep_chunks: "原文分块搜索", ask: "知识库问答", add_document: "新增文档", update_document: "修改文档", delete_document: "删除文档",
};
export type McpToolName = keyof typeof mcpToolLabels;
export const mcpWriteTools = new Set<McpToolName>(["add_document", "update_document", "delete_document"]);
export type McpPublicationSettings = { name: string; knowledge_base_ids: string[]; allowed_tools: McpToolName[]; enabled: boolean; requests_per_minute: number; default_agent_id: string };
export type McpAgent = {id: string; name: string; description: string};
export const listMcpAgents = () => knowledgeRequest<{agents: McpAgent[]}>('/mcp-agents');
export type McpPublication = McpPublicationSettings & {
  id: string; creator_user_id: number; token_prefix: string; expires_at: string;
  last_used_at: string | null; revision: number; created_at: string; updated_at: string; endpoint_path: string;
  status: "active" | "invalid" | "disabled" | "expired"; invalid_reasons: string[];
};
export type McpPublicationSecret = { publication: McpPublication; token: string };
const path = (id?: string) => `/mcp-publications${id ? `/${encodeURIComponent(id)}` : ""}`;
export const listMcpPublications = () => knowledgeRequest<{publications: McpPublication[]}>(path());
export const createMcpPublication = (settings: McpPublicationSettings, days: number) =>
  knowledgeRequest<McpPublicationSecret>(path(), "POST", {...settings, expires_in_days: days});
export const updateMcpPublication = (id: string, settings: McpPublicationSettings, revision: number) =>
  knowledgeRequest<McpPublication>(path(id), "PUT", {...settings, expected_revision: revision});
export const rotateMcpToken = (id: string, revision: number, days: number) =>
  knowledgeRequest<McpPublicationSecret>(`${path(id)}/rotate-token`, "POST", {expected_revision: revision, expires_in_days: days});
export const deleteMcpPublication = (id: string, revision: number) =>
  knowledgeRequest(`${path(id)}?expected_revision=${revision}`, "DELETE");

export function mcpClientConfig(publication: McpPublication, token: string, format: "cursor" | "claude-code" | "claude-desktop") {
  const url = new URL(`${API_BASE}${publication.endpoint_path}`, window.location.origin).href;
  const key = `steel-${publication.id.slice(0, 8)}`;
  const authorization = `Authorization: Bearer ${token || "<YOUR_MCP_TOKEN>"}`;
  if (format === "claude-code") {
    const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;
    return `claude mcp add --transport http ${key} ${quote(url)} --header ${quote(authorization)}`;
  }
  return JSON.stringify({mcpServers: {[key]: format === "cursor"
    ? {url, headers: {Authorization: `Bearer ${token || "<YOUR_MCP_TOKEN>"}`}}
    : {command: "npx", args: ["-y", "mcp-remote", url, "--header", authorization]}}}, null, 2);
}
