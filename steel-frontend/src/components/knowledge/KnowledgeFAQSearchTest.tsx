import { useState } from "react";
import { Search } from "lucide-react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import { isSteelDesktop } from "../../desktop/api";

type SearchResult = {
  paper_name?: string;
  content: string;
  similarity_score?: number;
  vector_score?: number;
};

export default function KnowledgeFAQSearchTest({kb, onClose}: {kb: KnowledgeBase; onClose: () => void}) {
  const [query, setQuery] = useState("");
  const [threshold, setThreshold] = useState(0);
  const [topK, setTopK] = useState(10);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [mode, setMode] = useState(!isSteelDesktop() || kb.vector_enabled ? "vector" : "keyword");

  return <KnowledgeDialog title="FAQ 检索测试" wide onClose={() => {if (!busy) onClose();}}>
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault();
      setBusy(true);
      setError("");
      setResults(null);
      try {
        const result = await knowledgeRequest<{literature_results?: SearchResult[]; elapsed_ms?: number}>(
          `${kbPath(kb.id)}/faq/search`,
          "POST",
          {query, top_k: topK, mode, score_threshold: threshold},
        );
        setResults(result.literature_results || []);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        setBusy(false);
      }
    }}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-56 flex-1 text-sm">测试问题<input autoFocus required maxLength={2000} className={`${inputClass} mt-2`} value={query} onChange={event => setQuery(event.target.value)} placeholder="输入要检索的问题"/></label>
        {isSteelDesktop() && <label className="text-sm">检索模式<select className={`${inputClass} mt-2`} value={mode} onChange={event => setMode(event.target.value)}><option value="keyword">关键词</option><option value="vector" disabled={!kb.vector_enabled}>向量</option></select></label>}
        <label className="text-sm">最低相似度<input type="number" min={0} max={1} step={0.01} className={`${inputClass} mt-2 !w-28`} value={threshold} onChange={event => setThreshold(Math.min(1, Math.max(0, Number(event.target.value) || 0)))}/></label>
        <label className="text-sm">返回条数<input type="number" min={1} max={50} className={`${inputClass} mt-2 !w-24`} value={topK} onChange={event => setTopK(Math.min(50, Math.max(1, Number(event.target.value) || 1)))}/></label>
        <button className={primaryClass} disabled={busy}><Search size={16}/>{busy ? "检索中…" : "开始检索"}</button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {results && <section aria-label="FAQ检索结果" className="space-y-3"><p className="text-sm text-slate-500">返回 {results.length} 条匹配问答</p>{results.length === 0 ? <p className="rounded-lg border border-dashed p-8 text-center text-sm text-slate-500">没有达到阈值的问答</p> : results.map((result, index) => <article key={`${result.paper_name || "result"}-${index}`} className="rounded-lg border p-4"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">{result.paper_name || `问答 ${index + 1}`}</h3><span className="text-xs text-emerald-700">相似度 {(result.similarity_score ?? result.vector_score ?? 0).toFixed(4)}</span></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{result.content}</p></article>)}</section>}
    </form>
  </KnowledgeDialog>;
}
