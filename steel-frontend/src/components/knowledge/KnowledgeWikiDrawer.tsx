import { useEffect, useRef, useState } from "react";
import KnowledgeContent from './KnowledgeContent';
import remarkWikiLinks from "../../utils/remarkWikiLinks";
import { API_BASE } from "../../services/api";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import type { WikiGraphNode } from "../../services/knowledgeGraphApi";
import type { NeighborPageState } from "../../hooks/useWikiGraphData";
import type { WikiPage } from "./KnowledgeWikiEditor";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass } from "./KnowledgeSettingsForm";
import { SourceLocationLink } from "./SourceDocumentPreview";

export default function KnowledgeWikiDrawer({kb, pageId, node, neighbor, visibleNeighborCount = 0, busy, graphMode, centerSlug, onExpand, onLoadNeighbors, onClose, onOpenPage, onSelectPage}: {
  kb: KnowledgeBase;
  pageId: string;
  node?: WikiGraphNode;
  neighbor?: NeighborPageState;
  visibleNeighborCount?: number;
  busy?: boolean;
  graphMode?: "overview" | "ego";
  centerSlug?: string;
  onExpand?: () => void;
  onLoadNeighbors?: () => void;
  onClose: () => void;
  onOpenPage?: (id: string) => void;
  onSelectPage?: (id: string, slug: string, pageType?: string) => void;
}) {
  const [selected, setSelected] = useState(pageId);
  const [page, setPage] = useState<WikiPage | null>(null);
  const [error, setError] = useState("");
  const [refs, setRefs] = useState<NonNullable<WikiPage['chunk_refs']>>([]);
  const sourceRequest = useRef<AbortController | null>(null);
  useEffect(() => {setSelected(pageId);}, [pageId]);
  useEffect(() => {
    let active = true;
    // Keep previous page visible while the next one loads (avoids reader flash).
    setError("");setRefs([]);
    const path = `${kbPath(kb.id)}/wiki/${encodeURIComponent(selected)}`;
    void knowledgeRequest<WikiPage>(path)
      .then(value => { if (active) setPage(value); })
      .catch(error => {if (active) setError(error instanceof Error ? error.message : String(error));});
    return () => {active = false;sourceRequest.current?.abort();};
  }, [kb.id, selected]);
  const exhausted = Boolean(neighbor?.started && neighbor.cursor === null);
  const isCenter = Boolean(graphMode === "ego" && centerSlug && node?.slug === centerSlug);
  const neighborTotal = neighbor?.total ?? node?.neighbor_count ?? 0;
  const visible = Math.min(visibleNeighborCount, neighborTotal);
  const hasMoreNeighbors = Boolean(graphMode === "ego" && !exhausted &&
    (neighbor?.truncated ?? (node?.neighbors_truncated || neighborTotal > visible)));
  return <KnowledgeDialog title={page?.title || "图谱页面阅读"} drawer drawerWidth={480} onClose={onClose}>
    {error ? <p role="alert" className="text-red-600">{error}</p> : !page ? <p role="status">正在加载页面…</p> : <article className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{page.title}</h2>
          <p className="text-xs text-slate-500">{page.slug} · 版本 {page.revision}</p>
        </div>
        {page.page_type && <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-800">{page.page_type}</span>}
      </div>
      {node && <div className="rounded border bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{graphMode === "ego" ? "局部图" : "全库概览"}中的邻居 {visible} / {neighborTotal}</span>
          {hasMoreNeighbors && <span className="text-amber-700">仍有邻居未加载</span>}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {onExpand && !isCenter && <button type="button" className={buttonClass} disabled={busy} onClick={onExpand}>
            {graphMode === "ego" ? "切换为中心" : "进入局部图"}
          </button>}
          {onLoadNeighbors && hasMoreNeighbors && <button type="button" className={buttonClass} disabled={busy || neighbor?.busy}
            onClick={onLoadNeighbors}>{neighbor?.busy ? "加载中…" : "加载更多邻居"}</button>}
        </div>
      </div>}
      {page.summary && <p aria-label="页面摘要" className="wiki-reader-lead">{page.summary}</p>}
      {onOpenPage && <button type="button" className={buttonClass} onClick={() => onOpenPage(page.id)}>在Wiki中打开</button>}
      <div className="wiki-reader-body"><KnowledgeContent content={page.content} remarkPlugins={[remarkWikiLinks]} components={{img: ({src, alt}) => {
        const url = src && /^https?:\/\//i.test(src) ? src : src && page.sources.length === 1 && !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(src)
          ? `${API_BASE}/api/knowledge-workspace${kbPath(kb.id)}/documents/${encodeURIComponent(page.sources[0].document_id)}/image?path=${encodeURIComponent(src)}` : "";
        return url ? <img src={url} alt={alt || "Wiki图片"} loading="lazy" referrerPolicy="no-referrer"/> : <span>{alt || "图片"}</span>;
      }, a: ({href, children}) => {
        if (!href?.startsWith("#wiki=")) return <a href={href} rel="noopener noreferrer">{children}</a>;
        let slug = "";try {slug = decodeURIComponent(href.slice(6));} catch {return <span>{children}</span>;}
        return <button type="button" className="wiki-link" onClick={() => {
           void knowledgeRequest<WikiPage>(`${kbPath(kb.id)}/wiki-by-slug/${slug.split("/").map(encodeURIComponent).join("/")}`).then(target => {
             setSelected(target.id);
             onSelectPage?.(target.id, target.slug, target.page_type);
           }).catch(error => setError(error instanceof Error ? error.message : String(error)));
        }}>{children}</button>;
      }}}/></div>
      <section aria-label="引用此页面" className="wiki-reader-footer"><h3 className="wiki-reader-footer-label">引用此页面</h3>{page.backlinks?.map(link => <button key={link.id} type="button" className="wiki-link mb-2 block text-left" onClick={() => {
        void knowledgeRequest<WikiPage>(`${kbPath(kb.id)}/wiki/${encodeURIComponent(link.id)}`).then(target => {
          setSelected(target.id);
          onSelectPage?.(target.id, target.slug, target.page_type);
        }).catch(reason => setError(reason instanceof Error ? reason.message : String(reason)));
      }}>{link.title}</button>)}</section>
    </article>}
    {page?.chunk_refs?.length ? <section aria-label="原文引用" className="mt-4 border-t pt-3">
      <button type="button" className={buttonClass} onClick={() => {
        const id = page.id;
        sourceRequest.current?.abort();
        const controller = new AbortController();
        sourceRequest.current = controller;
        void knowledgeRequest<{chunks: NonNullable<WikiPage['chunk_refs']>}>(`${kbPath(kb.id)}/wiki/${encodeURIComponent(id)}/source-chunks`, 'GET', undefined, {signal: controller.signal})
          .then(value => {if (!controller.signal.aborted) setRefs(value.chunks);})
          .catch(reason => {if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));});
      }}>查看来源分块证据</button>
      {refs.map((ref, index) => <blockquote key={index} className="mt-2 rounded border-l-2 border-emerald-300 bg-slate-50 p-2 text-sm">
        <p>{ref.quote}</p><SourceLocationLink reference={{knowledge_base_id: kb.id, document_id: ref.document_id, source_locators: ref.source_locators}}/>
      </blockquote>)}
    </section> : null}
  </KnowledgeDialog>;
}
