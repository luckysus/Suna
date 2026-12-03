import type { GraphSourceMode, WikiGraphEdge } from "../../services/knowledgeGraphApi";
import type { NeighborPageState } from "../../hooks/useWikiGraphData";
import { isFolderNode, type GraphNodeData, type PositionedNode } from "../../utils/wikiGraphModel";
import { wikiTypes } from "./KnowledgeWikiEditor";
import { buttonClass } from "./KnowledgeSettingsForm";
import { SourceLocationLink } from "./SourceDocumentPreview";

const action = buttonClass + " min-h-8";

/** 节点详情：度数、邻居截断反馈与邻居游标分页入口。 */
export function KnowledgeGraphNodeDetails({
  node, mode, kind, busy, neighbor, onExpand, onFocus, onRead, onEnterFolder, onLoadNeighbors, onClose,
}: {
  node: PositionedNode;
  mode: GraphSourceMode;
  kind: "page" | "folder";
  busy: boolean;
  neighbor?: NeighborPageState;
  onExpand: () => void;
  onFocus: () => void;
  onRead: () => void;
  onEnterFolder: () => void;
  onLoadNeighbors: () => void;
  onClose: () => void;
}) {
  const folderNode = isFolderNode(node);
  const total = node.in_degree !== undefined && node.out_degree !== undefined
    ? node.in_degree + node.out_degree
    : node.link_count;
  const exhausted = Boolean(neighbor?.started) && neighbor?.cursor === null;
  return <aside className="space-y-2 rounded border p-3 text-sm"
    aria-label={folderNode ? "Wiki目录详情" : mode === "wiki" ? "Wiki节点详情" : "实体节点详情"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="min-w-0 break-words">
        {node.title}
        <span className="ml-2 font-normal text-slate-500">
          {folderNode ? `目录 · ${node.page_count} 页` : mode === "wiki"
            ? wikiTypes[node.page_type as keyof typeof wikiTypes] || node.page_type
            : node.page_type}
        </span>
      </strong>
      <button type="button" className={action} onClick={onClose}>关闭详情</button>
    </div>
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {node.in_degree !== undefined && <div className="flex gap-1">
        <dt>入边</dt><dd className="font-medium text-slate-800">{node.in_degree}</dd>
      </div>}
      {node.out_degree !== undefined && <div className="flex gap-1">
        <dt>出边</dt><dd className="font-medium text-slate-800">{node.out_degree}</dd>
      </div>}
      <div className="flex gap-1"><dt>总链接</dt><dd className="font-medium text-slate-800">{total}</dd></div>
      {node.folder_path !== undefined && <div className="flex gap-1">
        <dt>路径</dt><dd className="font-medium text-slate-800">{node.folder_path || "（未分类）"}</dd>
      </div>}
    </dl>
    {node.neighbors_truncated && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
      该节点邻居过多，当前视图已截断，请使用下方“加载更多邻居”逐页补全。
    </p>}
    {neighbor?.started && <p className="text-xs text-slate-500">
      已加载邻居 {neighbor.loaded} / {neighbor.total}
      {neighbor.truncated ? "，仍有更多邻居未加载" : exhausted ? "，已全部加载" : ""}
    </p>}
    <div className="flex flex-wrap gap-2">
      {folderNode && <button type="button" className={action} disabled={busy} onClick={onEnterFolder}>
        进入该目录的页面级图
      </button>}
      {!folderNode && <button type="button" className={action} disabled={busy} onClick={onExpand}>展开邻居</button>}
      {!folderNode && <button type="button" className={action} disabled={busy} onClick={onFocus}>仅查看此子图</button>}
      {!folderNode && mode === "wiki" && kind === "page" && <button type="button" className={action}
        disabled={busy || neighbor?.busy || exhausted} onClick={onLoadNeighbors}>
        {neighbor?.busy ? "加载中…" : exhausted ? "邻居已全部加载" : "加载更多邻居"}
      </button>}
      {!folderNode && mode === "wiki" && <button type="button" className={action} onClick={onRead}>阅读Wiki页面</button>}
    </div>
  </aside>;
}

/** 实体图谱的来源文档与关系证据。 */
export function KnowledgeGraphEntitySources({
  kbId, node, edges, bySlug, onPreview, onClose,
}: {
  kbId: string;
  node: GraphNodeData;
  edges: WikiGraphEdge[];
  bySlug: Map<string, PositionedNode>;
  onPreview: (documentId: string, title: string) => void;
  onClose: () => void;
}) {
  if (!node.sources) return null;
  return <aside className="space-y-2 rounded border bg-slate-50 p-3 text-sm" aria-label="实体来源">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong className="min-w-0 break-words">{node.title}</strong>
      <button type="button" className={action} onClick={onClose}>关闭来源</button>
    </div>
    {node.sources.map(source => <div key={source.document_id}>
      <button type="button" className="min-h-8 text-left text-emerald-700 underline"
        onClick={() => onPreview(source.document_id, source.title)}>{source.title}</button>
      <p>{source.description}</p>
      {source.chunk_refs?.map((ref, index) => <blockquote key={`${ref.chunk_id}-${index}`}
        className="my-2 border-l-2 border-emerald-300 pl-2 text-xs text-slate-500">
        分块 {ref.chunk_id}：{ref.quote}
        <div className="mt-1"><SourceLocationLink reference={{knowledge_base_id: kbId, document_id: source.document_id, source_locators: ref.source_locators}}/></div>
      </blockquote>)}
    </div>)}
    {edges.filter(edge => edge.source === node.slug || edge.target === node.slug).map(edge =>
      <p key={`${edge.source}-${edge.target}`}>
        {bySlug.get(edge.source)?.title} — {edge.label} → {bySlug.get(edge.target)?.title}
        <span className="block text-slate-500">原文：{edge.evidence}</span>
      </p>)}
  </aside>;
}
