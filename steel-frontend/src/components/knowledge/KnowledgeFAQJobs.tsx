import { useCallback, useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeTransfers from "./KnowledgeTransfers";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass } from "./KnowledgeSettingsForm";
import { downloadFAQImportFailures, previewFAQImport, submitFAQImport, type FAQPreview } from "../../services/faqImport";
import { pageVisible } from "../../utils/polling";

type FAQImportResult = {
  task_id: string;
  status: "running" | "completed" | "failed" | "cancelled";
  display_status: "open" | "close";
  total_entries: number;
  success_count: number;
  failed_count: number;
  processed: number;
  progress: number;
  failed_entries?: {index: number; standard_question: string; reason: string}[];
  success_entries?: {index: number; seq_id: string; standard_question: string}[];
  skipped_count: number;
  import_mode: "append" | "replace";
  imported_at?: string;
  message?: string;
};

export default function KnowledgeFAQJobs({kb, disabled, onUpdated}: {kb: KnowledgeBase; disabled: boolean; onUpdated: () => Promise<void>}) {
  const upload = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [preview, setPreview] = useState<FAQPreview | null>(null), [mode, setMode] = useState<"append" | "replace">("append");
  const [confirmed, setConfirmed] = useState(false), [filename, setFilename] = useState("");
  const [previewPage, setPreviewPage] = useState(0);
  const [tagNames, setTagNames] = useState<Record<string, string>>({});
  useEffect(() => {
    void knowledgeRequest<{data: {data: {id: string; name: string}[]}}>(`${kbPath(kb.id)}/tags`)
      .then(result => setTagNames(Object.fromEntries(result.data.data.map(tag => [tag.id, tag.name]))))
      .catch(() => setTagNames({}));
  }, [kb.id]);
  const [importResult, setImportResult] = useState<FAQImportResult | null>(null);
  const [downloadingFailures, setDownloadingFailures] = useState(false);
  const loadImportResult = useCallback(async () => {
    const response = await knowledgeRequest<{result: FAQImportResult | null}>(`${kbPath(kb.id)}/faq/import/last-result`);
    setImportResult(response.result?.display_status === "open" ? response.result : null);
    return response.result;
  }, [kb.id]);
  useEffect(() => {
    let stopped = false;
    const refresh = () => { void loadImportResult().catch(() => { /* The FAQ page remains usable when polling is unavailable. */ }); };
    void refresh();
    const timer = setInterval(() => { if (!stopped && pageVisible()) refresh(); }, 3000);
    return () => { stopped = true; clearInterval(timer); };
  }, [loadImportResult]);
  const start = async (operation: () => Promise<unknown>) => {
    setBusy(true);setError("");
    try {await operation(); setOpen(true);}
    catch(e) {setError(e instanceof Error ? e.message : String(e));}
    finally {setBusy(false);}
  };
  return <>
    {importResult && <section className="w-full rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm" aria-label="最近一次问答导入结果">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium text-emerald-900">最近一次导入结果</h3>
          <p className="mt-1 text-emerald-800">{importResult.message || "导入已完成"}</p>
        </div>
        <button type="button" className="text-emerald-700 underline" onClick={() => {
          setImportResult(null);
          void knowledgeRequest(`${kbPath(kb.id)}/faq/import/last-result/display`, "PUT", {display_status: "close"});
        }}>关闭</button>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-emerald-900">
        <span>总数 {importResult.total_entries}</span>
        <span>成功 {importResult.success_count}</span>
        <span>失败 {importResult.failed_count}</span>
        {importResult.skipped_count > 0 && <span>跳过 {importResult.skipped_count}</span>}
      </div>
      {importResult.status !== "completed" && <div className="mt-3 space-y-1">
        <div className="flex justify-between text-xs text-emerald-800"><span>处理进度</span><span>{importResult.processed}/{importResult.total_entries}（{importResult.progress}%）</span></div>
        <progress aria-label="问答导入进度" className="h-2 w-full accent-emerald-600" max={100} value={importResult.progress}/>
      </div>}
      {(importResult.failed_count > 0 || importResult.success_entries?.length) && <div className="mt-3 flex flex-wrap gap-2">
        {importResult.failed_count > 0 && <button type="button" className={buttonClass} disabled={downloadingFailures} onClick={async () => {
          setDownloadingFailures(true);
          try {
            const blob = await downloadFAQImportFailures(kb.id);
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = "faq-import-failures.csv";
            anchor.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
          finally { setDownloadingFailures(false); }
        }}>{downloadingFailures ? "下载中…" : "下载失败原因"}</button>}
        {!!importResult.failed_entries?.length && <details className="w-full rounded border border-red-200 bg-white p-3 text-red-800">
          <summary className="cursor-pointer font-medium">展开失败条目（{importResult.failed_entries.length}）</summary>
          <ul className="mt-2 space-y-2">{importResult.failed_entries.map(item => <li key={item.index}><span className="font-medium">第 {item.index} 条：{item.standard_question || "未填写问题"}</span><br /><span className="text-red-700">原因：{item.reason}</span></li>)}</ul>
        </details>}
      </div>}
    </section>}
    <button className={buttonClass} disabled={disabled || busy} onClick={() => upload.current?.click()}>导入Excel/CSV/JSON</button>
    <button className={buttonClass} disabled={disabled || busy} onClick={() => void start(() => knowledgeRequest(`${kbPath(kb.id)}/faq-jobs`, "POST", {action: "index"}))}>整库更新索引</button>
    <button className={buttonClass} disabled={disabled || busy} onClick={() => setOpen(true)}>后台任务</button>
    <input ref={upload} type="file" accept=".json,.csv,.xlsx,.xls" hidden onChange={event => {
      const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
      setBusy(true); setError(""); setPreview(null); setConfirmed(false); setMode("append"); setPreviewPage(0);
      void previewFAQImport(kb.id, file).then(value => {setPreview(value); setFilename(file.name);})
        .catch(e => setError(e instanceof Error ? e.message : String(e))).finally(() => setBusy(false));
    }}/>
    {error && <p role="alert" className="w-full text-sm text-red-600">{error}</p>}
    {preview && <KnowledgeDialog title="预览并确认问答导入" wide onClose={() => {if (!busy) setPreview(null);}}>
      <p className="text-sm">{filename} · 校验通过 {preview.total} 条 · 当前库 {preview.existing_count} 条。尚未写入。</p>
      <fieldset disabled={busy} className="my-4 flex gap-5 text-sm">
        <label><input type="radio" name="faq-import-mode" checked={mode === "append"} onChange={() => {setMode("append"); setConfirmed(false);}}/> 追加</label>
        <label><input type="radio" name="faq-import-mode" checked={mode === "replace"} onChange={() => {setMode("replace"); setConfirmed(false);}}/> 替换全部问答</label>
      </fieldset>
      <p className="text-sm text-slate-600">{mode === "append" ? "追加会创建新问答，不按问题去重；取消会保留已保存的条目，未完成索引可继续。" : "先准备全部索引，成功后一次性替换。失败或提交前取消保留原库；准备期间原库有修改则拒绝替换。"}</p>
      <div className="my-4 max-h-80 space-y-3 overflow-y-auto">
        {preview.entries.slice(previewPage * 10, (previewPage + 1) * 10).map((entry, index) => <article key={index} className="rounded border p-3 text-sm">
          <h3 className="font-medium">{previewPage * 10 + index + 1}. {entry.question}</h3>
          {entry.answers.map((answer, i) => <p key={i} className="mt-2 whitespace-pre-wrap">答案 {i + 1}：{answer}</p>)}
          <p className="mt-2">相似问法：{entry.similar_questions.join("；") || "无"}</p>
          <p>反例：{entry.negative_questions?.join("；") || "无"}</p>
          <p>检索答案：{entry.answer_strategy === "random" ? "随机返回一个" : "返回全部"}</p>
          <p>标签：{entry.tag_ids.map(tag => tagNames[tag] || tag).join("、") || "无"} · {entry.enabled ? "启用" : "停用"} · {entry.recommended ? "推荐" : "不推荐"}</p>
        </article>)}
      </div>
      <div className="flex items-center justify-end gap-3 text-sm">
        <button className={buttonClass} disabled={previewPage === 0 || busy} onClick={() => setPreviewPage(previewPage - 1)}>上一页</button>
        <span>{previewPage + 1} / {Math.ceil(preview.total / 10)}</span>
        <button className={buttonClass} disabled={(previewPage + 1) * 10 >= preview.total || busy} onClick={() => setPreviewPage(previewPage + 1)}>下一页</button>
      </div>
      {mode === "replace" && <label className="my-4 block text-sm text-red-700"><input type="checkbox" disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/> 我确认用这 {preview.total} 条问答替换现有 {preview.existing_count} 条问答</label>}
      {error && <p role="alert" className="my-3 text-sm text-red-600">{error}</p>}
      <div className="mt-4 flex justify-end gap-3"><button className={buttonClass} disabled={busy} onClick={() => setPreview(null)}>取消</button>
        <button className={buttonClass} disabled={busy || (mode === "replace" && !confirmed)} onClick={async () => {
          setBusy(true); setError("");
          try {await submitFAQImport(kb.id, preview, mode); setPreview(null); setOpen(true); await onUpdated();}
          catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
        }}>{busy ? "提交中…" : "确认导入并自动索引"}</button></div>
    </KnowledgeDialog>}
    {open && <KnowledgeDialog title="问答后台任务" onClose={() => {setOpen(false);void onUpdated().catch(e => setError(e.message));}}>
      <KnowledgeTransfers kb={kb} panel jobsOnly onUpdated={onUpdated}/>
    </KnowledgeDialog>}
  </>;
}
