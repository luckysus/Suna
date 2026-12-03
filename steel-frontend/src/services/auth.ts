import { API_BASE } from "./api";
import { desktopJson, isSteelDesktop } from "../desktop/api";
import { recordAgentRenderDiagnostic } from "../utils/agentRenderDiagnostics";

export type AuthMeResponse = {
  authenticated?: boolean;
  username?: unknown;
  role?: unknown;
  email?: unknown;
  avatar_version?: number | null;
};

export async function getAuthMe(): Promise<AuthMeResponse> {
  if (isSteelDesktop()) return desktopJson<AuthMeResponse>("/api/auth/me");
  const started = performance.now();
  recordAgentRenderDiagnostic("auth_check_started", {});
  try {
    const response = await fetch(`${API_BASE}/api/auth/me`, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (response.status === 401) return {authenticated: false};
    if (!response.ok) throw new Error("登录状态验证失败，请重试。");
    const body = await response.json() as AuthMeResponse;
    recordAgentRenderDiagnostic("auth_check_finished", { durationMs: Math.round(performance.now()-started),
      requestId: response.headers.get("X-Request-ID"), authenticated: Boolean(body.authenticated) });
    return body;
  } catch (error) {
    recordAgentRenderDiagnostic("auth_check_failed", { durationMs: Math.round(performance.now()-started), error: error instanceof Error ? error.name : "Error" });
    throw error;
  }
}

export async function logout(): Promise<void> {
  await fetch(`${API_BASE}/api/auth/logout`, { method: "POST", credentials: "include" });
}
