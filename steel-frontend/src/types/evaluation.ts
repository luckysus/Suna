export type EvaluationMetricValue = number | null;

export type EvaluationDatasetSummary = {
  dataset_key: string;
  version: string;
  description: string;
  case_count: number;
  slices: string[];
};

export type EvaluationRunCreateRequest = {
  dataset_key: string;
  dataset_version?: string;
  max_cases?: number;
  enable_ragas?: boolean;
};

export type EvaluationEvidenceSource = {
  source_id: string;
  title: string;
  identifier: string;
  locator: string;
  supports: string[];
  metadata: Record<string, unknown>;
};

export type EvaluationAnswer = {
  run_id: string;
  case_id: string;
  arm: "baseline" | "rag" | string;
  answer: string;
  claims: string[];
  citations: string[];
  evidence: Array<Record<string, unknown>>;
  retrieval_results: Array<Record<string, unknown>>;
  metrics: Record<string, unknown>;
  ragas_metrics: Record<string, number> | null;
  latency_ms: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  estimated_cost: number | null;
  status: string;
  error_message: string | null;
  created_at: string | null;
};

export type EvaluationCase = {
  id: string;
  case_id: string;
  case_order: number;
  question: string;
  slice: string;
  difficulty: string;
  answerable: boolean;
  reference_answer: string;
  expected_answer_points: string[];
  relevant_document_ids: string[];
  relevant_chunk_ids: Array<string | number>;
  must_recall: Array<string | Record<string, unknown>>;
  required_citations: string[];
  evidence_sources: EvaluationEvidenceSource[];
  metadata: Record<string, unknown>;
  answers: {
    baseline: EvaluationAnswer | null;
    rag: EvaluationAnswer | null;
  };
};

export type EvaluationRun = {
  run_id: string;
  user_id: number;
  dataset_key: string;
  dataset_version: string;
  material: string;
  status: "queued" | "running" | "completed" | "completed_with_errors" | "failed" | "cancelled" | string;
  progress_current: number;
  progress_total: number;
  progress_label: string;
  baseline_config: Record<string, unknown>;
  rag_config: Record<string, unknown>;
  evaluator_config: Record<string, unknown>;
  summary_metrics: Record<string, unknown>;
  gate_result: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string | null;
};

export type EvaluationCasesResponse = {
  run_id: string;
  offset: number;
  limit: number;
  has_more: boolean;
  cases: EvaluationCase[];
};

export type EvaluationCancelResponse = {
  run_id: string;
  status: string;
};

export type EvaluationDashboardState = {
  datasets: EvaluationDatasetSummary[];
  runs: EvaluationRun[];
  selectedRun: EvaluationRun | null;
  cases: EvaluationCase[];
  selectedSlice: string;
  loading: boolean;
  starting: boolean;
  cancelling: boolean;
  error: string;
  refresh: () => Promise<void>;
  startRun: (payload: EvaluationRunCreateRequest) => Promise<EvaluationRun | null>;
  cancelRun: (runId: string) => Promise<void>;
  selectRun: (runId: string) => Promise<void>;
  selectSlice: (slice: string) => void;
};
