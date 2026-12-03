import type { AgentMessage } from "../agent/types";

/** Keep start/end from the same clock; completed runs never use a render timestamp. */
export function agentRunTiming(message: AgentMessage) {
  const events = message.agentEvents ?? message.response?.agentEvents ?? [];
  const workflow = message.response?.workflow;
  const parse = (value?: string | null) => value ? Date.parse(value) || 0 : 0;
  const start = parse(workflow?.started_at) || parse(events[0]?.timestamp);
  const endEvent = [...events].reverse().find(e => ["run_completed", "run_failed", "run_blocked", "run_cancelled"].includes(e.phase));
  const attemptEnd = endEvent?.payload_summary?.attempt_ended_at;
  const end = parse(typeof attemptEnd === "string" ? attemptEnd : undefined) || parse(workflow?.ended_at) || parse(endEvent?.timestamp);
  if (start > 0 && end >= start) return { start, end };
  return { start: message.runStartedAt || start, end: message.runEndedAt || end };
}

/** Add processing time across clarification attempts without counting the user's wait. */
export function agentTurnDuration(messages: readonly AgentMessage[], activeAt?: number, fallbackStart = 0) {
  const assistants = messages.filter(message => message.role === "assistant");
  let duration = 0;
  let hasTiming = false;
  assistants.forEach((message, index) => {
    const timing = agentRunTiming(message);
    const active = activeAt !== undefined && index === assistants.length - 1;
    const start = timing.start || (active ? fallbackStart : 0);
    const end = active ? Math.max(activeAt, start) : timing.end;
    if (start > 0 && end >= start) {
      hasTiming = true;
      duration += end - start;
    }
  });
  return { duration, hasTiming };
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

export interface AgentRunDurationPart {
  value: number;
  label: string;
  valueWidthCh: number;
}

export type AgentRunDuration = {
  kind: "units";
  label: string;
  parts: AgentRunDurationPart[];
};

const DURATION_UNITS: Array<[number, string, number]> = [
  [YEAR, "年", 4],
  [MONTH, "月", 2],
  [DAY, "天", 2],
  [HOUR, "小时", 2],
  [MINUTE, "分", 2],
  [SECOND, "秒", 2],
];

/**
 * Keep each number in a stable slot so the following Chinese unit does not
 * move when a timer changes from one digit to two digits.
 * Sub-second runs still show 1 秒 — same floor most chat UIs use.
 */
export function formatAgentRunDurationParts(durationMs: number): AgentRunDuration {
  let remaining = Math.max(SECOND, Math.ceil(durationMs / SECOND) * SECOND);

  const parts: AgentRunDurationPart[] = [];
  for (const [unitMs, label, valueWidthCh] of DURATION_UNITS) {
    const count = Math.floor(remaining / unitMs);
    if (count <= 0) continue;
    parts.push({ value: count, label, valueWidthCh });
    remaining %= unitMs;
  }
  return {
    kind: "units",
    label: parts.map(part => `${part.value}${part.label}`).join(""),
    parts,
  };
}
