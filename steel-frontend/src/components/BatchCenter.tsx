import { RefreshCw, RotateCcw } from "lucide-react";
import type { LiteratureBatchInfo } from "../services/literature";

type BatchCenterProps = {
  batches: LiteratureBatchInfo[];
  loading: boolean;
  onRefresh: () => void | Promise<void>;
  onRetry: (batchId: string) => void | Promise<void>;
  className?: string;
};

const statusLabels: Record<string, string> = {
  pending: "等待上传",
  uploading: "上传中",
  processing: "处理中",
  completed: "已完成",
  partial_failed: "部分失败",
  failed: "失败",
};

export default function BatchCenter({ batches, loading, onRefresh, onRetry, className = "" }: BatchCenterProps) {
  return (
    <section className={`rounded-2xl border border-[#e5d8cc] bg-[#fffaf3] px-5 py-4 shadow-sm ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[#241b15]">批次记录</h3>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="rounded-lg p-2 text-[#8a7665] transition-colors hover:bg-[#f1e6dc] hover:text-[#b85f43] disabled:opacity-50"
          title="刷新批次"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
      {batches.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-[#dfcfc0] bg-[#fffdf8] px-3 py-4 text-center text-sm text-[#9a8b7d]">
          暂无批次记录
        </div>
      ) : (
        <div className="mt-3 max-h-28 space-y-2 overflow-auto pr-1">
          {batches.slice(0, 20).map(batch => {
            const total = batch.total_count || 0;
            const completed = batch.completed_count || 0;
            const failed = batch.failed_count || 0;
            const progress = total > 0 ? Math.min(100, Math.round(((completed + failed) / total) * 100)) : 0;
            const canRetry = failed > 0 || batch.status === "failed" || batch.status === "partial_failed";
            return (
              <div key={batch.batch_id} className="rounded-xl border border-[#eadccf] bg-[#fffdf8] px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#241b15]">
                      {batch.knowledge_base_id} · {batch.batch_id.slice(0, 8)}
                    </div>
                    <div className="mt-1 text-xs text-[#8f8174]">
                      {statusLabels[batch.status || ""] || batch.status || "未知状态"} · {completed}/{total} 成功{failed ? ` · ${failed} 失败` : ""}
                    </div>
                  </div>
                  {canRetry && (
                    <button
                      type="button"
                      onClick={() => void onRetry(batch.batch_id)}
                      className="shrink-0 rounded-lg p-1.5 text-[#8a7665] hover:bg-[#f4dfd2] hover:text-[#b85f43]"
                      title="重试失败文档"
                    >
                      <RotateCcw className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#f1e6dc]">
                  <div className="h-full rounded-full bg-[#c96f52] transition-[width]" style={{ width: `${progress}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
