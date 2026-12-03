import { memo, useContext, useEffect, useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { useStore } from "zustand";
import { Bot, Check, CirclePause, LoaderCircle, Sparkles, UserRound, XCircle } from "lucide-react";
import type { CanvasStore } from "./store";
import { activeTaskStatuses, statusLabels, taskDisplayStatus, taskElapsed, taskQualityLabel } from "./projection";
import { taskToolCount, type SceneNode } from "./scene";
import { CanvasPaint } from "./paint";
import { taskConclusion } from "./detail";

export type TaskNode = Node<{ store: CanvasStore; taskId: string; vertical: boolean; kind: SceneNode["kind"] }, "task">;
export default memo(function CanvasNode({ data, selected, id, isConnectable }: NodeProps<TaskNode>) {
  const task = useStore(data.store, state => state.document.tasks[data.taskId]);
  const answer = useStore(data.store, state => data.kind === "captain" ? state.answer : "");
  const captainState = useStore(data.store, state => {
    if (data.kind !== "captain") return "";
    if (state.document.runStatus === "cancelled") return "cancelled";
    if (state.document.runStatus === "needs_confirmation") return "awaiting_confirmation";
    const workers = state.document.order.map(key => state.document.tasks[key]).filter(task => task.parentId && !task.sourceRunId);
    return workers.some(task => task.status === "awaiting_confirmation") ? "awaiting_confirmation" : workers.some(task => activeTaskStatuses.has(task.status)) ? "waiting" : "";
  });
  const { related, now } = useContext(CanvasPaint);
  const live = now === undefined;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!live || !task || task.sourceRunId || !activeTaskStatuses.has(task.status)) return;
    const timer = setInterval(() => tick(value => value + 1), 1000); return () => clearInterval(timer);
  }, [live, task?.status, task?.sourceRunId]);
  if (!task) return null;
  const input = data.kind === "input", captain = data.kind === "captain";
  const status = input ? "completed" : captain && captainState ? captainState : taskDisplayStatus(task);
  const busy = !task.sourceRunId && (status === "running" || status === "cancelling");
  const conclusion = taskConclusion(task), result = typeof conclusion === "string" ? conclusion : "已生成结构化结果";
  let preview = task.objective || result || task.action;
  if (input) preview = String(task.input.user_query || "此历史记录未保存完整提问");
  else if (captainState === "awaiting_confirmation") preview = "等待用户确认";
  else if (captainState === "waiting") preview = "等待队员完成，随后汇总回答";
  else if (captain) preview = answer || result || (status === "running" ? "正在汇总最终回答" : statusLabels[status]);
  const title = input ? "用户输入" : captain ? "主智能体汇总" : task.name;
  return <div className={`canvas-node ${selected ? "is-selected" : ""} ${related && !related.has(id) ? "is-dimmed" : ""} ${input || captain ? "is-endpoint" : ""}`} data-status={status} data-task-id={id} data-node-kind={data.kind}>
    {!input && <Handle type="target" position={data.vertical ? Position.Top : Position.Left} isConnectable={isConnectable && !task.sourceRunId && ["queued", "waiting"].includes(task.status)} className={isConnectable ? "canvas-edit-handle" : ""} />}
    <div className="canvas-node-heading">
      <span className="canvas-avatar">{input ? <UserRound size={15} /> : captain ? <Sparkles size={15} /> : <Bot size={15} />}</span>
      <strong title={title}>{title}</strong>
      {!input && <span className="canvas-node-state" aria-label={statusLabels[status]}>{busy ? <LoaderCircle size={13} className="animate-spin" /> : status === "completed" ? <Check size={13} /> : ["awaiting_confirmation", "waiting_supervisor", "waiting_capacity"].includes(status) ? <CirclePause size={13} /> : ["failed", "blocked", "cancelled", "interrupted"].includes(status) ? <XCircle size={13} /> : <span>●</span>}</span>}
    </div>
    <div className="canvas-node-meta"><span>{input ? "任务发起" : status === "completed" ? `执行完成 · ${taskQualityLabel(task)}` : statusLabels[status]}</span>{!input && task.startedAt && <time>{taskElapsed(task, now)}</time>}{!input && !captain && <span>{task.depth > 1 ? `第 ${task.depth} 层 · ` : ""}工具 {taskToolCount(task)}</span>}</div>
    <p className="canvas-node-preview" title={preview}>{preview.replace(/\s+/g, " ")}</p>
    {!captain && <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} isConnectable={isConnectable} className={isConnectable ? "canvas-edit-handle" : ""} />}
  </div>;
});
