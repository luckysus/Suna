import type { AgentMessage, AgentResponse } from "../agent/types";
import type { AgentProgressState } from "../agent/AgentProgressBar";

const ACTIVE_SESSION_KEY = "steel_agent_active_session_v1";

export function readActiveAgentSession(owner: string): string {
  if (!owner) return "";
  try {
    const sessionId = sessionStorage.getItem(`${ACTIVE_SESSION_KEY}:${owner}`);
    if (sessionId) return sessionId;
    const saved = JSON.parse(sessionStorage.getItem(ACTIVE_SESSION_KEY) || "null");
    return saved?.owner === owner && typeof saved.sessionId === "string" ? saved.sessionId : "";
  } catch { return ""; }
}

export function writeActiveAgentSession(owner: string, sessionId: string) {
  if (!owner || !sessionId) return;
  try { sessionStorage.setItem(`${ACTIVE_SESSION_KEY}:${owner}`, sessionId); } catch { /* Storage may be disabled. */ }
}

export function clearActiveAgentSession(owner: string) {
  if (!owner) return;
  try {
    sessionStorage.removeItem(`${ACTIVE_SESSION_KEY}:${owner}`);
    const saved = JSON.parse(sessionStorage.getItem(ACTIVE_SESSION_KEY) || "null");
    if (saved?.owner === owner) sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch { /* Storage may be disabled. */ }
}

export function createAgentRunSessionId(currentSessionId: string, requestId: string) {
  const current = currentSessionId.trim();
  return current || `agent_${requestId}`;
}

export function canCommitAgentRun(activeSessionId: string, runSessionId: string) {
  return Boolean(runSessionId) && activeSessionId === runSessionId;
}

export type AgentSessionRuntimeSnapshot = {
  sessionId: string;
  requestId?: string;
  messages: AgentMessage[];
  response: AgentResponse | null;
  progress: AgentProgressState;
  loading: boolean;
  streaming: boolean;
  error: string;
  controller: AbortController | null;
  updatedAt: number;
};

export type AgentSessionRuntimeStore = Map<string, AgentSessionRuntimeSnapshot>;

type AgentSessionRuntimeValues = Partial<Omit<AgentSessionRuntimeSnapshot, "sessionId" | "updatedAt">>;

const emptyProgress: AgentProgressState = {
  active: false,
  current: "analysis",
  completed: [],
  statusText: "准备分析问题...",
  mode: "workflow",
};

function normalizeSnapshot(
  sessionId: string,
  values: AgentSessionRuntimeValues,
): AgentSessionRuntimeSnapshot {
  return {
    sessionId,
    requestId: values.requestId,
    messages: [...(values.messages ?? [])],
    response: values.response ?? null,
    progress: values.progress
      ? { ...values.progress, completed: [...values.progress.completed] }
      : { ...emptyProgress },
    loading: values.loading ?? false,
    streaming: values.streaming ?? false,
    error: values.error ?? "",
    controller: values.controller ?? null,
    updatedAt: Date.now(),
  };
}

export function createAgentSessionRuntimeSnapshot(
  sessionId: string,
  values: AgentSessionRuntimeValues = {},
): AgentSessionRuntimeSnapshot {
  return normalizeSnapshot(sessionId, values);
}

export function getAgentSessionRuntimeSnapshot(
  store: AgentSessionRuntimeStore,
  sessionId: string,
) {
  return store.get(sessionId);
}

export function updateAgentSessionRuntimeSnapshot(
  store: AgentSessionRuntimeStore,
  snapshot: AgentSessionRuntimeSnapshot,
): AgentSessionRuntimeSnapshot;
export function updateAgentSessionRuntimeSnapshot(
  store: AgentSessionRuntimeStore,
  sessionId: string,
  values: AgentSessionRuntimeValues,
): AgentSessionRuntimeSnapshot;
export function updateAgentSessionRuntimeSnapshot(
  store: AgentSessionRuntimeStore,
  sessionOrSnapshot: string | AgentSessionRuntimeSnapshot,
  values: AgentSessionRuntimeValues = {},
): AgentSessionRuntimeSnapshot {
  const sessionId = typeof sessionOrSnapshot === "string"
    ? sessionOrSnapshot
    : sessionOrSnapshot.sessionId;
  const current = store.get(sessionId);
  const nextValues = typeof sessionOrSnapshot === "string"
    ? { ...current, ...values }
    : sessionOrSnapshot;
  const next = normalizeSnapshot(sessionId, nextValues);
  store.set(sessionId, next);
  return next;
}

export function deleteAgentSessionRuntimeSnapshot(
  store: AgentSessionRuntimeStore,
  sessionId: string,
) {
  return store.delete(sessionId);
}

export function clearAgentSessionRuntimeSnapshots(
  store: AgentSessionRuntimeStore,
  options: { abort?: boolean } = {},
) {
  if (options.abort) {
    for (const snapshot of store.values()) snapshot.controller?.abort();
  }
  store.clear();
}
