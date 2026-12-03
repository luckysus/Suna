import type { AgentMessage, AgentRunEvent } from "../../../agent/types";
import { agentRunTiming } from "../../../utils/agentRunDuration";
import { agentMessageRunId, instructionTimelineEvents } from "../../../utils/agentTeamMessages";

type Reveal = { time: number; length: number };
export type ReplayEntry = {
  source: AgentMessage;
  index: number;
  at: number;
  end: number;
  clockStart: number;
  events: AgentRunEvent[];
  eventTimes: number[];
  answer: string;
  reveals: Reveal[];
};
export type ReplayTimeline = ReturnType<typeof buildReplayTimeline>;

function timestamp(event?: AgentRunEvent) {
  return Date.parse(event?.timestamp || "") || 0;
}

function answerReveals(answer: string, events: AgentRunEvent[], times: number[], recordedEnd: number) {
  if (!answer) return [];
  let length = 0;
  const recorded: Reveal[] = [];
  events.forEach((event, index) => {
    // Supervisor answers stream as assistant_message deltas without the final-answer flag.
    if (event.phase !== "answer_delta" && !(event.phase === "assistant_message"
      && event.payload_summary?.is_delta)) return;
    const text = event.detail || "";
    if (text && answer.startsWith(text, length)) {
      length += text.length;
      recorded.push({ time: times[index], length });
    }
  });
  if (recorded.length) {
    if (length < answer.length) recorded.push({ time: Math.max(recordedEnd, recorded[recorded.length - 1].time), length: answer.length });
    return recorded;
  }

  // The supervisor's output has already streamed in the conversation timeline.
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (event.phase === "assistant_message" && event.status === "completed" && event.payload_summary?.is_final_answer === true) {
      return [{ time: times[i], length: answer.length }];
    }
  }
  const begins = events.findIndex(event => event.phase === "answer_started"
    || event.phase === "assistant_message" && event.payload_summary?.is_final_answer);
  const from = begins < 0 ? Math.max(650, recordedEnd) : times[begins];
  const boundaries = [...answer.matchAll(/\n[ \t]*\n+/g)].map(match => match.index + match[0].length)
    .filter(value => value < answer.length);
  boundaries.push(answer.length);
  const step = Math.max(250, (recordedEnd - from) / boundaries.length);
  return boundaries.map((length, i) => ({ time: from + step * i, length }));
}

export function buildReplayTimeline(messages: AgentMessage[]) {
  const entries: ReplayEntry[] = [];
  const runs = new Set(messages.filter(message => message.role === "assistant").map(agentMessageRunId).filter(Boolean));
  const instructions = new Map<string, AgentMessage>();
  let cursor = 0;
  messages.forEach((source, index) => {
    const instruction = source.teamInstruction;
    if (instruction && runs.has(instruction.run_id) && ["received", "read"].includes(instruction.status)) {
      instructions.set(`${instruction.run_id}:${instruction.message_id}`, source);
      return;
    }
    const at = cursor;
    const base = { source, index, at, end: at, clockStart: 0, events: [], eventTimes: [], answer: "", reveals: [] };
    if (source.role === "user") {
      entries.push(base);
      cursor += 400;
      return;
    }
    const runId = agentMessageRunId(source);
    const events = instructionTimelineEvents(source.agentEvents ?? source.response?.agentEvents ?? [],
      messages.filter(message => message.teamInstruction?.run_id === runId
        && ["received", "read"].includes(message.teamInstruction.status)));
    const timing = agentRunTiming({ ...source, agentEvents: events });
    const clockStart = timing.start || timestamp(events.find(event => timestamp(event)));
    let elapsed = 0;
    const eventTimes = events.map(event => {
      const time = timestamp(event);
      elapsed = Math.max(elapsed, time && clockStart ? time - clockStart : elapsed);
      return elapsed;
    });
    const recordedEnd = Math.max(elapsed, timing.end && clockStart ? timing.end - clockStart : 0);
    const answer = source.response?.answer?.trim() ? source.response.answer : source.content;
    const reveals = answerReveals(answer, events, eventTimes, recordedEnd);
    const end = at + Math.max(650, recordedEnd, reveals[reveals.length - 1]?.time ?? 0);
    entries.push({ ...base, clockStart, end, events, eventTimes, answer, reveals });
    cursor = end + 1400;
  });
  return { entries, instructions, duration: Math.max(1000, entries[entries.length - 1]?.end ?? 0) };
}

function through<T>(items: T[], at: number, time: (item: T) => number) {
  let lo = 0, hi = items.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (time(items[mid]) <= at) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function replayEntryAt(entry: ReplayEntry, time: number) {
  const elapsed = Math.max(0, Math.min(time, entry.end) - entry.at);
  const done = time >= entry.end;
  const eventCount = done ? entry.events.length : through(entry.eventTimes, elapsed, value => value);
  const reveal = through(entry.reveals, elapsed, part => part.time);
  return { done, elapsed, eventCount, answerLength: done ? entry.answer.length : entry.reveals[reveal - 1]?.length ?? 0 };
}

export function replayScrollRemaining(viewport: HTMLElement) {
  return Math.max(0, viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop);
}

export function advanceReplayScroll(viewport: HTMLElement, milliseconds: number) {
  const before = viewport.scrollTop;
  viewport.scrollTop += Math.min(replayScrollRemaining(viewport), milliseconds * .46);
  return viewport.scrollTop !== before;
}
