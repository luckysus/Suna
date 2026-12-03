import { RefreshCw } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AgentQuestionOrigin } from "../../agent/types";
import {
  getRecommendedQuestions,
  questionOriginFromRecommendation,
  type RecommendedQuestion,
} from "../../services/recommendedQuestions";

interface AgentStarterQuestionsProps {
  active: boolean;
  disabled: boolean;
  onSubmit: (question: string, origin?: AgentQuestionOrigin) => void | Promise<void>;
}

function nextBatchToken() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `starter-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

export default function AgentStarterQuestions({ active, disabled, onSubmit }: AgentStarterQuestionsProps) {
  const [questions, setQuestions] = useState<RecommendedQuestion[]>([]);
  const [batchToken, setBatchToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [renderKey, setRenderKey] = useState(0);
  const requestVersion = useRef(0);
  const containerRef = useRef<HTMLElement>(null);
  const lockedHeightRef = useRef<number | null>(null);
  const heightAnimationRef = useRef<Animation | null>(null);
  const hasContent = loading || questions.length > 0 || Boolean(error);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    setRevealed(false);
    getRecommendedQuestions({ limit: 6, batchToken, signal: controller.signal })
      .then((result) => {
        if (version === requestVersion.current) {
          setQuestions((result.questions ?? []).slice(0, 6));
          setRenderKey((value) => value + 1);
        }
      })
      .catch((requestError: unknown) => {
        if (!isAbortError(requestError) && version === requestVersion.current) {
          setError("推荐问题暂时加载失败");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && version === requestVersion.current) setLoading(false);
      });
    return () => controller.abort();
  }, [active, batchToken]);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const startHeight = lockedHeightRef.current;
    if (loading || !container || startHeight === null) return;
    lockedHeightRef.current = null;
    // Measure the new content at its natural height before the browser paints.
    container.style.height = "";
    const targetHeight = container.getBoundingClientRect().height;
    if (Math.abs(targetHeight - startHeight) < 1 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      container.style.overflow = "";
      return;
    }
    const animation = container.animate(
      [{ height: `${startHeight}px` }, { height: `${targetHeight}px` }],
      { duration: 350, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" },
    );
    heightAnimationRef.current = animation;
    animation.onfinish = () => {
      if (heightAnimationRef.current !== animation) return;
      animation.cancel();
      heightAnimationRef.current = null;
      container.style.overflow = "";
    };
  }, [loading, questions, error]);

  useEffect(() => () => heightAnimationRef.current?.cancel(), []);

  useEffect(() => {
    if (loading || questions.length === 0) return;
    setRevealed(false);
    let revealFrame = 0;
    const prepareFrame = window.requestAnimationFrame(() => {
      revealFrame = window.requestAnimationFrame(() => setRevealed(true));
    });
    return () => {
      window.cancelAnimationFrame(prepareFrame);
      if (revealFrame) window.cancelAnimationFrame(revealFrame);
    };
  }, [loading, questions, renderKey]);

  if (!active) return null;

  const refreshQuestions = () => {
    if (loading || disabled) return;
    const container = containerRef.current;
    if (container) {
      const height = container.getBoundingClientRect().height;
      heightAnimationRef.current?.cancel();
      heightAnimationRef.current = null;
      lockedHeightRef.current = height;
      container.style.height = `${height}px`;
      container.style.overflow = "hidden";
    }
    setRevealed(false);
    setLoading(true);
    setError("");
    setBatchToken(nextBatchToken());
  };

  const submit = async (item: RecommendedQuestion) => {
    if (loading || disabled || sendingId) return;
    setSendingId(item.id);
    try {
      await onSubmit(item.question, questionOriginFromRecommendation(item));
    } finally {
      setSendingId(null);
    }
  };

  return (
    <section ref={containerRef} className={`w-full max-w-[960px] px-4 ${hasContent ? "pt-3" : ""}`} aria-label="推荐提问" aria-busy={loading} aria-hidden={!hasContent}>
      {hasContent ? <div className={`mb-2 flex items-center justify-center gap-2 transition-opacity duration-300 ease-out ${loading ? "opacity-0" : "opacity-100"}`}>
        <p className="text-xs font-medium tracking-wide text-[var(--app-text-muted)]">你可以这样问我</p>
        <button
          type="button"
          onClick={refreshQuestions}
          disabled={loading || disabled}
          aria-label="换一批推荐问题"
          title="换一批"
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <RefreshCw size={15} className={loading ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden="true" />
        </button>
      </div> : null}

      {loading && questions.length === 0 ? (
        <div className="pointer-events-none flex flex-wrap justify-center gap-2.5" aria-label="正在加载推荐问题" aria-busy="true">
          {[180, 240, 150, 210, 190, 230].map((width, index) => (
            <span
              key={index}
              className="h-9 max-w-full animate-pulse rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface-raised)] motion-reduce:animate-none"
              style={{ width }}
            />
          ))}
        </div>
      ) : null}

      {questions.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-2.5" aria-busy={loading}>
          {questions.map((item, index) => (
            <button
              key={`${renderKey}-${item.id}`}
              type="button"
              title={item.knowledge_base_name ? `${item.question}\n来源 · ${item.knowledge_base_name}` : item.question}
              aria-busy={sendingId === item.id}
              onClick={() => void submit(item)}
              disabled={loading || disabled || Boolean(sendingId)}
              style={{ transitionDelay: revealed ? `${index * 50}ms` : "0ms" }}
              className={`agent-starter-chip group inline-flex h-9 w-auto max-w-full min-w-0 items-center gap-2 rounded-full border border-[var(--app-border-strong)] bg-[var(--app-surface-raised)] px-3.5 text-left transition-[opacity,transform,border-color,background-color] duration-300 ease-out hover:-translate-y-0.5 hover:bg-[var(--app-surface-hover)] active:translate-y-0 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:hover:translate-y-0 motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none ${
                revealed ? "translate-y-0 scale-100 opacity-100" : "translate-y-2 scale-[0.97] opacity-0"
              } ${sendingId === item.id ? "bg-[var(--app-surface-hover)]" : ""}`}
            >
              {sendingId === item.id ? <RefreshCw size={13} className="shrink-0 animate-spin text-[var(--app-text-muted)] motion-reduce:animate-none" aria-hidden="true" /> : null}
              <span className="min-w-0 truncate text-[13px] leading-5 text-[var(--app-text)]">{item.question}</span>
              {item.source === "faq" ? (
                <span className="agent-starter-faq shrink-0 rounded-full border border-[var(--app-border-strong)] bg-[var(--app-bg)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--app-text-muted)]">FAQ</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div role="status" className="mx-auto flex min-h-12 max-w-md items-center justify-center gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 py-2 text-sm text-[var(--app-text-muted)]">
          <span>{error}</span>
          <button
            type="button"
            onClick={refreshQuestions}
            disabled={loading || disabled}
            className="min-h-9 rounded-lg px-2.5 font-medium text-[var(--app-accent)] underline decoration-[var(--app-border)] underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:opacity-50"
          >
            重试
          </button>
        </div>
      ) : null}
    </section>
  );
}
