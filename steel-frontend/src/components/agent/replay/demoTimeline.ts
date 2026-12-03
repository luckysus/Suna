import type { AgentRunEvent } from "../../../agent/types";
import { projectCanvas } from "../canvas/projection";
import { advanceReplayScroll, replayEntryAt, replayScrollRemaining, type ReplayEntry, type ReplayTimeline } from "./replayTimeline";

export type DemoStep = { kind: "input"; entry: ReplayEntry }
  | { kind: "answer"; entry: ReplayEntry }
  | { kind: "canvas"; entry: ReplayEntry; start: number; end: number };
export type DemoInputState = "draft" | "sending" | "sent";
export type DemoPosition = { index: number; elapsed: number };

const draftMs = 620, sendMs = 140;

function firstCanvasEvent(events: AgentRunEvent[]) {
  const runs = new Map<string, { event: AgentRunEvent; index: number }[]>();
  events.forEach((event, index) => {
    const run = runs.get(event.run_id) ?? [];
    run.push({ event, index });
    runs.set(event.run_id, run);
  });
  let first = events.length;
  for (const run of runs.values()) {
    // Find the first event prefix the inline canvas can actually display.
    let left = 0, right = run.length;
    while (left < right) {
      const middle = Math.floor((left + right) / 2);
      const doc = projectCanvas(run.slice(0, middle + 1).map(item => item.event));
      if (doc.order.some(id => doc.tasks[id].parentId)) right = middle;
      else left = middle + 1;
    }
    if (left < run.length) first = Math.min(first, run[left].index);
  }
  return first;
}

export function buildDemoSteps(timeline: ReplayTimeline) {
  const steps: DemoStep[] = [];
  let lastReply: ReplayEntry | undefined;
  const appendAnswer = () => {
    if (!lastReply) return;
    const response = lastReply.source.response;
    if (lastReply.answer.trim() || response?.recommendations?.length || response?.follow_up_questions?.length || response?.pending_confirmations?.length) {
      steps.push({ kind: "answer", entry: lastReply });
    }
  };
  for (const entry of timeline.entries) {
    if (entry.source.role === "user") {
      appendAnswer();
      lastReply = undefined;
      steps.push({ kind: "input", entry });
      continue;
    }
    const first = firstCanvasEvent(entry.events);
    if (first < entry.events.length) {
      steps.push({ kind: "canvas", entry, start: entry.eventTimes[first], end: entry.eventTimes[entry.events.length - 1] });
    }
    lastReply = entry;
  }
  appendAnswer();
  return steps;
}

export function buildDemoPlayback(steps: DemoStep[], rate: number) {
  let duration = 0;
  const timings = steps.map((step, index) => {
    const transition = index === 0 ? 0 : steps[index - 1].kind === "input" ? 460 : 650;
    const playback = step.kind === "input" ? draftMs + sendMs
      : step.kind === "canvas" ? Math.max(850, (step.end - step.start) / rate)
      : Math.max(650, Math.min(16000, Math.round((step.entry.answer.length * 30) / rate)));
    const hold = index === steps.length - 1 ? 1500 : { input: 0, canvas: 300, answer: 160 }[step.kind];
    const timing = { at: duration, transition, readAt: transition + playback, end: transition + playback + hold };
    duration += timing.end;
    return timing;
  });
  return { steps, timings, duration };
}

export type DemoPlayback = ReturnType<typeof buildDemoPlayback>;

export function demoPositionAt(playback: DemoPlayback, time: number): DemoPosition {
  const index = playback.timings.findIndex(timing => time < timing.at + timing.end);
  const active = index === -1 ? playback.timings.length - 1 : index;
  const timing = playback.timings[active];
  return { index: active, elapsed: timing ? Math.max(0, Math.min(timing.end, time - timing.at)) : 0 };
}

export function demoFrameAt(playback: DemoPlayback, position: DemoPosition) {
  const { index, elapsed } = position;
  const step = playback.steps[index], timing = playback.timings[index];
  const contentTime = Math.max(0, elapsed - timing.transition);
  const input: DemoInputState = step.kind !== "input" || contentTime >= draftMs + sendMs ? "sent"
    : contentTime < draftMs ? "draft" : "sending";
  let eventCount = 0, canvasSeconds = 0;
  if (step.kind === "canvas") {
    const progress = Math.min(1, contentTime / (timing.readAt - timing.transition));
    const time = step.start + (step.end - step.start) * progress;
    eventCount = replayEntryAt(step.entry, step.entry.at + time).eventCount;
    canvasSeconds = Math.floor(time / 1000);
  }
  let answerLength = 0, answerTyping = false;
  if (step.kind === "answer") {
    const total = step.entry.answer.length;
    const duration = timing.readAt - timing.transition;
    const progress = duration > 0 ? Math.min(1, contentTime / duration) : 1;
    answerLength = progress >= 1 ? total : Math.floor(total * progress);
    answerTyping = progress < 1;
  }
  return {
    index, input, eventCount, canvasSeconds, answerLength, answerTyping,
    transition: timing.transition ? Math.min(1, elapsed / timing.transition) : 1,
    reading: elapsed >= timing.readAt,
  };
}

export type DemoFrame = ReturnType<typeof demoFrameAt>;

export function positionDemoViewport(viewport: HTMLElement, frame: DemoFrame, seek = false) {
  const page = viewport.firstElementChild?.lastElementChild as HTMLElement | null;
  if (!page) return false;
  const before = viewport.scrollTop, top = page.offsetTop;
  if (frame.transition < 1) {
    const from = Math.max(0, top - viewport.clientHeight);
    const progress = frame.transition;
    viewport.scrollTop = from + (top - from) * progress ** 2 * (3 - 2 * progress);
  } else if (!frame.reading) {
    if (page.offsetHeight && viewport.clientHeight && page.offsetHeight > viewport.clientHeight) {
      const target = Math.max(top, page.offsetTop + page.offsetHeight - viewport.clientHeight * 0.7);
      const maxScroll = Math.max(0, (viewport.scrollHeight || 0) - viewport.clientHeight);
      viewport.scrollTop = Math.min(maxScroll, Math.max(top, target));
    } else {
      viewport.scrollTop = top;
    }
  } else {
    viewport.scrollTop = seek ? viewport.scrollHeight : Math.max(top, before);
  }
  return viewport.scrollTop !== before;
}

export function advanceDemoPlayback(playback: DemoPlayback, position: DemoPosition, viewport: HTMLElement, milliseconds: number) {
  const { index, elapsed } = position, timing = playback.timings[index];
  if (elapsed >= timing.readAt && replayScrollRemaining(viewport) > 1) {
    return { position, scrolled: advanceReplayScroll(viewport, milliseconds) };
  }
  if (elapsed < timing.end) {
    const limit = elapsed < timing.readAt ? timing.readAt : timing.end;
    return { position: { index, elapsed: Math.min(limit, elapsed + milliseconds) }, scrolled: false };
  }
  const next = index + 1 < playback.steps.length ? { index: index + 1, elapsed: 0 } : null;
  return { position: next, scrolled: false };
}
