import { CheckCircle2, Circle, LoaderCircle, XCircle } from "lucide-react";
import type { KnowledgeBase, KnowledgeDocument } from "../../services/knowledgeWorkspace";
import useKnowledgeDocumentStages, {type Stage} from "./useKnowledgeDocumentStages";
import KnowledgeProcessingTrace from './KnowledgeProcessingTrace';

const labels: Record<string, string> = {
  uploaded: "已接收",
  parsing: "解析文档",
  parsed: "解析完成",
  indexing: "建立索引",
  completed: "处理完成",
  multimodal: "多模态处理",
  postprocess: "知识增强",
  "postprocess.extract": "知识抽取",
  "postprocess.wiki": "Wiki 生成",
  "postprocess.auto_tag": "自动标签",
  "postprocess.question": "问题生成",
  "postprocess.failed": "失败位置",
  "postprocess.queued": "等待可用批次",
  "postprocess.review": "审阅跨文档条目",
  "postprocess.finalize": "整理链接与索引",
  "postprocess.generate": "生成页面",
  "postprocess.publish": "发布页面",
  retry_wait: "等待自动重试",
};
const formatTime = (value?: string | null) => value ? new Date(value).toLocaleString() : "—";
const formatDuration = (value?: number | null) => typeof value === "number" ? `${(value / 1000).toFixed(1)} 秒` : "进行中";
const statusText = (status: Stage["status"]) => status === "completed" || status === "done" ? "完成" : status === "failed" ? "失败" : status === "cancelled" ? "已取消" : status === "running" || status === "processing" || status === "finalizing" ? "进行中" : "等待中";
const icon = (status: Stage["status"]) => status === "completed" || status === "done" ? <CheckCircle2 className="text-emerald-600" size={16} /> : status === "failed" || status === "cancelled" ? <XCircle className="text-red-600" size={16} /> : status === "running" || status === "processing" || status === "finalizing" ? <LoaderCircle className="animate-spin text-amber-600" size={16} /> : <Circle className="text-slate-300" size={16} />;
const latestStages = (items: Stage[]): Stage[] => {
  const latest = new Map<string, Stage>();
  items.forEach((stage) => {
    const previous = latest.get(stage.name);
    if (!previous || (stage.attempt || 0) > (previous.attempt || 0) || String(stage.started_at || "") >= String(previous.started_at || "")) {
      latest.set(stage.name, {...stage, children: stage.children?.length ? latestStages(stage.children) : []});
    }
  });
  return Array.from(latest.values());
};
function StageRows({items, nested = false}: {items: Stage[]; nested?: boolean}) {
  return <div className={nested ? "ml-6 border-l pl-4" : ""}>{items.map((stage, index) => <div key={`${stage.name}-${stage.attempt || 1}-${index}`} className="border-b py-3 last:border-b-0">
    <div className="flex items-center gap-2">{icon(stage.status)}<span className="text-sm text-slate-700">{labels[stage.name] || stage.name}</span><span className="ml-auto text-xs text-slate-400">{statusText(stage.status)}</span></div>
    <div className="pl-6 text-xs text-slate-400">第 {stage.attempt || 1} 次 · {formatTime(stage.started_at)}{stage.finished_at ? ` → ${formatTime(stage.finished_at)}` : ""} · {formatDuration(stage.duration_ms)}</div>
    {stage.error_message && <p role="alert" className="ml-6 mt-2 rounded bg-red-50 p-2 text-xs text-red-700">{stage.error_code ? `${stage.error_code}：` : ""}{stage.error_message}</p>}
    {stage.children?.length ? <details className="mt-2"><summary className="ml-6 cursor-pointer text-xs text-slate-500">展开阶段明细（{stage.children.length}）</summary><StageRows items={stage.children} nested /></details> : null}
  </div>)}</div>;
}

const taskLabels: Record<string, string> = {queued: "排队中", active: "执行中", cancelling: "正在停止", recovering: "等待恢复", stalled: "任务中断", unknown: "等待确认", completed: "已完成", failed: "失败", cancelled: "已停止"};
export default function KnowledgeDocumentStages({ kb, document, onUpdated }: { kb: KnowledgeBase; document: KnowledgeDocument; onUpdated: () => Promise<void> }) {
  const {result, error, busy, control} = useKnowledgeDocumentStages(kb.id, document.id, onUpdated);
  return <section aria-label="文档处理状态" className="space-y-4">
    <KnowledgeProcessingTrace kbId={kb.id} documentId={document.id}/>
    {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {!result && !error && <p role="status" className="text-sm text-slate-500">正在加载处理状态…</p>}
    {result && <>
      <div className="rounded-lg border p-4">
        {result.stall_state === "stalled" && <p role="status" className="mb-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">未检测到执行此任务的工作进程，且超过 20 分钟没有阶段更新。最近活动：{formatTime(result.last_activity_at)}。</p>}
        {result.can_recover_document && <button className="mb-3 rounded border px-3 py-1 text-sm" disabled={busy} onClick={() => void control(null, "retry")}>重新提交解析</button>}
        {result.tasks.map(task => <div key={`${task.kind}:${task.job_id}`} role="group" className="mb-3 space-y-2 rounded-lg border bg-slate-50 p-3" aria-label={task.kind === "wiki" ? "Wiki任务" : "解析任务"}>
          <div className="flex items-center justify-between gap-3"><span className="text-sm font-medium">{task.kind === "wiki" ? "Wiki / 知识增强" : "文档解析与入库"}</span><span className="text-xs">{taskLabels[task.state] || task.state}</span></div>
          <p className="text-sm text-slate-600">{labels[task.stage] || task.stage}{task.progress_total > 0 && task.progress_current > 0 ? ` · ${task.progress_current} / ${task.progress_total}` : ""}</p>
          {task.state === "queued" && <p className="text-xs text-slate-500">任务仍在队列中，等待执行资源。</p>}
          {task.state === "recovering" && <p className="text-xs text-slate-500">当前没有工作进程执行，等待自动恢复，也可以手动继续。</p>}
          {task.error && <p className="text-xs text-red-700">{task.error}</p>}
          <div className="flex gap-2">
            {task.can_retry && <button className="rounded border bg-white px-3 py-1 text-sm" disabled={busy} onClick={() => void control(task, "retry")}>{["failed", "cancelled", "stalled"].includes(task.state) ? "重试任务" : "继续处理"}</button>}
            {task.can_cancel && <button className="rounded border bg-white px-3 py-1 text-sm text-red-700" disabled={busy} onClick={() => void control(task, "cancel")}>停止{task.kind === "wiki" ? "Wiki任务" : "解析"}</button>}
          </div>
        </div>)}
        <details className="mt-3"><summary className="cursor-pointer text-sm font-medium">阶段摘要</summary><StageRows items={latestStages(result.stages)} /></details>
      </div>
      {result.error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{result.error}</p>}
    </>}
  </section>;
}
