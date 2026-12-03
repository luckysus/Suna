import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentMessage, AgentMessageContext } from "../agent/types";
import { buildAttachmentMessageContext, type TemporaryAttachment } from "../services/agentAttachments";
import { normalizeAgentConversation, normalizeAgentConversationSummary } from "../services/agentConversations";
import { consumeSsePayloads } from "../utils/agentSse";
import { desktopFetch, desktopJson, DesktopRequestError, type ChatModel, type ModelInput } from "./api";

const modelPath = "/api/agent/settings/chat-model";
const historyPath = "/api/agent/conversation-summaries";

type Turn = {
  id: string;
  sessionId: string;
  cursor: number;
  accepted: boolean;
  stopping: boolean;
  finished: boolean;
  controller: AbortController;
  context?: AgentMessageContext;
};

type ChatInput = {
  query: string;
  session_id: string | null;
  attachments: { id: string }[];
  use_knowledge: boolean;
  selected_member_id: string;
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "桌面服务发生错误。";
}

export async function readDesktopHistory(signal?: AbortSignal, keyword = "") {
  const path = keyword ? `${historyPath}?${new URLSearchParams({ q: keyword })}` : historyPath;
  const rows = await desktopJson<unknown[]>(path, { signal });
  return rows.map(normalizeAgentConversationSummary).filter(row => row !== null);
}

export function useDesktopChat() {
  const [model, setModel] = useState<ChatModel | null>(null);
  const [modelLoading, setModelLoading] = useState(true);
  const [conversations, setConversations] = useState<Awaited<ReturnType<typeof readDesktopHistory>>>([]);
  const [sessionId, setSessionId] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [scrollKey, setScrollKey] = useState(0);
  const active = useRef<Turn | null>(null);
  const activeSession = useRef("");
  const historyRequest = useRef<AbortController | null>(null);
  const selectSession = useCallback((id: string) => {
    activeSession.current = id;
    setSessionId(id);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    void desktopJson<ChatModel | null>(modelPath, { signal })
      .then(setModel)
      .catch(error => { if (!signal.aborted) setError(messageOf(error)); })
      .finally(() => { if (!signal.aborted) setModelLoading(false); });
    void readDesktopHistory(signal).then(setConversations)
      .catch(error => { if (!signal.aborted) setHistoryError(messageOf(error)); });
    return () => {
      controller.abort();
      historyRequest.current?.abort();
      active.current?.controller.abort();
    };
  }, []);

  async function saveModel(input: ModelInput) {
    setModel(await desktopJson<ChatModel>(modelPath, { method: "PUT", body: JSON.stringify(input) }));
    setError("");
  }

  async function requestStop(turn: Turn) {
    try {
      await desktopJson("/api/agent/runs/" + turn.id + "/cancel", { method: "POST" });
    } catch (error) {
      if (active.current === turn && !turn.finished) {
        turn.stopping = false;
        setStopping(false);
        setError(messageOf(error));
      }
    }
  }

  function stop() {
    const turn = active.current;
    if (!turn || turn.stopping || turn.finished) return;
    turn.stopping = true;
    setStopping(true);
    if (turn.accepted) void requestStop(turn);
  }

  function applyToReply(turn: Turn, update: (reply: AgentMessage) => AgentMessage) {
    setMessages(current => {
      const reply = current[current.length - 1];
      if (reply?.runId !== turn.id) return current;
      return [...current.slice(0, -1), update(reply)];
    });
  }

  async function readStream(turn: Turn, initialBody?: ChatInput) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const signal = turn.controller.signal;
        const response = initialBody
          ? await desktopFetch("/api/agent/stream", {
              method: "POST", signal,
              body: JSON.stringify({ ...initialBody, client_request_id: turn.id, after_seq: turn.cursor }),
            })
          : await desktopFetch("/api/agent/runs/" + turn.id + "/stream?after_seq=" + turn.cursor, { signal });
        if (!response.body) throw new Error("桌面服务没有返回事件流。");
        const reader = response.body.getReader();
        try {
          await consumeSsePayloads(reader, (event) => {
            if (active.current !== turn || turn.finished) return;
            if (typeof event.seq === "number") {
              if (event.seq <= turn.cursor) return;
              turn.cursor = event.seq;
            }
            if (event.type === "started") {
              const wasAccepted = turn.accepted;
              turn.accepted = true;
              turn.sessionId = String(event.session_id);
              selectSession(turn.sessionId);
              if (!wasAccepted && turn.context) {
                setMessages(current => {
                  const [question, reply] = current.slice(-2);
                  if (question?.role !== "user" || reply?.runId !== turn.id) return current;
                  return [...current.slice(0, -2), { ...question, context: turn.context }, reply];
                });
              }
              if (!wasAccepted && turn.stopping) void requestStop(turn);
            }
            if (event.type === "answer_delta" && typeof event.delta === "string") {
              applyToReply(turn, reply => ({ ...reply, content: reply.content + event.delta }));
            }
            if (event.type === "final") {
              turn.finished = true;
              const result = event.response;
              applyToReply(turn, reply => ({
                ...reply,
                content: typeof result?.answer === "string" ? result.answer : reply.content,
                response: result,
                executionStatus: result?.status ?? "failed",
                runEndedAt: Date.now(),
                answerTextComplete: true,
              }));
              if (typeof result?.detail === "string") setError(result.detail);
            }
          });
        } finally {
          reader.releaseLock();
        }
        if (turn.finished) return;
        throw new Error("回答连接中断，请从历史会话恢复。");
      } catch (error) {
        if (turn.controller.signal.aborted || attempt === 1 || (error instanceof DesktopRequestError && error.status < 500)) throw error;
      }
    }
  }

  async function run(turn: Turn, initialBody?: ChatInput) {
    try {
      await readStream(turn, initialBody);
      if (turn.sessionId) {
        const history = normalizeAgentConversation(await desktopJson("/api/agent/conversations/" + turn.sessionId, {
          signal: turn.controller.signal,
        }));
        if (history && active.current === turn) setMessages(history.messages);
      }
    } catch (error) {
      if (!turn.controller.signal.aborted) {
        if (!turn.accepted && initialBody) {
          setMessages(current => current.slice(0, -2));
          setQuery(current => current || initialBody.query);
        }
        setError(messageOf(error));
      }
    } finally {
      if (active.current === turn) {
        active.current = null;
        setRunning(false);
        setStopping(false);
        if (!turn.controller.signal.aborted) {
          void readDesktopHistory().then(setConversations).catch(error => setHistoryError(messageOf(error)));
        }
      }
    }
  }

  function begin(id: string, idOfSession: string, accepted: boolean, previous: AgentMessage[], context?: AgentMessageContext) {
    const turn: Turn = {
      id, sessionId: idOfSession, cursor: 0, accepted, stopping: false, finished: false,
      controller: new AbortController(), context,
    };
    active.current = turn;
    setRunning(true);
    setError("");
    setMessages([...previous, { role: "assistant", content: "", runId: id, runStartedAt: Date.now() }]);
    setScrollKey(key => key + 1);
    return turn;
  }

  function submit(value = query, files: TemporaryAttachment[] = [], useKnowledge = false) {
    const text = value.trim() || (files.length ? "请概述这次上传的附件。" : "");
    if (!text || active.current || historyLoading) return;
    if (!model) {
      setError("请先配置对话模型。");
      return;
    }
    const targetSession = (files.length || messages.length) ? sessionId || null : null;
    const turn = begin(crypto.randomUUID(), targetSession || "", false,
      [...messages, { role: "user", content: text }], buildAttachmentMessageContext(files, false));
    setQuery("");
    void run(turn, { query: text, session_id: targetSession,
      attachments: files.map(file => ({ id: file.id })), use_knowledge: useKnowledge,
      selected_member_id: selectedMemberId });
  }

  async function openConversation(id: string) {
    if (active.current) return;
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    setHistoryLoading(true);
    setError("");
    try {
      const raw = await desktopJson<{ active_run_id?: string }>("/api/agent/conversations/" + id, {
        signal: controller.signal,
      });
      if (historyRequest.current !== controller) return;
      const history = normalizeAgentConversation(raw);
      if (!history) throw new Error("会话记录格式无效。");
      selectSession(id);
      setSelectedMemberId(history.selectedMemberId ?? "");
      setMessages(history.messages);
      setQuery("");
      setScrollKey(key => key + 1);
      if (raw.active_run_id) void run(begin(raw.active_run_id, id, true, history.messages));
    } catch (error) {
      if (!controller.signal.aborted) setError(messageOf(error));
    } finally {
      if (historyRequest.current === controller) {
        historyRequest.current = null;
        setHistoryLoading(false);
      }
    }
  }

  function newConversation(memberId = "") {
    if (active.current) return;
    historyRequest.current?.abort();
    historyRequest.current = null;
    setHistoryLoading(false);
    selectSession("");
    setSelectedMemberId(memberId);
    setMessages([]);
    setQuery("");
    setError("");
    setScrollKey(key => key + 1);
  }

  async function updateConversation(id: string, change: { title?: string; pinned?: boolean }) {
    const raw = await desktopJson<unknown>(`/api/agent/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH", body: JSON.stringify(change),
    });
    const updated = normalizeAgentConversationSummary(raw);
    if (!updated) throw new Error("会话详情响应无效。");
    setConversations(current => current.map(item => item.sessionId === id ? updated : item));
  }

  async function deleteConversation(id: string) {
    await desktopJson(`/api/agent/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    setConversations(current => current.filter(item => item.sessionId !== id));
    if (activeSession.current === id) newConversation();
  }

  return {
    model, modelLoading, saveModel, conversations, sessionId, selectSession, activeSession, messages, query, setQuery, error,
    historyError, historyLoading, running, stopping, submit, stop, openConversation, newConversation, scrollKey,
    selectedMemberId, setSelectedMemberId, updateConversation, deleteConversation,
  };
}
