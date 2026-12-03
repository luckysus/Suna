import type { AgentRunEvent } from "../agent/types";
import type { WikiReference } from "../components/agent/WikiReferences";

export type AgentTimelineItem = AgentRunEvent & {
  merged_event_ids?: string[];
};

export type AgentTraceStep = {
  id: string;
  label: string;
  title: string;
  detail: string;
  status: string;
  thoughtCompleted?: boolean;
  isFinalAnswer?: boolean;
  thoughtDurationMs?: number;
  thoughtStatusLabel?: string;
  phase: string;
  taskId?: string | null;
  graphId?: string | null;
  turnId?: string | null;
  actorName?: string;
  toolName?: string | null;
  toolCallKey?: string;
  instructionId?: string;
  wikiReferences?: WikiReference[];
  eventIds: string[];
};

type AgentTimelineThoughtState = {
  stepIndex: number;
  startedAt: number;
  actorId: string;
  taskId?: string | null;
  turnId?: string | null;
};

export type AgentTimelineSnapshot = {
  runId: string | null;
  eventCursor: number;
  lastEventId: string | null;
  eventIds: string[];
  eventSignatures: string[];
  traceSteps: AgentTraceStep[];
  taskOrder: string[];
  taskEventsById: Record<string, AgentRunEvent[]>;
  startedTaskIds: Record<string, true>;
  turnStartAtByTurnId: Record<string, number>;
  openThoughtByScope: Record<string, AgentTimelineThoughtState>;
};

const compactPayloadKeys = [
  "result_summary",
  "record_count",
  "decision",
  "issues",
  "receiver_agent_id",
  "route",
  "metrics",
  "validation",
];

const agentNameAliases: Record<string, string> = {
  literature_evidence_agent: "文献证据子智能体",
  production_data_agent: "生产数据子智能体",
  materials_design_agent: "材料设计子智能体",
  process_optimization_agent: "工艺优化子智能体",
  verification_agent: "结果验证 Agent",
};

const verboseMainPhases = new Set([
  "run_started",
  "run_completed",
  "turn_started",
  "tool_started",
  "tool_call_requested",
  "tool_result",
  "answer_started",
  "answer_delta",
]);

function compareEvents(left: AgentRunEvent, right: AgentRunEvent) {
  return left.seq - right.seq || left.event_id.localeCompare(right.event_id);
}

export function isPublicAgentEvent(event: AgentRunEvent) {
  return event.phase !== "decision" && !(event.tool_name === "replan" && event.phase.startsWith("tool_"));
}

function normaliseTimelineEvents(events: AgentRunEvent[]) {
  return events.filter(isPublicAgentEvent);
}

function eventSignature(event: AgentRunEvent) {
  return [
    event.event_id,
    event.seq,
    event.phase,
    event.status,
    event.turn_id || "",
    event.task_id || "",
    event.detail || "",
  ].join("\u0000");
}

function isSecretPayloadKey(key: string) {
  return /key|token|secret|password|prompt/i.test(key);
}

function isSupervisorEvent(event: Pick<AgentRunEvent, "actor_type" | "actor_id" | "actor_name">) {
  return event.actor_type === "supervisor" || event.actor_id === "supervisor" || event.actor_name === "主智能体";
}

function stringifyPayload(value: unknown) {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function displayAgentName(value: unknown) {
  const raw = String(value || "").trim();
  return agentNameAliases[raw] || raw;
}

function clip(text: string, limit: number) {
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 1)).trimEnd()}…`;
}

function timestampMs(event: AgentRunEvent) {
  const value = Date.parse(event.timestamp || "");
  return Number.isFinite(value) ? value : 0;
}

function sameThoughtScope(event: AgentRunEvent, thought: AgentRunEvent) {
  if (event.actor_id !== thought.actor_id) return false;
  return thought.task_id ? event.task_id === thought.task_id : true;
}

function sameThoughtStateScope(event: AgentRunEvent, thought: AgentTimelineThoughtState) {
  if (thought.turnId) return event.turn_id === thought.turnId;
  if (event.actor_id !== thought.actorId) return false;
  return thought.taskId ? event.task_id === thought.taskId : true;
}

const terminalStatuses = new Set(["completed", "failed", "blocked", "cancelled", "timeout", "error", "needs_clarification"]);

function sameEventScope(left: AgentRunEvent, right: AgentRunEvent) {
  if (left.task_id || right.task_id) return left.task_id === right.task_id;
  return left.actor_id === right.actor_id;
}

function reasoningScopeKey(event: AgentRunEvent) {
  return JSON.stringify([
    event.actor_type,
    event.actor_id,
    event.task_id || "",
    event.turn_id || "",
  ]);
}

function isMainTimelineEvent(event: AgentRunEvent) {
  if (event.phase === "user_instruction") return !event.payload_summary?.target_task_id
    || event.payload_summary.target_task_id === `${event.run_id}:supervisor`;
  // Child task events remain available in taskEventsById for the detail panel.
  // Only supervisor events belong in the primary conversation trace.
  if (event.phase === "dependency_waiting") return false;
  if (event.phase === "delegation" && event.task_id) return false;
  if (event.task_id) return isSupervisorEvent(event);
  return isSupervisorEvent(event);
}

export function effectiveEventStatus(event: AgentRunEvent, events: AgentRunEvent[]) {
  if (terminalStatuses.has(event.status)) return event.status;
  const later = normaliseTimelineEvents(events)
    .filter(candidate => candidate.seq > event.seq && sameEventScope(event, candidate))
    .sort(compareEvents);

  if (event.phase === "tool_started") {
    const result = later.find(
      candidate =>
        candidate.phase === "tool_result"
        && candidate.tool_name === event.tool_name,
    );
    return result?.status || event.status;
  }

  if (event.phase === "turn_started" || event.phase === "reasoning") {
    const sameTurn = later.find(
      candidate =>
        event.turn_id
        && candidate.turn_id === event.turn_id
        && candidate.phase !== "reasoning",
    );
    if (sameTurn) return terminalStatuses.has(sameTurn.status) ? sameTurn.status : "completed";
    const runCompleted = later.find(candidate => candidate.phase === "run_completed");
    if (runCompleted) return runCompleted.status;
  }

  if (event.phase === "delegation" || event.phase === "agent_started") {
    const synthesis = later.find(candidate => candidate.phase === "agent_synthesis");
    if (synthesis) return synthesis.status;
  }

  return event.status;
}

function thoughtTiming(events: AgentRunEvent[], thought: AgentRunEvent) {
  const ordered = normaliseTimelineEvents(events).sort(compareEvents);
  const start = thought.turn_id
    ? ordered.find(event => event.phase === "turn_started" && event.turn_id === thought.turn_id)
    : undefined;
  const next = ordered.find(
    event =>
      event.seq > thought.seq
      // A model turn owns its own duration.  Do not close a thought with a
      // later turn's tool/result or the run-level completion event; doing so
      // makes an old thought appear longer than the whole run after recovery.
      && (thought.turn_id ? event.turn_id === thought.turn_id : sameThoughtScope(event, thought))
      && event.phase !== "reasoning",
  );
  const completed = Boolean(next) || ["completed", "failed", "blocked", "cancelled"].includes(thought.status);
  const endAt = next ? timestampMs(next) : timestampMs(thought);
  const startAt = start ? timestampMs(start) : timestampMs(thought);
  const durationMs = completed && endAt >= startAt ? endAt - startAt : undefined;
  const seconds = durationMs === undefined ? 0 : Math.max(1, Math.round(durationMs / 1000));
  return {
    completed,
    durationMs,
    statusLabel: completed ? `已思考（用时 ${seconds} 秒）` : "正在思考",
  };
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    return asObject(JSON.parse(text));
  } catch {
    return {};
  }
}

function agentSynthesisSummary(event: AgentTimelineItem | AgentRunEvent) {
  const payload = asObject(event.payload_summary);
  const structured = asObject(payload.structured_outputs);
  const data = Object.keys(structured).length ? structured : parseJsonObject(event.detail || "");
  if (!Object.keys(data).length) return "";

  const normalized = asObject(data.normalized_inputs);
  const recordsSummary = asObject(data.records_summary);
  const validation = asObject(data.validation_results);
  const pieces: string[] = [];
  const grade = normalized.steel_grade || validation.requested_steel_grade;
  const count = recordsSummary.record_count;
  if (grade) pieces.push(`钢种 ${String(grade)}`);
  if (count !== undefined) pieces.push(`记录 ${String(count)} 条`);
  if (validation.steel_grade_consistent !== undefined) {
    pieces.push(validation.steel_grade_consistent ? "钢种校验通过" : "钢种校验未通过");
  }
  return pieces.length ? pieces.join("，") : "已生成结构化结果。";
}

export function upsertAgentEvent(events: AgentRunEvent[], event: AgentRunEvent) {
  const next = events.some(item => item.event_id === event.event_id)
    ? events.map(item => item.event_id === event.event_id ? event : item)
    : [...events, event];
  return normaliseTimelineEvents(next).sort(compareEvents);
}

export function reduceAgentEvents(events: AgentRunEvent[]): AgentTimelineItem[] {
  const ordered = normaliseTimelineEvents(events).sort(compareEvents);
  const result: AgentTimelineItem[] = [];
  const reasoningIndexes = new Map<string, number>();
  for (const event of ordered) {
    if (event.phase === "reasoning") {
      const key = reasoningScopeKey(event);
      const existingIndex = reasoningIndexes.get(key);
      if (existingIndex !== undefined) {
        const previous = result[existingIndex];
        if (previous) {
          result[existingIndex] = {
            ...previous,
            detail: `${previous.detail || ""}${event.detail || ""}`,
            status: terminalStatuses.has(event.status) ? event.status : previous.status,
            seq: Math.min(previous.seq, event.seq),
            merged_event_ids: [...(previous.merged_event_ids ?? [previous.event_id]), event.event_id],
          };
          continue;
        }
      }
      reasoningIndexes.set(key, result.length);
      result.push({ ...event });
      continue;
    }
    if (["tool_call_started", "tool_call_progress", "tool_call_completed", "tool_result"].includes(event.phase)) {
      const key = toolCallKey(event);
      const existingIndex = [...result].reverse().findIndex(item => toolCallKey(item) === key);
      if (existingIndex >= 0) {
        const index = result.length - 1 - existingIndex;
        const previous = result[index];
        result[index] = {
          ...event,
          event_id: previous.event_id,
          seq: previous.seq,
          payload_summary: {...event.payload_summary, ...(event.payload_summary?.wiki_references || previous.payload_summary?.wiki_references ? {wiki_references: event.payload_summary?.wiki_references ?? previous.payload_summary?.wiki_references} : {})},
          merged_event_ids: [...(previous.merged_event_ids ?? [previous.event_id]), event.event_id],
        };
        continue;
      }
    }
    result.push({ ...event });
  }
  return result;
}

export function fullEventDetail(event: AgentTimelineItem | AgentRunEvent) {
  if (event.phase === "tool_result") return compactEventDetail(event);
  const payload = event.payload_summary ?? {};
  const visible = Object.entries(payload)
    .filter(([key, value]) => !isSecretPayloadKey(key) && value !== "")
    .slice(0, 8)
    .map(([key, value]) => `${key}: ${stringifyPayload(value)}`);
  return [event.detail, ...visible].filter(Boolean).join("；") || event.title;
}

export function compactEventDetail(event: AgentTimelineItem | AgentRunEvent) {
  const payload = event.payload_summary ?? {};
  if (event.phase === "tool_call_started") return event.detail || `正在调用${event.actor_name || event.tool_name || "工具"}。`;
  if (event.phase === "tool_call_progress") return event.detail || `正在执行${event.actor_name || event.tool_name || "工具"}。`;
  if (event.phase === "tool_call_completed") {
    return event.status === "completed" ? "工具执行完成。" : event.detail || "工具执行结束。";
  }
  if (event.phase === "reasoning") {
    return event.detail || event.title;
  }
  if (event.phase === "tool_call_requested") {
    return clip(`准备调用 ${event.tool_name || event.actor_name || "工具"}。`, 160);
  }
  if (event.phase === "tool_result") {
    const summary = payload.result_summary;
    if (summary) return clip(String(summary), 180);
    if (payload.record_count !== undefined) return clip(`返回 ${String(payload.record_count)} 条记录。`, 180);
    return event.detail || (event.status === "failed" ? "工具调用失败，请稍后重试。" : "操作已完成。");
  }
  if (event.phase === "agent_synthesis") {
    return clip(agentSynthesisSummary(event) || event.detail || event.title, 200);
  }
  const visible = compactPayloadKeys
    .filter(key => payload[key] !== undefined && payload[key] !== "")
    .map(key => `${key}: ${stringifyPayload(payload[key])}`);
  const detail = event.phase === "tool_call_requested" && visible.length
    ? visible.join("；")
    : [event.detail, ...visible].filter(Boolean).join("；");
  return clip(detail || event.title, 220);
}

export function mainTimelineEvents(events: AgentRunEvent[]) {
  return reduceAgentEvents(events).filter(event => {
    if (!isMainTimelineEvent(event)) return false;
    if (event.status === "failed" || event.status === "blocked" || event.status === "needs_clarification") {
      return true;
    }
    if (verboseMainPhases.has(event.phase) && !Array.isArray(event.payload_summary?.wiki_references)) return false;
    if (event.phase === "agent_started" && isSupervisorEvent(event)) return false;
    if (event.phase === "assistant_message") return false;
    return true;
  });
}

function receiverName(event: AgentTimelineItem) {
  const payload = event.payload_summary ?? {};
  if (payload.receiver_agent_id) return displayAgentName(payload.receiver_agent_id);
  const titleTarget = event.title?.match(/^委派(.+)$/)?.[1]?.trim();
  if (titleTarget) return displayAgentName(titleTarget);
  if (isSupervisorEvent(event)) return "子智能体";
  return displayAgentName(event.actor_name || event.actor_id || "子智能体");
}

const TOOL_DISPLAY_NAMES: Record<string, string> = {
  query_production_data: "生产数据检索",
  count_knowledge_base_documents: "统计知识库文献",
  query_composition_standard: "查询成分标准",
  query_process_standard: "查询工艺标准",
  search_literature: "检索文献与图片",
  read_literature_section: "读取文献原文",
  predict_performance: "预测力学性能",
  optimize_process: "工艺参数优化",
  match_coil: "钢卷匹配",
  task: "委派子智能体",
  load_skill: "加载技能",
};

const TOOL_ACTION_NAMES: Record<string, string> = {
  ask_llm_with_context: "基于证据生成回答",
  query_production_data: "查询生产数据",
  count_knowledge_base_documents: "统计知识库文献",
  query_composition_standard: "查询成分标准",
  query_process_standard: "查询工艺标准",
  search_literature: "检索文献与图片",
  read_literature_section: "读取文档原文",
  predict_performance: "预测力学性能",
  optimize_process: "工艺参数优化",
  match_coil: "钢卷匹配",
};

const TOOL_COMPLETION_NAMES: Record<string, string> = {
  ask_llm_with_context: "证据回答生成",
  query_production_data: "生产数据检索",
  count_knowledge_base_documents: "知识库文献统计",
  query_composition_standard: "成分标准查询",
  query_process_standard: "工艺标准查询",
  search_literature: "文献与图片检索",
  read_literature_section: "文献原文读取",
  predict_performance: "力学性能预测",
  optimize_process: "工艺参数优化",
  match_coil: "钢卷匹配",
  load_skill: "技能加载",
};

export function displayToolName(toolName: string | null | undefined) {
  if (!toolName) return "工具";
  return TOOL_DISPLAY_NAMES[toolName] || TOOL_ACTION_NAMES[toolName] || toolName;
}

function traceTitle(event: AgentTimelineItem, fallback: string) {
  if (event.phase === "reasoning") return fallback;
  if (["tool_call_requested", "tool_call_started", "tool_call_progress", "tool_call_completed", "tool_result"].includes(event.phase)) {
    return displayToolName(event.tool_name) || event.actor_name || event.title || fallback;
  }
  if (event.phase === "delegation" || event.phase === "agent_started" || event.phase === "agent_synthesis") {
    return receiverName(event);
  }
  return event.title || fallback;
}

function toolCallKey(event: AgentRunEvent) {
  const payload = event.payload_summary ?? {};
  const callId = payload.call_id || payload.provider_call_id || event.parent_id || event.event_id;
  return `${event.task_id || ""}:${event.tool_name || event.actor_id || "tool"}:${String(callId || "")}`;
}

function toolName(event: AgentRunEvent) {
  return (event.tool_name && TOOL_ACTION_NAMES[event.tool_name])
    || event.tool_name
    || event.actor_name
    || event.title
    || "工具";
}

function toolStateLabel(event: AgentRunEvent) {
  const name = toolName(event).replace(/^(开始|执行|调用|完成|结束)/, "").replace(/[。.!！]+$/, "");
  if (["needs_identifier", "needs_clarification"].includes(event.status)) return `${name}需要补充信息`;
  if (event.status === "cancelled") return `${name}已取消`;
  if (event.status !== "completed" && ["failed", "blocked", "timeout", "error"].includes(event.status)) return `${name}失败`;
  if (event.phase === "tool_call_completed" || event.phase === "tool_result") {
    if (event.status !== "completed") return `${name}未完成`;
    return `已完成${TOOL_COMPLETION_NAMES[event.tool_name || ""] || name}`;
  }
  return `正在${name}`;
}

function traceStep(
  event: AgentTimelineItem,
  label: string,
  fallbackTitle: string,
  allEvents: AgentRunEvent[],
): AgentTraceStep {
  const thought = event.phase === "reasoning" ? thoughtTiming(allEvents, event) : undefined;
  return {
    id: event.event_id,
    label,
    title: traceTitle(event, fallbackTitle),
    detail: compactEventDetail(event),
    status: thought ? (thought.completed ? "completed" : "running") : event.status,
    thoughtCompleted: thought?.completed,
    thoughtDurationMs: thought?.durationMs,
    thoughtStatusLabel: thought?.statusLabel,
    phase: event.phase,
    taskId: event.task_id,
    graphId: event.graph_id,
    turnId: event.turn_id,
    actorName: event.actor_name,
    toolName: event.tool_name,
    toolCallKey: event.tool_name ? toolCallKey(event) : undefined,
    wikiReferences: Array.isArray(event.payload_summary?.wiki_references) ? event.payload_summary.wiki_references as WikiReference[] : undefined,
    eventIds: event.merged_event_ids ?? [event.event_id],
  };
}

function emptyTimelineSnapshot(): AgentTimelineSnapshot {
  return {
    runId: null,
    eventCursor: 0,
    lastEventId: null,
    eventIds: [],
    eventSignatures: [],
    traceSteps: [],
    taskOrder: [],
    taskEventsById: {},
    startedTaskIds: {},
    turnStartAtByTurnId: {},
    openThoughtByScope: {},
  };
}

function cloneTimelineSnapshot(snapshot: AgentTimelineSnapshot): AgentTimelineSnapshot {
  return {
    runId: snapshot.runId,
    eventCursor: snapshot.eventCursor,
    lastEventId: snapshot.lastEventId,
    eventIds: [...snapshot.eventIds],
    eventSignatures: [...snapshot.eventSignatures],
    traceSteps: [...snapshot.traceSteps],
    taskOrder: [...snapshot.taskOrder],
    taskEventsById: Object.fromEntries(
      Object.entries(snapshot.taskEventsById).map(([taskId, events]) => [taskId, [...events]]),
    ),
    startedTaskIds: { ...snapshot.startedTaskIds },
    turnStartAtByTurnId: { ...snapshot.turnStartAtByTurnId },
    openThoughtByScope: { ...snapshot.openThoughtByScope },
  };
}

function thoughtScopeKey(event: AgentRunEvent) {
  if (event.turn_id) return `turn:${event.turn_id}`;
  return `scope:${event.actor_id}:${event.task_id || ""}`;
}

function thoughtStatusLabel(durationMs?: number) {
  if (durationMs === undefined) return "正在思考";
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  return `已思考（用时 ${seconds} 秒）`;
}

function closeMatchingThoughts(snapshot: AgentTimelineSnapshot, event: AgentRunEvent) {
  if (event.phase === "reasoning") return;
  for (const [key, thought] of Object.entries(snapshot.openThoughtByScope)) {
    if (event.phase !== "run_completed" && !sameThoughtStateScope(event, thought)) continue;
    const step = snapshot.traceSteps[thought.stepIndex];
    if (!step) {
      delete snapshot.openThoughtByScope[key];
      continue;
    }
    const endAt = timestampMs(event);
    const durationMs = endAt >= thought.startedAt ? endAt - thought.startedAt : undefined;
    snapshot.traceSteps[thought.stepIndex] = {
      ...step,
      status: terminalStatuses.has(event.status) ? event.status : "completed",
      thoughtCompleted: true,
      thoughtDurationMs: durationMs,
      thoughtStatusLabel: thoughtStatusLabel(durationMs),
    };
    delete snapshot.openThoughtByScope[key];
  }
}

function appendTraceStep(snapshot: AgentTimelineSnapshot, event: AgentRunEvent) {
  if (event.phase === "user_instruction" && (!event.payload_summary?.target_task_id
    || event.payload_summary.target_task_id === `${event.run_id}:supervisor`)) {
    const id = event.payload_summary?.message_id;
    if (typeof id === "string" && !snapshot.traceSteps.some(step => step.instructionId === id)) {
      snapshot.traceSteps.push({ ...traceStep(event, "用户补充", "用户补充", [event]), instructionId: id });
    }
    return;
  }
  if (event.phase === "team_instruction_received" && event.task_id === `${event.run_id}:supervisor`) {
    const id = event.payload_summary?.message_id;
    const index = typeof id === "string" ? snapshot.traceSteps.findIndex(step => step.instructionId === id) : -1;
    if (index >= 0) snapshot.traceSteps[index] = { ...snapshot.traceSteps[index], status: "completed" };
    return;
  }
  if (event.phase.startsWith("task_") && event.payload_summary?.task_protocol === 1) return;
  if (!isMainTimelineEvent(event)) return;
  if (event.phase === "assistant_message") {
    const previousIndex = snapshot.traceSteps.findIndex(step =>
      step.phase === "assistant_message" && step.turnId === event.turn_id && step.taskId === event.task_id,
    );
    const previous = snapshot.traceSteps[previousIndex];
    const next = {
      ...traceStep(event, "", "", [event]),
      detail: event.payload_summary?.is_delta
        ? `${previous?.detail || ""}${event.detail || ""}`
        : event.detail || "",
      isFinalAnswer: Boolean(event.payload_summary?.is_final_answer),
    };
    if (previous) {
      snapshot.traceSteps[previousIndex] = {
        ...next, id: previous.id, eventIds: [...previous.eventIds, event.event_id],
      };
    } else {
      snapshot.traceSteps.push(next);
    }
    return;
  }
  if (event.phase === "turn_started") return;
  if (
    event.status !== "failed"
    && event.status !== "blocked"
    && event.status !== "needs_clarification"
    && event.status !== "timeout"
    && event.status !== "error"
    && verboseMainPhases.has(event.phase)
    && !Array.isArray(event.payload_summary?.wiki_references)
  ) {
    return;
  }
  if (event.phase === "dag_planned") return;
  if (["tool_call_started", "tool_call_progress", "tool_call_completed", "tool_result"].includes(event.phase)) {
    const key = toolCallKey(event);
    const existingIndex = [...snapshot.traceSteps].reverse().findIndex(step => step.toolCallKey === key);
    const next = traceStep(event, toolStateLabel(event), "", [event]);
    if (existingIndex >= 0) {
      const stepIndex = snapshot.traceSteps.length - 1 - existingIndex;
      const previous = snapshot.traceSteps[stepIndex];
      snapshot.traceSteps[stepIndex] = {
        ...next,
        id: previous.id,
        toolCallKey: key,
        wikiReferences: next.wikiReferences ?? previous.wikiReferences,
        eventIds: [...previous.eventIds, ...next.eventIds.filter(id => !previous.eventIds.includes(id))],
      };
    } else {
      snapshot.traceSteps.push(next);
    }
    return;
  }
  if (event.phase === "tool_call_requested") {
    snapshot.traceSteps.push(traceStep(event, "操作", "操作", [event]));
    return;
  }
  if (event.phase === "tool_result") {
    snapshot.traceSteps.push(traceStep(event, "Observation", "Observation", [event]));
    return;
  }
  if (event.phase === "delegation") {
    if (event.task_id) snapshot.startedTaskIds[event.task_id] = true;
    snapshot.traceSteps.push(traceStep(event, "子智能体 started working", "子智能体 started working", [event]));
    return;
  }
  if (event.phase === "agent_started") {
    if (isSupervisorEvent(event)) return;
    if (event.task_id && snapshot.startedTaskIds[event.task_id]) return;
    if (event.task_id) snapshot.startedTaskIds[event.task_id] = true;
    snapshot.traceSteps.push(traceStep(event, "子智能体 started working", "子智能体 started working", [event]));
    return;
  }
  if (event.phase === "agent_synthesis") {
    if (isSupervisorEvent(event)) return;
    snapshot.traceSteps.push(traceStep(event, "子智能体 finished", "子智能体 finished", [event]));
    return;
  }
  if (event.phase === "verification") {
    snapshot.traceSteps.push(traceStep(event, "校验", "校验", [event]));
    return;
  }
  if (["failed", "blocked", "timeout", "error", "needs_clarification"].includes(event.status) || event.phase === "error") {
    snapshot.traceSteps.push(traceStep(event, event.status === "blocked" ? "阻塞" : "异常", "异常", [event]));
  }
}

function appendReasoningStep(snapshot: AgentTimelineSnapshot, event: AgentRunEvent) {
  const key = thoughtScopeKey(event);
  const existing = snapshot.openThoughtByScope[key];
  if (existing) {
    const step = snapshot.traceSteps[existing.stepIndex];
    if (step) {
      const completed = terminalStatuses.has(event.status);
      const endAt = timestampMs(event);
      const durationMs = completed && endAt >= existing.startedAt
        ? endAt - existing.startedAt
        : step.thoughtDurationMs;
      snapshot.traceSteps[existing.stepIndex] = {
        ...step,
        detail: `${step.detail || ""}${event.detail || ""}`,
        status: completed ? event.status : step.status,
        thoughtCompleted: completed || step.thoughtCompleted,
        thoughtDurationMs: durationMs,
        thoughtStatusLabel: completed ? thoughtStatusLabel(durationMs) : step.thoughtStatusLabel,
        eventIds: [...step.eventIds, event.event_id],
      };
      if (completed) delete snapshot.openThoughtByScope[key];
      return;
    }
  }
  if (terminalStatuses.has(event.status) && event.turn_id) {
    const existingIndex = [...snapshot.traceSteps].reverse().findIndex(
      step => step.label === "Thought"
        && step.turnId === event.turn_id
        && step.taskId === event.task_id,
    );
    if (existingIndex >= 0) {
      const stepIndex = snapshot.traceSteps.length - 1 - existingIndex;
      const step = snapshot.traceSteps[stepIndex];
      const startAt = snapshot.turnStartAtByTurnId[event.turn_id] || timestampMs(event);
      const endAt = timestampMs(event);
      const durationMs = endAt >= startAt ? endAt - startAt : undefined;
      snapshot.traceSteps[stepIndex] = {
        ...step,
        detail: `${step.detail || ""}${event.detail || ""}`,
        status: event.status,
        thoughtCompleted: true,
        thoughtDurationMs: durationMs,
        thoughtStatusLabel: thoughtStatusLabel(durationMs),
        eventIds: [...step.eventIds, event.event_id],
      };
      return;
    }
  }
  const startAt = event.turn_id
    ? snapshot.turnStartAtByTurnId[event.turn_id] || timestampMs(event)
    : timestampMs(event);
  const step = traceStep(event, "Thought", "Thought", [event]);
  snapshot.traceSteps.push({
    ...step,
    status: terminalStatuses.has(event.status) ? event.status : "running",
    thoughtCompleted: terminalStatuses.has(event.status),
    thoughtDurationMs: undefined,
    thoughtStatusLabel: terminalStatuses.has(event.status) ? thoughtStatusLabel(0) : "正在思考",
  });
  if (!terminalStatuses.has(event.status)) {
    snapshot.openThoughtByScope[key] = {
      stepIndex: snapshot.traceSteps.length - 1,
      startedAt: startAt,
      actorId: event.actor_id,
      taskId: event.task_id,
      turnId: event.turn_id,
    };
  }
}

function appendEventToSnapshot(snapshot: AgentTimelineSnapshot, event: AgentRunEvent) {
  snapshot.eventCursor += 1;
  snapshot.lastEventId = event.event_id;
  snapshot.eventIds.push(event.event_id);
  snapshot.eventSignatures.push(eventSignature(event));
  if (event.task_id) {
    if (!snapshot.taskEventsById[event.task_id]) {
      snapshot.taskOrder.push(event.task_id);
      snapshot.taskEventsById[event.task_id] = [];
    }
    snapshot.taskEventsById[event.task_id].push(event);
  }
  if (event.phase === "turn_started" && event.turn_id) {
    snapshot.turnStartAtByTurnId[event.turn_id] = timestampMs(event);
  }
  closeMatchingThoughts(snapshot, event);
  if (event.phase === "reasoning" && isMainTimelineEvent(event)) {
    appendReasoningStep(snapshot, event);
  } else if (isMainTimelineEvent(event)) {
    appendTraceStep(snapshot, event);
  }
}

function eventRunId(events: AgentRunEvent[]) {
  return events.find(event => event.run_id)?.run_id || null;
}

function canAppendEvents(previous: AgentTimelineSnapshot, events: AgentRunEvent[]) {
  const ordered = normaliseTimelineEvents(events).sort(compareEvents);
  const runId = eventRunId(ordered);
  if (previous.runId !== runId) return false;
  if (ordered.length < previous.eventCursor) return false;
  if (!previous.eventCursor) return true;
  const anchor = ordered[previous.eventCursor - 1];
  return Boolean(
    anchor
    && anchor.event_id === previous.lastEventId
    && previous.eventSignatures[previous.eventSignatures.length - 1] === eventSignature(anchor)
    && previous.eventSignatures.every((signature, index) => signature === eventSignature(ordered[index])),
  );
}

export function buildAgentTimelineSnapshot(events: AgentRunEvent[]): AgentTimelineSnapshot {
  const snapshot = emptyTimelineSnapshot();
  const seen = new Set<string>();
  const ordered = normaliseTimelineEvents(events).sort(compareEvents);
  snapshot.runId = eventRunId(ordered);
  for (const event of ordered) {
    if (seen.has(event.event_id)) continue;
    seen.add(event.event_id);
    appendEventToSnapshot(snapshot, event);
  }
  return snapshot;
}

export function reconcileAgentTimelineSnapshot(
  previous: AgentTimelineSnapshot | null | undefined,
  events: AgentRunEvent[],
): AgentTimelineSnapshot {
  const ordered = normaliseTimelineEvents(events).sort(compareEvents);
  if (!previous || !canAppendEvents(previous, events)) {
    return buildAgentTimelineSnapshot(ordered);
  }
  if (ordered.length === previous.eventCursor) return previous;
  const snapshot = cloneTimelineSnapshot(previous);
  for (const event of ordered.slice(previous.eventCursor)) {
    if (event.run_id !== snapshot.runId) return buildAgentTimelineSnapshot(ordered);
    appendEventToSnapshot(snapshot, event);
  }
  return snapshot;
}

export function buildAgentTraceSteps(events: AgentRunEvent[]) {
  return buildAgentTimelineSnapshot(events).traceSteps;
}

/** A user steering a running model turn must not erase that turn's visible answer. */
export function visibleAgentTraceSteps(events: AgentRunEvent[], steps: AgentTraceStep[], finalAnswerVisible: boolean) {
  const starts = new Map(events.filter(event => event.phase === "turn_started" && event.turn_id)
    .map(event => [event.turn_id, event.seq]));
  const instructions = events.filter(event => event.phase === "user_instruction" && isMainTimelineEvent(event));
  const sequence = new Map(events.map(event => [event.event_id, event.seq]));
  let latestAnswer = -1;
  steps.forEach((step, index) => { if (step.phase === "assistant_message") latestAnswer = index; });
  return steps.filter((step, index) => {
    if (!step.isFinalAnswer) return true;
    if (finalAnswerVisible && index === latestAnswer) return false;
    const start = starts.get(step.turnId) ?? Math.min(...step.eventIds.map(id => sequence.get(id) ?? Infinity));
    return instructions.some(event => event.seq > start);
  });
}

export function hasRenderableAgentTimeline(events: AgentRunEvent[]) {
  const snapshot = buildAgentTimelineSnapshot(events);
  return snapshot.traceSteps.length > 0 || snapshot.taskOrder.length > 0;
}

function isCanvasBoundaryEvent(event: AgentRunEvent) {
  const parentTaskId = event.payload_summary?.parent_task_id;
  return event.phase === "run_plan"
    || event.phase === "dag_planned"
    || (event.phase === "delegation" && Boolean(event.task_id))
    || (["task_planned", "agent_started"].includes(event.phase)
      && typeof parentTaskId === "string" && Boolean(parentTaskId.trim()));
}

/** Keep pre-delegation prose above the graph and post-delegation prose below it. */
export function partitionAgentTimelineAtCanvas(events: AgentRunEvent[], steps: AgentTraceStep[]) {
  let boundarySeq = Number.POSITIVE_INFINITY;
  for (const event of events) {
    if (isCanvasBoundaryEvent(event) && event.seq < boundarySeq) boundarySeq = event.seq;
  }
  if (!Number.isFinite(boundarySeq)) return { before: steps, after: [] as AgentTraceStep[] };
  const eventSeq = new Map(events.map(event => [event.event_id, event.seq]));
  const before: AgentTraceStep[] = [];
  const after: AgentTraceStep[] = [];
  for (const step of steps) {
    const seqs = step.eventIds.map(id => eventSeq.get(id)).filter((value): value is number => Number.isFinite(value));
    const firstSeq = seqs.length ? Math.min(...seqs) : undefined;
    (firstSeq !== undefined && firstSeq >= boundarySeq ? after : before).push(step);
  }
  return { before, after };
}

export function taskEvents(events: AgentRunEvent[], taskId: string) {
  return reduceAgentEvents(normaliseTimelineEvents(events).filter(event => event.task_id === taskId));
}
