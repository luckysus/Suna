const KEY = "steel_agent_attach_session_v1";

/** Remember the in-progress agent session so drafts survive remount / full reload. */
export function readAttachSession(owner: string): string {
  if (!owner || typeof sessionStorage === "undefined") return "";
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { owner?: string; sessionId?: string };
    if (parsed.owner === owner && typeof parsed.sessionId === "string" && parsed.sessionId.trim()) {
      return parsed.sessionId.trim();
    }
  } catch {
    // ignore corrupt storage
  }
  return "";
}

export function writeAttachSession(owner: string, sessionId: string) {
  if (!owner || !sessionId || typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ owner, sessionId }));
  } catch {
    // ignore quota / private mode
  }
}

export function clearAttachSession() {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
