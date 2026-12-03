import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { BotMessageSquare, Send } from "lucide-react";

interface AgentFollowUpFormProps {
  questions: string[];
  disabled?: boolean;
  onSubmit?: (answer: string) => void | Promise<void>;
}

function fitAnswers(form: HTMLFormElement | null) {
  form?.querySelectorAll("textarea").forEach(input => {
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + input.offsetHeight - input.clientHeight}px`;
  });
}

export default function AgentFollowUpForm({ questions, disabled = false, onSubmit }: AgentFollowUpFormProps) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [answers, setAnswers] = useState(() => questions.map(() => ""));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const blocked = disabled || sending || !onSubmit;
  const ready = !blocked && answers.length > 0 && answers.every(answer => answer.trim());

  useLayoutEffect(() => fitAnswers(formRef.current), [answers]);
  useEffect(() => {
    const form = formRef.current;
    if (!form || typeof ResizeObserver === "undefined") return;
    let previousWidth = 0, frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.width || entry.contentRect.width === previousWidth) return;
      previousWidth = entry.contentRect.width;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fitAnswers(form));
    });
    observer.observe(form);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, []);

  const submit = async () => {
    if (!ready || !onSubmit || inFlight.current) return;
    inFlight.current = true;
    setSending(true);
    setError("");
    const answer = questions.length === 1 ? answers[0].trim()
      : questions.map((question, index) => `${question}\n${answers[index].trim()}`).join("\n\n");
    try {
      await onSubmit(answer);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败，请重试。");
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  return (
    <form ref={formRef} aria-labelledby={`${id}-title`} aria-busy={sending}
      onSubmit={event => { event.preventDefault(); void submit(); }}
      className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 shadow-sm">
      <h3 id={`${id}-title`} className="mb-3 flex items-center gap-2 text-base font-semibold text-[var(--app-text)]">
        <BotMessageSquare size={16} aria-hidden="true" />需要补充的信息
      </h3>
      <div className="space-y-3">
        {questions.map((question, index) => (
          <div key={index}>
            <label htmlFor={`${id}-${index}`} className="mb-2 block whitespace-pre-wrap text-base leading-relaxed text-[var(--app-text)]">{question}</label>
            <textarea id={`${id}-${index}`} value={answers[index]} required disabled={blocked} rows={1}
              placeholder="请输入你的回答…"
              onChange={event => setAnswers(previous => previous.map((answer, position) => position === index ? event.target.value : answer))}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              className="block min-h-10 w-full resize-none overflow-hidden rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-bg)] px-3 py-2 text-base leading-relaxed text-[var(--app-text)] placeholder:text-[var(--app-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-60" />
          </div>
        ))}
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
      <div className="mt-3 flex justify-end">
        <button type="submit" disabled={!ready}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 py-2 text-sm font-medium text-[var(--app-bg)] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40">
          {sending ? <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" /> : <Send size={15} aria-hidden="true" />}
          {sending ? "提交中…" : "提交并继续"}
        </button>
      </div>
    </form>
  );
}
