import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { AgentConversationSummary } from "../agent/types";
import { API_BASE } from "../services/api";
import { normalizeAgentConversationSummary } from "../services/agentConversations";
import { recordAgentRenderDiagnostic } from "../utils/agentRenderDiagnostics";
import { readActiveAgentSession } from "../utils/agentRuntimeState";

type UseAgentConversationHistoryArgs = {
  authChecked: boolean;
  isAuthenticated: boolean;
  conversationOwnerKey: string;
  conversationOwnerKeyRef: MutableRefObject<string | null>;
  memberSelectionRef: MutableRefObject<Record<string, string>>;
};

export function useAgentConversationHistory({
  authChecked,
  isAuthenticated,
  conversationOwnerKey,
  conversationOwnerKeyRef,
  memberSelectionRef,
}: UseAgentConversationHistoryArgs) {
  const [agentConversations, setAgentConversations] = useState<AgentConversationSummary[]>([]);
  const [agentHistoryLoading, setAgentHistoryLoading] = useState(true);
  const conversationsRef = useRef(agentConversations);
  conversationsRef.current = agentConversations;
  const [agentHistorySearchOpen, setAgentHistorySearchOpen] = useState(false);
  const [agentHistorySearch, setAgentHistorySearch] = useState("");
  const [historySearch, setHistorySearch] = useState<{ query: string; items: AgentConversationSummary[]; error?: string } | null>(null);
  const [agentRecentChatsOpen, setAgentRecentChatsOpen] = useState(false);
  const [agentConversationSyncError, setAgentConversationSyncError] = useState("");
  const [agentConversationMenuId, setAgentConversationMenuId] = useState<string | null>(null);
  const [renamingConversationId, setRenamingConversationId] = useState<string | null>(null);
  const [renamingConversationTitle, setRenamingConversationTitle] = useState("");

  const resetAgentConversationHistory = useCallback(() => {
    setAgentConversations([]);
    setAgentConversationSyncError("");
    setAgentConversationMenuId(null);
    setRenamingConversationId(null);
    setRenamingConversationTitle("");
    setAgentHistorySearch("");
    setHistorySearch(null);
    setAgentRecentChatsOpen(false);
    setAgentHistorySearchOpen(false);
  }, []);

  useEffect(() => {
    if (!authChecked || !isAuthenticated || !conversationOwnerKey) return;
    const ownerKeyAtLoad = conversationOwnerKey;
    const controller = new AbortController();
    async function loadRemoteAgentConversations() {
      setAgentHistoryLoading(true);
      const started = performance.now();
      recordAgentRenderDiagnostic("history_load_started", { sessionId: readActiveAgentSession(ownerKeyAtLoad) });
      try {
        const resp = await fetch(`${API_BASE}/api/agent/conversation-summaries?limit=80`, {
          credentials: "include", cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!resp.ok) throw new Error(await resp.text());
        const rows = await resp.json();
        recordAgentRenderDiagnostic("history_load_received", { durationMs: Math.round(performance.now()-started),
          requestId: resp.headers.get("X-Request-ID"), count: Array.isArray(rows) ? rows.length : 0 });
        if (!Array.isArray(rows)) throw new Error("会话列表响应无效");
        const remote = rows
          .map(normalizeAgentConversationSummary)
          .filter((item): item is AgentConversationSummary => Boolean(item));
        if (controller.signal.aborted || conversationOwnerKeyRef.current !== ownerKeyAtLoad) return;
        for (const item of remote) memberSelectionRef.current[item.sessionId] ??= item.selectedMemberId || "";
        setAgentConversations(current => {
          const existing = new Set(current.map(item => item.sessionId));
          return [...current, ...remote.filter(item => !existing.has(item.sessionId))];
        });
        setAgentConversationSyncError("");
      } catch (err: any) {
        if (!controller.signal.aborted && conversationOwnerKeyRef.current === ownerKeyAtLoad) {
          recordAgentRenderDiagnostic("history_load_failed", { durationMs: Math.round(performance.now()-started), error: err?.name || "Error" });
          setAgentConversationSyncError("加载会话历史失败，请稍后重试。");
          console.warn("加载后端智能体会话失败", err);
        }
      } finally {
        if (!controller.signal.aborted && conversationOwnerKeyRef.current === ownerKeyAtLoad) setAgentHistoryLoading(false);
      }
    }
    loadRemoteAgentConversations();
    return () => controller.abort();
  }, [authChecked, isAuthenticated, conversationOwnerKey, conversationOwnerKeyRef, memberSelectionRef]);

  const updateAgentConversations = useCallback((updater: (items: AgentConversationSummary[]) => AgentConversationSummary[]) => {
    const ownerKeyAtUpdate = conversationOwnerKey;
    if (!ownerKeyAtUpdate || conversationOwnerKeyRef.current !== ownerKeyAtUpdate) return;
    setAgentConversations(prev => {
      if (conversationOwnerKeyRef.current !== ownerKeyAtUpdate) return prev;
      return updater(prev);
    });
  }, [conversationOwnerKey, conversationOwnerKeyRef]);

  const toggleAgentConversationPin = useCallback((conversation: AgentConversationSummary) => {
    const nextPinned = !conversation.pinned;
    updateAgentConversations(items => items.map(item =>
      item.sessionId === conversation.sessionId ? { ...item, pinned: nextPinned } : item
    ));
    fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(conversation.sessionId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: nextPinned }),
    }).catch((err) => {
      setAgentConversationSyncError("置顶状态同步到服务器失败。");
      console.warn("同步置顶状态失败", err);
    });
    setAgentConversationMenuId(null);
  }, [updateAgentConversations]);

  const beginRenameAgentConversation = useCallback((conversation: AgentConversationSummary) => {
    setRenamingConversationId(conversation.sessionId);
    setRenamingConversationTitle(conversation.title);
    setAgentConversationMenuId(null);
  }, []);

  const commitRenameAgentConversation = useCallback(() => {
    if (!renamingConversationId) return;
    const title = renamingConversationTitle.trim();
    if (!title) {
      setRenamingConversationId(null);
      return;
    }
    updateAgentConversations(items => items.map(item =>
      item.sessionId === renamingConversationId ? { ...item, title } : item
    ));
    fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(renamingConversationId)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }).catch((err) => {
      setAgentConversationSyncError("重命名同步到服务器失败。");
      console.warn("同步重命名失败", err);
    });
    setRenamingConversationId(null);
  }, [renamingConversationId, renamingConversationTitle, updateAgentConversations]);

  const shareAgentConversation = useCallback(async (conversation: AgentConversationSummary) => {
    const shareText = `${conversation.title}\n${window.location.origin}${window.location.pathname}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: conversation.title, text: shareText });
      } else {
        await navigator.clipboard?.writeText(shareText);
      }
    } catch {
      // User cancelled the native share sheet; no UI interruption is needed.
    } finally {
      setAgentConversationMenuId(null);
    }
  }, []);

  const filteredAgentConversations = useMemo(() => (
    [...agentConversations].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
      || Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  ), [agentConversations]);

  const searchQuery = agentHistorySearch.trim();
  useEffect(() => {
    if (!agentHistorySearchOpen || !conversationOwnerKey || !searchQuery) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: searchQuery, limit: "80" });
        const response = await fetch(`${API_BASE}/api/agent/conversation-summaries?${params}`, {
          credentials: "include", cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error();
        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error();
        if (!controller.signal.aborted && conversationOwnerKeyRef.current === conversationOwnerKey) {
          const items = rows.map(normalizeAgentConversationSummary)
            .filter((item): item is AgentConversationSummary => Boolean(item));
          setHistorySearch({ query: searchQuery, items });
        }
      } catch {
        if (!controller.signal.aborted && conversationOwnerKeyRef.current === conversationOwnerKey) {
          setHistorySearch({ query: searchQuery, items: [], error: "搜索聊天失败，请重试。" });
        }
      }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [agentHistorySearchOpen, conversationOwnerKey, conversationOwnerKeyRef, searchQuery]);
  const historySearchResult = historySearch?.query === searchQuery ? historySearch : null;

  const recentAgentConversations = useMemo(() => (
    [...agentConversations]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 8)
  ), [agentConversations]);

  useEffect(() => {
    if (!agentHistorySearchOpen && !agentRecentChatsOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAgentHistorySearchOpen(false);
        setAgentRecentChatsOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [agentHistorySearchOpen, agentRecentChatsOpen]);

  return {
    agentConversations, setAgentConversations, agentHistoryLoading, conversationsRef,
    agentHistorySearchOpen, setAgentHistorySearchOpen, agentHistorySearch, setAgentHistorySearch, historySearchResult,
    agentRecentChatsOpen, setAgentRecentChatsOpen, filteredAgentConversations, recentAgentConversations,
    agentConversationSyncError, setAgentConversationSyncError, agentConversationMenuId, setAgentConversationMenuId,
    renamingConversationId, setRenamingConversationId, renamingConversationTitle, setRenamingConversationTitle,
    toggleAgentConversationPin, beginRenameAgentConversation, commitRenameAgentConversation, shareAgentConversation,
    updateAgentConversations, resetAgentConversationHistory,
  };
}
