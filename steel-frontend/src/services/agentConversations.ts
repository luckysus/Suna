import type { AgentConversation, AgentConversationSummary, AgentMessage, AgentResponse } from "../agent/types";
import { API_BASE } from "./api";
import { listAttachments, type TemporaryAttachment } from "./agentAttachments";
import { agentMessageExecutionStatus, conversationChatMode } from "../utils/agentConversationTurns";

export function normalizeAgentConversationSummary(raw: any): AgentConversationSummary | null {
  const sessionId = raw?.sessionId ?? raw?.session_id;
  if (typeof sessionId !== "string" || typeof raw?.title !== "string") return null;
  return {
    sessionId,
    title: raw.title,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? new Date().toISOString(),
    pinned: Boolean(raw.pinned),
    selectedMemberId: raw.selected_member_id ?? raw.selectedMemberId ?? "",
    selectedModelId: raw.selected_model_id ?? raw.selectedModelId ?? "",
  };
}

export function normalizeAgentConversation(raw: any): AgentConversation | null {
  const summary = normalizeAgentConversationSummary(raw);
  if (!summary || !Array.isArray(raw?.messages)) return null;
  return {
    ...summary,
    messages: raw.messages.map((message: AgentMessage, index: number) =>
      index === raw.messages.length - 1 && message.role === "assistant" && raw.response
        ? { ...message, response: raw.response }
        : message),
    response: raw.response ?? null,
    chatMode: conversationChatMode(raw.messages, raw.response),
  };
}

export type AgentConversationRestore = {
  conversation: AgentConversation | null;
  attachments: TemporaryAttachment[];
  payloadChars: number;
};

export async function fetchAgentConversationRestore(sessionId: string, signal: AbortSignal, background: boolean): Promise<AgentConversationRestore> {
  const [response, files] = await Promise.all([
    fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(sessionId)}?include_events=true`,
      { credentials: "include", cache: "no-store", signal, priority: background ? "low" : "high" }),
    listAttachments(sessionId, signal),
  ]);
  if (!Array.isArray(files.attachments)) throw new Error("附件列表响应无效");
  if (response.status === 404) return { conversation: null, attachments: files.attachments, payloadChars: 0 };
  if (!response.ok) throw new Error("恢复会话失败，请重试");
  const json = await response.text();
  const conversation = normalizeAgentConversation(JSON.parse(json));
  if (!conversation || conversation.sessionId !== sessionId) throw new Error("会话详情响应无效");
  return { conversation, attachments: files.attachments, payloadChars: json.length };
}

function compactAgentMessagesForRemote(messages: AgentMessage[]) {
  // Unconfirmed sends are tab-local UI state, not accepted conversation history.
  return messages.filter(message => !message.teamInstruction || ["received", "read"].includes(message.teamInstruction.status)).map(message => {
    const runId = message.runId || message.response?.run_id || message.agentEvents?.[0]?.run_id;
    const context = message.context;
    const compactContext = context ? {
      knowledgeBases: context.knowledgeBases,
      pageContext: context.pageContext,
      files: context.files?.map(({ id, name, mime, size }) => ({ id, name, mime, size })),
      images: context.images?.map(({ id, name, mime, size }) => ({ id, name, mime, size })),
      tags: context.tags,
    } : undefined;
    return {
      role: message.role,
      content: message.content,
      action: message.action,
      evidence: message.streamEvidence,
      agentEvents: runId ? undefined : message.agentEvents,
      context: compactContext,
      runStartedAt: message.runStartedAt,
      runEndedAt: message.runEndedAt,
      runId,
      executionStatus: message.role === "assistant" ? agentMessageExecutionStatus(message) || undefined : undefined,
      chatMode: message.response?.chat_mode || message.chatMode,
      teamInstruction: message.teamInstruction,
    };
  });
}

function compactAgentResponseForRemote(response: AgentResponse | null) {
  if (!response) return null;
  return {
    ...response,
    memory: undefined,
    // The backend already owns these events; send the run reference instead.
    agentEvents: response.run_id ? undefined : response.agentEvents,
    workflow: response.workflow
      ? {
          ...response.workflow,
          events: undefined,
        }
      : response.workflow,
  };
}

const pendingSaves = new Map<string, Promise<void>>();

export async function deleteAgentConversationRemote(sessionId: string) {
  await pendingSaves.get(sessionId);
  const response = await fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(sessionId)}`, {method: 'DELETE', credentials: 'include'});
  if (!response.ok) throw new Error(await response.text());
}

function formatApiDetail(detail: unknown, fallback = "创建会话分支失败"): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object" && "msg" in item) return String((item as { msg: unknown }).msg || "");
      return "";
    }).filter(Boolean);
    if (parts.length) return parts.join("；");
  }
  return fallback;
}

export async function forkAgentConversationRemote(sessionId: string, messageIndex: number, message: AgentMessage) {
  // Don't hang the UI forever if a background save is stuck.
  const pending = pendingSaves.get(sessionId);
  if (pending) {
    await Promise.race([
      pending.catch(() => undefined),
      new Promise<void>((resolve) => window.setTimeout(resolve, 8000)),
    ]);
  }
  const response = await fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(sessionId)}/fork`, {
    method: "POST", credentials: "include", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({message_index: messageIndex, message_role: message.role, message_content: message.content}),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(formatApiDetail(payload.detail));
  }
  const conversation = normalizeAgentConversation(await response.json());
  if (!conversation) throw new Error("会话分支响应无效");
  return conversation;
}

export async function resetAgentSessionMemory(sessionId: string) {
  const response = await fetch(`${API_BASE}/api/agent/sessions/${encodeURIComponent(sessionId)}/memory`, {method: "DELETE", credentials: "include"});
  if (!response.ok) throw new Error(await response.text());
}

export async function sendAgentFeedback(sessionId: string, messageId: string, rating: "up" | "down", content: string, reason?: string, traceId?: string) {
  const response = await fetch(`${API_BASE}/api/agent/feedback`, {method: "POST", credentials: "include", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({session_id: sessionId, message_id: messageId, trace_id: traceId, rating, reason, content: content.slice(0, 500)})});
  if (!response.ok) throw new Error(await response.text());
  return true;
}

export function saveAgentConversationRemote(conversation: AgentConversation): Promise<void> {
  const key = conversation.sessionId;
  const previous = pendingSaves.get(key) ?? Promise.resolve();
  const pending = previous.catch(() => {}).then(() => writeAgentConversationRemote(conversation));
  pendingSaves.set(key, pending);
  void pending.finally(() => {
    if (pendingSaves.get(key) === pending) pendingSaves.delete(key);
  }).catch(() => {});
  return pending;
}

async function writeAgentConversationRemote(conversation: AgentConversation) {
  const resp = await fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(conversation.sessionId)}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: conversation.sessionId,
      title: conversation.title,
      messages: compactAgentMessagesForRemote(conversation.messages),
      response: compactAgentResponseForRemote(conversation.response),
      pinned: Boolean(conversation.pinned),
      selected_member_id: conversation.selectedMemberId ?? "",
    }),
  });
  if (!resp.ok) {
    const payload = await resp.json().catch(() => ({}));
    const detail = resp.status >= 500 ? "后端保存失败，请稍后重试"
      : formatApiDetail(payload.detail, "保存请求失败");
    throw new Error(`HTTP ${resp.status}：${detail.slice(0, 200)}`);
  }
}

export async function fetchAgentChatModelSetting(): Promise<string> {
  const response = await fetch(`${API_BASE}/api/agent/settings/chat-model`, {credentials: "include", cache: "no-store"});
  if (!response.ok) throw new Error(await response.text());
  const data = await response.json().catch(() => ({}));
  return typeof data?.chat_model_id === "string" ? data.chat_model_id : "";
}

export async function saveAgentChatModelSetting(chatModelId: string) {
  const response = await fetch(`${API_BASE}/api/agent/settings/chat-model`, {
    method: "PUT", credentials: "include", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({chat_model_id: chatModelId}),
  });
  if (!response.ok) throw new Error(await response.text());
}

export function buildAgentConversationTitle(messages: AgentMessage[]) {
  const firstUserMessage = messages.find((message) => message.role === "user")?.content?.trim();
  if (!firstUserMessage) return "新对话";
  return firstUserMessage.length > 28 ? `${firstUserMessage.slice(0, 28)}...` : firstUserMessage;
}
