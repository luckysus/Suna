import { kbPath, knowledgeRequest } from "./knowledgeWorkspace";
import type { SourceLocator } from "../types/sourceLocations";

/** Wiki 图谱相关的服务层契约：路径构造 + 单一取数入口，组件不直接发请求。 */
export type GraphDirection = "in" | "out" | "both";
export type GraphViewMode = "page" | "folder";
export type GraphSourceMode = "wiki" | "entity";
export type WikiLinkStatus = "active" | "redirect" | "broken";

export const NEIGHBOR_PAGE_SIZE = 50;
export const UNCATEGORIZED_FOLDER = "__uncategorized__";

export type WikiEntityChunkRef = {chunk_id: string; quote: string; source_locators?: SourceLocator[]};
export type WikiEntitySource = {
  document_id: string;
  title: string;
  description: string;
  chunk_refs?: WikiEntityChunkRef[];
};

export type WikiGraphNode = {
  id: string;
  slug: string;
  title: string;
  page_type: string;
  link_count: number;
  neighbor_count?: number;
  familiar?: boolean;
  in_degree?: number;
  out_degree?: number;
  neighbors_truncated?: boolean;
  sources?: WikiEntitySource[];
};

export type WikiGraphEdge = {
  source: string;
  target: string;
  link_label?: string | null;
  link_status?: WikiLinkStatus;
  label?: string;
  evidence?: string;
  document_id?: string;
  edge_count?: number;
};

export type WikiGraphMeta = {
  mode?: string;
  center?: string | null;
  depth?: number;
  direction?: GraphDirection;
  total: number;
  returned: number;
  truncated: boolean;
  next_cursor?: string | null;
  indexed_revision_stale?: boolean;
  stale_documents?: number;
};

export type WikiGraphPayload = {nodes: WikiGraphNode[]; edges: WikiGraphEdge[]; meta: WikiGraphMeta};

export type WikiGraphNeighborsPayload = {
  center: WikiGraphNode;
  nodes: WikiGraphNode[];
  edges: WikiGraphEdge[];
  next_cursor: string | null;
  truncated: boolean;
  meta: {
    direction: GraphDirection;
    returned: number;
    total: number;
    next_cursor: string | null;
    truncated: boolean;
    indexed_revision_stale: boolean;
  };
};

export type WikiFolderGraphNode = {
  id: string;
  parent_id: string;
  name: string;
  path: string;
  depth: number;
  page_count: number;
  in_degree: number;
  out_degree: number;
  edge_count: number;
};

export type WikiFolderGraphMeta = {
  page_count: number;
  folder_count: number;
  edge_count: number;
  indexed_revision_stale: boolean;
};

export type WikiFolderGraphPayload = {
  nodes: WikiFolderGraphNode[];
  edges: {source: string; target: string; edge_count: number}[];
  meta: WikiFolderGraphMeta;
};

export type WikiPageFolderRef = {id: string; slug: string; title: string; page_type: string; folder?: string};
export type WikiPageListPayload = {pages: WikiPageFolderRef[]; total: number; next_offset: number | null};
export type WikiGraphSearchPayload = {pages: WikiGraphNode[]; total: number; next_offset: number | null};

export type WikiGraphParams = {
  center?: string;
  depth?: number;
  limit?: number;
  types?: string[];
  direction?: GraphDirection;
};

/** 参数顺序保持确定，查询串同时充当去重键与缓存键。 */
function graphQuery(params: WikiGraphParams, withDirection: boolean) {
  const query = new URLSearchParams();
  query.set("limit", String(params.limit ?? 500));
  query.set("depth", String(params.depth ?? 1));
  if (params.center) query.set("center", params.center);
  if (withDirection) query.set("direction", params.direction ?? "both");
  [...new Set(params.types ?? [])].sort().forEach(type => query.append("types", type));
  return query.toString();
}

export const wikiGraphPath = (kbId: string, params: WikiGraphParams) =>
  `${kbPath(kbId)}/wiki-graph?${graphQuery(params, true)}`;

export const entityGraphPath = (kbId: string, params: WikiGraphParams) =>
  `${kbPath(kbId)}/entity-graph?${graphQuery(params, true)}`;

export const entityGraphSearchPath = (
  kbId: string,
  params: {q: string; types?: string[]; offset?: number; limit?: number; direction?: GraphDirection},
) => {
  const query = new URLSearchParams({
    query: params.q,
    depth: "0",
    direction: params.direction ?? "both",
    node_limit: String(params.limit ?? 20),
    offset: String(params.offset ?? 0),
  });
  // Backend ignores offset for entity search; keep for caller pagination bookkeeping.
  [...new Set(params.types ?? [])].sort().forEach(type => query.append("types", type));
  return `${kbPath(kbId)}/entity-graph/search?${query}`;
};

export const wikiGraphNeighborsPath = (
  kbId: string,
  params: {center: string; direction: GraphDirection; cursor?: string; limit?: number; types?: string[]},
) => {
  const query = new URLSearchParams({
    center: params.center,
    direction: params.direction,
    limit: String(params.limit ?? NEIGHBOR_PAGE_SIZE),
  });
  if (params.cursor) query.set("cursor", params.cursor);
  [...new Set(params.types ?? [])].sort().forEach(type => query.append("types", type));
  return `${kbPath(kbId)}/wiki-graph-neighbors?${query}`;
};

export const wikiFolderGraphPath = (kbId: string) => `${kbPath(kbId)}/wiki-graph-folders`;

export const wikiPageListPath = (kbId: string, folder: string, offset: number) =>
  `${kbPath(kbId)}/wiki?${new URLSearchParams({folder, offset: String(offset), limit: "200"})}`;

export const wikiGraphSearchPath = (
  kbId: string,
  params: {q: string; types?: string[]; offset?: number; limit?: number},
) => {
  const query = new URLSearchParams({
    q: params.q,
    offset: String(params.offset ?? 0),
    limit: String(params.limit ?? 20),
  });
  [...new Set(params.types ?? [])].sort().forEach(type => query.append("types", type));
  return `${kbPath(kbId)}/wiki-graph-search?${query}`;
};

/** 所有图谱读取都走这里，便于统一挂载 AbortSignal。 */
export function requestGraph<T>(path: string, signal?: AbortSignal) {
  return knowledgeRequest<T>(path, "GET", undefined, {signal});
}

export const documentPreviewPath = (kbId: string, documentId: string) =>
  `${kbPath(kbId)}/documents/${encodeURIComponent(documentId)}/preview`;
