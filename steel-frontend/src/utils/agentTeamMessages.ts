import type { AgentMessage, AgentRunEvent } from "../agent/types";

export function pendingAgentRun(messages: AgentMessage[]) {
  const latest = [...messages].reverse().find(message => message.role === "assistant");
  const status = latest?.response?.execution_status || latest?.response?.status || latest?.executionStatus;
  if (!latest || latest.runEndedAt || status && status !== "running") return "";
  return latest.runId || latest.response?.run_id || latest.agentEvents?.[latest.agentEvents.length - 1]?.run_id || "";
}

export function upsertTeamInstruction(messages: AgentMessage[], instruction: NonNullable<AgentMessage["teamInstruction"]>, content: string): AgentMessage[] {
  const matches = messages.flatMap((message, index) => message.teamInstruction?.run_id === instruction.run_id
    && (message.teamInstruction.message_id === instruction.message_id || instruction.client_request_id
      && message.teamInstruction.client_request_id === instruction.client_request_id) ? [index] : []);
  // Older servers omit the request ID from SSE; only reconcile an unambiguous local send.
  if (!matches.length && !instruction.client_request_id) {
    const pending = messages.flatMap((message, index) => message.teamInstruction?.run_id === instruction.run_id
      && ["sending", "failed"].includes(message.teamInstruction.status) && message.content === content ? [index] : []);
    if (pending.length === 1) matches.push(pending[0]);
  }
  const index = matches[0] ?? -1;
  if (index >= 0) {
    const current = messages[index];
    const existing = matches.map(position => messages[position].teamInstruction!);
    const previous = existing.find(value => value.status === "read")
      ?? existing.find(value => value.status === "received") ?? current.teamInstruction!;
    if (["received", "read"].includes(previous.status) && ["sending", "failed"].includes(instruction.status)) return messages;
    const merged = { ...previous, ...Object.fromEntries(Object.entries(instruction).filter(([, value]) => value !== undefined)),
      status: previous.status === "read" ? "read" as const : instruction.status };
    if (matches.length === 1 && JSON.stringify(merged) === JSON.stringify(previous)) return messages;
    return messages.flatMap((message, position) => position === index ? [{ ...current, teamInstruction: merged }]
      : matches.includes(position) ? [] : [message]);
  }
  const next = [...messages];
  const anchor = next.findIndex(message => message.role === "assistant" && (message.runId === instruction.run_id
    || message.response?.run_id === instruction.run_id || message.agentEvents?.some(event => event.run_id === instruction.run_id)));
  next.splice(anchor < 0 ? next.length : anchor, 0, { role: "user", content, teamInstruction: instruction });
  return next;
}

export function applyTeamInstructionEvents(messages: AgentMessage[], events: AgentRunEvent[]): AgentMessage[] {
  let next = messages;
  for (const event of events) {
    const id = event.payload_summary?.message_id;
    if (typeof id !== "string") continue;
    if (event.phase === "user_instruction" && (!event.payload_summary?.target_task_id
      || event.payload_summary.target_task_id === `${event.run_id}:supervisor`)) {
      next = upsertTeamInstruction(next, { run_id: event.run_id, message_id: id, status: "received", seq: event.seq, timestamp: event.timestamp,
        client_request_id: typeof event.payload_summary?.client_request_id === "string" ? event.payload_summary.client_request_id : undefined }, event.detail || "");
    }
    if (event.phase === "team_instruction_received" && event.payload_summary?.sender_id?.toString().startsWith("user:")
      && event.task_id === `${event.run_id}:supervisor`) {
      const existing = next.find(message => message.teamInstruction?.message_id === id && message.teamInstruction.run_id === event.run_id);
      next = upsertTeamInstruction(next, { run_id: event.run_id, message_id: id, status: "read" }, existing?.content || event.detail || "");
    }
  }
  return next;
}

export function agentMessageRunId(message: AgentMessage) {
  return message.runId || message.response?.run_id || message.agentEvents?.[0]?.run_id || "";
}

/** Keep one assistant/run in storage; interleave user bubbles by event order in its view. */
export function instructionTimelineEvents(events: AgentRunEvent[], instructions: AgentMessage[]) {
  if (!instructions.length) return events;
  const byId = new Map(events.map(event => [event.event_id, event]));
  for (const message of instructions) {
    const instruction = message.teamInstruction;
    if (!instruction || events.some(event => event.phase === "user_instruction" && event.run_id === instruction.run_id
      && event.payload_summary?.message_id === instruction.message_id)) continue;
    const seq = instruction.seq ?? (instruction.after_seq ?? events.reduce((last, event) => Math.max(last, event.seq), 0)) + 0.5;
    byId.set(`instruction-${instruction.message_id}`, {
      event_id: `instruction-${instruction.message_id}`, run_id: instruction.run_id, seq,
      timestamp: instruction.timestamp || [...events].reverse().find(event => event.seq < seq)?.timestamp || "", phase: "user_instruction", status: instruction.status === "read" ? "completed" : "queued",
      actor_type: "user", actor_id: "user", actor_name: "用户", title: "补充指令", detail: message.content,
      task_id: `${instruction.run_id}:supervisor`, payload_summary: { message_id: instruction.message_id },
    });
  }
  return [...byId.values()].sort((left, right) => left.seq - right.seq);
}
