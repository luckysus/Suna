import { fetchJson } from "./api";

export interface AgentSkillSummary {
  name: string;
  title: string;
  description: string;
  keywords: string[];
  when_to_use: string;
}

export function fetchAgentSkills(): Promise<AgentSkillSummary[]> {
  return fetchJson<AgentSkillSummary[]>("/api/agent/skills");
}

export function fetchAgentSkill(name: string): Promise<{ content: string }> {
  return fetchJson<{ content: string }>(`/api/agent/skills/${encodeURIComponent(name)}`);
}
