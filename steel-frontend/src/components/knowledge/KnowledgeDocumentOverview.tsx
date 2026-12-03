import { useEffect, useState } from "react";
import { FileText, ListTree, PencilLine } from "lucide-react";
import { kbPath, knowledgeRequest, documentProcessingConfig, type DocumentProcessSnapshot, type KnowledgeBase, type KnowledgeDocument } from "../../services/knowledgeWorkspace";
import { formatBeijingTime } from "../../utils/date";
import { documentType, filename } from "./useKnowledgeDocuments";
import { buttonClass } from "./KnowledgeSettingsForm";

type MetadataValue = string | number | boolean | null;
type Details = {
  title: string;
  summary: string;
  summary_status?: "not_started" | "pending" | "processing" | "completed" | "failed";
  authors: string;
  year: number | null;
  doi: string;
  custom_metadata: Record<string, MetadataValue>;
};

const statusLabels: Record<string, string> = {
  draft: "草稿", uploaded: "待解析", parsing: "解析中", parsed: "待入库",
  indexing: "入库中", completed: "已完成", failed: "失败", cancelled: "已取消",
};
const summaryLabels: Record<string, string> = {
  not_started: "未生成", pending: "等待生成", processing: "生成中", completed: "已生成", failed: "生成失败",
};
const accessLabels: Record<string, string> = { inherit: "跟随知识库", private: "仅自己可见" };
const sizeText = (value?: number) => {
  if (!value || value < 0) return "—";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
};

export default function KnowledgeDocumentOverview({ kb, document, onPreview, onChunks, onEdit }: {
  kb: KnowledgeBase;
  document: KnowledgeDocument;
  onPreview: () => void;
  onChunks: () => void;
  onEdit: () => void;
}) {
  const path = `${kbPath(kb.id)}/documents/${encodeURIComponent(document.id)}`;
  const [details, setDetails] = useState<Details | null>(null);
  const [chunkTotal, setChunkTotal] = useState<number | null>(null);
  const [processConfig, setProcessConfig] = useState<DocumentProcessSnapshot | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setDetails(null);
    setError("");
    knowledgeRequest<Details>(`${path}/details`)
      .then(result => { if (active) setDetails(result); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { active = false; };
  }, [path]);
  useEffect(() => {
    let active = true;
    setChunkTotal(null);
    knowledgeRequest<{ total: number }>(`${path}/chunks?offset=0&limit=1`)
      .then(result => { if (active) setChunkTotal(result.total); })
      .catch(() => { if (active) setChunkTotal(0); });
    return () => { active = false; };
  }, [path, document.status]);
  useEffect(() => {
    let active = true;
    setProcessConfig(null);
    documentProcessingConfig(kb.id, document.id)
      .then(result => { if (active) setProcessConfig(result); })
      .catch(() => {});
    return () => { active = false; };
  }, [kb.id, document.id, document.status]);
  const summary = details?.summary || document.summary || "";
  const summaryStatus = details?.summary_status || document.summary_status;
  const metadata = Object.entries(details?.custom_metadata || {});
  return <section aria-label="文档概览" className="space-y-4">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={buttonClass} onClick={onPreview}><FileText size={16}/>预览原文</button>
      <button type="button" className={buttonClass} onClick={onChunks}><ListTree size={16}/>查看分块{chunkTotal === null ? "" : `（${chunkTotal}）`}</button>
      {kb.can_write && <button type="button" className={buttonClass} onClick={onEdit}><PencilLine size={16}/>编辑摘要与元数据</button>}
    </div>
    {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    <div className="rounded-lg border">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-500">文件</dt><dd className="truncate" title={filename(document)}>{filename(document)}</dd></div>
        <div><dt className="text-slate-500">类型 / 大小</dt><dd>{documentType(document).toUpperCase()} · {sizeText(document.size_bytes ?? document.size)}</dd></div>
        <div><dt className="text-slate-500">所属文件夹</dt><dd>{document.folder || "未分类"}</dd></div>
        <div><dt className="text-slate-500">上传时间</dt><dd>{formatBeijingTime(document.created_at ?? document.updated_at)}</dd></div>
        <div><dt className="text-slate-500">处理状态</dt><dd>{statusLabels[document.status || ""] || document.status || "未知"}</dd></div>
        <div><dt className="text-slate-500">分块数</dt><dd>{chunkTotal === null ? "加载中…" : `${chunkTotal} 个片段`}</dd></div>
        <div><dt className="text-slate-500">可见范围</dt><dd>{accessLabels[document.access_mode || "inherit"] || document.access_mode}</dd></div>
        <div className="sm:col-span-2"><dt className="text-slate-500">标签</dt><dd className="mt-1 flex flex-wrap gap-1">{(document.tags || []).length ? document.tags!.map(tag => <span key={tag.id} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{tag.name}</span>) : <span className="text-slate-400">未设置</span>}</dd></div>
      </dl>
    </div>
    <section className="rounded-lg border p-4">
      <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-medium">摘要</h3><span className="text-xs text-slate-500">{summaryLabels[summaryStatus || "not_started"] || summaryStatus}</span></div>
      {details ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{summary || "暂无摘要"}</p> : <p role="status" className="mt-2 text-sm text-slate-500">加载摘要…</p>}
      {(details?.authors || details?.year || details?.doi) && <p className="mt-2 text-xs text-slate-500">{[details?.authors, details?.year, details?.doi].filter(Boolean).join(" · ")}</p>}
    </section>
    <section className="rounded-lg border p-4">
      <h3 className="text-sm font-medium">自定义元数据</h3>
      {metadata.length ? <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">{metadata.map(([key, value]) => <div key={key} className="flex gap-2"><dt className="shrink-0 text-slate-500">{key}</dt><dd className="min-w-0 truncate" title={String(value)}>{value === null ? "null" : String(value)}</dd></div>)}</dl> : <p className="mt-2 text-sm text-slate-400">未设置自定义元数据</p>}
    </section>
    {processConfig?.config && <section className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
      <h3 className="font-medium">本次索引使用的解析配置</h3>
      <p className="mt-1 text-slate-600">第 {processConfig.revision || 1} 版{processConfig.fingerprint ? ` · ${processConfig.fingerprint.slice(0, 8)}` : ""}{processConfig.source === "datasource" ? " · 数据源同步" : processConfig.source === "reparse" ? " · 重新解析" : processConfig.source === "upload" ? " · 上传" : ""}</p>
      <p className="mt-1 text-xs text-slate-500">分块 {processConfig.config.processing.max_chunk_size} 字符{processConfig.config.processing.enable_parent_child ? ` · 父子分块 ${processConfig.config.processing.parent_chunk_size}/${processConfig.config.processing.child_chunk_size}` : " · 未启用父子分块"} · {processConfig.config.processing.strategy || "auto"}</p>
    </section>}
  </section>;
}
