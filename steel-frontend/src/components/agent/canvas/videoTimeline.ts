import type { AgentRunEvent } from "../../../agent/types";
import { emptyCanvasDocument, projectCanvas, type CanvasDocument, type CanvasTask } from "./projection";

export const videoPresets = {
  "1080p": { width: 1920, height: 1080, bitrate: 24_000_000, label: "高清" },
  "4K": { width: 3840, height: 2160, bitrate: 60_000_000, label: "超清" },
} as const;
export type VideoPreset = keyof typeof videoPresets;
export const VIDEO_PLAYBACK_RATES = [1, 2, 3, 5, 8, 10, 15, 20, 25, 30, 35, 40] as const;
export type VideoPlayback = (typeof VIDEO_PLAYBACK_RATES)[number];
export const VIDEO_FPS = 30;
export const HIGH_VIDEO_FPS = 300;
export const VIDEO_FRAME_RATES = [VIDEO_FPS, 60, 90, 120, 180, 240, HIGH_VIDEO_FPS] as const;
export type VideoFrameRate = (typeof VIDEO_FRAME_RATES)[number];

const canvasPhases = new Set([
  "dag_planned", "delegation", "agent_started", "dependency_waiting", "worker_escalated", "worker_resumed",
  "verification", "agent_synthesis", "answer_started", "user_instruction", "team_instruction_received", "plan_revised",
]);

export type VideoMoment = {
  document: CanvasDocument;
  time: number;
  showSummary: boolean;
  finished: boolean;
};

function eventTime(value: string | undefined, fallback: number) {
  const time = Date.parse(value || "");
  return Number.isFinite(time) ? time : fallback;
}

function videoBounds(document: CanvasDocument) {
  const start = eventTime(document.startedAt, eventTime(document.events[0]?.timestamp, 0));
  const end = Math.max(start, eventTime(document.endedAt, start),
    eventTime(document.events[document.events.length - 1]?.timestamp, start));
  return { start, end };
}

export function videoClock(start: number, end: number, rate: number, fps: VideoFrameRate = VIDEO_FPS) {
  const timeAt = (frame: number) => Math.min(end, start + frame * rate * 1000 / fps);
  return {
    frames: Math.ceil(((end - start) / rate / 1000 + 1.5) * fps),
    timeAt,
    frameAt: (time: number) => {
      const frame = Math.ceil((time - start) * fps / (rate * 1000));
      if (timeAt(frame) < time) return frame + 1;
      return frame > 0 && timeAt(frame - 1) >= time ? frame - 1 : frame;
    },
  };
}

function visibleEvent(event: AgentRunEvent) {
  return canvasPhases.has(event.phase) || event.phase.startsWith("task_") || event.phase.startsWith("run_")
    || (event.phase === "error" && !event.task_id) || Boolean(event.tool_name);
}

/** Reveal members as they enter execution, including any task that ends before it can start. */
export function canvasVideoTimeline(final: CanvasDocument) {
  const { start, end } = videoBounds(final);
  const rootId = final.order.find(id => !final.tasks[id].parentId);
  const events = final.events.filter(visibleEvent);
  const opening = emptyCanvasDocument(final.runId);
  if (rootId) {
    const root = final.tasks[rootId];
    const firstRoot = events.find(event => event.task_id === rootId && event.phase === "agent_started");
    const firstInput = firstRoot?.payload_summary?.input as CanvasTask["input"] | undefined;
    opening.order = [rootId];
    opening.tasks[rootId] = {
      ...root, input: firstInput || root.input, status: "queued", qualityStatus: "not_evaluated",
      action: "", startedAt: "", endedAt: "", result: {}, events: [],
    };
  }
  const moments: VideoMoment[] = [{ document: opening, time: start, showSummary: false, finished: false }];
  const revealed = new Set(opening.order);
  let time = start, showSummary = false, previous: CanvasDocument | undefined;
  const add = (moment: VideoMoment) => {
    if (moments.length > 1 && moments[moments.length - 1].time === moment.time) moments[moments.length - 1] = moment;
    else moments.push(moment);
  };
  for (const [index, event] of events.entries()) {
    time = Math.min(end, Math.max(time, eventTime(event.timestamp, time)));
    showSummary ||= event.phase === "answer_started" || Boolean(event.task_id && event.task_id === rootId
      && event.status === "completed" && ["task_finished", "agent_synthesis"].includes(event.phase));
    const next = events[index + 1];
    if (next && eventTime(next.timestamp, time) <= time) continue;
    const projected = projectCanvas(events.slice(0, index + 1), previous);
    previous = projected;
    const order = projected.order.filter(id => {
      const { status, startedAt } = projected.tasks[id];
      if (startedAt || (status !== "queued" && status !== "waiting")) revealed.add(id);
      return revealed.has(id);
    });
    if (rootId && !order.includes(rootId)) order.unshift(rootId);
    const tasks = Object.fromEntries(order.map(id => [id, { ...(projected.tasks[id] || opening.tasks[id]) }]));
    const document = { ...projected, order, tasks, events: [] };
    add({ document, time, showSummary, finished: false });
  }
  add({ document: final, time: end, showSummary, finished: true });
  return { start, end, moments };
}
