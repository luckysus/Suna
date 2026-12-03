import { useState } from "react";
import { Search } from "lucide-react";
import {
  kbPath,
  knowledgeRequest,
  type KnowledgeBase,
} from "../../services/knowledgeWorkspace";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";
import { SourceLocationLink } from "./SourceDocumentPreview";
import type { SourceReference } from "../../types/sourceLocations";
import { API_BASE } from "../../services/api";

type Result = SourceReference & {
  paper_name: string;
  content: string;
  similarity_score?: number;
  header_path?: string;
  source_type?: string;
  vector_score?: number;
  lexical_score?: number;
  rerank_score?: number | null;
};
type SearchResponse = {
  success: true;
  literature_results: Result[];
  image_results: {image_path: string; caption?: string; paper_name?: string; similarity_score: number; rerank_score: number | null; knowledge_base_id?: string; document_id?: string}[];
  elapsed_ms: number;
  requested_mode: "hybrid" | "keyword" | "vector";
  retrieval_mode: "hybrid" | "keyword" | "vector";
  rerank_requested: boolean;
  reranked: boolean;
  degraded: boolean;
  diagnostics: { code: "embedding_keyword_fallback" | "reranker_skipped" | "image_reranker_skipped"; message: string }[];
};
const modeLabels = { hybrid: "混合检索", keyword: "关键词检索", vector: "向量检索" } as const;
export default function KnowledgeSearchPanel({ kb }: { kb: KnowledgeBase }) {
  const [query, setQuery] = useState(""),
    [mode, setMode] = useState("hybrid"),
    [topK, setTopK] = useState(10);
  const [rerank, setRerank] = useState(false), [threshold, setThreshold] = useState(-10), [elapsed, setElapsed] = useState(0);
  const [results, setResults] = useState<Result[] | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [runInfo, setRunInfo] = useState<Pick<SearchResponse, "requested_mode" | "retrieval_mode" | "rerank_requested" | "reranked" | "degraded" | "diagnostics"> | null>(null);
  const [images, setImages] = useState<SearchResponse['image_results']>([]);
  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-500">
        在当前知识库的已入库内容中测试检索效果。
      </p>
      <form
        className="flex flex-wrap gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          setResults(null);
          setImages([]);
          setRunInfo(null);
          try {
            const data = await knowledgeRequest<SearchResponse>(`${kbPath(kb.id)}/search`, "POST", { query, top_k: topK, mode, rerank, score_threshold: threshold });
            setResults(data.literature_results);
            setImages(data.image_results);
            setElapsed(data.elapsed_ms);
            setRunInfo(data);
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          name="kb_test_query"
          type="search"
          autoComplete="off"
          aria-label="检索问题"
          required
          maxLength={2000}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="输入测试问题…"
          className={`${inputClass} min-w-48 flex-1`}
        />
        <AppSelect
          aria-label="检索模式"
          className="w-36"
          triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium"
          value={mode}
          onChange={setMode}
          options={[{ value: "hybrid", label: "混合检索" }, { value: "keyword", label: "关键词检索" }, { value: "vector", label: "向量检索" }]}
        />
        <label className="flex items-center gap-2 text-sm">
          条数
          <input
            name="kb_test_top_k"
            autoComplete="off"
            aria-label="返回条数"
            type="number"
            min={1}
            max={50}
            required
            value={topK}
            onChange={(e) => setTopK(Number(e.target.value))}
            className={`${inputClass} !w-20 tabular-nums`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">最低得分<input name="kb_test_threshold" autoComplete="off" aria-label="最低检索得分" type="number" min={-10} max={10} step={0.01} required className={`${inputClass} !w-24 tabular-nums`} value={threshold} onChange={event => setThreshold(Number(event.target.value))}/></label>
        <label className="flex items-center gap-2 text-sm"><input name="kb_test_rerank" type="checkbox" checked={rerank} onChange={event => setRerank(event.target.checked)}/>启用重排</label>
        <button type="submit" disabled={busy} className={primaryClass}>
          <Search size={16} aria-hidden="true" />
          {busy ? "检索中…" : "测试"}
        </button>
      </form>
      {error && (
        <p role="alert" aria-live="polite" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {results && (
        <div className="space-y-2">
          <p className="text-xs tabular-nums text-slate-500">
            检索到 {results.length} 条文本、{images.length} 张图片 · 耗时 {elapsed} ms
            {runInfo && ` · ${runInfo.requested_mode !== runInfo.retrieval_mode ? `${modeLabels[runInfo.requested_mode]}降级为${modeLabels[runInfo.retrieval_mode]}` : modeLabels[runInfo.retrieval_mode]}`}
            {runInfo?.reranked ? " · 已重排" : runInfo?.rerank_requested ? " · 无候选项可重排" : ""}
          </p>
          {runInfo?.degraded && (
            <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {runInfo.diagnostics.map((diagnostic) => <p key={diagnostic.code}>{diagnostic.message}</p>)}
            </div>
          )}
        </div>
      )}
      {results?.map((result, index) => (
        <article key={index} className="rounded-lg border p-4">
          <div className="flex items-center justify-between gap-4">
            <h3 className="text-sm font-semibold">{result.paper_name}</h3>
            {result.similarity_score !== undefined && (
              <span className="text-xs tabular-nums text-emerald-700">
                得分 {result.similarity_score.toFixed(4)}
              </span>
            )}
          </div>
          <p className="mt-2 text-xs text-slate-400">{result.header_path}</p>
          <p className="mt-2 text-xs tabular-nums text-slate-500">{result.source_type} · 向量 {result.vector_score?.toFixed(4) ?? "—"} · 词法 {result.lexical_score?.toFixed(4) ?? "—"} · 重排 {result.rerank_score?.toFixed(4) ?? (runInfo?.rerank_requested ? "未执行" : "未启用")}</p>
          <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
            {result.content}
          </p>
          <SourceLocationLink reference={result}/>
        </article>
      ))}
      {images.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="图片检索结果">{images.map(image => <article key={image.image_path} className="overflow-hidden rounded-lg border">
        <img loading="lazy" width={320} height={256} src={`${API_BASE}/api/knowledge-workspace/${encodeURIComponent(kb.id)}/files?file_path=${encodeURIComponent(image.image_path)}`} alt={image.caption || '文档图片'} className="max-h-64 w-full h-auto bg-slate-50 object-contain"/>
        <div className="space-y-2 p-3 text-sm"><p className="font-medium">{image.paper_name}</p><p className="whitespace-pre-wrap text-slate-600">{image.caption}</p><p className="text-xs tabular-nums text-emerald-700">得分 {image.similarity_score.toFixed(4)}{image.rerank_score !== null ? ' · 已重排' : ''}</p><SourceLocationLink reference={image}/></div>
      </article>)}</div>}
    </div>
  );
}
