import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "../services/api";
import { normalizeAgentConversation } from "../services/agentConversations";
import type { AgentConversation } from "../agent/types";

export type QueuedAgentTurn = {
  queue_id: string;
  request_id: string;
  position: number;
  session_id: string;
  message: string;
  status: "sending" | "queued" | "running" | "completed" | "cancelled" | "failed" | "steered" | "side_chat";
  run_id: string;
  error: string;
  revision: string;
  can_steer?: boolean;
  resolution?: { session_id?: string; context_message_count?: number };
};

async function readResponse(response: Response) {
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = body?.detail;
    const descriptions: Record<string, string> = {
      queue_item_already_started: "这条消息已开始执行或已处理，已同步最新状态。",
      queue_item_changed: "这条消息已被其他窗口修改，请重新检查后操作。",
      run_not_active: "本轮已经结束，这条消息将继续按队列执行。",
    };
    throw new Error(typeof detail === "string" ? descriptions[detail] || detail : "队列同步失败，请重试");
  }
  return response.json();
}

export function useAgentTurnQueue(sessionId: string, busy: boolean, currentRunId: string,
  onConversation: (conversation: AgentConversation) => void, onError: (message: string) => void) {
  const [state, setState] = useState<{ sessionId: string; items: QueuedAgentTurn[] }>({ sessionId: "", items: [] });
  const [sending, setSending] = useState(false);
  const [revision, setRevision] = useState(0);
  const [actingId, setActingId] = useState("");
  const acting = useRef(false);
  const mutationVersion = useRef(0);
  const latest = useRef({ sessionId, busy, currentRunId, onConversation, onError });
  latest.current = { sessionId, busy, currentRunId, onConversation, onError };
  const pendingSend = useRef<{ body: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const acknowledged = useRef(new Set<string>());
  const synced = useRef("");
  useEffect(() => {
    if (!sessionId) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let polling = false;
    const poll = async () => {
      if (polling || controller.signal.aborted) return;
      polling = true;
      const version = mutationVersion.current;
      try {
        const response = await fetch(
          `${API_BASE}/api/agent/sessions/${encodeURIComponent(sessionId)}/queue`,
          { credentials: "include", signal: controller.signal });
        if (response.status === 403 || response.status === 404) {
          if (busy) timer = window.setTimeout(poll, 2000);
          return;
        }
        const items: QueuedAgentTurn[] = await readResponse(response);
        if (!Array.isArray(items)) throw new Error("队列数据格式异常，请重新连接");
        if (controller.signal.aborted || latest.current.sessionId !== sessionId || version !== mutationVersion.current) return;
        for (const item of items) acknowledged.current.add(`${sessionId}:${item.request_id}`);
        setState(previous => ({ sessionId, items: [...items,
          ...(previous.sessionId === sessionId ? previous.items.filter(item => item.status === "sending"
            && !items.some(received => received.request_id === item.request_id)) : [])] }));
        const newest = [...items].reverse().find(item => ["running", "completed", "failed"].includes(item.status));
        const signature = newest ? `${sessionId}:${newest.queue_id}:${newest.status}` : "";
        if (newest && !latest.current.busy && newest.run_id !== latest.current.currentRunId && synced.current !== signature) {
          const response = await fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(sessionId)}`,
            { credentials: "include", signal: controller.signal });
          const conversation = normalizeAgentConversation(await readResponse(response));
          const hasRun = conversation?.messages.some(message => (message.runId || message.response?.run_id) === newest.run_id);
          if (conversation && hasRun && !controller.signal.aborted && latest.current.sessionId === sessionId && !latest.current.busy) {
            latest.current.onConversation(conversation);
            synced.current = signature;
          }
        }
        if (busy || items.some(item => item.status === "queued" || item.status === "running")) {
          timer = window.setTimeout(poll, 2000);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          latest.current.onError(error instanceof Error ? error.message : "队列同步失败");
          timer = window.setTimeout(poll, 5000);
        }
      } finally { polling = false; }
    };
    const visible = () => { if (document.visibilityState === "visible") { window.clearTimeout(timer); void poll(); } };
    document.addEventListener("visibilitychange", visible);
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); document.removeEventListener("visibilitychange", visible); };
  }, [sessionId, busy, revision]);

  const enqueue = useCallback(async (request: Record<string, unknown>, newKey: () => string) => {
    if (inFlight.current) return false;
    inFlight.current = true; setSending(true);
    const body = JSON.stringify(request);
    const key = pendingSend.current?.body === body ? pendingSend.current.key : newKey();
    pendingSend.current = { body, key };
    const session = String(request.session_id || "");
    const optimistic: QueuedAgentTurn = { queue_id: key, request_id: key, position: Number.MAX_SAFE_INTEGER,
      session_id: session, message: String(request.message || ""), status: "sending", run_id: "", error: "", revision: "" };
    setState(previous => ({ sessionId: session,
      items: [...(previous.sessionId === session ? previous.items.filter(item => item.request_id !== key) : []), optimistic] }));
    try {
      await readResponse(await fetch(`${API_BASE}/api/agent/queue`, { method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...request, client_request_id: key }) }));
      pendingSend.current = null;
      setRevision(value => value + 1);
      return true;
    } catch (error) {
      if (acknowledged.current.has(`${session}:${key}`)) {
        pendingSend.current = null;
        return true;
      }
      if (latest.current.sessionId === session) latest.current.onError(error instanceof Error ? error.message : "排队失败");
      setState(previous => ({ ...previous, items: previous.items.filter(item => item.request_id !== key || item.status !== "sending") }));
      return false;
    } finally { inFlight.current = false; setSending(false); }
  }, []);

  const mutate = useCallback(async (item: QueuedAgentTurn, action: "cancel" | "edit" | "steer" | "side-chat", data: Record<string, unknown> = {}) => {
    if (acting.current || item.session_id !== sessionId) return null;
    acting.current = true; setActingId(item.queue_id);
    mutationVersion.current++;
    const endpoint = `${API_BASE}/api/agent/sessions/${encodeURIComponent(sessionId)}/queue/${encodeURIComponent(item.queue_id)}`;
    let result = null;
    try {
      result = await readResponse(await fetch(endpoint + (action === "edit" ? "" : `/${action}`), {
        method: action === "edit" ? "PATCH" : "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: action === "cancel" ? undefined : JSON.stringify({ revision: item.revision, ...data }),
      }));
    } catch (error) {
      // A lost response must not lose an already-committed promotion or side chat.
      try {
        const items: QueuedAgentTurn[] = await readResponse(await fetch(
          `${API_BASE}/api/agent/sessions/${encodeURIComponent(sessionId)}/queue`, { credentials: "include" }));
        const saved = items.find(row => row.queue_id === item.queue_id);
        if (action === "edit" && saved?.message === data.message) result = saved;
        else if (action === "cancel" && saved?.status === "cancelled") result = saved;
        else if ((action === "steer" && saved?.status === "steered") || (action === "side-chat" && saved?.status === "side_chat")) result = saved.resolution;
      } catch { /* Keep the original error and retry with the same queue identity. */ }
      if (!result && latest.current.sessionId === sessionId) latest.current.onError(error instanceof Error ? error.message : "队列操作失败，请重试");
    } finally {
      mutationVersion.current++;
      acting.current = false; setActingId(""); setRevision(value => value + 1);
    }
    if (result && latest.current.sessionId === sessionId) {
      setState(previous => previous.sessionId !== sessionId ? previous : { ...previous,
        items: previous.items.map(row => row.queue_id !== item.queue_id ? row : action === "edit" ? result : {
          ...row, status: action === "cancel" ? "cancelled" : action === "steer" ? "steered" : "side_chat", resolution: result,
        }) });
    }
    return result;
  }, [sessionId]);
  const cancel = useCallback((queueId: string) => {
    const item = state.sessionId === sessionId ? state.items.find(row => row.queue_id === queueId) : undefined;
    return item ? mutate(item, "cancel") : Promise.resolve(null);
  }, [sessionId, state, mutate]);
  return { items: state.sessionId === sessionId ? state.items : [], sending, actingId, enqueue, cancel, mutate };
}
