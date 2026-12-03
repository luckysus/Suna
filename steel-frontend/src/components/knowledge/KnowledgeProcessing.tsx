import useKnowledgeInteraction from './useKnowledgeInteraction';
import { useEffect, useState } from "react";
import {
  getLiteratureBatches,
  getLiteratureBatchLogs,
  retryLiteratureBatch,
} from "../../services/literature";
import { API_BASE } from "../../services/api";
import KnowledgeDialog from "./KnowledgeDialog";
import type { LiteratureBatchInfo } from "../../services/literatureTypes";
import type { KnowledgeBase } from "../../services/knowledgeWorkspace";
import { buttonClass } from "./KnowledgeSettingsForm";
import { formatBeijingTime } from "../../utils/date";
import { rebuildKnowledgeBaseIndex } from "../../services/knowledgeWorkspace";

type Log = { id?: number; stage?: string; level?: string; message?: string };
const statuses: Record<string, string> = {
  created: "已创建",
  pending: "等待中",
  uploading: "上传中",
  parsing: "解析中",
  indexing: "入库中",
  completed: "完成",
  failed: "失败",
  partial_failed: "部分失败",
  processing: "处理中",
};
export default function KnowledgeProcessing({ kb }: { kb: KnowledgeBase }) {
  const interactions = useKnowledgeInteraction();
  const [batches, setBatches] = useState<LiteratureBatchInfo[]>([]),
    [selected, setSelected] = useState("");
  const [logs, setLogs] = useState<Log[]>([]),
    [error, setError] = useState("");
  const [loading, setLoading] = useState(true),
    [revision, setRevision] = useState(0);
  const [action, setAction] = useState<"retry" | "cancel" | null>(null), [busy, setBusy] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  useEffect(() => {
    let active = true,
      timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const result = await getLiteratureBatches({ knowledgeBaseId: kb.id });
        if (active) {
          setBatches(result.batches);
          setError("");
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) {
          setLoading(false);
          timer = setTimeout(load, 5000);
        }
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [kb.id, revision]);
  useEffect(() => {
    setLogs([]);
    if (!selected) return;
    let active = true,
      timer: ReturnType<typeof setTimeout>,
      after = 0;
    const load = async () => {
      try {
        const result = await getLiteratureBatchLogs(selected, after);
        if (active) {
          const entries = result.logs || [];
          setLogs((previous) => [...previous, ...entries].slice(-1000));
          after = Math.max(after, ...entries.map((entry) => entry.id || 0));
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) timer = setTimeout(load, 3000);
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selected, revision]);
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">处理批次</h2>
        <div className="flex gap-2">
          {kb.can_write && <button className={buttonClass} disabled={rebuilding} onClick={async () => {
            if (!await interactions.confirm("将重新处理当前知识库中的全部文件文档，正在处理的文档会跳过。是否继续？")) return;
            setRebuilding(true); setError("");
            try {
              const result = await rebuildKnowledgeBaseIndex(kb.id);
              setError(`已提交 ${result.queued.length} 个文档，跳过 ${result.skipped.length} 个文档。`);
              setRevision((n) => n + 1);
            } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
            finally { setRebuilding(false); }
          }}>{rebuilding ? "提交中…" : "重建索引"}</button>}
          <button className={buttonClass} onClick={() => setRevision((n) => n + 1)}>刷新</button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">加载中…</p>
      ) : !batches.length ? (
        <p className="text-sm text-slate-500">暂无可访问的处理批次。</p>
      ) : (
        <div className="space-y-2">
          {batches.map((batch) => (
            <button
              key={batch.batch_id}
              className={`block w-full rounded-lg border p-4 text-left text-sm ${selected === batch.batch_id ? "border-emerald-500 bg-emerald-50" : ""}`}
              onClick={() => setSelected(batch.batch_id)}
            >
              <span>
                {batch.created_at
                  ? formatBeijingTime(batch.created_at)
                  : "处理批次"}{" "}
                · {statuses[batch.status || ""] || batch.status}
              </span>
              <p className="mt-2 text-slate-500">
                共 {batch.total_count || 0} 项 · 完成{" "}
                {batch.completed_count || 0} · 失败 {batch.failed_count || 0} ·
                解析中 {batch.parsing_count || 0} · 入库中{" "}
                {batch.indexing_count || 0}
              </p>
              {batch.error_summary && (
                <p className="mt-2 text-red-600">{batch.error_summary}</p>
              )}
            </button>
          ))}
        </div>
      )}
      {selected && (
        <div className="rounded-lg border p-4">
          {kb.can_write && <div className="mb-4 flex gap-3">
            <button disabled={busy} className={buttonClass} onClick={() => {setError("");setAction("retry");}}>重试失败项</button>
            <button disabled={busy} className={buttonClass} onClick={() => {setError("");setAction("cancel");}}>取消解析</button>
          </div>}
          <h3 className="mb-3 text-sm font-semibold">处理日志（最近1000条）</h3>
          <div className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs leading-6">
            {logs.length
              ? logs.map((log, index) => (
                  <p
                    key={log.id ?? index}
                    className={
                      log.level === "error" ? "text-red-600" : "text-slate-600"
                    }
                  >
                    {log.stage && `[${log.stage}] `}
                    {log.message}
                  </p>
                ))
              : "暂无日志"}
          </div>
        </div>
      )}
      {action && <KnowledgeDialog title={action === "retry" ? "重试失败项" : "取消解析"} onClose={() => {if (!busy) setAction(null);}}>
        <p className="text-sm">{action === "retry" ? "重试当前批次失败的文档，已完成的文档不受影响。" : "保留源文件，在当前云端请求返回后停止后续处理。已开始写入索引的文档会继续完成。"}</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <button className={`${buttonClass} mt-4`} disabled={busy} onClick={async () => {
          setBusy(true);setError("");
          try {
            if (action === "retry") await retryLiteratureBatch(selected);
            else {
              const response = await fetch(`${API_BASE}/api/literature/batches/${encodeURIComponent(selected)}/cancel`, {method: "POST", credentials: "include"});
              const body = await response.json(); if (!response.ok) throw new Error(body.detail || "取消失败");
            }
            setAction(null);setRevision(value => value + 1);
          } catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
        }}>{busy ? "提交中…" : "确认"}</button>
      </KnowledgeDialog>}
    {interactions.dialog}</section>
  );
}
