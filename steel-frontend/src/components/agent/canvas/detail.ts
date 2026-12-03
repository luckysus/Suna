import type { AgentRunEvent } from "../../../agent/types";
import type { CanvasTask } from "./projection";

const record = (v: unknown): Record<string, unknown> => v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
const content = (v: unknown) => typeof v === "string" ? v : "";
export function readableTaskValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  try { const parsed = JSON.parse(text); return parsed && typeof parsed === "object" ? parsed : value; } catch { return value; }
}
export function taskConclusion(task: CanvasTask): unknown {
  const parsed = readableTaskValue(task.result.answer);
  if (typeof parsed === "string" && parsed.trim()) return parsed;
  if (content(task.result.summary)) return task.result.summary;
  const outputs = record(task.result.outputs);
  for (const value of [record(parsed), outputs]) for (const field of ["answer", "summary", "conclusion"]) if (content(value[field])) return value[field];
  return Object.keys(outputs).length ? outputs : parsed || "";
}
export type TaskProcessRow = {
  id: string; kind: "thinking" | "speech" | "tool" | "verification" | "notice";
  title: string; text: string; status: string; timestamp: string;
  toolName: string; input: unknown; output: unknown; elapsed: number | null; permission: string;
};

/** One row per actual tool invocation/model turn, updated in place by later events. */
export function taskProcessRows(task: CanvasTask): TaskProcessRow[] {
  const rows: TaskProcessRow[] = [], byId = new Map<string, TaskProcessRow>();
  const callRefs = Array.isArray(task.result.tool_calls) ? task.result.tool_calls.map(record) : [];
  for (const event of task.events) {
    const payload = record(event.payload_summary);
    let kind: TaskProcessRow["kind"] | null = null, id = "";
    if (event.tool_name) { kind = "tool"; id = `tool:${event.tool_name}:${payload.provider_call_id || payload.call_id || event.turn_id || event.event_id}`; }
    else if (event.phase === "reasoning") { kind = "thinking"; id = `thought:${event.turn_id || event.event_id}`; }
    else if (["assistant_message", "answer_delta"].includes(event.phase)) { kind = "speech"; id = `speech:${event.turn_id || event.event_id}`; }
    else if (event.phase.startsWith("verification")) { kind = "verification"; id = `verify:${event.turn_id || task.id}`; }
    else if (["error", "task_cancel_requested", "worker_escalated", "worker_resumed", "user_instruction", "team_instruction_received", "plan_revised"].includes(event.phase)) { kind = "notice"; id = event.event_id; }
    if (!kind) continue;
    let row = byId.get(id);
    if (!row) {
      row = { id, kind, title: event.title || event.phase, text: "", status: event.status, timestamp: event.timestamp,
        toolName: event.tool_name || "", input: null, output: null, elapsed: null, permission: "" };
      rows.push(row); byId.set(id, row);
    }
    if (kind === "tool") {
      const ref = callRefs.find(call => call.provider_call_id === payload.provider_call_id && payload.provider_call_id
        || call.call_id === payload.call_id && payload.call_id);
      row.input = payload.arguments ?? payload.tool_arguments ?? ref?.arguments ?? row.input;
      row.permission = content(payload.permission_reason) || content(ref?.permission_reason) || content(payload.permission) || content(ref?.permission) || row.permission;
      if (event.phase === "tool_result" || event.phase === "tool_call_completed") {
        const lastCall = [...callRefs].reverse().find(call => call.tool_name === event.tool_name);
        const savedResult = ref && ref === lastCall ? record(task.result.tool_results)[event.tool_name!] : undefined;
        row.output = payload.result ?? payload.result_preview ?? savedResult ?? ref?.result_summary ?? payload.result_summary ?? event.detail ?? row.output;
      }
      row.text = content(payload.result_summary) || event.detail || row.text;
      row.elapsed = typeof payload.elapsed_ms === "number" ? payload.elapsed_ms : typeof ref?.duration_ms === "number" ? ref.duration_ms : row.elapsed;
      row.status = event.phase === "tool_call_requested" ? "running" : event.status;
      row.title = row.toolName;
    } else {
      const incoming = event.detail || content(payload.summary);
      row.text = payload.is_delta || event.phase === "reasoning" && event.status === "running" ? row.text + incoming : incoming || row.text;
      row.status = event.status; row.title = kind === "thinking" ? "思考" : kind === "speech" ? "模型输出" : kind === "verification" ? "结果校验" : event.title;
    }
  }
  const settled = !["queued", "waiting", "waiting_supervisor", "running", "cancelling"].includes(task.status);
  if (settled) for (const row of rows) {
    if (["failed", "blocked", "cancelled", "interrupted"].includes(task.status) && ["running", "pending", "needs_confirmation", "awaiting_confirmation"].includes(row.status)) row.status = task.status;
    else if (["thinking", "speech"].includes(row.kind) && row.status === "running") row.status = "completed";
  }
  return rows;
}

export type TaskResource = { label: string; value: string; href?: string };
/** Extract only real resource references, never turn arbitrary tool strings into links. */
export function taskResources(task: CanvasTask): TaskResource[] {
  const items: TaskResource[] = [], seen = new Set<string>();
  const add = (item: TaskResource) => { const key = item.href || item.value; if (!seen.has(key)) { seen.add(key); items.push(item); } };
  for (const raw of Array.isArray(task.result.evidence_refs) ? task.result.evidence_refs : []) if (typeof raw === "string") add({ label: "来源", value: raw });
  const visit = (value: unknown, depth = 0) => {
    if (depth > 6) return;
    if (Array.isArray(value)) { value.slice(0, 100).forEach(item => visit(item, depth + 1)); return; }
    const item = record(value);
    for (const key of ["artifact_ref", "export_url", "url", "source_url", "download_url"]) {
      const raw = content(item[key]); if (!raw) continue;
      if (key === "artifact_ref") { add({ label: "工具产物", value: raw }); continue; }
      try {
        const parsed = new URL(raw, "https://local.invalid");
        if (!["https:", "http:"].includes(parsed.protocol) || parsed.username || parsed.password) continue;
        const local = raw.startsWith("/api/") && !raw.startsWith("//");
        if (!local && !/^https?:\/\//i.test(raw)) continue;
        if (parsed.origin === "https://local.invalid" && !local) continue;
        if ([...parsed.searchParams.keys()].some(key => /(?:api[_-]?key|token|secret|signature|credential|password|authorization)/i.test(key))) continue;
        add({ label: key === "export_url" || key === "download_url" ? "导出文件" : "来源", value: content(item.title) || content(item.name) || raw, href: local ? raw : parsed.href });
      } catch { /* Invalid/missing resource URLs remain plain event data. */ }
    }
    for (const [key, nested] of Object.entries(item)) if (!key.startsWith("_") && !/key|secret|token|password|context/i.test(key)) visit(nested, depth + 1);
  };
  visit(task.result.tool_results); visit(task.result.outputs); visit(task.result.tool_calls);
  return items;
}
