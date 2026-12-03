import { fetchJson } from "./api";
import type {
  EvaluationCancelResponse,
  EvaluationCasesResponse,
  EvaluationDatasetSummary,
  EvaluationRun,
  EvaluationRunCreateRequest,
} from "../types/evaluation";

export function getEvaluationDatasets(): Promise<EvaluationDatasetSummary[]> {
  return fetchJson<EvaluationDatasetSummary[]>("/api/evaluations/datasets");
}

export function startEvaluationRun(payload: EvaluationRunCreateRequest): Promise<EvaluationRun> {
  return fetchJson<EvaluationRun>("/api/evaluations/runs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listEvaluationRuns(limit = 20): Promise<EvaluationRun[]> {
  return fetchJson<EvaluationRun[]>(`/api/evaluations/runs?limit=${encodeURIComponent(limit)}`);
}

export function getEvaluationRun(runId: string): Promise<EvaluationRun> {
  return fetchJson<EvaluationRun>(`/api/evaluations/runs/${encodeURIComponent(runId)}`);
}

export function listEvaluationCases(runId: string, offset = 0, limit = 50): Promise<EvaluationCasesResponse> {
  const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  return fetchJson<EvaluationCasesResponse>(`/api/evaluations/runs/${encodeURIComponent(runId)}/cases?${params.toString()}`);
}

export function cancelEvaluationRun(runId: string): Promise<EvaluationCancelResponse> {
  return fetchJson<EvaluationCancelResponse>(`/api/evaluations/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
  });
}
