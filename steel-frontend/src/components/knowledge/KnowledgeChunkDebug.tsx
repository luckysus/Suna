import { useState } from "react";
import { emptySettings, kbPath, knowledgeRequest, settingsOf, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

export default function KnowledgeChunkDebug({kb, onUpdated}: {kb: KnowledgeBase; onUpdated: () => Promise<void>}) {
  const [options, setOptions] = useState({...emptySettings().processing, ...kb.processing});
  const [content, setContent] = useState("# 耐磨钢热处理\n\n回火温度与保温时间共同影响碳化物析出和基体组织，进而改变材料的硬度、韧性及耐磨性能。\n\n## 试验方法\n\n在相同成分条件下对比不同回火工艺，记录硬度、冲击吸收能量与磨损失重。");
  const [chunks, setChunks] = useState<{content: string; header_path: string; length: number}[]>([]);
  const [diagnostics, setDiagnostics] = useState<{short_chunk_count: number; oversized_chunk_count: number; duplicate_chunk_count: number; warnings: string[]} | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  return <form className="space-y-4" onSubmit={async event => {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    try {
      const result = await knowledgeRequest<{chunks: typeof chunks; total: number; characters: number; diagnostics: NonNullable<typeof diagnostics>}>(`${kbPath(kb.id)}/chunk-preview`, "POST", {content, processing: options});
      setChunks(result.chunks); setDiagnostics(result.diagnostics); setMessage(`生成 ${result.total} 个分块，共 ${result.characters} 字符`);
    } catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  }}>
    <p className="text-sm text-slate-500">预览使用手动文档入库的同一分块器，不调用模型，也不写入向量库。</p>
    <fieldset disabled={busy} className="flex flex-wrap gap-3">
      <label className="text-sm">分块方式<AppSelect className="w-full" triggerClassName={inputClass} value={options.segment_mode ?? "auto"} onChange={v => setOptions({...options, segment_mode: v as typeof options.segment_mode})} options={[{ value: "auto", label: "自动结构化" }, { value: "hierarchy", label: "层级结构" }, { value: "custom", label: "自定义长度" }]} /></label>
      <label className="text-sm">最大长度<input className={inputClass} type="number" min={100} max={4000} required value={options.max_chunk_size} onChange={e => setOptions({...options, max_chunk_size: Number(e.target.value)})}/></label>
      <label className="text-sm">最小长度<input className={inputClass} type="number" min={20} max={1000} required value={options.min_chunk_size} onChange={e => setOptions({...options, min_chunk_size: Number(e.target.value)})}/></label>
      {options.segment_mode === "custom" && <label className="text-sm">重叠长度<input className={inputClass} type="number" min={0} max={1000} required value={options.chunk_overlap} onChange={e => setOptions({...options, chunk_overlap: Number(e.target.value)})}/></label>}
    </fieldset>
    <label className="block text-sm">过滤词（匹配的整行不会入库）<input className={inputClass} disabled={busy} value={options.filter_text} onChange={e => setOptions({...options, filter_text: e.target.value})}/></label>
    <label className="block text-sm">测试正文<textarea className={inputClass} rows={10} maxLength={200000} required disabled={busy} value={content} onChange={e => setContent(e.target.value)}/></label>
    <div className="flex gap-3"><button className={primaryClass} disabled={busy}>{busy ? "处理中…" : "预览分块"}</button>
      {kb.can_manage && <button type="button" className={buttonClass} disabled={busy} onClick={async () => {
        setBusy(true);setError("");setMessage("");
        try {await knowledgeRequest(kbPath(kb.id), "PUT", {...settingsOf(kb), processing: options}); await onUpdated(); setMessage("已保存；后续新建或重新处理文档使用此设置。");}
        catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
      }}>保存为知识库分块设置</button>}
    </div>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
    {diagnostics && <div aria-label="分块诊断" className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm"><p>短块 {diagnostics.short_chunk_count} · 超长块 {diagnostics.oversized_chunk_count} · 重复块 {diagnostics.duplicate_chunk_count}</p>{diagnostics.warnings.map(warning => <p key={warning} className="mt-1 text-amber-700">{warning}</p>)}</div>}
    {chunks.map((chunk, index) => <article key={index} className="rounded-lg border p-4"><p className="mb-2 text-xs text-slate-500">#{index + 1} · {chunk.length} 字符 · {chunk.header_path}</p><p className="whitespace-pre-wrap text-sm">{chunk.content}</p></article>)}
  </form>;
}
