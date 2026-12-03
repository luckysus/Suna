import { API_BASE } from "./api";

export type MemoryKind = "profile" | "preference" | "fact" | "task" | "interest";
type MemoryClaim = { subject: string; predicate: string; value: unknown; negated?: boolean; qualifiers?: Record<string, string> };
export type MemoryItem = {
  id: string; space_id: string; kind: MemoryKind; content: string; importance: number;
  status: string; origin: string; revision: number; source_session_id: string; source_message_id: string;
  created_at: string; updated_at: string; expires_at: string | null;
  fact?: { claim: MemoryClaim; valid_from: string; valid_to?: string } | null;
  review?: { action?: "add" | "update" | "delete"; quote?: string; target_content?: string; claim?: MemoryClaim | null;
    decision?: string; merged_into?: string };
};
export type MemorySettings = {
  space_id: string; workspace_enabled: boolean; user_enabled: boolean; effective: boolean; can_manage: boolean;
  generation: number; item_count: number; config: { enabled: boolean; write_mode: "explicit_only" | "auto"; max_items: number;
    vector_recall: boolean; embedding_model_id: string; extract_model_id: string; extract_delay_seconds: number;
    extract_min_interval_seconds: number; extraction_instructions: string; interest_threshold: number;
    retrieval_conditioning: boolean; revision: number };
};
export type MemorySpace = { id: string; name: string; role: string };
export type MemoryAgent = { id: string; name: string; enabled: boolean };
export type MemorySignal = { id: string; title: string; status: "observed" | "promoted" | "stopped"; session_count: number; revision: number };
export type MemoryConsolidation = { archived: number; merged: number; semantic_checked: boolean };

export async function memoryRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}/api/memory${path}`, {
    ...options, credentials: "include", headers: { "Content-Type": "application/json", ...options.headers },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof payload?.detail === "string" ? payload.detail : "记忆操作失败，请重试");
  return payload as T;
}
