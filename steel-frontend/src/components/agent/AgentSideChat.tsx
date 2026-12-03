import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Square, X } from "lucide-react";
import type { AgentConversation, AgentPendingConfirmation } from "../../agent/types";
import { useAgentTurnQueue } from "../../hooks/useAgentTurnQueue";
import { createClientRequestId } from "../../services/requestId";
import { cancelAgentRun } from "../../services/agentTeam";
import AgentAnswerRenderer from "./AgentAnswerRenderer";
import AgentFollowUpForm from "./AgentFollowUpForm";
import AgentConfirmDialog from "../../agent/AgentConfirmDialog";
import { API_BASE } from "../../services/api";
import { normalizeAgentConversation } from "../../services/agentConversations";
import { revealLatestAgentReply } from "../../utils/agentConversationTurns";

export type SideChatReference = { sessionId: string; contextMessageCount: number };

export default function AgentSideChat({ reference, context, onClose }: {
  reference: SideChatReference; context: Record<string, unknown>; onClose: () => void;
}) {
  const [conversation, setConversation] = useState<AgentConversation | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [stopping, setStopping] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const interaction = useRef<AbortController | null>(null);
  const answerRetry = useRef({ message: "", key: "" });
  useEffect(() => () => interaction.current?.abort(), []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  const bottom = useRef<HTMLDivElement>(null);
  const accept = useCallback((value: AgentConversation) => setConversation(previous => previous
    ? { ...value, messages: revealLatestAgentReply(value.messages, previous.messages) } : value), []);
  const queue = useAgentTurnQueue(reference.sessionId, false, "", accept, setError);
  const messages = conversation?.messages.slice(reference.contextMessageCount) || [];
  const knownRuns = new Set(messages.map(message => message.runId || message.response?.run_id));
  const pending = queue.items.filter(item => ["sending", "queued", "running"].includes(item.status));
  const active = pending.find(item => item.status === "running");
  const response = conversation?.response;
  const question = response?.status === "needs_input" ? response : null;
  useEffect(() => { bottom.current?.scrollIntoView({ block: "nearest" }); }, [conversation, queue.items.length]);
  const settleInteraction = async (path: string, body: Record<string, unknown>, actionId?: string) => {
    if (interaction.current) return;
    const controller = new AbortController();
    interaction.current = controller; setInteracting(true); setError("");
    const read = async (url: string, init?: RequestInit) => {
      const received = await fetch(`${API_BASE}${url}`, { ...init, credentials: "include", signal: controller.signal });
      const result = await received.json();
      if (!received.ok) throw new Error(typeof result.detail === "string" ? result.detail : "交互处理失败，请重试");
      return result;
    };
    try {
      let result = await read(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      while (result.status === "interaction_processing" && actionId && !controller.signal.aborted) {
        await new Promise<void>(resolve => {
          const done = () => { window.clearTimeout(timer); controller.signal.removeEventListener("abort", done); resolve(); };
          const timer = window.setTimeout(done, 1000);
          controller.signal.addEventListener("abort", done, { once: true });
          if (controller.signal.aborted) done();
        });
        result = await read(`/api/agent/sessions/${encodeURIComponent(reference.sessionId)}/interactions/${encodeURIComponent(actionId)}`);
      }
      if (result.status === "interaction_failed") throw new Error("决定已记录，后续执行中断，请查看任务状态。");
      const restored = normalizeAgentConversation(await read(`/api/agent/conversations/${encodeURIComponent(reference.sessionId)}`));
      if (restored) accept(restored);
      answerRetry.current = { message: "", key: "" };
    } catch (reason) {
      if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : "交互处理失败"); throw reason; }
    } finally { interaction.current = null; if (!controller.signal.aborted) setInteracting(false); }
  };
  const answer = async (message: string) => {
    if (!question || interacting) return;
    if (answerRetry.current.message !== message) answerRetry.current = { message, key: createClientRequestId() };
    await settleInteraction("/api/agent/chat", { session_id: reference.sessionId, chat_mode: "agent", message, context,
      reply_to_action_id: question.input_action_id, client_request_id: answerRetry.current.key });
  };
  const confirm = (item: AgentPendingConfirmation, approved: boolean) => {
    void settleInteraction("/api/agent/confirm", { session_id: reference.sessionId, action_id: item.action_id, approved }, item.action_id).catch(() => {});
  };
  const send = async () => {
    const message = query.trim();
    if (!message || queue.sending) return;
    if (question) {
      try { await answer(message); setQuery(""); } catch { /* Keep the answer available for retry. */ }
      return;
    }
    setError(""); setQuery("");
    if (!await queue.enqueue({ session_id: reference.sessionId, message, chat_mode: "agent", context }, createClientRequestId)) setQuery(value => value || message);
  };
  const stop = async () => {
    if (!active || stopping) return;
    setStopping(true);
    try { await cancelAgentRun(active.run_id); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "停止失败，请重试"); }
    finally { setStopping(false); }
  };
  return <aside role="dialog" aria-modal="false" aria-label="侧边聊天" className="fixed inset-y-0 right-0 z-[180] flex w-[440px] max-w-full flex-col border-l border-[var(--app-border)] bg-[var(--app-bg)] pb-[env(safe-area-inset-bottom)] text-[var(--app-text)] shadow-xl overscroll-contain max-md:w-full">
    <header className="flex items-center justify-between border-b border-[var(--app-border)] px-4 py-3">
      <span className="font-semibold">侧边聊天</span>
      <button type="button" onClick={onClose} aria-label="关闭侧边聊天" className="rounded-lg p-2 transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"><X size={18} aria-hidden="true"/></button>
    </header>
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4">
      {messages.map((message, index) => message.role === "user"
        ? <div key={index} className="ml-8 whitespace-pre-wrap break-words rounded-2xl bg-[var(--app-surface-muted)] px-3 py-2">{message.content}</div>
        : <AgentAnswerRenderer key={index} message={message} streaming={false} sessionId={reference.sessionId}/>)}
      {pending.filter(item => !knownRuns.has(item.run_id)).map(item => <div key={item.queue_id} className="ml-8 whitespace-pre-wrap break-words rounded-2xl bg-[var(--app-surface-muted)] px-3 py-2">{item.message}</div>)}
      {pending.length > 0 && <p role="status" aria-live="polite" className="text-sm text-[var(--app-text-muted)]">{active ? "正在处理…" : "等待执行…"}</p>}
      {question?.follow_up_questions?.length ? <AgentFollowUpForm key={question.input_action_id || question.run_id} questions={question.follow_up_questions} disabled={interacting} onSubmit={answer}/> : null}
      {response?.pending_confirmations?.length ? <fieldset disabled={interacting}><AgentConfirmDialog confirmations={response.pending_confirmations} onConfirm={confirm}/></fieldset> : null}
      {error && <p role="alert" aria-live="polite" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div ref={bottom}/>
    </div>
    <form onSubmit={event => { event.preventDefault(); void send(); }} className="m-3 rounded-2xl border border-[var(--app-border)] p-2 focus-within:border-[var(--app-accent)]">
      <textarea rows={2} name="side_chat_message" value={query} onChange={event => setQuery(event.target.value)} aria-label="侧边聊天输入框" placeholder="继续讨论…"
        onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }}
        className="max-h-36 w-full resize-none bg-transparent p-2 outline-none placeholder:text-[var(--app-text-muted)]"/>
      <div className="flex justify-end gap-2">
        {active && <button type="button" onClick={() => void stop()} disabled={stopping} aria-label="停止侧边聊天运行" className="rounded-full border border-[var(--app-border)] p-2 transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-40"><Square size={16} aria-hidden="true"/></button>}
        <button type="submit" disabled={!query.trim() || queue.sending || interacting} aria-label="发送侧边聊天消息" className="rounded-full bg-[var(--app-accent)] p-2 text-[var(--app-bg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2 disabled:opacity-40"><ArrowUp size={18} aria-hidden="true"/></button>
      </div>
    </form>
  </aside>;
}
