import { API_BASE, fetchJson } from "./api";

export type ConversationSettings = { show_follow_up_suggestions: boolean };

export function getUserConversationSettings(signal?: AbortSignal): Promise<ConversationSettings> {
  return fetchJson("/api/user/conversation-settings", { signal });
}

export function saveUserConversationSettings(settings: ConversationSettings, signal?: AbortSignal): Promise<ConversationSettings> {
  return fetchJson("/api/user/conversation-settings", {
    method: "PUT", body: JSON.stringify(settings), signal,
  });
}

export async function getUserProfile(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/profile`, { credentials: "include" });
}

export async function getUserProfileStats(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/profile/stats`, { credentials: "include" });
}

export async function deleteUserAccount(payload: { current_password: string }): Promise<Response> {
  return fetch(`${API_BASE}/api/user/profile/delete`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function changeUserPassword(payload: { current_password: string; new_password: string }): Promise<Response> {
  return fetch(`${API_BASE}/api/user/profile/password`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function userAvatarUrl(version: number | null | undefined): string | null {
  if (version == null) return null;
  return `${API_BASE}/api/user/profile/avatar?v=${version}`;
}

const AVATAR_CACHE_PREFIX = "steel_agent_avatar_version:";
const LAST_USERNAME_KEY = "steel_agent_last_username";

/** undefined = 未知；null = 确认无头像；number = 版本 */
export function readCachedAvatarVersion(username?: string | null): number | null | undefined {
  try {
    const name = (username || localStorage.getItem(LAST_USERNAME_KEY) || "").trim();
    if (!name) return undefined;
    const raw = localStorage.getItem(`${AVATAR_CACHE_PREFIX}${name}`);
    if (raw == null) return undefined;
    if (raw === "" || raw === "none") return null;
    const version = Number(raw);
    return Number.isFinite(version) ? version : undefined;
  } catch {
    return undefined;
  }
}

export function writeCachedAvatarVersion(username: string | null | undefined, version: number | null | undefined) {
  const name = (username || "").trim();
  if (!name) return;
  try {
    localStorage.setItem(LAST_USERNAME_KEY, name);
    if (version == null) localStorage.setItem(`${AVATAR_CACHE_PREFIX}${name}`, "none");
    else localStorage.setItem(`${AVATAR_CACHE_PREFIX}${name}`, String(version));
  } catch {
    // storage may be unavailable
  }
}

export function resolveAvatarVersion(...candidates: Array<number | null | undefined>): number | null | undefined {
  // Prefer a concrete version over an explicit null. Otherwise /auth/me returning
  // null (or a poisoned cache) would hide a later profile/cache hit.
  let sawNull = false;
  for (const value of candidates) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (value === null) sawNull = true;
  }
  if (sawNull) return null;
  return undefined;
}

function formatDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const parts = detail.map(item => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object" && "msg" in item) return String((item as { msg: unknown }).msg || "");
      return "";
    }).filter(Boolean);
    if (parts.length) return parts.join("；");
  }
  return fallback;
}

export async function uploadUserAvatar(file: File): Promise<{ avatar_version: number }> {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch(`${API_BASE}/api/user/profile/avatar`, {
    method: "POST",
    credentials: "include",
    body,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(formatDetail(payload.detail, "上传头像失败"));
  return payload;
}

export async function deleteUserAvatar(): Promise<void> {
  const response = await fetch(`${API_BASE}/api/user/profile/avatar`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.detail || "移除头像失败");
  }
}

export async function getUserLlmModels(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/llm-models`, { credentials: "include" });
}

export async function postUserLlmModels(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/llm-models`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getUserLlmConfig(params?: URLSearchParams): Promise<Response> {
  const suffix = params ? `?${params.toString()}` : "";
  return fetch(`${API_BASE}/api/user/llm-config${suffix}`, { credentials: "include" });
}

export async function saveUserLlmConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/llm-config`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getTurnstileAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/turnstile`, { credentials: "include" });
}

export async function saveTurnstileAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/turnstile`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getCaptchaAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/captcha`, { credentials: "include" });
}

export async function saveCaptchaAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/captcha`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getAuthSecurityAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/auth`, { credentials: "include" });
}

export async function saveAuthSecurityAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/auth`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getKnowledgeBaseSecurityAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/knowledge-base`, { credentials: "include" });
}

export async function saveKnowledgeBaseSecurityAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/knowledge-base`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getEmailSmtpAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/email-smtp`, { credentials: "include" });
}

export async function saveEmailSmtpAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/email-smtp`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getQueryEnhancementAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/query-enhancements`, { credentials: "include" });
}

export async function saveQueryEnhancementAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/query-enhancements`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getComputeMaterialAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/compute-material`, { credentials: "include" });
}

export async function saveComputeMaterialAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/compute-material`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getParserEnginesAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/parser-engines`, { credentials: "include" });
}

export async function saveParserEngineAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/parser-engines`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function checkParserEngineAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/parser-engines/check`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
export async function getMinerUProcessingAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/mineru`, { credentials: "include" });
}

export async function getMinerUUsageAdminStatus(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/mineru/usage`, { credentials: "include" });
}

export async function saveMinerUProcessingAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/mineru`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getRetrievalModelsAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/retrieval-models`, { credentials: "include" });
}

export async function saveRetrievalModelsAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/retrieval-models`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export async function getIflytekAdminConfig(): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/iflytek`, { credentials: "include" });
}

export async function saveIflytekAdminConfig(payload: unknown): Promise<Response> {
  return fetch(`${API_BASE}/api/user/security/iflytek`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
