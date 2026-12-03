import { API_BASE } from "./api";
import { createClientRequestId } from "./requestId";

export type WorkerReference = { run_id: string; task_id: string; revision: number };
export type WorkerContinuation = WorkerReference & { sessionId: string; role: string };
export const CONTINUE_WORKER_EVENT = "agent:continue-worker";

export function selectWorkerContinuation(worker: WorkerContinuation) {
  window.dispatchEvent(new CustomEvent<WorkerContinuation>(CONTINUE_WORKER_EVENT, { detail: worker }));
}

export async function sendTeamMessage(runId: string, message: string, targetTaskId?: string, requestId = createClientRequestId()) {
  const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/messages`, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, target_task_id: targetTaskId || null, client_request_id: requestId }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || "补充指令发送失败");
  return payload as { accepted: boolean; message_id: string; run_id: string; instruction_seq?: number; instruction_timestamp?: string };
}

export async function cancelAgentRun(runId: string) {
  const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST", credentials: "include",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "停止请求失败，请重试");
  return payload as { cancelled: boolean; run_id: string };
}

export async function redirectTask(runId: string, taskId: string, message: string, requestId = createClientRequestId()) {
  const response = await fetch(
    `${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/tasks/${encodeURIComponent(taskId)}/redirect`,
    {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, client_request_id: requestId }),
    });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || "改方向请求提交失败");
  return payload as { accepted: boolean; mode: "queued" | "applied"; message_id?: string; run_id: string; task_id: string };
}
