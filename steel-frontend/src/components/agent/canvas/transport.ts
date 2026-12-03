import type { AgentRunEvent, AgentExecutionState } from "../../../agent/types";
import { API_BASE } from "../../../services/api";
import type { CanvasStore } from "./store";
import type { CanvasTask } from "./projection";

export type ExecutionState = AgentExecutionState;

/** Read the existing durable log, including all pages. This never starts a run. */
export async function fetchCanvasEvents(runId: string, afterSeq: number, signal?: AbortSignal) {
  let cursor = Math.max(0, Math.floor(afterSeq)), sessionId = "", isActive: boolean | undefined, execution: ExecutionState | null = null;
  const events: AgentRunEvent[] = [];
  while (true) {
    const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/events?after_seq=${cursor}&limit=500`, { credentials: "include", signal });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "读取执行记录失败，请重新连接");
    const page = (Array.isArray(payload.events) ? payload.events : []) as AgentRunEvent[];
    events.push(...page); sessionId = payload.session_id || sessionId; isActive = payload.is_active;
    execution = payload.execution || execution;
    const next = Number(payload.next_after_seq) || page[page.length - 1]?.seq || cursor;
    if (!payload.has_more) break;
    if (next <= cursor) throw new Error("事件日志分页未前进，请重新连接");
    cursor = next;
  }
  return { events, sessionId, isActive, execution };
}

export async function updateTaskDependencies(store: CanvasStore, task: CanvasTask, dependsOn: string[]) {
  const runId = store.getState().document.runId;
  const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/tasks/${encodeURIComponent(task.id)}/dependencies`, {
    method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ depends_on: dependsOn, revision: task.taskRevision }),
  });
  const payload = await response.json().catch(() => ({}));
  const replay = await fetchCanvasEvents(runId, store.getState().document.cursor);
  store.getState().ingest(replay.events);
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "依赖修改失败");
}

export async function cancelCanvasTask(store: CanvasStore, taskId: string) {
  const runId = store.getState().document.runId;
  const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/tasks/${encodeURIComponent(taskId)}/cancel`, {
    method: "POST", credentials: "include",
  });
  const payload = await response.json().catch(() => ({}));
  const replay = await fetchCanvasEvents(runId, store.getState().document.cursor);
  store.getState().ingest(replay.events);
  const task = store.getState().document.tasks[taskId];
  if (!response.ok && !(response.status === 409 && task && task.endedAt)) {
    throw new Error(typeof payload.detail === "string" ? payload.detail : "停止任务失败");
  }
}

export async function resumeCanvasRun(runId: string, retryUncertain = false) {
  const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/resume`, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ retry_uncertain_tool: retryUncertain }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "无法恢复运行");
}
