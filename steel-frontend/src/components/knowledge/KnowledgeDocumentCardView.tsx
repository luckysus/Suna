import {
  Download,
  FileText,
  Folder,
  Info,
  Link,
  ArrowRightLeft,
  RefreshCw,
  Sparkles,
  Square,
  Tags,
  Trash2,
} from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { KnowledgeBase, KnowledgeDocument } from "../../services/knowledgeWorkspace";
import { buttonClass } from "./KnowledgeSettingsForm";
import { formatBeijingTime } from "../../utils/date";

type Props = {
  kb: KnowledgeBase;
  documents: KnowledgeDocument[];
  selection: string[];
  setSelection: Dispatch<SetStateAction<string[]>>;
  busy: boolean;
  statusLabels: Record<string, string>;
  filename: (document: KnowledgeDocument) => string;
  documentTime: (document: KnowledgeDocument) => string | number | undefined;
  downloadURL: (document: KnowledgeDocument) => string;
  downloadDocument: (event: React.MouseEvent<HTMLAnchorElement>, document: KnowledgeDocument) => void;
  onPreview: (document: KnowledgeDocument) => void;
  onTrace: (document: KnowledgeDocument) => void;
  onOrganize: (document: KnowledgeDocument) => void;
  onReparse: (document: KnowledgeDocument) => void;
  onWikiRecompile: (document: KnowledgeDocument) => void;
  onCancelParse: (document: KnowledgeDocument) => void;
  onRename: (document: KnowledgeDocument) => void;
  onDelete: (document: KnowledgeDocument) => void;
  onTransfer: (document: KnowledgeDocument) => void;
  
};

const formatSize = (document: KnowledgeDocument) => {
  const bytes = document.size_bytes || document.size || 0;
  if (!bytes) return "大小未知";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};

const sourceLabel = (document: KnowledgeDocument) => {
  if (document.source_url) return "网页导入";
  if (document.source_type === "manual") return "手动文档";
  return "文件上传";
};

const formatTime = (value?: string | number) => formatBeijingTime(value);

export default function KnowledgeDocumentCardView({
  kb,
  documents,
  selection,
  setSelection,
  busy,
  statusLabels,
  filename,
  documentTime,
  downloadURL,
  downloadDocument,
  onPreview,
  onTrace,
  onOrganize,
  onReparse,
  onWikiRecompile,
  onCancelParse,
  onRename,
  onDelete,
  onTransfer,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {documents.map((document) => {
        const name = filename(document);
        const selected = selection.includes(document.id);
        const status = document.status || "";
        const time = documentTime(document);
        const tags = document.tags || [];
        const description = document.description || document.summary || "";
        return (
          <article
            key={document.id}
            data-document-id={document.id}
            className={`group flex min-w-0 flex-col rounded-lg border bg-white p-4 transition-shadow hover:shadow-md ${selected ? "border-emerald-400 ring-1 ring-emerald-200" : "border-slate-200"}`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                {kb.can_write && (
                  <input
                    className="mt-1 cursor-pointer"
                    type="checkbox"
                    aria-label={`选择${name}`}
                    checked={selected}
                    onChange={(event) =>
                      setSelection((current) =>
                        event.target.checked
                          ? [...new Set([...current, document.id])]
                          : current.filter((id) => id !== document.id),
                      )
                    }
                  />
                )}
                <button
                  type="button"
                  className="flex min-w-0 items-start gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                  onClick={() => onPreview(document)}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700">
                    <FileText size={20} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="kb-doc-title block truncate" title={name}>{name}</span>
                    <span className="kb-doc-meta mt-1 block">{formatSize(document)} · {sourceLabel(document)}</span>
                  </span>
                </button>
              </div>
              <button type="button" className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium hover:underline ${status === "completed" ? "bg-emerald-50 text-emerald-700" : status === "failed" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`} title="查看处理状态" onClick={() => onTrace(document)}>
                {statusLabels[status] || status || "未知"}
              </button>
            </div>

            <div className="kb-doc-meta mt-4 min-h-12 space-y-2.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <Folder size={15} className="shrink-0 text-slate-400" aria-hidden="true" />
                <span className="truncate" title={document.folder || "未分类"}>{document.folder || "未分类"}</span>
              </div>
              <div className="flex min-w-0 items-start gap-1.5">
                <Tags size={15} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="line-clamp-2">{tags.length ? tags.map(tag => tag.name).join("、") : "暂无标签"}</span>
              </div>
              {description && <p className="line-clamp-2 text-sm leading-6 text-slate-600" title={description}>{description}</p>}
              {document.summary_status && document.summary_status !== "not_started" && <span className={document.summary_status === "failed" ? "text-red-600" : document.summary_status === "completed" ? "text-emerald-700" : "text-amber-700"}>
                摘要：{document.summary_status === "completed" ? "已完成" : document.summary_status === "processing" ? "生成中" : document.summary_status === "pending" ? "等待生成" : "生成失败"}
              </span>}
            </div>

            {document.error_message && (
              <p className="mt-3 line-clamp-2 rounded-md bg-red-50 px-2.5 py-2 text-sm text-red-600" title={document.error_message}>
                {document.error_message}
              </p>
            )}

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <time className="kb-doc-meta truncate tabular-nums" dateTime={time ? new Date(time).toISOString() : undefined}>
                {time ? new Intl.DateTimeFormat("zh-CN", { dateStyle: "short", timeStyle: "medium" }).format(new Date(time)) : "更新时间未知"}
              </time>
              <div className="flex shrink-0 items-center gap-1">
                {kb.can_write && <a className={buttonClass} href={downloadURL(document)} download={name} onClick={event => downloadDocument(event, document)} title="下载原文" aria-label={`下载${name}`}>
                  <Download size={15} aria-hidden="true" />
                </a>}
                {kb.can_write && (
                  <>
                    <button type="button" disabled={busy} className={buttonClass} title="目录与标签" aria-label={`整理${name}`} onClick={() => onOrganize(document)}>
                      <Tags size={15} aria-hidden="true" />
                    </button>
                    <button type="button" disabled={busy} className={buttonClass} title="复制或移动" aria-label={`复制或移动${name}`} onClick={() => onTransfer(document)}>
                      <ArrowRightLeft size={15} aria-hidden="true" />
                    </button>
                    <button type="button" disabled={busy} className={buttonClass} title="重新解析" aria-label={`重新解析${name}`} onClick={() => onReparse(document)}>
                      <RefreshCw size={15} aria-hidden="true" />
                    </button>
                    {status === "completed" && <button type="button" disabled={busy} className={buttonClass} title="重新生成Wiki" aria-label={`重新生成Wiki：${name}`} onClick={() => onWikiRecompile(document)}>
                      <Sparkles size={15} aria-hidden="true" />
                    </button>}
                    {(status === "parsing" || status === "indexing") && <button type="button" disabled={busy} className={buttonClass} title="取消解析" aria-label={`取消解析${name}`} onClick={() => onCancelParse(document)}>
                      <Square size={14} aria-hidden="true" />
                    </button>}
                    <button type="button" disabled={busy} className="rounded-md px-2 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50" onClick={() => onRename(document)}>
                      重命名
                    </button>
                    <button type="button" disabled={busy} className="rounded-md p-2 text-red-500 hover:bg-red-50" title="删除" aria-label={`删除${name}`} onClick={() => onDelete(document)}>
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>
            <details className="kb-doc-meta mt-3 border-t border-slate-100 pt-2" onClick={(event) => event.stopPropagation()}>
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-emerald-700">
                <Info size={15} aria-hidden="true" />
                <span>查看详情</span>
              </summary>
              <dl className="mt-2 space-y-2 pl-4 text-sm">
                <div className="flex gap-2"><dt className="shrink-0">创建时间</dt><dd>{formatTime(document.created_at)}</dd></div>
                {document.authors && <div className="flex gap-2"><dt className="shrink-0">作者</dt><dd className="truncate" title={document.authors}>{document.authors}</dd></div>}
                {document.year && <div className="flex gap-2"><dt className="shrink-0">年份</dt><dd>{document.year}</dd></div>}
                {document.doi && <div className="flex min-w-0 gap-2"><dt className="shrink-0">DOI</dt><dd className="truncate" title={document.doi}>{document.doi}</dd></div>}
                {document.source_url && <div className="flex min-w-0 items-center gap-2"><dt className="shrink-0"><Link size={13} aria-hidden="true" /></dt><dd className="truncate" title={document.source_url}>{document.source_url}</dd></div>}
              </dl>
            </details>
          </article>
        );
      })}
    </div>
  );
}
