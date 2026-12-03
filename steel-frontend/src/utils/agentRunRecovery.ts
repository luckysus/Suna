import type { AgentResponse, AgentRunEvent } from "../agent/types";

export type AgentRunEventsPayload = {
  run_id?: string;
  session_id?: string;
  next_after_seq?: number;
  has_more?: boolean;
  events?: AgentRunEvent[];
};

export type AgentRunRecoveryResult = {
  runId: string;
  events: AgentRunEvent[];
  response: AgentResponse | null;
  lastSeq: number;
  attempts: number;
  error: string;
  active?: boolean;
  hasMore?: boolean;
};

type RecoveryFetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

type RecoverAgentRunOptions = {
  apiBase: string;
  runId: string;
  afterSeq?: number;
  signal?: AbortSignal;
  maxAttempts?: number;
  pollDelaysMs?: number[];
  fetcher?: RecoveryFetcher;
  sleep?: (delayMs: number, signal?: AbortSignal) => Promise<void>;
  onEvents?: (events: AgentRunEvent[], timing?: { requestId: string; fetchMs: number; readMs: number }) => void | Promise<void>;
};

type AgentRunVisibilityTarget = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;

type AgentRunVisibilityOptions = {
  target?: AgentRunVisibilityTarget;
  getRunId: () => string;
  getAfterSeq: () => number;
  onVisible: () => void;
  recover: (runId: string, afterSeq: number) => Promise<void> | void;
  onRecoveryError?: (error: unknown) => void;
};

const DEFAULT_POLL_DELAYS_MS = [0, 250, 500, 1000, 2000, 3000];

export function agentRunReplayDelay(
  result: Pick<AgentRunRecoveryResult, "events" | "hasMore" | "active">,
  visible = true,
): number {
  if (!visible) return 2000;
  if (result.hasMore) return 0;
  if (result.active === false) return 2000;
  return result.events.length ? 250 : 1000;
}

/**
 * Keep an active run observable when a browser tab is backgrounded.
 * Replaying is serialized because a visible transition can fire more than
 * once before the previous event-log request returns.
 */
export function watchAgentRunVisibility({
  target = typeof document !== "undefined" ? document : undefined,
  getRunId,
  getAfterSeq,
  onVisible,
  recover,
  onRecoveryError,
}: AgentRunVisibilityOptions): () => void {
  if (!target) return () => {};

  let recoveryInFlight: Promise<void> | null = null;
  const onVisibilityChange = () => {
    if (target.visibilityState !== "visible") return;
    onVisible();
    const runId = String(getRunId() || "").trim();
    if (!runId || recoveryInFlight) return;
    const afterSeq = Math.max(0, Number(getAfterSeq()) || 0);
    recoveryInFlight = Promise.resolve()
      .then(() => recover(runId, afterSeq))
      .catch(error => {
        onRecoveryError?.(error);
      })
      .then(() => undefined)
      .finally(() => {
        recoveryInFlight = null;
      });
  };

  target.addEventListener("visibilitychange", onVisibilityChange);
  return () => target.removeEventListener("visibilitychange", onVisibilityChange);
}

export function mergeAgentRunEvents(
  current: AgentRunEvent[],
  incoming: AgentRunEvent[],
): AgentRunEvent[] {
  const byId = new Map<string, AgentRunEvent>();
  for (const event of [...current, ...incoming]) {
    if (!event?.event_id) continue;
    byId.set(event.event_id, event);
  }
  return [...byId.values()].sort((left, right) => (
    left.seq - right.seq || left.event_id.localeCompare(right.event_id)
  ));
}

export function lastAgentRunEventSeq(events: AgentRunEvent[], fallback = 0): number {
  return events.reduce((last, event) => Math.max(last, Number(event?.seq) || 0), Number(fallback) || 0);
}

export function isTerminalAgentRunEvent(event: AgentRunEvent | null | undefined): boolean {
  if (!event) return false;
  if (event.phase === "run_completed" || event.phase === "run_failed" || event.phase === "run_blocked" || event.phase === "run_cancelled") {
    return true;
  }
  // A child task or tool can fail while the supervisor keeps running. Only a
  // task-less runtime error closes the whole run.
  return event.phase === "error" && !event.task_id;
}

function terminalEvent(events: AgentRunEvent[]) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    if (isTerminalAgentRunEvent(events[index])) return events[index];
  }
  return null;
}

function statusFromTerminalEvent(event: AgentRunEvent | null): string {
  if (!event) return "running";
  if (event.phase === "run_completed" && event.status === "completed") return "completed";
  return event.status || "failed";
}

async function defaultSleep(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (delayMs <= 0) return;
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The operation was aborted.", "AbortError"));
      return;
    }
    const timer = setTimeout(resolve, delayMs);
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("The operation was aborted.", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const payload = await response.json();
    return payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function errorText(response: Response, payload: Record<string, unknown>): string {
  const detail = payload.detail;
  return typeof detail === "string" ? detail : `恢复请求失败：${response.status}`;
}

/**
 * Replay durable events without starting another agent request.
 * A completed response may be written shortly after run_completed, so the
 * response endpoint is polled together with the event log.
 */
export async function recoverAgentRun({
  apiBase,
  runId,
  afterSeq = 0,
  signal,
  maxAttempts = DEFAULT_POLL_DELAYS_MS.length,
  pollDelaysMs = DEFAULT_POLL_DELAYS_MS,
  fetcher = fetch,
  sleep = defaultSleep,
  onEvents,
}: RecoverAgentRunOptions): Promise<AgentRunRecoveryResult> {
  const normalizedRunId = String(runId || "").trim();
  const baseUrl = String(apiBase || "").replace(/\/$/, "");
  let events: AgentRunEvent[] = [];
  let cursor = Math.max(0, Number(afterSeq) || 0);
  let response: AgentResponse | null = null;
  let lastError = "";
  let attempts = 0;
  let active: boolean | undefined;
  let hasMore = false;
  const requestSignal = () => {
    const timeout = AbortSignal.timeout(10000);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
  };

  if (!normalizedRunId) {
    return { runId: "", events, response, lastSeq: cursor, attempts, error: "缺少运行 ID，无法恢复执行事件。" };
  }

  const safeAttempts = Math.max(1, Math.min(20, Math.floor(maxAttempts)));
  let retryImmediately = false;
  for (let attempt = 0; attempt < safeAttempts; attempt += 1) {
    attempts = attempt + 1;
    if (attempt > 0 && !retryImmediately) {
      await sleep(pollDelaysMs[attempt] ?? pollDelaysMs[pollDelaysMs.length - 1] ?? 1000, signal);
    }
    retryImmediately = false;
    if (signal?.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }

    hasMore = false;
    let eventsAvailable = false;
    try {
      const fetchStarted = performance.now();
      const eventsUrl = `${baseUrl}/api/agent/runs/${encodeURIComponent(normalizedRunId)}/events?after_seq=${cursor}`;
      const eventsResponse = await fetcher(eventsUrl, { credentials: "include", cache: "no-store", signal: requestSignal() });
      const readStarted = performance.now();
      const eventsPayload = await readJson(eventsResponse);
      const timing = { requestId: eventsResponse.headers?.get("X-Request-ID") || "",
        fetchMs: Math.round(readStarted-fetchStarted), readMs: Math.round(performance.now()-readStarted) };
      if (eventsResponse.ok) {
        eventsAvailable = true;
        const execution = eventsPayload.execution as { is_active?: boolean } | undefined;
        if (typeof execution?.is_active === "boolean") active = execution.is_active;
        else if (typeof eventsPayload.is_active === "boolean") active = eventsPayload.is_active;
        const incoming = Array.isArray(eventsPayload.events)
          ? eventsPayload.events as AgentRunEvent[]
          : [];
        const previousIds = new Set(events.map(event => event.event_id));
        const merged = mergeAgentRunEvents(events, incoming);
        const newEvents = merged.filter(event => !previousIds.has(event.event_id));
        events = merged;
        cursor = lastAgentRunEventSeq(events, cursor);
        cursor = Math.max(cursor, Number(eventsPayload.next_after_seq) || 0);
        if (newEvents.length && onEvents) await onEvents(newEvents, timing);
        hasMore = Boolean(eventsPayload.has_more);
      } else {
        lastError = errorText(eventsResponse, eventsPayload);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      lastError = error instanceof Error ? error.message : String(error);
    }

    // Drain available pages before waiting for another poll or a final snapshot.
    if (eventsAvailable && (hasMore || active === true && !terminalEvent(events))) {
      retryImmediately = hasMore;
      continue;
    }

    try {
      const runUrl = `${baseUrl}/api/agent/runs/${encodeURIComponent(normalizedRunId)}`;
      const runResponse = await fetcher(runUrl, { credentials: "include", cache: "no-store", signal: requestSignal() });
      const runPayload = await readJson(runResponse);
      if (runResponse.ok && runPayload.run_id &&
          (runPayload.execution as { response_ready?: boolean } | undefined)?.response_ready !== false &&
          ["completed", "failed", "cancelled", "blocked", "needs_confirmation", "needs_input", "timeout", "interrupted"].includes(String(runPayload.status))) {
        response = runPayload as unknown as AgentResponse;
        active = response.execution?.is_active ?? active;
        return {
          runId: normalizedRunId,
          events,
          response,
          lastSeq: lastAgentRunEventSeq(events, cursor),
          attempts,
          error: "",
          active,
        };
      }
      if (!runResponse.ok && runResponse.status !== 404) {
        lastError = errorText(runResponse, runPayload);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      lastError = error instanceof Error ? error.message : String(error);
    }

    // The terminal event is published before the final snapshot is saved.
    // Keep polling within the bounded retry budget until that snapshot exists.
    if (hasMore) {
      retryImmediately = true;
    }
  }

  const terminal = terminalEvent(events);
  return {
    runId: normalizedRunId,
    events,
    response,
    lastSeq: lastAgentRunEventSeq(events, cursor),
    attempts,
    error: lastError || (terminal ? `运行已结束（${statusFromTerminalEvent(terminal)}），但最终响应尚未保存。` : active === true ? "" : "无法恢复智能体运行。"),
    active,
    hasMore,
  };
}
