import type { SimulationNodeDatum } from "d3-force";
import {
  UNCATEGORIZED_FOLDER,
  type WikiFolderGraphPayload,
  type WikiGraphEdge,
  type WikiGraphMeta,
  type WikiGraphNode,
  type WikiGraphPayload,
  type WikiPageFolderRef,
} from "../services/knowledgeGraphApi";

/** 纯函数层：颜色/半径/边宽映射、图谱合并、目录聚合归一化与 SVG 节点硬上限。 */
export { UNCATEGORIZED_FOLDER };

/** SVG 渲染硬上限；超过后只渲染度数最高的节点并提示切换目录视图。 */
export const MAX_SVG_NODES = 1500;

export const graphColors = {
  summary: "#3b82f6",
  entity: "#16a34a",
  concept: "#cc785c",
  index: "#8a7a6c",
  synthesis: "#0ea5e9",
  comparison: "#dc2626",
};
const entityColors = ["#0f766e", "#7c3aed", "#b45309", "#be123c", "#0369a1", "#4d7c0f"];
const folderPalette = [graphColors.summary, graphColors.entity, graphColors.concept, graphColors.synthesis, graphColors.comparison];

export const nodeColor = (type: string, index = 0) =>
  graphColors[type as keyof typeof graphColors] || entityColors[index % entityColors.length];

export const folderColor = (id: string, index = 0) =>
  id === UNCATEGORIZED_FOLDER ? graphColors.index : folderPalette[index % folderPalette.length];

export type GraphNodeData = WikiGraphNode & {
  page_count?: number;
  folder_path?: string;
  /** bloom 代际；0/缺省为初始图，越大越新，超限时优先淘汰旧代。 */
  bloom_gen?: number;
};
export type PositionedNode = SimulationNodeDatum & GraphNodeData;

export type GraphSnapshot = {
  /** "page" 为页面级图，"folder" 为目录聚合图。 */
  kind: "page" | "folder";
  nodes: GraphNodeData[];
  edges: WikiGraphEdge[];
  meta: WikiGraphMeta;
  /** 为真时布局复用上一帧坐标（展开/增量加载邻居），不重新适应屏幕。 */
  preserve: boolean;
  /** bloom 时新节点出生锚点。 */
  anchorSlug?: string;
};

export const isFolderNode = (node: GraphNodeData) => node.page_count !== undefined;

/** 页面节点按链接数、目录节点按 page_count 映射半径。 */
export const nodeRadius = (node: GraphNodeData) =>
  isFolderNode(node)
    ? Math.min(42, 14 + Math.sqrt(Math.max(0, node.page_count ?? 0)) * 3.2)
    : Math.max(5, Math.min(20, 4 + Math.sqrt(Math.max(0, node.link_count)) * 1.8));

/** 目录边按跨目录链接数映射边宽；页面边保持 1px。 */
export const edgeWidth = (edge: WikiGraphEdge) =>
  edge.edge_count === undefined ? 1.4 : Math.min(7, 1.4 + Math.log2(Math.max(1, edge.edge_count)) * 1.6);

export const edgeStroke = (edge: WikiGraphEdge) =>
  edge.link_status === "broken" ? "#dc2626" : edge.link_status === "redirect" ? "#d97706" : "#c4b5a5";

export const edgeKey = (edge: WikiGraphEdge) => `${edge.source}\u0000${edge.target}`;

export const emptySnapshot = (kind: "page" | "folder" = "page"): GraphSnapshot => ({
  kind,
  nodes: [],
  edges: [],
  meta: {total: 0, returned: 0, truncated: false},
  preserve: false,
});

/** 合并增量结果：以 slug 去重，新数据（度数/截断标记）覆盖旧数据。 */
export function mergeGraph(
  previous: {nodes: GraphNodeData[]; edges: WikiGraphEdge[]; meta: WikiGraphMeta},
  incoming: {nodes: GraphNodeData[]; edges: WikiGraphEdge[]; meta: WikiGraphMeta},
): {nodes: GraphNodeData[]; edges: WikiGraphEdge[]; meta: WikiGraphMeta} {
  const nodes = new Map(previous.nodes.map(node => [node.slug, node]));
  incoming.nodes.forEach(node => {
    const old = nodes.get(node.slug);
    nodes.set(node.slug, old ? {...old, ...node} : node);
  });
  const edges = new Map<string, WikiGraphEdge>();
  [...previous.edges, ...incoming.edges].forEach(edge => edges.set(edgeKey(edge), edge));
  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    meta: {...previous.meta, ...incoming.meta, returned: nodes.size},
  };
}

/** 目录聚合响应归一化为统一的渲染快照。 */
export function folderSnapshot(payload: WikiFolderGraphPayload): GraphSnapshot {
  return {
    kind: "folder",
    nodes: payload.nodes.map(folder => ({
      id: folder.id,
      slug: folder.id,
      title: folder.id === UNCATEGORIZED_FOLDER ? "未分类" : folder.name || folder.path || folder.id,
      page_type: "folder",
      link_count: folder.edge_count,
      in_degree: folder.in_degree,
      out_degree: folder.out_degree,
      neighbors_truncated: false,
      page_count: folder.page_count,
      folder_path: folder.id === UNCATEGORIZED_FOLDER ? "" : folder.path,
    })),
    edges: payload.edges.map(edge => ({...edge})),
    meta: {
      mode: "folders",
      total: payload.meta.folder_count,
      returned: payload.nodes.length,
      truncated: false,
      indexed_revision_stale: payload.meta.indexed_revision_stale,
    },
    preserve: false,
  };
}

/** 双击目录节点后，把页面级图裁剪到该目录（后端无目录过滤参数，按页面 folder 字段派生）。 */
export function folderScopedSnapshot(
  payload: WikiGraphPayload,
  pages: WikiPageFolderRef[],
  folderPath: string,
): GraphSnapshot {
  const scoped = new Set(pages.filter(page => (page.folder || "") === folderPath).map(page => page.slug));
  const nodes = payload.nodes.filter(node => scoped.has(node.slug));
  const slugs = new Set(nodes.map(node => node.slug));
  return {
    kind: "page",
    nodes,
    edges: payload.edges.filter(edge => slugs.has(edge.source) && slugs.has(edge.target)),
    meta: {
      ...payload.meta,
      total: scoped.size,
      returned: nodes.length,
      truncated: nodes.length < scoped.size,
    },
    preserve: false,
  };
}

/** SVG 硬上限：保留度数最高的 limit 个节点，并裁掉悬空边。 */
export function limitGraph(nodes: GraphNodeData[], edges: WikiGraphEdge[], limit = MAX_SVG_NODES) {
  const present = new Set(nodes.map(node => node.slug));
  const connected = edges.filter(edge => present.has(edge.source) && present.has(edge.target));
  if (nodes.length <= limit) return {nodes, edges: connected, dropped: 0};
  const kept = [...nodes]
    .sort((left, right) => (right.link_count || 0) - (left.link_count || 0) || left.slug.localeCompare(right.slug))
    .slice(0, limit);
  const slugs = new Set(kept.map(node => node.slug));
  return {
    nodes: kept,
    edges: connected.filter(edge => slugs.has(edge.source) && slugs.has(edge.target)),
    dropped: nodes.length - kept.length,
  };
}

/** 按 bloom 代际 LRU 淘汰：先踢旧代、低度数，保护集合永不删除。 */
export function evictBloomOverflow(
  nodes: GraphNodeData[],
  edges: WikiGraphEdge[],
  protect: Set<string>,
  limit = MAX_SVG_NODES,
) {
  const present = new Set(nodes.map(node => node.slug));
  const connected = edges.filter(edge => present.has(edge.source) && present.has(edge.target));
  if (nodes.length <= limit) return {nodes, edges: connected, dropped: 0};
  const removable = nodes
    .filter(node => !protect.has(node.slug))
    .sort((left, right) => {
      const generation = (left.bloom_gen ?? 0) - (right.bloom_gen ?? 0);
      if (generation) return generation;
      return (left.link_count || 0) - (right.link_count || 0) || left.slug.localeCompare(right.slug);
    });
  const dropCount = Math.min(removable.length, nodes.length - limit);
  const dropped = new Set(removable.slice(0, dropCount).map(node => node.slug));
  const kept = nodes.filter(node => !dropped.has(node.slug));
  const slugs = new Set(kept.map(node => node.slug));
  return {
    nodes: kept,
    edges: connected.filter(edge => slugs.has(edge.source) && slugs.has(edge.target)),
    dropped: dropped.size,
  };
}

/** 增量合并并打上 bloom 代际，必要时按代际淘汰到 SVG 上限。 */
export function mergeBloomGraph(
  previous: {nodes: GraphNodeData[]; edges: WikiGraphEdge[]; meta: WikiGraphMeta},
  incoming: {nodes: GraphNodeData[]; edges: WikiGraphEdge[]; meta: WikiGraphMeta},
  generation: number,
  protect: Iterable<string>,
  limit = MAX_SVG_NODES,
) {
  const previousSlugs = new Set(previous.nodes.map(node => node.slug));
  const merged = mergeGraph(previous, incoming);
  const tagged = merged.nodes.map(node =>
    previousSlugs.has(node.slug) ? node : {...node, bloom_gen: generation});
  const protectedSlugs = new Set([...protect].filter(Boolean));
  const limited = evictBloomOverflow(tagged, merged.edges, protectedSlugs, limit);
  return {
    nodes: limited.nodes,
    edges: limited.edges,
    meta: {...merged.meta, returned: limited.nodes.length, truncated: merged.meta.truncated || limited.dropped > 0},
    dropped: limited.dropped,
  };
}
