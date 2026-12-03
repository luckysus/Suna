import { useCallback, useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest } from "../../services/knowledgeWorkspace";
import KnowledgePopover from "./KnowledgePopover";
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";

type Document = {id: string; paper_name: string; original_filename?: string; source_file: string};
type Props = {kbId: string; selected: string[]; onChange: (ids: string[]) => void};

export default function KnowledgeGallerySources({kbId, selected, onChange}: Props) {
  const [open, setOpen] = useState(false), [keyword, setKeyword] = useState("");
  const [documents, setDocuments] = useState<Document[]>([]);
  const [total, setTotal] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const pageRef = useRef(0);
  const keywordRef = useRef("");
  const hasMoreRef = useRef(false);
  const limit = keyword.trim() ? 1000 : 500;
  const shown = Math.min(total, limit);

  const load = useCallback(async (reset: boolean, query: string) => {
    if (!reset && requestRef.current) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    if (reset) {
      pageRef.current = 0; keywordRef.current = query;
      hasMoreRef.current = false; setDocuments([]); setTotal(0);
    }
    const page = pageRef.current + 1;
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({page: String(page), page_size: "30", keyword: query, sort_by: "updated", sort_order: "desc"});
      const result = await knowledgeRequest<{documents: Document[]; total: number}>(`${kbPath(kbId)}/documents?${params}`, "GET", undefined, {signal: controller.signal});
      if (controller.signal.aborted) return;
      const maximum = query.trim() ? 1000 : 500;
      setDocuments(current => [...(reset ? [] : current), ...result.documents].slice(0, maximum));
      pageRef.current = page; setTotal(result.total);
      hasMoreRef.current = result.documents.length > 0 && page * 30 < Math.min(result.total, maximum);
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (requestRef.current === controller) {requestRef.current = null; setBusy(false);}
    }
  }, [kbId]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {void load(true, keyword.trim());}, keyword.trim() ? 300 : 0);
    return () => {window.clearTimeout(timer); requestRef.current?.abort();};
  }, [open, keyword, load]);

  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(selected);
    ids.forEach(id => checked ? next.add(id) : next.delete(id));
    if (next.size > 1000) {setError("最多选择 1000 个来源文档，请缩小搜索范围"); return;}
    onChange([...next]);
  };
  const allSelected = documents.length > 0 && documents.every(item => selected.includes(item.id));
  return <KnowledgePopover onOpenChange={setOpen}>
      <summary className={`${buttonClass} cursor-pointer list-none`} aria-label="按来源文档筛选">来源文档{selected.length ? `（${selected.length}）` : ""}</summary>
      <div className="absolute right-0 top-full z-20 mt-2 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
        <div className="mb-3 flex items-center justify-between text-sm"><strong>来源文档</strong><button type="button" className="text-emerald-700 disabled:text-slate-400" disabled={!selected.length} onClick={() => onChange([])}>清空选择</button></div>
        <input aria-label="搜索来源文档" placeholder="搜索文档名称" className={inputClass} value={keyword} onChange={event => setKeyword(event.target.value)}/>
        <label className="my-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={allSelected} disabled={!documents.length} onChange={event => toggle(documents.map(item => item.id), event.target.checked)}/>全选已加载文档</label>
        <div aria-label="来源文档列表" className="max-h-64 space-y-1 overflow-y-auto" onScroll={event => {
          const el = event.currentTarget;
          if (!busy && hasMoreRef.current && el.scrollTop + el.clientHeight >= el.scrollHeight - 80) void load(false, keywordRef.current);
        }}>
          {documents.map(item => <label key={item.id} className="flex items-start gap-2 rounded p-1.5 text-sm hover:bg-slate-50"><input type="checkbox" checked={selected.includes(item.id)} onChange={event => toggle([item.id], event.target.checked)}/><span className="break-words">{item.paper_name || item.original_filename || item.source_file}</span></label>)}
          {!documents.length && !busy && !error && <p className="py-5 text-center text-xs text-slate-500">暂无匹配文档</p>}
          {busy && <p role="status" className="py-2 text-xs text-slate-500">正在加载文档…</p>}
        </div>
        {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}<button type="button" className="ml-2 underline" onClick={() => void load(documents.length === 0, keywordRef.current)}>重试</button></p>}
        {total > shown && <p className="mt-2 text-xs text-slate-500">共 {total} 篇，显示前 {shown} 篇；可搜索缩小范围。</p>}
      </div>
  </KnowledgePopover>;
}
