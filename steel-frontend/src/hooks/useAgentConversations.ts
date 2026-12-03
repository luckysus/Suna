import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { AgentChatMode, AgentConversation, AgentConversationSummary, AgentMessage, AgentResponse } from "../agent/types";
import { agentMessageWaitsForUser, agentResponseWaitsForUser, conversationChatMode } from "../utils/agentConversationTurns";
import { pendingAgentRun } from "../utils/agentTeamMessages";
import { initialAgentProgress, type AgentProgressState } from "../agent/AgentProgressBar";
import { API_BASE } from "../services/api";
import { cancelAgentRun } from "../services/agentTeam";
import {
  buildAgentConversationTitle,
  fetchAgentConversationRestore,
  forkAgentConversationRemote,
  normalizeAgentConversationSummary,
  saveAgentConversationRemote,
  type AgentConversationRestore,
} from "../services/agentConversations";
import {
  clearAgentSessionRuntimeSnapshots,
  deleteAgentSessionRuntimeSnapshot,
  getAgentSessionRuntimeSnapshot,
  readActiveAgentSession, writeActiveAgentSession, clearActiveAgentSession,
  type AgentSessionRuntimeStore,
} from "../utils/agentRuntimeState";
import { attachmentReferences, type AttachmentSnapshot } from "../services/agentAttachments";
import { isNarrowAgentViewport } from "../utils/agentViewport";
import { clearAttachSession, readAttachSession } from "../utils/agentAttachSession";
import { recordAgentRenderDiagnostic } from "../utils/agentRenderDiagnostics";
import { useAgentConversationHistory } from "./useAgentConversationHistory";

type UseAgentConversationsArgs = {
  authChecked: boolean;
  isAuthenticated: boolean;
  authUserKey: string;
  agentLoading: boolean;
  setAgentLoading: Dispatch<SetStateAction<boolean>>;
  setAgentStreaming: Dispatch<SetStateAction<boolean>>;
  activeSessionIdRef: MutableRefObject<string>;
  agentSessionRuntimeRef: MutableRefObject<AgentSessionRuntimeStore>;
  abortControllerRef: MutableRefObject<AbortController | null>;
  setAgentProgress: Dispatch<SetStateAction<AgentProgressState>>;
  setAgentError: Dispatch<SetStateAction<string>>;
  setQuery: Dispatch<SetStateAction<string>>;
  setAgentScrollToBottomKey: Dispatch<SetStateAction<number>>;
};

type ConversationRestoreRequest = {
  sessionId: string;
  controller: AbortController;
  result: Promise<AgentConversationRestore>;
};

const PREFETCH_PAYLOAD_BUDGET = 12_000_000;

function beginConversationRestore(sessionId: string, background: boolean): ConversationRestoreRequest {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(45000)]);
  return { sessionId, controller, result: fetchAgentConversationRestore(sessionId, signal, background) };
}

function cacheRestoredConversation(cache: Map<string, AgentConversationRestore>, sessionId: string, restored: AgentConversationRestore) {
  if (!restored.conversation) return;
  const used = [...cache.values()].reduce((total, item) => total + item.payloadChars, 0);
  if (used + restored.payloadChars <= PREFETCH_PAYLOAD_BUDGET) cache.set(sessionId, restored);
}

export function useAgentConversations({
  authChecked,
  isAuthenticated,
  authUserKey,
  agentLoading,
  setAgentLoading,
  setAgentStreaming,
  activeSessionIdRef,
  agentSessionRuntimeRef,
  abortControllerRef,
  setAgentProgress,
  setAgentError,
  setQuery,
  setAgentScrollToBottomKey,
}: UseAgentConversationsArgs) {
  const [agentSessionId, setAgentSessionId] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [agentChatMode, setAgentChatMode] = useState<AgentChatMode>("agent");
  const chatModes = useRef<Record<string, AgentChatMode>>({});
  const memberSelectionRef = useRef<Record<string, string>>({});
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [agentResponse, setAgentResponse] = useState<AgentResponse | null>(null);
  const [agentSessionLoading, setAgentSessionLoading] = useState(false);
  const [restoredAttachments, setRestoredAttachments] = useState<AttachmentSnapshot | null>(null);
  const [agentModelMenuOpen, setAgentModelMenuOpen] = useState(false);
  const [copiedAgentMessageIndex, setCopiedAgentMessageIndex] = useState<number | null>(null);
  const [editingAgentMessageIndex, setEditingAgentMessageIndex] = useState<number | null>(null);
  const [editingAgentMessageText, setEditingAgentMessageText] = useState("");
  const [agentSidebarCollapsed, setAgentSidebarCollapsed] = useState(
    () => {
      if (typeof window === "undefined") return true;
      return isNarrowAgentViewport();
    },
  );
  const conversationOwnerKey = isAuthenticated ? authUserKey.trim() : "";
  const conversationOwnerKeyRef = useRef<string | null>(null);
  const {
    agentConversations, setAgentConversations, agentHistoryLoading, conversationsRef,
    agentHistorySearchOpen, setAgentHistorySearchOpen, agentHistorySearch, setAgentHistorySearch, historySearchResult,
    agentRecentChatsOpen, setAgentRecentChatsOpen, filteredAgentConversations, recentAgentConversations,
    agentConversationSyncError, setAgentConversationSyncError, agentConversationMenuId, setAgentConversationMenuId,
    renamingConversationId, setRenamingConversationId, renamingConversationTitle, setRenamingConversationTitle,
    toggleAgentConversationPin, beginRenameAgentConversation, commitRenameAgentConversation, shareAgentConversation,
    updateAgentConversations, resetAgentConversationHistory,
  } = useAgentConversationHistory({ authChecked, isAuthenticated, conversationOwnerKey, conversationOwnerKeyRef, memberSelectionRef });
  const foregroundRestore = useRef<ConversationRestoreRequest | null>(null);
  const backgroundRestore = useRef<ConversationRestoreRequest | null>(null);
  const restoredConversations = useRef(new Map<string, AgentConversationRestore>());
  const backgroundAttempted = useRef(new Set<string>());
  const backgroundPayloadChars = useRef(0);
  const sessionSelection = useRef(0);
  const forkingRef = useRef(false);

  useLayoutEffect(() => {
    if (!authChecked) return;
    const previous = conversationOwnerKeyRef.current;
    if (previous === conversationOwnerKey) return;
    conversationOwnerKeyRef.current = conversationOwnerKey;
    if (previous === null) return;
    foregroundRestore.current?.controller.abort();
    backgroundRestore.current?.controller.abort();
    foregroundRestore.current = backgroundRestore.current = null;
    restoredConversations.current.clear();
    backgroundAttempted.current.clear();
    backgroundPayloadChars.current = 0;
    clearAgentSessionRuntimeSnapshots(agentSessionRuntimeRef.current, { abort: true });
    abortControllerRef.current = null;
    activeSessionIdRef.current = "";
    setAgentSessionId("");
    setAgentSessionLoading(false);
    setRestoredAttachments(null);
    setSelectedMemberId("");
    memberSelectionRef.current = {};
    chatModes.current = {};
    setAgentChatMode("agent");
    setAgentMessages([]);
    setAgentResponse(null);
    setAgentLoading(false);
    setAgentStreaming(false);
    resetAgentConversationHistory();
    setCopiedAgentMessageIndex(null);
    setEditingAgentMessageIndex(null);
    setEditingAgentMessageText("");
    setAgentProgress(initialAgentProgress);
    setAgentError("");
    setQuery("");
    if (isNarrowAgentViewport()) {
      setAgentSidebarCollapsed(true);
    }
  }, [abortControllerRef, activeSessionIdRef, agentSessionRuntimeRef, authChecked, conversationOwnerKey, resetAgentConversationHistory, setAgentError, setAgentLoading, setAgentProgress, setAgentStreaming, setQuery]);

  // Keep the mutable ref aligned with React state (refs reset on HMR/remount).
  useEffect(() => {
    if (agentSessionId) activeSessionIdRef.current = agentSessionId;
  }, [agentSessionId, activeSessionIdRef]);

  useEffect(() => {
    if (!authChecked || !isAuthenticated) return;
    if (isNarrowAgentViewport()) {
      setAgentSidebarCollapsed(true);
    }
  }, [authChecked, isAuthenticated]);

  const persistAgentConversation = useCallback((
    sessionId: string,
    messages: AgentMessage[],
    response: AgentResponse | null,
  ): Promise<void> => {
    const ownerKeyAtSave = conversationOwnerKey;
    if (!ownerKeyAtSave || conversationOwnerKeyRef.current !== ownerKeyAtSave) return Promise.resolve();
    if (!sessionId || messages.length === 0) return Promise.resolve();
    if (activeSessionIdRef.current === sessionId) writeActiveAgentSession(ownerKeyAtSave, sessionId);
    memberSelectionRef.current[sessionId] ??= memberSelectionRef.current.__new__ || "";
    const savedConversation: AgentConversation = {
      sessionId, title: buildAgentConversationTitle(messages), updatedAt: new Date().toISOString(),
      messages, response, pinned: conversationsRef.current.find(item => item.sessionId === sessionId)?.pinned,
      selectedMemberId: memberSelectionRef.current[sessionId],
      chatMode: conversationChatMode(messages, response),
    };
    restoredConversations.current.delete(sessionId);
    setAgentConversations(prev => {
      if (conversationOwnerKeyRef.current !== ownerKeyAtSave) return prev;
      const { sessionId: id, title, updatedAt, pinned, selectedMemberId } = savedConversation;
      return [{ sessionId: id, title, updatedAt, pinned, selectedMemberId }, ...prev.filter(item => item.sessionId !== id)].slice(0, 80);
    });
    // React may defer updater execution; persistence must not depend on its side effects.
    setAgentConversationSyncError("");
    return saveAgentConversationRemote(savedConversation)
      .then(() => {
        if (conversationOwnerKeyRef.current === ownerKeyAtSave) setAgentConversationSyncError("");
      })
      .catch((err) => {
        if (conversationOwnerKeyRef.current !== ownerKeyAtSave) return;
        const reason = err instanceof Error ? err.message : "请求失败";
        setAgentConversationSyncError(`会话同步失败：${reason}。当前页面内容仍保留。`);
        console.warn("保存智能体会话到后端失败", err);
      });
  }, [conversationOwnerKey, activeSessionIdRef]);

  const startNewAgentConversation = useCallback(() => {
    sessionSelection.current += 1;
    foregroundRestore.current?.controller.abort();
    foregroundRestore.current = null;
    setAgentSessionLoading(false);
    setRestoredAttachments(null);
    const runId = agentResponse?.run_id;
    if (runId && agentLoading) {
      void cancelAgentRun(runId).catch(() => undefined);
    }
    clearActiveAgentSession(conversationOwnerKey);
    clearAttachSession();
    memberSelectionRef.current.__new__ = "";
    setSelectedMemberId("");
    setAgentChatMode("agent");
    activeSessionIdRef.current = "";
    abortControllerRef.current = null;
    setAgentSessionId("");
    setAgentMessages([]);
    setAgentResponse(null);
    setAgentLoading(false);
    setAgentStreaming(false);
    setAgentProgress(initialAgentProgress);
    setAgentError("");
    setQuery("");
    setCopiedAgentMessageIndex(null);
    setEditingAgentMessageIndex(null);
    setEditingAgentMessageText("");
    setAgentRecentChatsOpen(false);
    setAgentHistorySearchOpen(false);
  }, [abortControllerRef, activeSessionIdRef, agentResponse, agentLoading, conversationOwnerKey, setAgentError, setAgentLoading, setAgentProgress, setAgentStreaming, setQuery]);

  const showAgentConversation = useCallback((conversation: AgentConversation) => {
    recordAgentRenderDiagnostic("history_selected", { sessionId: conversation.sessionId,
      messageCount: conversation.messages.length, pendingRunId: pendingAgentRun(conversation.messages) });
    const switchingSession = activeSessionIdRef.current !== conversation.sessionId;
    const runtimeSession = getAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, conversation.sessionId);
    activeSessionIdRef.current = conversation.sessionId;
    writeActiveAgentSession(conversationOwnerKey, conversation.sessionId);
    abortControllerRef.current = runtimeSession?.controller ?? null;
    setAgentSessionId(conversation.sessionId);
    memberSelectionRef.current[conversation.sessionId] ??= conversation.selectedMemberId || "";
    setSelectedMemberId(memberSelectionRef.current[conversation.sessionId]);
    const restoredMessages = (runtimeSession?.messages ?? conversation.messages).map((message, index, messages) => {
      // Only a reply that is still streaming should resume its display animation on selection.
      const liveReply = runtimeSession?.streaming && index === messages.length - 1 && !message.response;
      return message.answerReveal && !liveReply ? { ...message, answerReveal: undefined } : message;
    });
    const restoredResponse = runtimeSession?.response ?? conversation.response;
    const savedMode = conversationChatMode(restoredMessages, restoredResponse);
    const lockedMode = pendingAgentRun(restoredMessages) || agentMessageWaitsForUser([...restoredMessages].reverse().find(item => item.role === "assistant"));
    setAgentChatMode(lockedMode ? savedMode : chatModes.current[conversation.sessionId] || savedMode);
    setAgentMessages(restoredMessages);
    setAgentResponse(restoredResponse);
    if (switchingSession) {
      setAgentLoading(runtimeSession?.loading ?? false);
      setAgentStreaming(runtimeSession?.streaming ?? false);
    }
    setAgentProgress(runtimeSession?.progress ?? initialAgentProgress);
    setAgentError(runtimeSession?.error ?? "");
    setAgentConversationMenuId(null);
    setCopiedAgentMessageIndex(null);
    setEditingAgentMessageIndex(null);
    setEditingAgentMessageText("");
    setAgentRecentChatsOpen(false);
    setAgentHistorySearchOpen(false);
    setAgentScrollToBottomKey(value => value + 1);
  }, [abortControllerRef, activeSessionIdRef, agentSessionRuntimeRef, conversationOwnerKey, setAgentError, setAgentLoading, setAgentProgress, setAgentScrollToBottomKey, setAgentStreaming]);

  const openAgentConversation = useCallback(async (sessionId: string, source: "select" | "saved" | "draft" = "select") => {
    const owner = conversationOwnerKey;
    if (!owner || conversationOwnerKeyRef.current !== owner) return;
    if (activeSessionIdRef.current === sessionId && !foregroundRestore.current) return;
    if (foregroundRestore.current?.sessionId === sessionId) return;

    sessionSelection.current += 1;
    foregroundRestore.current?.controller.abort();
    const warm = backgroundRestore.current;
    backgroundRestore.current = null;
    if (warm?.sessionId !== sessionId) warm?.controller.abort();
    const cached = restoredConversations.current.get(sessionId);
    const request = cached ? null : (warm?.sessionId === sessionId ? warm : beginConversationRestore(sessionId, false));
    foregroundRestore.current = request;
    setAgentSessionLoading(Boolean(request));
    setAgentError("");
    try {
      const restored = cached ?? await request!.result;
      if (request?.controller.signal.aborted || conversationOwnerKeyRef.current !== owner) return;
      backgroundAttempted.current.add(sessionId);
      if (!cached) cacheRestoredConversation(restoredConversations.current, sessionId, restored);
      const conversation = restored.conversation;
      const draft = source === "draft" || !conversation && source === "saved" && readAttachSession(owner) === sessionId;
      if (draft) {
        const sent = new Set(conversation?.messages.flatMap(message => attachmentReferences(message.context).map(item => item.id)));
        if (!restored.attachments.some(item => !sent.has(item.id))) {
          clearAttachSession();
          if (!conversation) clearActiveAgentSession(owner);
          return;
        }
      } else if (!conversation) {
        if (source === "saved") clearActiveAgentSession(owner);
        else setAgentError("会话不存在或已删除");
        return;
      }
      setRestoredAttachments({ sessionId, attachments: restored.attachments });
      showAgentConversation(conversation ?? {
        sessionId, title: "新对话", updatedAt: new Date().toISOString(), messages: [], response: null,
      });
      if (!conversation) clearActiveAgentSession(owner);
    } catch (error) {
      if (!request?.controller.signal.aborted && conversationOwnerKeyRef.current === owner) {
        setAgentError(error instanceof Error && error.name === "TimeoutError" ? "恢复会话超时，请重试" :
          error instanceof Error ? error.message : "恢复会话失败，请重试");
      }
    } finally {
      if (foregroundRestore.current === request) {
        request?.controller.abort();
        foregroundRestore.current = null;
        setAgentSessionLoading(false);
      }
    }
  }, [activeSessionIdRef, conversationOwnerKey, setAgentError, showAgentConversation]);

  const selectAgentConversation = useCallback((conversation: AgentConversationSummary) => {
    void openAgentConversation(conversation.sessionId);
  }, [openAgentConversation]);

  useEffect(() => {
    if (!authChecked || !conversationOwnerKey || activeSessionIdRef.current) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || activeSessionIdRef.current || foregroundRestore.current) return;
      const saved = readActiveAgentSession(conversationOwnerKey);
      const draft = readAttachSession(conversationOwnerKey);
      if (saved || draft) void openAgentConversation(saved || draft, saved ? "saved" : "draft");
    });
    return () => {
      cancelled = true;
      foregroundRestore.current?.controller.abort();
      foregroundRestore.current = null;
    };
  }, [authChecked, conversationOwnerKey, activeSessionIdRef, openAgentConversation]);

  useEffect(() => {
    if (!conversationOwnerKey || agentHistoryLoading || agentSessionLoading || agentLoading) return;
    const queue = [...agentConversations].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let request: ConversationRestoreRequest | undefined;
    const schedule = () => { timer = setTimeout(prefetchNext, 400); };
    async function prefetchNext() {
      if (stopped || foregroundRestore.current) return;
      if (document.hidden) {
        schedule();
        return;
      }
      const used = [...restoredConversations.current.values()].reduce((total, item) => total + item.payloadChars, 0);
      if (used >= PREFETCH_PAYLOAD_BUDGET || backgroundPayloadChars.current >= PREFETCH_PAYLOAD_BUDGET) return;
      const next = queue.find(item => item.sessionId !== activeSessionIdRef.current
        && !backgroundAttempted.current.has(item.sessionId));
      if (!next) return;
      const pending = beginConversationRestore(next.sessionId, true);
      request = backgroundRestore.current = pending;
      const current = () => !stopped && backgroundRestore.current === pending
        && conversationOwnerKeyRef.current === conversationOwnerKey;
      try {
        const restored = await pending.result;
        if (!current()) return;
        backgroundPayloadChars.current += restored.payloadChars;
        cacheRestoredConversation(restoredConversations.current, next.sessionId, restored);
      } catch {
        // A failed prefetch leaves the foreground retry available.
      } finally {
        if (current()) {
          pending.controller.abort();
          backgroundAttempted.current.add(next.sessionId);
          backgroundRestore.current = null;
          if (!foregroundRestore.current) schedule();
        }
      }
    }
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
      if (request && backgroundRestore.current === request) {
        request.controller.abort();
        backgroundRestore.current = null;
      }
    };
  }, [activeSessionIdRef, agentConversations, agentHistoryLoading, agentLoading, agentSessionId, agentSessionLoading, conversationOwnerKey]);

  useEffect(() => {
    const onCanvasReturn = (event: Event) => {
      const sessionId = (event as CustomEvent<{ sessionId?: string }>).detail?.sessionId;
      if (sessionId) void openAgentConversation(sessionId);
    };
    window.addEventListener("agent-canvas-return", onCanvasReturn);
    return () => window.removeEventListener("agent-canvas-return", onCanvasReturn);
  }, [openAgentConversation]);

  const forkAgentConversation = useCallback(async (index: number) => {
    const source = agentSessionId;
    const selection = sessionSelection.current;
    const owner = conversationOwnerKey;
    const message = agentMessages[index];
    if (forkingRef.current) return;
    if (!owner) {
      setAgentError("请先登录后再创建会话分支。");
      return;
    }
    if (!source) {
      setAgentError("当前会话尚未同步到服务器，无法创建分支。请刷新页面或重新打开该对话后再试。");
      return;
    }
    if (!message) {
      setAgentError("找不到要分支的消息。");
      return;
    }
    if (message.teamInstruction && !["received", "read"].includes(message.teamInstruction.status)) {
      setAgentError("这条补充指令尚未确认发送，无法创建分支。");
      return;
    }
    if (agentLoading) {
      setAgentError("请等待当前回答结束后再创建分支。");
      return;
    }
    forkingRef.current = true;
    setAgentError("");
    try {
      const savedIndex = agentMessages.slice(0, index).filter(item => !item.teamInstruction
        || ["received", "read"].includes(item.teamInstruction.status)).length;
      const conversation = await forkAgentConversationRemote(source, savedIndex, message);
      if (conversationOwnerKeyRef.current !== owner) return;
      const summary = normalizeAgentConversationSummary(conversation)!;
      updateAgentConversations(items => [summary, ...items.filter(item => item.sessionId !== summary.sessionId)]);
      if (activeSessionIdRef.current !== source || sessionSelection.current !== selection) return;
      await openAgentConversation(conversation.sessionId);
      if (activeSessionIdRef.current !== conversation.sessionId) return;
      setQuery(message.role === "user" ? message.content : "");
      setAgentRecentChatsOpen(true);
      setAgentSidebarCollapsed(false);
      setAgentScrollToBottomKey(value => value + 1);
    } catch (error) {
      if (conversationOwnerKeyRef.current === owner && activeSessionIdRef.current === source) {
        setAgentError(error instanceof Error ? error.message : "创建会话分支失败");
      }
    } finally {
      forkingRef.current = false;
    }
  }, [activeSessionIdRef, agentSessionId, agentMessages, agentLoading, conversationOwnerKey,
      updateAgentConversations, openAgentConversation, setAgentError, setQuery, setAgentScrollToBottomKey]);

  const deleteAgentConversation = useCallback((conversation: AgentConversationSummary) => {
    restoredConversations.current.delete(conversation.sessionId);
    if (backgroundRestore.current?.sessionId === conversation.sessionId) {
      backgroundRestore.current.controller.abort();
      backgroundRestore.current = null;
    }
    if (foregroundRestore.current?.sessionId === conversation.sessionId) {
      foregroundRestore.current.controller.abort();
      foregroundRestore.current = null;
      setAgentSessionLoading(false);
    }
    const runtimeSession = getAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, conversation.sessionId);
    runtimeSession?.controller?.abort();
    deleteAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, conversation.sessionId);
    updateAgentConversations(items => items.filter(item => item.sessionId !== conversation.sessionId));
    fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(conversation.sessionId)}`, {
      method: "DELETE",
      credentials: "include",
    }).catch((err) => {
      setAgentConversationSyncError("删除会话同步到服务器失败。");
      console.warn("同步删除会话失败", err);
    });
    if (conversation.sessionId === agentSessionId) {
      clearActiveAgentSession(conversationOwnerKey);
      clearAttachSession();
      activeSessionIdRef.current = "";
      abortControllerRef.current = null;
      setAgentSessionId("");
      setRestoredAttachments(null);
      setAgentMessages([]);
      setAgentResponse(null);
      setAgentLoading(false);
      setAgentStreaming(false);
      setAgentProgress(initialAgentProgress);
      setAgentError("");
    }
    setAgentConversationMenuId(null);
  }, [abortControllerRef, activeSessionIdRef, agentSessionId, agentSessionRuntimeRef, conversationOwnerKey, setAgentError, setAgentLoading, setAgentProgress, setAgentStreaming, updateAgentConversations]);

  const removeConversationBySessionId = useCallback((sessionId: string) => {
    restoredConversations.current.delete(sessionId);
    const runtimeSession = getAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId);
    runtimeSession?.controller?.abort();
    deleteAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId);
    updateAgentConversations(items => items.filter(item => item.sessionId !== sessionId));
  }, [agentSessionRuntimeRef, updateAgentConversations]);

  const cancelEditAgentMessage = useCallback(() => {
    setEditingAgentMessageIndex(null);
    setEditingAgentMessageText("");
  }, []);

  const beginEditAgentMessage = useCallback((content: string, index: number) => {
    if (agentLoading) return;
    setEditingAgentMessageIndex(index);
    setEditingAgentMessageText(content);
  }, [agentLoading]);

  const selectMember = useCallback((memberId: string) => {
    const owner = conversationOwnerKeyRef.current;
    const sessionId = activeSessionIdRef.current;
    memberSelectionRef.current[sessionId || "__new__"] = memberId;
    setSelectedMemberId(memberId);
    const conversation = conversationsRef.current.find(item => item.sessionId === sessionId);
    if (conversation) {
      const next = { ...conversation, selectedMemberId: memberId };
      setAgentConversations(items => items.map(item => item.sessionId === sessionId ? next : item));
      void fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(sessionId)}`, {
        method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selected_member_id: memberId }),
      }).then(response => { if (!response.ok) throw new Error(); })
        .catch(() => {
          if (conversationOwnerKeyRef.current === owner) setAgentConversationSyncError("智能体选择同步失败，请重试");
        });
    }
  }, [activeSessionIdRef]);

  const selectAgentChatMode = useCallback((mode: AgentChatMode) => {
    if (agentLoading || pendingAgentRun(agentMessages) || agentResponseWaitsForUser(agentResponse)) return;
    chatModes.current[activeSessionIdRef.current || "__new__"] = mode;
    setAgentChatMode(mode);
  }, [activeSessionIdRef, agentLoading, agentMessages, agentResponse]);

  return {
    agentChatMode,
    selectAgentChatMode,
    selectedMemberId,
    selectMember,
    forkAgentConversation,
    agentSessionId,
    setAgentSessionId,
    agentMessages,
    setAgentMessages,
    agentResponse,
    setAgentResponse,
    agentConversations,
    agentHistoryLoading,
    agentSessionLoading,
    restoredAttachments,
    historySearchResult,
    setAgentConversations,
    agentHistorySearchOpen,
    setAgentHistorySearchOpen,
    agentHistorySearch,
    setAgentHistorySearch,
    agentRecentChatsOpen,
    setAgentRecentChatsOpen,
    agentModelMenuOpen,
    setAgentModelMenuOpen,
    agentConversationSyncError,
    setAgentConversationSyncError,
    agentConversationMenuId,
    setAgentConversationMenuId,
    renamingConversationId,
    setRenamingConversationId,
    renamingConversationTitle,
    setRenamingConversationTitle,
    copiedAgentMessageIndex,
    setCopiedAgentMessageIndex,
    editingAgentMessageIndex,
    editingAgentMessageText,
    setEditingAgentMessageText,
    agentSidebarCollapsed,
    setAgentSidebarCollapsed,
    filteredAgentConversations,
    recentAgentConversations,
    persistAgentConversation,
    startNewAgentConversation,
    selectAgentConversation,
    toggleAgentConversationPin,
    deleteAgentConversation,
    removeConversationBySessionId,
    beginRenameAgentConversation,
    commitRenameAgentConversation,
    shareAgentConversation,
    beginEditAgentMessage,
    cancelEditAgentMessage,
  };
}
