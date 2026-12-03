import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { AgentQuestionOrigin, AgentSuggestedQuestion, AgentSuggestedQuestionSet } from "../../agent/types";
import {
  generateSuggestedQuestions,
  getSuggestedQuestions,
  questionOriginFromRecommendation,
  refreshSuggestedQuestions,
} from "../../services/recommendedQuestions";

interface AgentSuggestedQuestionsProps {
  runId: string;
  sessionId?: string;
  disabled?: boolean;
  onSubmit?: (question: string, origin?: AgentQuestionOrigin) => void | Promise<void>;
}

const POLL_INTERVAL_MS = 1500;
const MAX_POLL_ATTEMPTS = 12;
const POLL_TIMEOUT_MS = 30_000;

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function waitForPoll(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, POLL_INTERVAL_MS);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
}

function matchesRun(result: AgentSuggestedQuestionSet, runId: string, sessionId?: string) {
  return result.run_id === runId && (!sessionId || result.session_id === sessionId);
}

export default function AgentSuggestedQuestions({ runId, sessionId, disabled = false, onSubmit }: AgentSuggestedQuestionsProps) {
  const [result, setResult] = useState<AgentSuggestedQuestionSet | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [busy, setBusy] = useState(true);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [renderKey, setRenderKey] = useState(0);

  useEffect(() => {
    if (!runId) return;
    const controller = new AbortController();
    const startedAt = Date.now();
    let active = true;

    const load = async () => {
      setBusy(true);
      setRevealed(false);
      if (refreshVersion === 0) setResult(null);
      try {
        let next = refreshVersion > 0
          ? await refreshSuggestedQuestions(runId, controller.signal)
          : await generateSuggestedQuestions(runId, controller.signal);
        if (!matchesRun(next, runId, sessionId)) return;
        if (active) setResult(next);
        let attempt = 0;
        while (
          next.status === "generating"
          && attempt < MAX_POLL_ATTEMPTS
          && Date.now() - startedAt < POLL_TIMEOUT_MS
        ) {
          await waitForPoll(controller.signal);
          next = await getSuggestedQuestions(runId, controller.signal);
          if (!matchesRun(next, runId, sessionId)) return;
          if (active) setResult(next);
          attempt += 1;
        }
        if (active && next.status === "generating") setResult(null);
      } catch (error: unknown) {
        if (!isAbortError(error) && active) setResult(null);
      } finally {
        if (active) setBusy(false);
      }
    };

    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [refreshVersion, runId, sessionId]);

  useEffect(() => {
    if (busy || !result || !["ready", "degraded"].includes(result.status) || result.questions.length === 0) return;
    setRevealed(false);
    let revealFrame = 0;
    const prepareFrame = window.requestAnimationFrame(() => {
      revealFrame = window.requestAnimationFrame(() => setRevealed(true));
    });
    return () => {
      window.cancelAnimationFrame(prepareFrame);
      if (revealFrame) window.cancelAnimationFrame(revealFrame);
    };
  }, [busy, renderKey, result]);

  const refreshQuestions = () => {
    if (busy || disabled || sendingId) return;
    setRevealed(false);
    setBusy(true);
    setRenderKey((value) => value + 1);
    setRefreshVersion((value) => value + 1);
  };

  const submit = async (item: AgentSuggestedQuestion) => {
    if (!onSubmit || disabled || busy || sendingId || !result) return;
    setSendingId(item.id);
    try {
      await onSubmit(item.question, questionOriginFromRecommendation(item, result.id));
    } finally {
      setSendingId(null);
    }
  };

  if (busy && !result) {
    return (
      <div className="pointer-events-none mt-4 flex min-h-[44px] flex-wrap justify-center gap-2.5" aria-label="正在生成后续问题" aria-busy="true">
        {[180, 240, 150].map((width, index) => (
          <span
            key={index}
            className="h-9 max-w-full animate-pulse rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface-raised)] motion-reduce:animate-none"
            style={{ width }}
          />
        ))}
      </div>
    );
  }

  if (!result || !["ready", "degraded"].includes(result.status) || result.questions.length === 0) return null;

  return (
    <section className="mt-4 rounded-2xl border border-[var(--app-border-strong)] bg-[var(--app-surface-raised)] p-3" aria-label="继续提问">
      <div className="mb-2 flex min-h-9 items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-[var(--app-text)]">继续探索</h4>
          {result.status === "degraded" ? <p className="text-[11px] text-[var(--app-text-muted)]">基于当前可用资料推荐</p> : null}
        </div>
        {result.can_refresh ? (
          <button
            type="button"
            onClick={refreshQuestions}
            disabled={busy || disabled || Boolean(sendingId)}
            aria-label="刷新后续问题"
            title="换一批"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <RefreshCw size={15} className={busy ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {busy ? (
        <div className="pointer-events-none flex min-h-9 flex-wrap justify-center gap-2.5" aria-label="正在刷新后续问题" aria-busy="true">
          {[180, 240, 150].map((width, index) => (
            <span key={index} className="h-9 max-w-full animate-pulse rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface-raised)] motion-reduce:animate-none" style={{ width }} />
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-2.5">
          {result.questions.map((item, index) => (
            <button
              key={`${renderKey}-${item.id}`}
              type="button"
              title={item.question}
              aria-busy={sendingId === item.id}
              onClick={() => void submit(item)}
              disabled={!onSubmit || disabled || busy || Boolean(sendingId)}
              style={{ transitionDelay: `${index * 50}ms` }}
              className={`inline-flex h-9 w-auto max-w-full min-w-0 items-center gap-2 rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface-raised)] px-3.5 text-left transition-[opacity,transform,border-color,background-color] duration-300 ease-out hover:-translate-y-0.5 hover:bg-[var(--app-surface-hover)] active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:hover:translate-y-0 motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none ${
                revealed ? "translate-y-0 scale-100 opacity-100" : "translate-y-2 scale-[0.97] opacity-0"
              } ${sendingId === item.id ? "bg-[var(--app-surface-hover)]" : ""}`}
            >
              {sendingId === item.id ? <RefreshCw size={13} className="shrink-0 animate-spin text-[var(--app-text-muted)] motion-reduce:animate-none" aria-hidden="true" /> : null}
              <span className="min-w-0 truncate text-sm leading-5 text-[var(--app-text)]">{item.question}</span>
              {item.source === "faq" ? (
                <span className="shrink-0 rounded-full border border-[var(--app-border-strong)] bg-[var(--app-bg)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--app-text-muted)]">FAQ</span>
              ) : null}
              {item.knowledge_base_name ? (
                <span className="max-w-28 shrink-0 truncate text-[11px] leading-4 text-[var(--app-text-muted)]" title={item.knowledge_base_name}>
                  来源 · {item.knowledge_base_name}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
