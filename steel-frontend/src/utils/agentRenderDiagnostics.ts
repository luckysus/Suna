import { API_BASE } from "../services/api";
type DiagnosticValue = string | number | boolean | null | undefined;
const pageId = Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const recoveryStages = new Set(["replay_started", "replay_events_received", "replay_waiting", "replay_failed", "timeline_render"]);

/** Bounded, tab-local diagnostics. Never store prompts, answers or credentials. */
export function recordAgentRenderDiagnostic(stage: string, values: Record<string, DiagnosticValue>) {
  if (typeof sessionStorage === "undefined") return;
  try {
    const key = "steel-agent:render-diagnostics";
    const previous = JSON.parse(sessionStorage.getItem(key) || "[]");
    const entries = Array.isArray(previous) ? previous : [];
    const recent = entries.slice().reverse();
    const first = !entries.some(entry => entry.pageId === pageId && entry.stage === stage && entry.runId === values.runId);
    const replayStart = recent.find(entry => entry.pageId === pageId && entry.stage === "replay_started" && entry.runId === values.runId);
    const entry = { at: new Date().toISOString(), elapsedMs: performance.now(), pageId, stage, ...values };
    entries.push(entry);
    sessionStorage.setItem(key, JSON.stringify(entries.slice(-200)));
    if (stage === "answer_missing" || stage === "stream_error" || stage.endsWith("_failed") || Number(values.durationMs) >= 1000) console.warn("[agent-render]", entries[entries.length - 1]);
    if (values.runId && ((recoveryStages.has(stage) && first && (stage !== "timeline_render" || replayStart))
        || (["final_committed", "answer_render", "answer_missing"].includes(stage) && values.streaming !== true))) {
      const count = (value: DiagnosticValue, max = 10_000_000) => Math.min(max, Math.max(0, Math.round(Number(value) || 0)));
      const phaseTime = (name: string) => count(recent.find(item => item.pageId === pageId && item.stage === name)?.durationMs, 3_600_000);
      void fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(String(values.runId))}/client-diagnostics`, {
        method: "POST", credentials: "include", signal: AbortSignal.timeout(5000), headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage, content_chars: count(values.contentChars ?? values.answerChars),
          final_chars: count(values.finalChars), event_chars: count(values.eventChars),
          displayed_chars: count(values.displayedChars), dom_chars: count(values.domChars),
          event_count: count(values.eventCount, 1_000_000), request_id: String(values.requestId || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64),
          page_id: pageId, client_at: entry.at, visible: document.visibilityState === "visible",
          duration_ms: count(values.durationMs ?? (replayStart ? entry.elapsedMs-replayStart.elapsedMs : 0), 3_600_000),
          fetch_ms: count(values.fetchMs, 3_600_000), read_ms: count(values.readMs, 3_600_000),
          auth_ms: phaseTime("auth_check_finished"), history_ms: phaseTime("history_load_received") }),
      }).catch(() => {});
    }
  } catch {
    // Diagnostics must never interrupt rendering or final-response persistence.
  }
}

