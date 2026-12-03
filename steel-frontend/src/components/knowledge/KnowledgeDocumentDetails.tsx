import { useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest, documentProcessingConfig, type DocumentProcessSnapshot, type KnowledgeBase, type KnowledgeDocument, type KnowledgeSummaryJob, type DocumentSemanticProfile } from "../../services/knowledgeWorkspace";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

type MetadataValue = string | number | boolean | null;
type Details = {title: string; summary: string; semantic_profile: DocumentSemanticProfile | null; summary_status?: "not_started" | "pending" | "processing" | "completed" | "failed"; authors: string; year: number | null; doi: string; questions: string[]; custom_metadata: Record<string, MetadataValue>; revision: number};
type MetadataType = "text" | "number" | "boolean" | "null";

const metadataType = (value: MetadataValue): MetadataType => {
  if (value === null) return "null";
  if (typeof value === "boolean") return "boolean";
  if (typeof value === "number") return "number";
  return "text";
};
export default function KnowledgeDocumentDetails({kb, document, onUpdated}: {kb: KnowledgeBase; document: KnowledgeDocument; onUpdated: () => Promise<void>}) {
  const path = `${kbPath(kb.id)}/documents/${encodeURIComponent(document.id)}`;
  const [value, setValue] = useState<Details | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [processConfig, setProcessConfig] = useState<DocumentProcessSnapshot | null>(null);
  useEffect(() => {let active = true;documentProcessingConfig(kb.id, document.id).then(result => {if (active) setProcessConfig(result);}).catch(() => {});return () => {active = false;};}, [kb.id, document.id, document.status]);
  const requestVersion = useRef(0);
  useEffect(() => {const version = ++requestVersion.current;setValue(null);setBusy(false);setError("");setMessage("");knowledgeRequest<Details>(`${path}/details`).then(result => {if (version === requestVersion.current) setValue({...result, custom_metadata: result.custom_metadata || {}});}).catch(e => {if (version === requestVersion.current) setError(e.message);});return () => {requestVersion.current++;};}, [path]);
  const updateMetadata = (key: string, next: MetadataValue, replacement?: string) => {
    if (!value) return;
    const metadata = {...value.custom_metadata};
    if (replacement !== undefined && replacement !== key) delete metadata[key];
    const name = replacement === undefined ? key : replacement;
    if (name.trim()) metadata[name.trim()] = next;
    setValue({...value, custom_metadata: metadata});
  };
  const updateMetadataType = (key: string, type: MetadataType) => {
    const current = value?.custom_metadata[key];
    const next: MetadataValue = type === "null"
      ? null
      : type === "boolean"
        ? (typeof current === "boolean" ? current : false)
        : type === "number"
          ? (typeof current === "number" ? current : 0)
          : (current === null || typeof current === "boolean" ? "" : String(current ?? ""));
    updateMetadata(key, next);
  };
  const updateMetadataInput = (key: string, type: MetadataType, raw: string) => {
    if (type === "number") {
      const next = Number(raw);
      if (!Number.isFinite(next)) return;
      updateMetadata(key, next);
      return;
    }
    updateMetadata(key, raw);
  };
  return <form className="space-y-4" onSubmit={async event => {
    event.preventDefault();if (!value) return;setBusy(true);setError("");setMessage("");
    const version = requestVersion.current;
    try {const {title, summary, semantic_profile, authors, year, doi, questions, custom_metadata, revision} = value;const result = await knowledgeRequest<{revision: number}>(`${path}/details`, "PUT", {title, summary, semantic_profile, authors, year, doi, questions, custom_metadata, expected_revision: revision});if (version !== requestVersion.current) return;setValue({...value, revision: result.revision});await onUpdated();if (version === requestVersion.current) setMessage("元数据已保存。");}
    catch(e) {if (version === requestVersion.current) setError(e instanceof Error ? e.message : String(e));} finally {if (version === requestVersion.current) setBusy(false);}
  }}>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
    {processConfig?.config && <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
      <p className="text-slate-600">当前索引使用的解析配置：第 {processConfig.revision || 1} 版
        {processConfig.fingerprint ? ` · ${processConfig.fingerprint.slice(0, 8)}` : ""}
        {processConfig.source === "datasource" ? " · 数据源同步" : processConfig.source === "reparse" ? " · 重新解析" : processConfig.source === "upload" ? " · 上传" : ""}</p>
      <p className="mt-1 text-xs text-slate-500">分块 {processConfig.config.processing.max_chunk_size} 字符
        {processConfig.config.processing.enable_parent_child ? ` · 父子分块 ${processConfig.config.processing.parent_chunk_size}/${processConfig.config.processing.child_chunk_size}` : " · 未启用父子分块"}
        {" · "}{processConfig.config.processing.strategy || "auto"}</p>
    </div>}
    {value ? <>
      <fieldset disabled={busy || !kb.can_write} className="space-y-3">
        <label className="block text-sm">文献标题<input className={inputClass} required maxLength={200} value={value.title} onChange={e => setValue({...value, title: e.target.value})}/></label>
        <div className="grid gap-3 md:grid-cols-3"><label className="block text-sm">作者<input className={inputClass} maxLength={1000} value={value.authors} onChange={e => setValue({...value, authors: e.target.value})}/></label>
          <label className="block text-sm">发表年份<input className={inputClass} type="number" min={1000} max={2200} value={value.year ?? ""} onChange={e => setValue({...value, year: e.target.value ? Number(e.target.value) : null})}/></label>
          <label className="block text-sm">DOI<input className={inputClass} maxLength={500} value={value.doi} onChange={e => setValue({...value, doi: e.target.value})}/></label>
        </div>
        <label className="block text-sm">摘要<textarea aria-label="摘要" className={inputClass} rows={7} maxLength={10000} value={value.summary} onChange={e => setValue({...value, summary: e.target.value})}/></label>
        {value.semantic_profile && <div className="rounded-lg border border-slate-200 p-3 text-sm" aria-label="文档画像"><p>{value.semantic_profile.gist}</p><div className="mt-2 flex flex-wrap gap-2">{value.semantic_profile.doc_type && <span className="text-slate-500">{value.semantic_profile.doc_type}</span>}{value.semantic_profile.topics.map(topic => <span key={topic} className="rounded bg-slate-100 px-2 py-0.5">{topic}</span>)}</div>{value.semantic_profile.typical_question && <p className="mt-2 text-slate-500">{value.semantic_profile.typical_question}</p>}</div>}
        <p className="text-xs text-slate-500" role="status">摘要状态：{value.summary_status === "completed" ? "已完成" : value.summary_status === "processing" ? "生成中" : value.summary_status === "failed" ? "生成失败" : value.summary_status === "pending" ? "等待生成" : "未生成"}</p>
        <label className="block text-sm">建议问题（每行一个）<textarea className={inputClass} rows={7} value={value.questions.join("\n")} onChange={e => setValue({...value, questions: e.target.value.split("\n")})}/></label>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">自定义元数据</span>
            <button type="button" className={buttonClass} disabled={Object.keys(value.custom_metadata).length >= 20} onClick={() => {
              const key = `字段${Object.keys(value.custom_metadata).length + 1}`;
              updateMetadata(key, "");
            }}>添加字段</button>
          </div>
          <p className="text-xs text-slate-500">可填写部门、密级、版本号等描述字段，最多20项。</p>
          {Object.entries(value.custom_metadata).map(([key, metadataValue]) => { const type = metadataType(metadataValue); return <div className="flex flex-wrap items-center gap-2" key={key}>
            <input aria-label={`元数据键 ${key}`} className={`${inputClass} min-w-32 flex-1`} value={key} maxLength={64} onChange={e => updateMetadata(key, metadataValue, e.target.value)} />
            <AppSelect aria-label={`元数据类型 ${key}`} className="min-w-28 flex-1" triggerClassName={`${inputClass} min-w-28 flex-1`} value={type} onChange={v => updateMetadataType(key, v as MetadataType)} options={[{ value: "text", label: "文本" }, { value: "number", label: "数字" }, { value: "boolean", label: "布尔" }, { value: "null", label: "空值" }]} />
            {type === "null" ? <span className="min-w-40 flex-[2] text-sm text-slate-400">null</span> : type === "boolean" ? <AppSelect aria-label={`元数据值 ${key}`} className="min-w-40 flex-[2]" triggerClassName={`${inputClass} min-w-40 flex-[2]`} value={metadataValue ? "true" : "false"} onChange={v => updateMetadata(key, v === "true")} options={[{ value: "true", label: "true" }, { value: "false", label: "false" }]} /> : <input aria-label={`元数据值 ${key}`} className={`${inputClass} min-w-40 flex-[2]`} type={type === "number" ? "number" : "text"} value={metadataValue == null ? "" : String(metadataValue)} maxLength={1000} onChange={e => updateMetadataInput(key, type, e.target.value)} />}
            <button type="button" className="rounded p-2 text-sm text-red-600 hover:bg-red-50" aria-label={`删除元数据 ${key}`} onClick={() => { const metadata = {...value.custom_metadata}; delete metadata[key]; setValue({...value, custom_metadata: metadata}); }}>删除</button>
          </div>; })}
        </div>
      </fieldset>
      {kb.can_write && <div className="flex flex-wrap gap-3"><button className={buttonClass} type="button" disabled={busy} onClick={async () => {
        setBusy(true);setError("");setMessage("");
        const version = requestVersion.current;
        try {const draft = await knowledgeRequest<{summary: string; questions: string[]; semantic_profile: DocumentSemanticProfile}>(`${path}/details-draft`, "POST");if (version !== requestVersion.current) return;setValue({...value, ...draft});setMessage("已生成草稿，请核对后保存。");}
        catch(e) {if (version === requestVersion.current) setError(e instanceof Error ? e.message : String(e));} finally {if (version === requestVersion.current) setBusy(false);}
      }}>生成草稿</button><button className={buttonClass} type="button" disabled={busy} onClick={async () => {
        setBusy(true);setError("");setMessage("");
        const version = requestVersion.current;
        try {
          const queued = await knowledgeRequest<{job: KnowledgeSummaryJob}>(`${path}/regenerate-summary`, "POST");
          if (version !== requestVersion.current) return;
          setMessage(queued.job.status === "processing" ? "摘要正在生成。" : "摘要任务已排队。生成完成后会自动刷新。");
          for (let attempt = 0; attempt < 120; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            if (version !== requestVersion.current) return;
            const state = await knowledgeRequest<{job: KnowledgeSummaryJob}>(`${path}/summary-jobs/${encodeURIComponent(queued.job.id)}`);
            if (version !== requestVersion.current) return;
            if (state.job.status === "completed") { const refreshed = await knowledgeRequest<Details>(`${path}/details`); if (version !== requestVersion.current) return; setValue({...refreshed, custom_metadata: refreshed.custom_metadata || {}}); await onUpdated(); if (version === requestVersion.current) setMessage("摘要已生成并保存。"); break; }
            if (state.job.status === "failed") throw new Error(state.job.error_message || "摘要生成失败");
            if (attempt === 119) throw new Error("摘要仍在后台生成，可稍后查看处理状态");
          }
        } catch(e) {if (version === requestVersion.current) setError(e instanceof Error ? e.message : String(e));} finally {if (version === requestVersion.current) setBusy(false);}
      }}>后台生成摘要</button><button className={primaryClass} disabled={busy}>{busy ? "处理中…" : "保存元数据"}</button></div>}
    </> : <p role="status">加载元数据…</p>}
  </form>;
}
