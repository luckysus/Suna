import { API_BASE } from "./api";
import type { AgentResponse } from "../agent/types";
import type { ChatModelProfile } from "./knowledgeWorkspace";

export interface MemberConfig {
  name: string;
  description: string;
  role_prompt: string;
  use_when: string;
  tool_names: string[];
  knowledge_base_ids: string[];
  model_policy: "session" | "fixed";
  model_profile_id: string;
  allow_auto_delegation: boolean;
}
export interface AgentMember extends MemberConfig {
  id: string;
  origin: "builtin" | "personal";
  status: "draft" | "enabled" | "disabled";
  revision: number;
  successful_trial_revision: number | null;
  dependencies?: string[];
  configuration_errors?: string[];
  availability?: { status: "ready" | "degraded" | "blocked"; reasons: string[] };
}
export interface MemberOptions {
  tools: { name: string; title: string; description: string; permission: string }[];
  knowledge_bases: { id: string; name: string }[];
  models: ChatModelProfile[];
  templates: MemberConfig[];
}
export const emptyMemberConfig = (): MemberConfig => ({ name: "", description: "", role_prompt: "", use_when: "", tool_names: [], knowledge_base_ids: [], model_policy: "session", model_profile_id: "", allow_auto_delegation: false });
export function memberConfig(member: MemberConfig): MemberConfig {
  return Object.fromEntries(Object.keys(emptyMemberConfig()).map(key => [key, member[key as keyof MemberConfig]])) as unknown as MemberConfig;
}
export async function memberRequest<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE}/api/agent/members${path}`, {
    credentials: "include", method, headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "智能体操作失败，请检查配置后重试");
  return payload as T;
}
export async function confirmMemberTrial(sessionId: string, actionId: string, approved: boolean) {
  const response = await fetch(`${API_BASE}/api/agent/confirm`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session_id: sessionId, action_id: actionId, approved }) });
  const payload = await response.json();
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : "确认操作失败");
  return payload as AgentResponse | { status: "cancelled" };
}
