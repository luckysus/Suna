import type { AgentQuestionOrigin, AgentSuggestedQuestion, AgentSuggestedQuestionSet } from "../agent/types";
import { fetchJson } from "./api";

export interface RecommendedQuestion {
  id: string;
  question: string;
  source: "faq" | "document" | "curated";
  knowledge_base_id?: string | null;
  knowledge_base_name?: string | null;
  document_id?: string | null;
}

export interface RecommendedQuestionOptions {
  limit?: number;
  knowledgeBaseId?: string;
  query?: string;
  batchToken?: string;
  signal?: AbortSignal;
}

const suggestedQuestionBody = JSON.stringify({ placement: "after_answer" });

export function questionOriginFromRecommendation(
  question: RecommendedQuestion | AgentSuggestedQuestion,
  suggestionSetId?: string,
): AgentQuestionOrigin | undefined {
  if (!question.knowledge_base_id) return undefined;
  return {
    knowledge_base_id: question.knowledge_base_id,
    ...(question.document_id ? { document_id: question.document_id } : {}),
    ...(suggestionSetId ? { suggestion_set_id: suggestionSetId } : {}),
    question_id: question.id,
  };
}

export async function getRecommendedQuestions(options: RecommendedQuestionOptions = {}) {
  const params = new URLSearchParams({ limit: String(options.limit ?? 6) });
  if (options.knowledgeBaseId) params.set("knowledge_base_id", options.knowledgeBaseId);
  if (options.query) params.set("query", options.query);
  if (options.batchToken) params.set("batch_token", options.batchToken);
  return fetchJson<{ questions: RecommendedQuestion[] }>(
    `/api/knowledge-workspace/recommended-questions?${params.toString()}`,
    { signal: options.signal },
  );
}

export function getSuggestedQuestions(runId: string, signal?: AbortSignal) {
  return fetchJson<AgentSuggestedQuestionSet>(
    `/api/agent/runs/${encodeURIComponent(runId)}/suggested-questions`,
    { signal },
  );
}

export function generateSuggestedQuestions(runId: string, signal?: AbortSignal) {
  return fetchJson<AgentSuggestedQuestionSet>(
    `/api/agent/runs/${encodeURIComponent(runId)}/suggested-questions`,
    { method: "POST", body: suggestedQuestionBody, signal },
  );
}

export function refreshSuggestedQuestions(runId: string, signal?: AbortSignal) {
  return fetchJson<AgentSuggestedQuestionSet>(
    `/api/agent/runs/${encodeURIComponent(runId)}/suggested-questions/refresh`,
    { method: "POST", body: suggestedQuestionBody, signal },
  );
}
