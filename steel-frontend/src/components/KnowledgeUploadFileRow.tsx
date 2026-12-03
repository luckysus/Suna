import { Pencil, Trash2 } from "lucide-react";
import type { KnowledgeUploadFile } from "../types/literatureUpload";

type KnowledgeUploadFileRowProps = {
  file: KnowledgeUploadFile;
  onEdit: () => void;
  onDelete: () => void;
};

export default function KnowledgeUploadFileRow({ file, onEdit, onDelete }: KnowledgeUploadFileRowProps) {
  const prechecking = file.status === "prechecking";
  const uploading = file.status === "uploading";
  const failed = file.status === "failed";
  const busy = prechecking || uploading;
  const precheck = file.precheck;

  return (
    <div className="group relative overflow-hidden rounded-xl border border-[#eadccf] bg-[#fffdf8] shadow-sm transition-[border-color,box-shadow] hover:border-[#c96f52] hover:shadow-md">
      {busy && (
        <div
          className="absolute inset-y-0 left-0 bg-[#f4ded4]/80 transition-[width]"
          style={{ width: `${Math.max(4, Math.min(100, prechecking ? 12 : file.progress))}%` }}
        />
      )}
      <div className="relative flex min-h-[54px] items-center justify-between gap-4 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#c96f52] text-[10px] font-bold text-white shadow-sm">
            {(file.name.split(".").pop() || "FILE").toUpperCase().slice(0, 4)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-[#241b15]">{file.name}</div>
            <div className={`mt-0.5 text-xs ${failed ? "text-red-500" : "text-[#8f8174]"}`}>
              {failed ? (
                file.error || "上传失败"
              ) : prechecking ? (
                "预检中"
              ) : uploading ? (
                formatBytes(file.size)
              ) : (
                <>
                  <span className="group-hover:hidden">{formatBytes(file.size)}</span>
                  <span className="hidden group-hover:inline">上传成功</span>
                </>
              )}
            </div>
            {precheck && (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {!precheck.supported && <PrecheckBadge tone="danger">不支持</PrecheckBadge>}
                {precheck.duplicate && (
                  <PrecheckBadge
                    tone="warning"
                    title={precheck.duplicate_document_id ? `已有文档：${precheck.duplicate_document_id}` : undefined}
                  >
                    重复文件
                  </PrecheckBadge>
                )}
                {precheck.suggested_upload_mode === "resumable" && <PrecheckBadge>建议分片</PrecheckBadge>}
                {precheck.needs_ocr && <PrecheckBadge>需 OCR</PrecheckBadge>}
                {precheck.table_risk !== "low" && <PrecheckBadge>表格风险</PrecheckBadge>}
                {precheck.parse_risk === "high" && <PrecheckBadge tone="warning">解析风险</PrecheckBadge>}
              </div>
            )}
            {file.precheckStatus === "failed" && <div className="mt-1 text-[10px] text-amber-700">预检未完成，已继续上传</div>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 text-sm text-[#5d5046]">
          {prechecking && <span className="text-[#9c593f]">预检中</span>}
          {uploading && <span>{file.progress}%</span>}
          {!busy && (
            <div className="flex items-center gap-2 opacity-0 transition-opacity group-hover:opacity-100">
              <button
                type="button"
                onClick={onEdit}
                className="rounded-md p-1.5 text-[#8a7665] hover:bg-[#f1e6dc] hover:text-[#b85f43]"
                title="编辑"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="rounded-md p-1.5 text-[#8a7665] hover:bg-red-50 hover:text-red-500"
                title="删除"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PrecheckBadge({
  children,
  tone = "default",
  title,
}: {
  children: string;
  tone?: "default" | "warning" | "danger";
  title?: string;
}) {
  const className = tone === "danger"
    ? "bg-red-50 text-red-600"
    : tone === "warning"
      ? "bg-amber-50 text-amber-700"
      : "bg-[#f4dfd2] text-[#9c593f]";
  return <span title={title} className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${className}`}>{children}</span>;
}

function formatBytes(size: number) {
  if (!Number.isFinite(size) || size <= 0) return "0 Byte";
  if (size < 1024) return `${size} Byte`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}
