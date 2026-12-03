import type { AgentRunEvent } from "../../../agent/types";

export type TaskStatus = "queued" | "waiting" | "waiting_supervisor" | "running" | "cancelling" | "awaiting_confirmation" | "completed" | "failed" | "blocked" | "cancelled" | "interrupted" | "needs_clarification";
type CanvasDisplayStatus = TaskStatus | "waiting_capacity";
export type CanvasTask = {
  id: string; memberId: string; name: string; role?: string; parentId: string; dependsOn: string[];
  optionalDependsOn: string[];
  objective: string; status: TaskStatus; qualityStatus: string; action: string; startedAt: string; endedAt: string;
  input: Record<string, unknown>; model: Record<string, unknown>; result: Record<string, unknown>;
  tools: string[]; revision: number | null;
  graphId: string; taskRevision: number; depth: number;
  continuationTaskId?: string;
  sourceRunId?: string;
  waitingForSlot?: boolean;
  events: AgentRunEvent[]; modern: boolean;
};
export type CanvasLink = { id: string; source: string; target: string; kind: "delegation" | "dependency" };
export type CanvasDocument = {
  runId: string; tasks: Record<string, CanvasTask>; order: string[]; links: CanvasLink[];
  events: AgentRunEvent[]; cursor: number; runStatus: string; startedAt: string; endedAt: string;
  topology: string;
};
const names: Record<string, string> = { supervisor: "主智能体", literature_evidence_agent: "文献证据", production_data_agent: "生产数据", materials_design_agent: "材料设计", process_optimization_agent: "工艺优化" };
export const statusLabels: Record<CanvasDisplayStatus, string> = { queued: "排队中", waiting: "等待上游", waiting_capacity: "等待执行名额", waiting_supervisor: "等待主管决定", running: "执行中", cancelling: "正在停止", awaiting_confirmation: "等待确认", completed: "已完成", failed: "失败", blocked: "已阻塞", cancelled: "已停止", interrupted: "执行已中断", needs_clarification: "待补充" };
export const activeTaskStatuses = new Set<TaskStatus>(["queued", "waiting", "waiting_supervisor", "running", "cancelling"]);
export const taskDisplayStatus = (task: CanvasTask): CanvasDisplayStatus => task.waitingForSlot ? "waiting_capacity" : task.status;
const waitingRunStatuses = new Set(["needs_confirmation", "needs_input", "needs_clarification"]);
export const objectValue = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export function taskQualityLabel(task: CanvasTask): string {
  const acceptance = objectValue(objectValue(task.result.validation_results).delivery_quality);
  const label = task.qualityStatus === "passed" && acceptance.scope === "evidence_references"
    ? "引用检查通过"
    : ({ passed: "已声明检查通过", failed: "质量检查未通过", not_evaluated: "完整性未评估" }[task.qualityStatus] || task.qualityStatus);
  return label + (objectValue(acceptance.dimensions).tool_execution === "failed" ? " · 工具异常" : "");
}
export function safeCanvasData(value: unknown, depth = 0): unknown {
  if (depth > 9) return "[内容层级过深，已省略]";
  if (Array.isArray(value)) return value.slice(0, 100).map(item => safeCanvasData(item, depth + 1));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([key]) => !key.startsWith("_") && !/api.?key|token|secret|password|authorization|cookie|credential|system.?prompt|role.?prompt/i.test(key)).map(([key, item]) => [key, safeCanvasData(item, depth + 1)]));
  return value;
}
const text = (value: unknown) => typeof value === "string" ? value : "";
const strings = (value: unknown) => Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
const sourceTaskId = (event: AgentRunEvent, knownTaskIds: ReadonlySet<string>) => {
  const taskId = text(event.task_id), payload = objectValue(event.payload_summary);
  const source = text(payload.source_task_id)
    || (knownTaskIds.has(text(payload.worker_id)) ? text(payload.worker_id) : "");
  return taskId && source && source !== taskId ? source : "";
};
function taskStatus(status: string): TaskStatus {
  if (["needs_confirmation", "awaiting_confirmation"].includes(status)) return "awaiting_confirmation";
  if (["error", "timeout"].includes(status)) return "failed";
  if (["needs_input", "needs_identifier"].includes(status)) return "needs_clarification";
  return status !== "waiting_capacity" && status in statusLabels ? status as TaskStatus : "running";
}
export function emptyCanvasDocument(runId = ""): CanvasDocument {
  return { runId, tasks: {}, order: [], links: [], events: [], cursor: 0, runStatus: "running", startedAt: "", endedAt: "", topology: "" };
}

/** A single fold for live SSE, reconnection and saved conversations. Tool errors
 * never finish an agent task: the agent may correct and retry the tool. */
export function projectCanvas(events: AgentRunEvent[], previous?: CanvasDocument): CanvasDocument {
  const ordered = [...new Map(events.filter(e => e?.event_id).map(e => [e.event_id, e])).values()]
    .sort((a, b) => a.seq - b.seq || a.event_id.localeCompare(b.event_id));
  const runId = ordered[0]?.run_id || previous?.runId || "";
  const canAppend = previous?.runId === runId && previous.events.length <= ordered.length
    && previous.events.every((e, i) => e === ordered[i])
    && !ordered.slice(previous.events.length).some(event => event.phase === "team_plan_continued");
  if (canAppend && previous!.events.length === ordered.length) return previous!;
  const base = canAppend ? previous! : emptyCanvasDocument(runId);
  const doc: CanvasDocument = { ...base, tasks: { ...base.tasks }, order: [...base.order], events: ordered };
  const fold = new Map<string, string>();
  const inherited = new Set(ordered.flatMap(event => {
    const tasks = objectValue(event.payload_summary).tasks;
    return event.phase === "team_plan_continued" && Array.isArray(tasks) ? tasks.map(item => text(objectValue(item).task_id)) : [];
  }));
  const knownTaskIds = new Set(ordered.map(event => text(event.task_id)).filter(Boolean));
  for (const event of ordered) {
    const taskId = text(event.task_id), source = sourceTaskId(event, knownTaskIds);
    if (taskId && source && !inherited.has(source)) fold.set(taskId, source);
  }
  // A continued worker is the same seat, not a second member node.
  for (const [continuationId, sourceId] of fold) {
    const old = doc.tasks[continuationId];
    if (!old) continue;
    const target = doc.tasks[sourceId];
    if (target) {
      target.events = [...target.events, ...old.events];
      target.continuationTaskId = continuationId;
      target.status = old.status;
      target.waitingForSlot = old.waitingForSlot;
      target.result = Object.keys(old.result).length ? old.result : target.result;
      target.qualityStatus = old.qualityStatus;
      target.endedAt = old.endedAt;
      target.objective = old.objective || target.objective;
      target.graphId = old.graphId || target.graphId;
      target.memberId = old.memberId || target.memberId;
      target.name = old.name !== "子智能体" ? old.name : target.name;
      target.role = old.role || target.role;
      target.parentId = old.parentId || target.parentId;
      if (old.dependsOn.length) {
        target.dependsOn = old.dependsOn;
        target.optionalDependsOn = old.optionalDependsOn;
      }
      target.input = Object.keys(old.input).length ? old.input : target.input;
      target.model = Object.keys(old.model).length ? old.model : target.model;
      target.tools = old.tools.length ? old.tools : target.tools;
      target.revision = old.revision ?? target.revision;
      target.taskRevision = Math.max(target.taskRevision, old.taskRevision);
      target.depth = old.depth || target.depth;
      target.modern ||= old.modern;
      delete doc.tasks[continuationId];
      doc.order = doc.order.filter(id => id !== continuationId);
    } else {
      doc.tasks[sourceId] = { ...old, id: sourceId, continuationTaskId: continuationId };
      doc.order = doc.order.map(id => id === continuationId ? sourceId : id);
    }
  }
  const touched = new Set<string>();
  const ensure = (id: string) => {
    const seat = fold.get(id) || id;
    if (!doc.tasks[seat]) {
      doc.tasks[seat] = { id: seat, memberId: "", name: "子智能体", parentId: "", dependsOn: [], optionalDependsOn: [], objective: "", status: "queued", qualityStatus: "not_evaluated", action: "等待执行", startedAt: "", endedAt: "", input: {}, model: {}, result: {}, tools: [], revision: null, graphId: "", taskRevision: 1, depth: 0, events: [], modern: false };
      doc.order.push(seat); touched.add(seat);
    } else if (!touched.has(seat)) {
      doc.tasks[seat] = { ...doc.tasks[seat], events: [...doc.tasks[seat].events] }; touched.add(seat);
    }
    const task = doc.tasks[seat];
    if (seat !== id) task.continuationTaskId = id;
    return task;
  };
  for (const event of ordered.slice(canAppend ? base.events.length : 0)) {
    if (event.run_id !== runId) continue;
    doc.cursor = Math.max(doc.cursor, event.seq);
    doc.startedAt ||= event.timestamp;
    const payload = objectValue(event.payload_summary);
    if (["run_completed", "run_failed", "run_blocked", "run_cancelled", "run_interrupted"].includes(event.phase) || (event.phase === "error" && !event.task_id)) {
      doc.runStatus = event.status || "failed";
      doc.endedAt = text(payload.attempt_ended_at) || event.timestamp;
      // A waiting run has ended its output attempt while its tasks remain open.
      for (const id of doc.order) {
        if (doc.tasks[id].sourceRunId) continue;
        const status = doc.tasks[id].status;
        if (doc.tasks[id].waitingForSlot) ensure(id).waitingForSlot = false;
        if (!waitingRunStatuses.has(doc.runStatus) && (activeTaskStatuses.has(status) || (doc.runStatus === "cancelled" && status === "awaiting_confirmation"))) {
          const task = ensure(id); task.status = doc.runStatus === "cancelled" ? "cancelled" : "interrupted";
          task.endedAt = event.timestamp; task.action = statusLabels[task.status];
        }
      }
    }
    if (event.phase === "run_recovered") {
      doc.runStatus = "running"; doc.endedAt = "";
      for (const id of doc.order) if (doc.tasks[id].status === "interrupted" && !doc.tasks[id].sourceRunId) {
        const task = ensure(id); task.endedAt = "";
        task.status = task.startedAt ? "running" : task.dependsOn.length ? "waiting" : "queued";
        task.action = "正在恢复执行";
      }
    }
    const historical = event.phase === "team_plan_continued";
    if ((historical || event.phase === "dag_planned") && Array.isArray(payload.tasks)) {
      for (const raw of payload.tasks) {
        const item = objectValue(raw); const id = text(item.task_id);
        if (!id) continue;
        const task = ensure(id);
        task.memberId = text(item.receiver_agent_id);
        task.name = text(item.member_name) || (task.name !== "子智能体" && task.name !== task.memberId ? task.name : names[task.memberId] || task.memberId || task.name);
        const parent = (historical ? event.task_id : text(item.parent_task_id) || event.task_id) || "";
        task.parentId = fold.get(parent) || parent;
        task.graphId = (historical ? text(item.graph_id) : event.graph_id) || task.graphId;
        if (task.taskRevision === 1) {
          task.dependsOn = strings(item.depends_on).map(dep => fold.get(dep) || dep);
          if (Array.isArray(item.optional_depends_on)) task.optionalDependsOn = strings(item.optional_depends_on).map(dep => fold.get(dep) || dep);
        }
        task.objective = text(item.objective);
        if (historical) {
          task.sourceRunId = text(item.source_run_id);
          task.status = taskStatus(text(item.status));
          task.qualityStatus = text(item.quality_status) || "not_evaluated";
          task.action = "历史任务 · " + statusLabels[task.status];
          task.modern = true;
        } else if (["queued", "waiting"].includes(task.status)) task.status = task.dependsOn.length ? "waiting" : "queued";
      }
    }
    if (!event.task_id) continue;
    if (event.phase === "verification" && event.actor_id === "verification_agent" && ["pass", "revise", "block"].includes(text(payload.decision))) {
      // Earlier histories attached the verdict to the checked member instead
      // of the verifier. An explicit verdict proves the check itself finished.
      const id = doc.tasks[event.task_id]?.memberId === "verification_agent" ? event.task_id : `${event.task_id}:verification`;
      if (doc.tasks[id]) {
        const verifier = ensure(id);
        verifier.events.push(event); verifier.endedAt = event.timestamp;
        if (!["cancelled", "failed"].includes(verifier.status)) verifier.status = "completed";
        verifier.result = { ...verifier.result, ...payload, summary: event.detail };
        verifier.action = payload.decision === "pass" ? "校验通过" : payload.decision === "revise" ? "校验完成：需修订" : "校验完成：不通过";
        continue;
      }
    }
    // Only actual agent/delegation/task observations create tasks. The verifier
    // and infrastructure tools are not extra members on the canvas.
    const agentEvent = ["agent_started", "agent_synthesis", "delegation", "dependency_waiting"].includes(event.phase) || event.phase.startsWith("task_");
    if (!agentEvent && !doc.tasks[event.task_id]) continue;
    const task = ensure(event.task_id);
    task.events.push(event);
    if (["agent_started", "dependency_waiting", "worker_escalated", "worker_resumed", "task_cancel_requested", "task_finished"].includes(event.phase)) task.waitingForSlot = false;
    if (event.phase === "worker_escalated") { task.status = event.status === "waiting_supervisor" ? "waiting_supervisor" : task.status; task.action = event.detail || event.title; }
    if (event.phase === "worker_resumed") { task.status = taskStatus(event.status); task.action = event.title; }
    if (["user_instruction", "team_instruction_received", "plan_revised"].includes(event.phase)) task.action = event.title;
    task.modern ||= payload.task_protocol === 1;
    const parent = text(payload.parent_task_id) || task.parentId;
    task.parentId = fold.get(parent) || parent;
    task.graphId = event.graph_id || task.graphId;
    if (task.taskRevision === 1 && event.depends_on?.length) task.dependsOn = event.depends_on.map(dep => fold.get(dep) || dep);
    if (Array.isArray(payload.optional_depends_on)
      && (typeof payload.task_revision === "number" ? payload.task_revision >= task.taskRevision : task.taskRevision === 1)) {
      task.optionalDependsOn = strings(payload.optional_depends_on).map(dep => fold.get(dep) || dep);
    }
    const memberId = text(payload.member_id) || text(payload.receiver_agent_id)
      || (event.actor_type === "agent" && event.actor_id !== "verification_agent" ? event.actor_id : "");
    if (memberId) task.memberId = memberId;
    task.role = text(payload.worker_role) || task.role;
    task.name = task.role || text(payload.member_name) || (task.name !== "子智能体" && task.name !== task.memberId ? task.name : names[task.memberId] || task.name);
    if (event.phase === "agent_started") {
      task.name = task.role || event.actor_name || task.name; task.startedAt ||= event.timestamp;
      task.status = "running"; task.objective = text(payload.objective) || event.detail || task.objective;
      task.action = "正在处理任务";
    }
    if (["task_planned", "delegation"].includes(event.phase)) {
      task.objective = text(payload.objective) || event.detail || task.objective;
      if (!task.startedAt) task.status = task.dependsOn.length ? "waiting" : "queued";
    }
    if (payload.input) task.input = objectValue(payload.input);
    if (payload.model) task.model = objectValue(payload.model);
    if (Array.isArray(payload.tools)) task.tools = strings(payload.tools);
    if (typeof payload.config_revision === "number") task.revision = payload.config_revision;
    if (typeof payload.task_revision === "number") task.taskRevision = Math.max(task.taskRevision, payload.task_revision);
    if (typeof payload.delegation_depth === "number") task.depth = payload.delegation_depth;
    if (event.phase === "task_dependencies_updated") {
      if (typeof payload.task_revision === "number" && payload.task_revision >= task.taskRevision) task.dependsOn = strings(event.depends_on).map(dep => fold.get(dep) || dep);
      if (!task.startedAt && ["waiting", "queued"].includes(task.status)) task.status = task.dependsOn.length ? "waiting" : "queued";
    }
    if (event.phase === "task_capacity_changed") {
      if (event.status === "waiting_capacity" && task.status !== "cancelling") {
        task.waitingForSlot = true;
        // A pending task remains editable, while a resumed task keeps its running permissions.
        task.status = payload.resuming === true ? "running" : "queued";
        task.endedAt = "";
      } else if (task.waitingForSlot) {
        task.waitingForSlot = false;
        task.status = taskStatus(event.status);
        task.action = statusLabels[task.status];
      }
    }
    if (event.phase === "dependency_waiting") { task.status = event.status === "blocked" ? "blocked" : "waiting"; task.action = event.detail || "等待上游"; }
    if (event.tool_name && !["completed", "cancelled", "failed", "blocked"].includes(task.status)) {
      task.action = event.title || event.tool_name;
      if (["needs_confirmation", "awaiting_confirmation"].includes(event.status)) task.status = "awaiting_confirmation";
    }
    if (event.phase === "task_cancel_requested") { task.status = "cancelling"; task.action = event.detail || "请求停止"; }
    if (event.phase === "task_finished") {
      if (payload.result) task.result = objectValue(payload.result);
      task.qualityStatus = text(task.result.quality_status) || task.qualityStatus;
      task.status = event.status === "cancelled" ? "cancelled" : strings(task.result.confirmation_action_ids).length ? "awaiting_confirmation" : taskStatus(event.status);
      task.endedAt = event.timestamp;
      task.action = task.status === "completed" && task.qualityStatus === "failed"
        ? "执行完成 · 质量待复核"
        : task.status === "completed" && task.qualityStatus === "not_evaluated"
        ? "执行完成 · 完整性未评估"
        : event.detail || statusLabels[task.status];
    } else if (!task.modern && event.phase === "agent_synthesis") {
      task.status = taskStatus(event.status); task.endedAt = event.timestamp;
      task.result = { answer: event.detail, ...payload }; task.action = statusLabels[task.status];
    }
  }
  const root = doc.order.find(id => doc.tasks[id].memberId === "supervisor");
  for (const id of doc.order) {
    const original = doc.tasks[id];
    const parent = fold.get(original.parentId) || original.parentId;
    const dependsOn = original.dependsOn.map(dep => fold.get(dep) || dep);
    const optional = original.optionalDependsOn.map(dep => fold.get(dep) || dep).filter(dep => dependsOn.includes(dep));
    if (parent !== original.parentId || dependsOn.some((dep, i) => dep !== original.dependsOn[i])
      || optional.length !== original.optionalDependsOn.length || optional.some((dep, i) => dep !== original.optionalDependsOn[i])) {
      const task = ensure(id); task.parentId = parent; task.dependsOn = dependsOn; task.optionalDependsOn = optional;
    }
    // Old histories had no explicit parent metadata. Only link to a supervisor
    // that is actually present in the same run, never manufacture a node.
    if (!original.parentId && root && id !== root && original.memberId !== "supervisor") ensure(id).parentId = root;
    if (doc.endedAt && !doc.tasks[id].sourceRunId && !waitingRunStatuses.has(doc.runStatus) && activeTaskStatuses.has(doc.tasks[id].status)) {
      const task = ensure(id); task.status = doc.runStatus === "cancelled" ? "cancelled" : "interrupted";
      task.waitingForSlot = false; task.endedAt = doc.endedAt; task.action = statusLabels[task.status];
    }
  }
  const links: CanvasLink[] = [];
  for (const id of doc.order) {
    const task = doc.tasks[id];
    if (task.parentId && doc.tasks[task.parentId]) links.push({ id: `delegate:${task.parentId}:${id}`, source: task.parentId, target: id, kind: "delegation" });
    for (const source of task.dependsOn) if (doc.tasks[source]) links.push({ id: `depends:${source}:${id}`, source, target: id, kind: "dependency" });
  }
  const topology = JSON.stringify([doc.order, links.map(e => [e.source, e.target, e.kind])]);
  doc.topology = topology; doc.links = topology === base.topology ? base.links : links;
  return doc;
}

export function taskElapsed(task: Pick<CanvasTask, "startedAt" | "endedAt">, now = Date.now()) {
  const start = Date.parse(task.startedAt); const end = task.endedAt ? Date.parse(task.endedAt) : now;
  const seconds = Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, Math.floor((end - start) / 1000)) : 0;
  return seconds < 60 ? `${seconds}秒` : `${Math.floor(seconds / 60)}分${seconds % 60}秒`;
}
