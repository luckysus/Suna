import type { AgentChatMode, AgentMessage, AgentResponse } from "../agent/types";

/** Keep display progress when an active conversation receives a settled snapshot. */
export function revealLatestAgentReply(messages: AgentMessage[], previous: AgentMessage[]): AgentMessage[] {
  const latest = messages[messages.length - 1];
  const runId = latest?.runId || latest?.response?.run_id;
  if (latest?.role !== "assistant" || !runId) return messages;
  const prior = [...previous].reverse().find(message =>
    message.role === "assistant" && (message.runId || message.response?.run_id) === runId);
  return [...messages.slice(0, -1), {
    ...latest, answerReveal: prior?.answerReveal ?? { text: prior?.content ?? "" },
  }];
}

export function conversationChatMode(messages: readonly AgentMessage[], response?: AgentResponse | null): AgentChatMode {
  const latest = messages[messages.length - 1];
  if (latest?.role === "assistant" && latest.runId && latest.runId === response?.run_id
      && (response.chat_mode === "quick" || response.chat_mode === "agent")) return response.chat_mode;
  for (let index = messages.length - 1; index >= 0; index--) {
    const mode = messages[index].response?.chat_mode || messages[index].chatMode;
    if (mode === "quick" || mode === "agent") return mode;
  }
  return response?.chat_mode === "quick" ? "quick" : "agent";
}

export function agentResponseWaitsForUser(response?: Pick<AgentResponse, "status" | "execution_status"> | null): boolean {
  return ["needs_input", "needs_clarification", "needs_confirmation"].includes(response?.execution_status || response?.status || "");
}

export function agentMessageExecutionStatus(message: AgentMessage): string {
  const status = message.response?.execution_status || message.response?.status || message.executionStatus;
  if (status) return status;
  const events = message.agentEvents ?? [];
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if ((!message.runId || message.runId === event.run_id)
        && ["run_completed", "run_failed", "run_blocked", "run_cancelled"].includes(event.phase)) return event.status;
  }
  return "";
}

export function agentMessageWaitsForUser(message?: AgentMessage): boolean {
  return agentResponseWaitsForUser({ status: message ? agentMessageExecutionStatus(message) : "" });
}

export interface AgentTurnMessage {
  message: AgentMessage;
  index: number;
}

/** A reply to a pending question continues its task, including in saved history. */
export function buildAgentConversationTurns(messages: readonly AgentMessage[]): AgentTurnMessage[][] {
  const turns: AgentTurnMessage[][] = [];
  let awaitingReply = false;
  messages.forEach((message, index) => {
    if (message.role === "user" && !message.teamInstruction) {
      if (!awaitingReply || !turns.length) turns.push([]);
      awaitingReply = false;
    } else if (message.role === "assistant") {
      if (!turns.length) turns.push([]);
      awaitingReply = ["needs_input", "needs_clarification"].includes(agentMessageExecutionStatus(message));
    }
    if (!turns.length) turns.push([]);
    turns[turns.length - 1].push({ message, index });
  });
  return turns;
}
