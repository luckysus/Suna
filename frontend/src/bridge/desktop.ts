import type {ManagedInventory,ManagedSelection,ManagedPreview,ManagedSaved,ManagedSummary,ManagedIsolation} from "./managedPackageTypes";
import type {IsolationList,IsolationView} from './isolationLibraryTypes';
import type {EvidenceQualityPreview,EvidenceQualityArchive} from './evidenceQualityTypes';
import type {PackagePreview, PackageSaved, PackageInspection} from "./researchPackageTypes";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview, type DragDropEvent } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { setTheme as setNativeTheme } from "@tauri-apps/api/app";
import {
  open as openNativeDialog,
  save as saveNativeDialog,
  type OpenDialogOptions,
  type SaveDialogOptions,
} from "@tauri-apps/plugin-dialog";
import type { AgentEventEnvelope, AgentRunState, PermissionDecision } from "./generated/protocol";
import type { Template as ResearchWorkflowTemplate, SavedTemplate, TemplateSummary, FrozenInput, Preview as WorkflowPreview, WorkflowRun } from './researchWorkflowTypes';

export interface ResearchProject { id: string; name: string; description: string; materialSystem: string | null; status: "active" | "archived"; tags: string[]; createdAt: string; updatedAt: string }
export interface SaveResearchProject { id?: string; name: string; description: string; materialSystem?: string | null; tags: string[]; expectedUpdatedAt?: string }
export type ResearchObjectKind = "conversation" | "knowledge_base" | "document" | "dataset" | "model" | "background_task" | "agent_run" | "optimization" | "experiment" | "report" | "artifact";
export interface ResearchObject { kind: ResearchObjectKind; id: string; title: string; relation: string; availability: "available" | "missing"; createdAt: string }
export interface ResearchObjectRequest { projectId: string; kind: ResearchObjectKind; id: string; relation?: string }
export interface ResearchSummary { counts: Record<string, number>; missingSources: number }

export interface Conversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  pinned: boolean;
  archived: boolean;
}

export interface HistoryHit {
  conversation_id: string;
  conversation_title: string;
  message_id: string;
  role: string;
  content: string;
  created_at: string;
  score: number;
  snippet: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  role: "user" | "agent" | "assistant" | "system";
  content: string;
  response_json: string | null;
  created_at: string;
}

export interface MessagePage {
  messages: Message[];
  has_older: boolean;
  oldest_rowid: number | null;
  oldest_created_at: string | null;
}

export interface LocalAgentChatRequest {
  sessionId?: string;
  agentId?: string;
  message: string;
  runId?: string;
  evidencePackId?: string;
  smartSearchEnabled?: boolean;
  attachments?: LocalAgentAttachment[];
}

export interface LocalAgentAttachment {
  data: string;
  mime: string;
  name: string;
  path?: string;
}

export interface AgentRunRecord {
  id: string;
  workspace_id: string;
  conversation_id: string;
  user_message_id: string;
  state: AgentRunState;
  next_sequence: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface RunCommandResult {
  run: AgentRunRecord;
  events: AgentEventEnvelope[];
  replay_only: boolean;
}

export type RecoveryAction =
  | { kind: "regenerate" }
  | { kind: "await_permissions"; data: unknown[] }
  | { kind: "resume_tools"; data: unknown[] }
  | { kind: "resume_from_checkpoint"; data: unknown };

export interface RecoveredRun {
  run: AgentRunRecord;
  action: RecoveryAction;
  events: AgentEventEnvelope[];
  recovery_id: string;
}

export interface AgentChildTurnRecord {
  child_turn_id: string;
  workspace_id: string;
  parent_turn_id: string;
  parent_conversation_id: string;
  session_id: string;
  state: AgentRunState;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  agent_id: string | null;
  provider: string;
  model: string;
  task_summary: string;
}

export interface ChildTurnCommandResult {
  child: AgentChildTurnRecord;
  events: AgentEventEnvelope[];
  replay_only: boolean;
}

export interface PermissionRuleRecord {
  id: string;
  tool_id: string;
  tool_version: { major: number; minor: number; patch: number };
  source: {
    kind: "builtin";
    } | {
    kind: "mcp";
    server_id: string;
    server_version: { major: number; minor: number; patch: number };
  } | {
    kind: "domain";
    package_id: string;
    package_version: { major: number; minor: number; patch: number };
  };
  action: "execute";
  scope:
    | { kind: "any" }
    | { kind: "exact"; value: unknown }
    | { kind: "fields"; value: Record<string, unknown> };
  effect: "allow" | "deny";
}

export interface LocalAgentChatResponse {
  run_id: string;
  session_id: string;
  status: string;
  answer: string;
  evidence_pack_id?: string;
  evidence?: EvidenceItem[];
  intent?: {
    intent_type?: string;
    unavailable_capability?: string | null;
  };
}

export type CarbonEquivalentFormula = "iiw" | "pcm";
export type CompositionUnit = "percent_mass" | "mass_fraction";

export interface CarbonEquivalentResult {
  formula_id: string;
  expression: string;
  normalized_inputs: Record<string, number>;
  value: number;
  unit: CompositionUnit;
  applicability_note: string;
}

export interface DatasetPreviewColumn {
  name: string;
  duplicate: boolean;
  inferredType: "number" | "text" | "date";
  nonEmptyCount: number;
  missingCount: number;
  invalidCount: number;
  min: number | null;
  max: number | null;
}

export interface DatasetPreview {
  sourceName: string;
  format: string;
  sheets: string[];
  selectedSheet: string;
  rowCount: number;
  columnCount: number;
  truncated: boolean;
  columns: DatasetPreviewColumn[];
  sampleRows: string[][];
  warnings: string[];
}

export interface DatasetColumnMapping {
  ordinal: number;
  canonicalField?: string | null;
  unit?: string | null;
}

export interface SteelDatasetColumnRecord {
  ordinal: number;
  originalName: string;
  duplicate: boolean;
  inferredType: "number" | "text" | "date";
  canonicalField: string | null;
  unit: string | null;
  nonEmptyCount: number;
  missingCount: number;
  invalidCount: number;
  min: number | null;
  max: number | null;
}

/** 第 31 章数据清洗：重复行 / 缺失值 / 异常值的处理计划。 */
export interface SteelCleaningPlan {
  dropDuplicateRows: boolean;
  missingStrategy: "keep" | "drop_rows" | "fill_mean";
  outlierStrategy: "keep" | "drop_rows" | "clip";
  outlierIqrMultiplier: number;
  columns: number[];
}

export interface SteelCleaningSummary {
  rowCountBefore: number;
  rowCountAfter: number;
  duplicateRows: number;
  duplicateRowsRemoved: number;
  missingCells: number;
  missingRowsRemoved: number;
  filledCells: number;
  outlierCells: number;
  outlierRowsRemoved: number;
  clippedCells: number;
}

export interface CleanedSteelDataset {
  dataset: SteelDatasetRecord;
  summary: SteelCleaningSummary;
}

export interface SteelDatasetRecord {
  id: string;
  sourceName: string;
  sourcePath: string;
  sourceSha256: string;
  format: string;
  selectedSheet: string;
  rowCount: number;
  columnCount: number;
  truncated: boolean;
  mappingState: "draft" | "ready";
  preview: DatasetPreview;
  columns: SteelDatasetColumnRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface DatasetValueFrequency {
  value: string;
  count: number;
}

export interface DatasetDistributionBin {
  lowerBound: number;
  upperBound: number;
  count: number;
}

export interface DatasetColumnAnalysis {
  ordinal: number;
  name: string;
  canonicalField: string | null;
  unit: string | null;
  inferredType: "number" | "text";
  sampleCount: number;
  missingCount: number;
  invalidCount: number;
  missingRate: number;
  distinctCount: number;
  mean: number | null;
  standardDeviation: number | null;
  min: number | null;
  percentile25: number | null;
  median: number | null;
  percentile75: number | null;
  max: number | null;
  outlierCount: number;
  outlierRows: number[];
  topValues: DatasetValueFrequency[];
  distribution: DatasetDistributionBin[];
}

export interface DatasetGroupColumnSummary {
  ordinal: number;
  sampleCount: number;
  mean: number | null;
  min: number | null;
  max: number | null;
}

export interface DatasetGroupSummary {
  key: string;
  rowCount: number;
  columns: DatasetGroupColumnSummary[];
}

export interface DatasetCorrelation {
  leftOrdinal: number;
  rightOrdinal: number;
  sampleCount: number;
  pearson: number | null;
}

export interface DatasetAnalysis {
  datasetId: string | null;
  sourceSha256: string | null;
  selectedSheet: string | null;
  rowCount: number;
  analyzedRowCount: number;
  excludedRowCount: number;
  columns: DatasetColumnAnalysis[];
  groups: DatasetGroupSummary[];
  correlations: DatasetCorrelation[];
  warnings: string[];
}

/** 折线图与散点图的数据来源：按行返回被选列的数值。 */
export interface DatasetSeriesColumn {
  ordinal: number;
  name: string;
  unit: string | null;
}

export interface DatasetSeries {
  columns: DatasetSeriesColumn[];
  rows: Array<Array<number | null>>;
  totalRows: number;
  sampled: boolean;
}

/** PCA 主成分分析结果（第 32 章）。 */
export interface PcaComponent {
  loadings: number[];
  explainedVarianceRatio: number;
}

export interface MultivariateResult {
  columnOrdinals: number[];
  sampleCount: number;
  excludedRowCount: number;
  pca: {
    components: PcaComponent[];
    scores: number[][];
    means: number[];
    standardDeviations: number[];
  };
  clusters: {
    labels: number[];
    centroids: number[][];
    inertia: number;
    iterations: number;
  };
}

/** 线性模型的精确 SHAP（第 37 章）。 */
export interface ShapValue {
  feature: string;
  value: number;
  contribution: number;
  share: number;
  standardError?: number;
}

export interface ShapExplanation {
  modelType: string;
  method?: "baseline_shapley_exact" | "baseline_shapley_sampled";
  baseline?: "training_mean";
  permutationCount?: number;
  baseValue: number;
  prediction: number;
  values: ShapValue[];
}

/** 第 35 章模型中心支持的训练算法族。 */
export type SteelTrainingAlgorithm =
  | "linear_regression"
  | "elasticnet"
  | "random_forest"
  | "hist_gradient_boosting"
  | "lightgbm"
  | "xgboost"
  | "svr"
  | "mlp"
  | "transformer";

export interface TrainingSplitPolicy {
  kind: "random" | "group" | "time";
  validationFraction: number;
  seed?: number;
  groupColumn?: number;
  timeColumn?: number;
  folds?: number;
  testFraction?: number;
  calibrationFraction?: number;
  searchTrials?: number;
  learningCurve?: boolean;
}
export interface TrainSteelDatasetRequest {
  datasetId: string; targetColumn: number; featureColumns: number[];
  splitPolicy?: TrainingSplitPolicy;
  algorithm?: SteelTrainingAlgorithm;
}

/** 训练产物的单组指标（train / validation 各一份）。 */
export interface ComputeModelMetrics {
  sample_count: number;
  mae: number | null;
  rmse: number | null;
  r2: number | null;
}

export interface ComputeTrainingResult {
  task_id: string;
  state: "completed";
  artifact: {
    model_id: string;
    model_type: string;
    feature_names: string[];
    feature_schema?: { count: number; names: string[]; fields?: Array<{ name: string; unit: string | null }> };
    target_schema?: { name?: string; unit?: string | null };
    preprocessing?: { means: number[]; scales: number[] };
    metrics: { train?: ComputeModelMetrics; validation?: ComputeModelMetrics; test?: ComputeModelMetrics };
    evaluation?: { folds: Array<ComputeModelMetrics & { train_indices: number[]; validation_indices: number[] }>; learning_curve: Array<{ training_fraction: number; mean_rmse: number; mean_train_count: number }>; test_interval_coverage: number | null; test_extrapolation_count: number; calibration_count: number; interval_status: string; split_kind: string; selected_parameters: Record<string, number> };
    feature_importance?: number[];
    applicability_range: Array<{ min: number | null; max: number | null }>;
  };
}

/** 第 35 章模型中心：已注册的模型版本（steel_models 表记录）。 */
export interface ScientificCardsResponse {
  status: "recorded" | "legacy_derived";
  persisted: boolean;
  cards: {
    cards_sha256: string;
    model_card: {
      schema_version: string;
      registry_id: string | null;
      version: number | null;
      model_sha256: string;
      algorithm: string | null;
      parameters: Record<string, number | boolean>;
      features: {name: string | null; unit: string | null}[];
      target: {name: string | null; unit: string | null};
      split_kind: "random" | "group" | "time" | null;
      split_counts: Record<"train" | "validation" | "test" | "calibration", number | null>;
      metrics: Record<"train" | "validation" | "test", {sample_count:number|null;rmse:number|null;mae:number|null;r2:number|null}>;
      interval: {status:string;nominal_coverage:number|null;observed_test_coverage:number|null;exchangeability_verified:false};
      dataset_sha256: string | null;
      review_status: "unreviewed";
    };
    data_card: {
      schema_version: string;
      dataset_id: string | null;
      dataset_sha256: string | null;
      filtered_row_count: number | null;
      valid_row_count: number | null;
      source_row_count: number | null;
      filter_policy: string;
      grouping_field: string | null;
      time_field: string | null;
      imputation: string;
      quality_status: "unknown";
    };
  };
}

export interface SteelModelSummary {
  id: string;
  lineage_id: string;
  kind: "linear_artifact" | "sklearn_artifact" | "transformer_artifact" | "onnx";
  version: number;
  source_task_id: string | null;
  model_sha256: string;
  model_type: string | null;
  metrics_json: string | null;
  has_artifact_json: boolean;
  has_model_base64: boolean;
  is_active: boolean;
  created_at: string;
}

export interface SteelModelListPage {
  items: SteelModelSummary[];
  total: number;
  has_more: boolean;
}

export interface SteelModelRecord extends SteelModelSummary {
  /** artifact 类模型的完整训练产物；ONNX 模型为 null。 */
  artifact_json: string | null;
  model_base64: string | null;
}

export interface ComputePredictionResult {
  task_id: string;
  state: "completed";
  model_id: string;
  model_type: string;
  feature_names: string[];
  input_values: Array<number | null>;
  input_rows?: number[][];
  applicability?: {
    schema_version: string; method: "marginal_training_ranges";
    model_id: string | null; support_sha256: string | null;
    probability: null; physical_feasibility: "not_assessed"; joint_support: "not_assessed";
    rows: Array<{ row_index: number; state: "within_domain" | "warning" | "outside_domain" | "unknown";
      reasons: Array<{ state: "within_domain" | "warning" | "outside_domain" | "unknown"; code: string; feature?: string;
        threshold?: { min: number; max: number; unit: string; source: "training_split"; support_sha256: string } }> }>;
  };
  predictions: number[];
  /** 第 37 章 Prediction Interval：基于验证集残差的预测区间。 */
  prediction_interval?: Array<{ lower: number; upper: number; confidence: number; basis: string } | null> | null;
  applicability_range: Array<{ min: number | null; max: number | null }>;
  applicability_warnings: Array<{
    code: string;
    row_index?: number;
    feature: string;
    index: number;
    value: number;
    min: number | null;
    max: number | null;
  }>;
  confidence: number | null;
  constraints: unknown[];
}

export interface OptimizationObjective {
  name: string;
  source: "prediction_model" | "formula";
  modelId?: string;
  direction: "maximize" | "minimize";
  weight?: number;
  unit: string;
  coefficients?: Record<string, number>;
  intercept?: number;
  unit_status?: "verified_conversion" | "verified_training_unit" | "unknown_training_unit";
}
export interface OptimizationVariable { fieldId?:string;unit?:string; name: string; min: number; max: number; fixedValue?: number | null }

export type DomainPolicy = "annotate_all" | "within_domain_only";
export interface ModelDomainEvidence {
  objective_index: number;
  candidate_index: number;
  model_id: string | null;
  model_sha256: string | null;
  support_sha256: string | null;
  dataset_sha256: string | null;
  schema_version: "applicability-support.v1";
  method: "marginal_training_ranges";
  probability: null;
  physical_feasibility: "not_assessed";
  joint_support: "not_assessed";
  interval_status: "unknown" | "requires_exchangeability_assumption";
  risk: NonNullable<ComputePredictionResult["applicability"]>["rows"][number];
}
export interface DomainFilter {
  policy: DomainPolicy;
  scope: "returned_pareto_front";
  before: number;
  after: number;
  excluded: number;
  status: "completed" | "insufficient_domain_candidates";
  joint_probability: null;
  physical_constraints_changed: false;
}

export interface ComputeOptimizationRequest {
  domainPolicy?: DomainPolicy;
  datasetId: string;
  trainingTaskId?: string;
  direction?: "minimize" | "maximize";
  objectiveColumns?: number[];
  bounds?: Array<{ min: number; max: number }>;
  fixedValues?: Array<number | null>;
  objectives?: OptimizationObjective[];
  variables?: OptimizationVariable[];
  constraints: Array<{
    kind: "equality" | "inequality";
    coefficients: number[] | Record<string, number>;
    value: number;
    tolerance?: number;
  }>;
  trials: number;
  seed: number;
  /** 第 41 章算法族：nsga2 / tpe / ga / pso / grid；缺省时按目标数自动选择。 */
  algorithm?: "nsga2" | "tpe" | "ga" | "pso" | "grid";
}

export interface ComputeOptimizationRecommendation {
  model_applicability?: ModelDomainEvidence[];
  material_assessment?:{hardFeasible:boolean;softPenalty:number;supportRisk:boolean;supportAssessed:boolean};
  values: Record<string, number>;
  objectives: number[];
  prediction: number;
  feasible: boolean;
  constraint_residuals: Record<string, number>;
}

export interface ComputeOptimizationResult {
  domain_filter?: DomainFilter;
  task_id: string;
  state: "completed";
  method: string;
  direction: "minimize" | "maximize";
  objectives: string[];
  directions?: Array<"maximize" | "minimize">;
  objective_specs?: OptimizationObjective[];
  feature_names: string[];
  model_id: string;
  model_type: string;
  trials_completed: number;
  deterministic_seed: number;
  recommendations: ComputeOptimizationRecommendation[];
  /** 第 42 章：非支配解集，供二维/三维 Pareto 图使用。 */
  pareto_front: ComputeOptimizationRecommendation[];
}

/** 第 44–46 章：实验设计结果。 */
export interface ExperimentDesignPoint {
  uncertainty_source?:string;ranking_score?:number;strategy?:string;
  values: Record<string, number>;
  /** bayesian：期望改进。 */
  expected_improvement?: number;
  predicted_mean?: number;
  predicted_std?: number;
  /** active_learning：与已有实验的最小归一化距离（覆盖缺口）。 */
  coverage_gap?: number;
}

export interface ExperimentDesignResult {
  method: "doe" | "orthogonal" | "ccd" | "bayesian" | "active_learning";
  variables: string[];
  direction: "minimize" | "maximize";
  points: ExperimentDesignPoint[];
  notes: string[];
}

export interface ExperimentVariableRange {
  name: string;
  low: number;
  high: number;
}

export interface ExperimentDesignExisting {
  feature_names: string[];
  features: number[][];
  targets: number[];
}

/** 第 43 章：实验计划（experiments 表记录）。 */
export interface ExperimentPlanRecord {
  id: string;
  conversation_id: string | null;
  run_id: string | null;
  title: string;
  objective: string;
  /** `[{name, low?, high?, value?}]`；value 为优化推荐取值。 */
  variables_json: string;
  recommendation_json: string | null;
  state: "draft" | "proposed" | "accepted" | "rejected";
  created_at: string;
  updated_at: string;
}

/** 第 56 / 80 章：落库的科研报告。 */
export interface ReportRecord {
  id: string;
  kind: string;
  title: string;
  topic: string;
  format: "markdown" | "docx" | "pptx" | "pdf";
  content_markdown: string;
  dataset_id: string | null;
  knowledge_base_ids_json: string;
  metadata_json: string;
  created_at: string;
  updated_at: string;
}

export interface SaveReportRequest {
  kind: string;
  title: string;
  topic?: string;
  format: ReportRecord["format"];
  contentMarkdown: string;
  datasetId?: string | null;
  knowledgeBaseIds?: string[];
  metadata?: Record<string, unknown>;
}

/** 第 80 章：`prediction_tasks` / `optimization_tasks` 的语义记录。 */
export interface ComputeTaskRecord {
  id: string;
  kind: "prediction" | "optimization";
  background_task_id: string | null;
  dataset_id: string | null;
  model_id: string | null;
  direction: string | null;
  method: string | null;
  trials_requested: number | null;
  state: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  request_json: string;
  result_json: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExperimentPlanVariable {
  name: string;
  low?: number;
  high?: number;
  value?: number;
}

export interface ComputeOnnxPredictionResult {
  task_id: string;
  state: "completed";
  model_id: string;
  model_version: string;
  model_sha256: string;
  opset_version: number;
  operators: string[];
  input_schema: Array<{ name: string; type: string; shape: Array<number | null> }>;
  output_schema: Array<{ name: string; type: string; shape: Array<number | null> }>;
  preprocessing: { feature_names: string[]; means: number[]; scales: number[] };
  normalized_inputs: number[][];
  predictions: number[] | number[][];
  outputs: Record<string, unknown>;
  applicability_warnings: Array<{
    row: number;
    feature: string;
    index: number;
    value: number;
    min: number | null;
    max: number | null;
    code: string;
  }>;
  confidence: number[] | null;
  constraints: unknown[];
}

export function isDesktopRuntime() {
  return "__TAURI_INTERNALS__" in window;
}

export interface KnowledgeBaseRecord {
  id: string;
  name: string;
  description?: string;
  library_type?: string;
  tags?: string[];
  visibility?: string;
  embedding_model?: string;
  chunk_strategy?: string;
  created_at: string;
  updated_at: string;
}

export interface SourceDocumentRecord {
  id: string;
  knowledge_base_id: string;
  display_name: string;
  source_kind: string;
  active_version_id: string | null;
  file_size?: number;
  metadata?: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersionRecord {
  id: string;
  document_id: string;
  content_sha256: string;
  mime_type: string;
  parser: string;
  parser_version: string;
  chunk_policy_version: string;
  embedding_profile_id: string;
  embedding_model_id: string;
  embedding_dimension: number;
  expected_asset_count: number;
  expected_chunk_count: number;
  manifest_sealed: boolean;
  created_at: string;
  activated_at: string | null;
}

export interface KnowledgeBaseDeleteImpact {
  knowledge_base_id: string;
  name: string;
  document_count: number;
  version_count: number;
  chunk_count: number;
  asset_count: number;
  active_task_count: number;
}

export interface KnowledgeHealth {
  knowledge_base_count: number;
  document_count: number;
  active_document_count: number;
  version_count: number;
  chunk_count: number;
  indexed_chunk_count: number;
  active_task_count: number;
  processing_success_count: number;
  processing_failure_count: number;
  retrieval_count: number;
  average_retrieval_duration_ms: number | null;
  average_processing_duration_ms: number | null;
}

/** 每个知识库的文件数量、已索引文档、知识片段与已生成 Embedding 的片段数。 */
export interface KnowledgeBaseMetrics {
  knowledge_base_id: string;
  document_count: number;
  indexed_document_count: number;
  chunk_count: number;
  embedded_chunk_count: number;
}

export interface KnowledgeDatabaseConfig {
  host: string;
  port: number;
  database: string;
  username: string;
  ssl: boolean;
  vector_store: "postgresql_pgvector";
  embedding_model: string;
  vector_dimension: number;
  index_type: "hnsw" | "ivfflat";
}

export interface KnowledgeDatabaseHealth {
  configured: boolean;
  config: KnowledgeDatabaseConfig | null;
  connected: boolean;
  vector_extension: boolean;
  migration_version: number | null;
  message: string;
}

export interface PostgresKnowledgeBase {
  id: string;
  name: string;
  description?: string;
  library_type?: string;
  tags?: string[];
  visibility?: string;
  embedding_model?: string;
  chunk_strategy?: string;
  created_at: string;
  updated_at: string;
}

export interface PostgresDocumentImportRequest {
  knowledge_base_id: string;
  source_path: string;
}

export interface PostgresDocumentImportResponse {
  task_id: string;
  knowledge_base_id: string;
  document_id: string;
  version_id: string;
  chunk_count: number;
  asset_count: number;
  duplicate_content: boolean;
}

export interface PostgresDocumentQueuedResponse {
  task_id: string;
  knowledge_base_id: string;
  state: string;
  progress: number;
}

export interface PostgresKnowledgeSearchRequest {
  knowledge_base_id: string;
  query: string;
  limit: number;
  filters?: PostgresKnowledgeSearchFilters;
}

export interface PostgresKnowledgeSearchFilters {
  document_type?: string;
  material?: string;
  process?: string;
  property?: string;
  year?: number;
  tag?: string;
  source?: string;
}

export interface PostgresKnowledgeSearchHit {
  knowledge_base_id: string;
  chunk_id: string;
  version_id: string;
  document_id: string;
  document_name: string;
  text: string;
  source_location: Record<string, unknown>;
  rank: number;
  citation_number?: number;
}

export interface LiteratureSearchHit {
  citation_number?: number;
  knowledge_base_id?: string;
  document_id?: string;
  version_id?: string;
  chunk_id?: string;
  source_name: string;
  source_location?: Record<string, unknown>;
  title_path?: string;
  snippet?: string;
  text?: string;
  score?: number;
  rrf_score?: number;
  rerank_score?: number | null;
}
export interface LiteratureSearchResponse { success: boolean; mode?: string; degradation?: string; results?: LiteratureSearchHit[]; literature_results?: LiteratureSearchHit[]; }
export interface LiteratureSectionResponse { success: boolean; document?: string; section_title?: string; content?: string; part?: number; total_parts?: number; has_more?: boolean; results?: LiteratureSearchHit[]; error?: string; }

export interface PostgresCitation {
  audit_id: string;
  citation_number: number;
  source_state: string;
  hit: PostgresKnowledgeSearchHit;
}

export interface PostgresRerankRequest {
  query: string;
  rerank_profile_id: string;
  hits: PostgresKnowledgeSearchHit[];
}

export interface PostgresIngestionJob {
  id: string;
  knowledge_base_id: string;
  source_document_id: string | null;
  state: string;
  progress?: number;
  attempts: number;
  error_message: string | null;
  next_attempt_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PostgresProcessingFailure {
  id: string;
  job_id: string;
  error_code: string;
  error_message: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface PostgresDocument {
  id: string;
  knowledge_base_id: string;
  display_name: string;
  source_kind: string;
  source_path: string;
  content_sha256: string;
  active_version_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface PostgresKnowledgeChunk {
  id: string;
  document_id: string;
  document_name: string;
  version_id: string;
  ordinal: number;
  title_path: string;
  text: string;
  source_location: Record<string, unknown>;
}

export interface PostgresChunkEmbeddingInput {
  chunk_id: string;
  model_id: string;
  embedding: number[];
}

export interface PostgresVectorSearchRequest {
  knowledge_base_id: string;
  embedding: number[];
  limit: number;
}

export interface PostgresHybridSearchRequest {
  knowledge_base_id: string;
  query: string;
  embedding: number[];
  limit: number;
  rrf_k: number;
}

export interface PostgresWikiPage {
  id: string;
  knowledge_base_id: string;
  slug: string;
  title: string;
  body_markdown: string;
  source_document_id: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface PostgresWikiPageInput {
  knowledge_base_id: string;
  slug: string;
  title: string;
  body_markdown: string;
  source_document_id?: string | null;
  tags?: string[];
}

export interface PostgresWikiRevision {
  id: string;
  page_id: string;
  revision: number;
  title: string;
  body_markdown: string;
  created_at: string;
}

export interface PostgresKnowledgeEdge {
  id: string;
  knowledge_base_id: string;
  source_page_id: string | null;
  target_page_id: string | null;
  source_document_id: string | null;
  relation: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface PostgresTag {
  id: string;
  knowledge_base_id: string;
  name: string;
}

export interface PostgresKnowledgeEdgeInput {
  knowledge_base_id: string;
  source_page_id?: string | null;
  target_page_id?: string | null;
  relation: string;
  metadata?: Record<string, unknown>;
}

export interface BackgroundTask {
  id: string;
  kind: string;
  dataset_id?: string | null;
  state: "queued" | "running" | "waiting_external" | "paused" | "completed" | "failed" | "cancelled" | "interrupted";
  progress: number;
  attempt: number;
  error_code: string | null;
  cancel_requested: boolean;
  can_cancel: boolean;
  can_retry: boolean;
  created_at: string;
  updated_at: string;
  // ponytail: optional so existing task fixtures don't need updating; backend always returns them
  started_at?: string | null;
  finished_at?: string | null;
  file_name?: string | null;
}

export interface SchedulerProgressEvent {
  id: string;
  kind: string;
  state: BackgroundTask["state"];
  progress: number;
  attempt: number;
  error_code: string | null;
  cancel_requested: boolean;
  created_at: string;
  updated_at: string;
}

export type SourceLocation =
  | { kind: "pdf_page"; page: number; bbox: { x: number; y: number; width: number; height: number } | null }
  | { kind: "sheet_range"; sheet: string; range: string }
  | { kind: "heading"; path: string[] }
  | { kind: "text_offsets"; start: number; end: number };

export interface EvidenceChunk {
  knowledge_base_id: string;
  document_id: string;
  version_id: string;
  chunk_id: string;
  source_name: string;
  source_location: SourceLocation;
  text: string;
  lexical_rank: number | null;
  dense_rank: number | null;
  rrf_score: number;
  rerank_score: number | null;
}

export interface EvidenceAsset {
  id: string;
  kind: string;
  storage_key: string;
  media_type: string;
  source_location: SourceLocation | null;
}

export interface EvidenceItem {
  citation_number: number;
  chunk: EvidenceChunk;
  assets: EvidenceAsset[];
}

export interface EvidencePack {
  id: string;
  workspace_id: string;
  query: string;
  configuration: {
    knowledge_base_ids: string[];
    lexical_limit: number;
    dense_limit: number;
    candidate_limit: number;
    rrf_k: number;
    embedding_provider_profile_id: string;
    embedding_model_id: string;
    embedding_degradation?: string | null;
    rerank_provider_profile_id: string | null;
    rerank_model_id: string | null;
    rerank_degradation: string | null;
  };
  evidence: EvidenceItem[];
  created_at: string;
}

export interface ResolvedCitation {
  audit_id: string;
  citation_number: number;
  label: string;
  source_state: "active" | "inactive" | "deleted";
  chunk: EvidenceChunk;
  assets: EvidenceAsset[];
}

export interface LocalKnowledgeQueryRequest {
  query: string;
  knowledge_base_ids: string[];
  lexical_limit?: number;
  dense_limit?: number;
  candidate_limit?: number;
  rrf_k?: number;
  rerank_limit?: number;
  similarity_threshold?: number;
  degradation_policy?: "fallback" | "strict";
  filters?: PostgresKnowledgeSearchFilters;
}

export interface IndexRebuildRequest {
  provider_profile_id: string;
  model_id: string;
  dimension: number;
}

export interface IndexHealthReport {
  state: "healthy" | "degraded_flat" | "rebuild_required" | "rebuilding" | "failed";
  reason:
    | "missing_sidecar"
    | "corrupt_sidecar"
    | "watermark_diverged"
    | "model_changed"
    | "interrupted_build"
    | "low_disk"
    | "rebuild_failed"
    | "sqlite_invalid"
    | null;
  serving_mode: "hnsw" | "flat" | "unavailable";
  chunk_count: number;
  required_rebuild_bytes: number;
  available_disk_bytes: number | null;
  stale_temporary_count: number;
  rebuild_task_id: string | null;
}

export interface StorageHealth {
  database_ok: boolean;
  current_migration_version: number;
  latest_migration_version: number;
  database_size_bytes: number;
  reclaimable_bytes: number;
  available_disk_bytes: number | null;
}

export interface StoragePaths {
  app_data: string;
  documents: string;
  local_data: string;
  sqlite_database: string;
  knowledge_content: string;
  models: string;
  cache: string;
  logs: string;
  temp: string;
}

export interface DataDirectoryChange {
  pending_directory: string | null;
  message: string | null;
  environment_override: boolean;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string | null;
  update_available: boolean;
  release_url: string | null;
  download_url: string | null;
  source: string | null;
  published_at: string | null;
  checked_at: string;
}

export interface UpdateDownloadProgress {
  percent: number | null;
  downloaded_bytes: number;
  total_bytes: number | null;
}

export interface BackupSummary {
  external_dataset_count?: number|null;
  format_version: number;
  archive_path: string;
  database_bytes: number;
  content_file_count: number;
  content_bytes: number;
}

export type ConversationExportFormat = "markdown" | "json";

export interface ConversationExportSummary {
  format: ConversationExportFormat;
  output_path: string;
  message_count: number;
  bytes: number;
}

export interface DocumentImportRequest {
  source_path: string;
  knowledge_base: { mode: "existing"; id: string } | { mode: "create"; name: string };
  mineru_profile_id: string | null;
  embedding_profile_id: string;
  embedding_dimension: number;
}

export interface DocumentImportResponse {
  knowledge_base_id: string;
  document_id: string;
  version_id: string;
  ingest_attempt_id: string;
  task_id: string;
  duplicate_content: boolean;
}

export type KnowledgeBaseMergeMode = "new" | "existing";

export interface KnowledgeBaseMergeRequest {
  source_id: string;
  target_id: string;
  mode: KnowledgeBaseMergeMode;
  destination_name: string | null;
}

export interface KnowledgePreviewBlock {
  content: string;
  ordinal?: number;
  source_location?: Record<string, unknown> | null;
}

export interface KnowledgeStructuredPreviewBlock {
  kind: "heading" | "paragraph" | "list" | "table" | "formula" | "image";
  level?: number;
  text?: string;
  ordered?: boolean;
  items?: string[];
  rows?: string[][];
  source_location?: Record<string, unknown> | null;
}

export interface KnowledgePreviewSheet {
  name: string;
  html: string;
  truncated?: boolean;
}

export interface KnowledgePreviewPage {
  page: number;
  content: string;
}

export interface KnowledgeDocumentPreview {
  processed: boolean;
  document_name?: string | null;
  source_path?: string | null;
  mime_type?: string | null;
  updated_at?: string | null;
  source?: string | null;
  content?: string | null;
  blocks: KnowledgePreviewBlock[];
  structured_blocks?: KnowledgeStructuredPreviewBlock[];
  raw_data_url?: string | null;
  raw_sheets?: KnowledgePreviewSheet[];
  pages?: KnowledgePreviewPage[];
  metadata?: Record<string, unknown>;
}

export interface KnowledgeDocumentRaw {
  data_url: string;
  sheets: KnowledgePreviewSheet[];
}

export type ProviderKind = "open_ai_compatible" | "anthropic" | "qwen" | "deepseek" | "ollama" | "siliconflow" | "mineru";
export type ProviderCapability = "chat" | "embedding" | "rerank" | "document_parser" | "vllm" | "asr";

export type ProfileModelType = "chat" | "embedding" | "rerank" | "document_parser" | "vllm" | "asr";

export interface CatalogModelEntry {
  id: string;
  name: string;
  types?: string[];
  context_window?: number;
  max_output_tokens?: number;
  dimension?: number;
  input?: string[];
  reasoning?: boolean;
  source?: string;
}

export interface CatalogCredentialField {
  id: string;
  label: string;
  secret?: boolean;
}

export interface CatalogExtraField {
  id: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  secret?: boolean;
}

export interface CatalogProvider {
  id: string;
  label: string;
  labels?: Record<string, string>;
  description?: string;
  default_urls?: Record<string, string>;
  model_types?: string[];
  kind: ProviderKind;
  models?: CatalogModelEntry[];
  icon_svg?: string | null;
  credential_fields?: CatalogCredentialField[];
  extra_fields?: CatalogExtraField[];
}

export interface CredentialFieldView {
  name: string;
  label: string;
  secret: boolean;
  primary: boolean;
  configured: boolean;
}

export interface OllamaStatus {
  reachable: boolean;
  base_url: string;
  message?: string | null;
}

export interface OllamaModelTag {
  name: string;
  size?: number | null;
}

export interface OllamaDownloadProgress {
  task_id: string;
  model_name: string;
  status: string;
  progress: number;
  message: string;
}

export interface ProviderDebugOptions {
  temperature?: number;
  max_tokens?: number;
  similarity?: boolean;
}

export interface ProviderDebugInput {
  profile_id: string;
  input?: string | null;
  documents?: string[];
  options?: ProviderDebugOptions | null;
  file_name?: string | null;
  file_base64?: string | null;
  file_mime?: string | null;
}

export interface ProviderDebugResult {
  ok: boolean;
  elapsed_ms: number;
  request: Record<string, unknown>;
  raw_response: unknown;
  observations: Record<string, unknown>;
  error?: string | null;
}

export interface ModelUsageResource {
  id: string;
  name: string;
  bindings: string[];
}

export interface ModelUsageDetails {
  knowledge_bases: ModelUsageResource[];
  agents: ModelUsageResource[];
  long_term_memory: { bindings: string[] };
  knowledge_base_total: number;
  agent_total: number;
}

export interface ProviderProfileInput {
  id?: string;
  kind: ProviderKind;
  display_name: string;
  base_url: string;
  model_id?: string | null;
  credential_name?: string | null;
  enabled: boolean;
  model_type?: ProfileModelType | null;
  source?: "local" | "remote" | null;
  status?: "active" | "downloading" | "download_failed" | null;
  provider_id?: string | null;
  metadata_json?: string | null;
}

export interface ProviderProfileResponse {
  id: string;
  kind: ProviderKind;
  display_name: string;
  base_url: string;
  model_id: string | null;
  enabled: boolean;
  revision: number;
  secret_generation: number;
  secret_configured: boolean;
  model_type: ProfileModelType;
  source: "local" | "remote";
  status: "active" | "downloading" | "download_failed";
  metadata_json: string;
  capabilities?: Record<string, unknown> | null;
  default_for: string[];
}

export interface ProviderProbeResponse {
  ok: boolean;
  status_code: number | null;
  error_code: string | null;
  elapsed_ms: number;
}

export interface SecretStatus {
  configured: boolean;
}

export type SkillScope = "user";

export interface SkillSource {
  scope: SkillScope;
  path: string;
}

export interface SkillSummary {
  name: string;
  description: string;
  version: string;
  tags: string[];
  compatibility: string[];
  source: SkillSource;
  content_sha256: string;
  enabled: boolean;
}

export interface SkillLoadError {
  code: string;
  path: string;
  message: string;
}

export interface SkillCatalog {
  skills: SkillSummary[];
  errors: SkillLoadError[];
}

/** 第 53 章：页面内创建/编辑 Skill 的结构化输入；body 即 Agent 工作流程提示。 */
export interface SkillDraft {
  name: string;
  description: string;
  version?: string | null;
  tags: string[];
  tools: string[];
  knowledge_base?: string | null;
  agent_id?: string | null;
  model_id?: string | null;
  body: string;
}

export interface AgentPermissionRestrictions {
  allowFileAccess: boolean;
  allowShell: boolean;
  allowNetwork: boolean;
  allowDatabase: boolean;
  allowMcp: boolean;
  confirmDangerous: boolean;
}
export interface AgentProfileLimits {
  maxTurns: number;
  maxToolCalls: number;
  contextBudget: number;
  retries: number;
  recoveryRetries: number;
  runTimeoutSeconds: number;
}
export interface AgentProfileSummary {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  status: string;
  preset: boolean;
  systemPrompt: string;
  providerId: string | null;
  toolIds: string[];
  permissionRestrictions: AgentPermissionRestrictions;
  limits: AgentProfileLimits;
}
export interface AgentSchedule {
  id: string;
  workspaceId: string;
  expression: string;
  timezone: string;
  prompt: string;
  identity: string;
  recurring: boolean;
  durable: boolean;
  enabled: boolean;
  conversationId: string | null;
  agentId: string;
  nextRunAtUtc: string;
  lastSlotAtUtc: string | null;
  lastError: string | null;
  lastRunId: string | null;
  lastRunState: string | null;
}
export interface SaveAgentScheduleRequest {
  id?: string;
  conversationId: string;
  agentId: string;
  expression: string;
  timezone: string;
  prompt: string;
  enabled: boolean;
  recurring?: boolean;
}
export interface ToolCapabilitySummary { id: string; name: string; description: string; enabled: boolean; source: string; }

export type DomainTrust = "official_signed" | "third_party_unsigned";

export interface DomainManifestSummary {
  id: string;
  version: string;
  author: string;
  license: string;
  builtin_tool_allowlist: string[];
  mcp_recommendations: Array<{ id: string; transport: string; description: string }>;
  assets: Array<{ path: string; kind: string; sha256: string | null }>;
}

export interface DomainPackageRecord {
  id: string;
  version: string;
  path: string;
  package_sha256: string;
  trust: DomainTrust;
  manifest: DomainManifestSummary;
  installed_at: string;
  active: boolean;
}

export interface DomainInstallResult {
  package: DomainPackageRecord;
  replaced_active_version: string | null;
}

export interface DomainPackageImpact {
  package_id: string;
  version: string;
  active: boolean;
  tool_count: number;
  mcp_recommendation_count: number;
  asset_count: number;
}

export type McpTransportKind = "stdio" | "streamable_http" | "sse";

export interface McpServerSummary {
  id: string;
  display_name: string;
  server_id: string;
  transport: McpTransportKind;
  url: string | null;
  executable: string | null;
  args: string[];
  working_directory: string | null;
  inherited_env: string[];
  env_names: string[];
  timeout_ms: number;
  enabled: boolean;
  secret_configured: boolean;
  status: string;
  last_error: string | null;
  last_checked_at: string | null;
  tool_count: number;
}

export interface McpServerInput {
  id?: string | null;
  display_name: string;
  server_id: string;
  transport: McpTransportKind;
  url: string | null;
  executable: string | null;
  args: string[];
  working_directory: string | null;
  inherited_env: string[];
  replace_inherited_env?: boolean;
  env_values: Record<string, string>;
  bearer_token?: string;
  clear_bearer_token?: boolean;
  clear_environment_credentials?: boolean;
  timeout_ms: number;
  enabled: boolean;
}

export interface McpToolSummary {
  id: string;
  name: string;
  description: string;
  read_only: boolean;
  risk: "automatic" | "confirmation_required" | "dangerous";
}

export interface McpDiagnostic {
  code: string;
  message: string;
  suggested_action: string;
}

export interface McpResourceSummary {
  uri: string;
  name: string;
  description: string | null;
  mime_type: string | null;
}

export interface McpPromptSummary {
  name: string;
  description: string | null;
}

export interface McpHealth {
  status: "healthy" | "failed";
  server_name: string | null;
  server_version: string | null;
  tool_count: number;
  resource_count: number;
  prompt_count: number;
  tools: McpToolSummary[];
  /** 第 51 章：MCP 详情展示的 Resources / Prompts 条目。 */
  resources: McpResourceSummary[];
  prompts: McpPromptSummary[];
  error: string | null;
  diagnostic: McpDiagnostic | null;
  checked_at: string;
}

export interface DatabaseConnectionSummary {
  id: string;
  display_name: string;
  host: string;
  port: number;
  username: string;
  timeout_ms: number;
  enabled: boolean;
  secret_configured: boolean;
  last_checked_at: string | null;
  last_latency_ms: number | null;
  last_version: string | null;
  last_error: string | null;
}

export interface DatabaseConnectionInput {
  id?: string | null;
  display_name: string;
  host: string;
  port?: number;
  username: string;
  password?: string;
  timeout_ms?: number;
  enabled?: boolean;
}

export interface DatabaseQuerySubmitInput {
  connection_id: string;
  database?: string | null;
  sql: string;
  row_limit?: number;
}

export interface DatabaseQueryResult {
  task_id: string;
  connection_id: string;
  database_name: string;
  query_text: string;
  row_count: number;
  truncated: boolean;
  duration_ms: number;
  csv_path: string;
  columns: string[];
  rows: (string | null)[][];
  created_at: string;
}

export interface DatabaseQuerySummary {
  task_id: string;
  database_name: string;
  query_text: string;
  row_count: number;
  truncated: boolean;
  duration_ms: number;
  created_at: string;
}

export type FileDialogOptions = OpenDialogOptions;
export type NativeFileDragEvent = DragDropEvent;
export type SaveFileDialogOptions = SaveDialogOptions;

function call<T>(command: string, args?: Record<string, unknown>) {
  if (!isDesktopRuntime()) return Promise.reject(new Error("Desktop runtime is unavailable"));
  return invoke<T>(command, args);
}

export interface ResearchArtifact { id:string; projectId:string; kind:string; title:string; schemaVersion:string; contentSha256:string; state:string; sourceRunId:string|null; createdAt:string; payload?:Record<string,unknown>; }
export interface ResearchRun { id:string; title:string; kind:string; backgroundTaskId:string|null; state:string; progress:number; errorCode:string|null; origin:string; agentRunId:string|null; createdAt:string; }
export interface ResearchArtifactEdge { fromId:string; toId:string; relation:string; }
export interface ExperimentMeasurementInput { property:string; value:number; unit:string; method:string; uncertainty?:number|null; repeatCount?:number; measuredAt:string; note?:string; }
export interface RecordExperimentExecution { projectId:string; planId:string; sampleId:string; heatId?:string|null; batchId?:string|null; actualVariables:Record<string,number>; variableUnits:Record<string,string>; performedAt:string; method:string; sourceType:"measured"|"synthetic"|"literature"; note?:string; measurements:ExperimentMeasurementInput[]; }
export interface ExperimentExecution extends RecordExperimentExecution { id:string; replicate:number; reviewState:string; planArtifactId:string|null; measurements:(ExperimentMeasurementInput&{id:string})[]; reviews:{state:string;reviewer:string;reason:string;createdAt:string}[]; }
export interface ExperimentComparison { executionId:string;property:string;unit:string;prediction:number;actual:number;predictionMinusActual:number; }
export interface MaterialField { id:string;aliases:string[];role:string;canonicalUnit:string;valueType:string;nullable:boolean;min?:number|null;max?:number|null; }
export interface MaterialRegistry { schemaVersion:string;materialSystem:string;fields:MaterialField[];templates:unknown[]; }
export interface MaterialRule { id:string;name:string;severity:'hard'|'soft'|'support';enabled:boolean;penalty:number;provenance:{type:string;sourceRef:string;sourceVersion:string;reviewed:boolean;demonstration?:boolean};expression:{kind:'range';fieldId:string;unit:string;min?:number|null;max?:number|null}|{kind:'linear';coefficients:Record<string,number>;units:Record<string,string>;operator:'ge'|'le'|'eq';value:number}; }
export interface VersionedMaterialRule {version:number;rule:MaterialRule;}
export interface MaterialVariable {name:string;fieldId:string;unit:string;min:number;max:number;fixedValue?:number|null;}
export type Gray16Mapping = {mode:'full_range'} | {mode:'window';lower:number;upper:number};
export interface MicrostructureRasterInput {version:'microstructure-input.v1';format:'PNG'|'JPEG'|'TIFF';decodedBitDepth:8|16;colorModel:'gray'|'rgb';width:number;height:number;sourceExifOrientation:number;orientationPolicy:'ignore-exif';coordinateSystem:'raw-raster';alphaPolicy:'white-composite';iccPolicy:'unmanaged';grayscaleMapping:({version:'linear-u16.v1';rounding:'floor';lower:number;upper:number}&Gray16Mapping)|null}
export interface MicrostructureImage {id:string;projectId:string;sampleId:string;modality:string;sourceType:string;sourceSha256:string;width:number;height:number;metadata:Record<string,unknown>&{rasterInput?:MicrostructureRasterInput};createdAt:string}
export type ImagePoint=[number,number];
export interface MicrostructureAnnotation {calibration:{points:[ImagePoint,ImagePoint];distance:number;unit:string}|null;rois:{kind:'rectangle'|'polygon';points:ImagePoint[]}[];threshold:number;maskConfirmed:boolean}
export interface ImageAnnotationRecord {id:string;imageId:string;parameters:MicrostructureAnnotation&{scaleMicronsPerPixel:number|null};sha256:string}
export interface MicrostructureStatistics {algorithm:string;sourceSha256:string;scaleMicronsPerPixel:number|null;threshold:number;histogram:number[];metrics:Record<string,{value:number;unit:string;qualifiedName:string}>;regions:Record<string,number>[];reviewed:boolean;limitations:string[];rasterInput?:MicrostructureRasterInput}
export interface ImageAnalysis {id:string;taskId:string;annotationId:string;result:MicrostructureStatistics|null;error:string|null;reviewState:'accepted'|'rejected'|null;reviewNote:string|null;createdAt:string}

export type LiteratureMetadataProviderId='crossref'|'europe_pmc'|'openalex';
export interface DiscoveredLiterature {id:string;revisionId:string;metadata:{provider:string;externalId:string;doi:string|null;title:string;authors:string[];journal:string|null;year:number|null;abstractText:string|null;sourceUrl:string;license:string|null;fulltextState:string};retrievedAt:string;revisionSha256:string;alreadyExisted:boolean}
export interface LocalLiteratureEvidence {documentId:string;versionId:string;chunkId:string;chunkSha256?:string;source:string;quote:string;location:Record<string,unknown>}
export interface MaterialComputeAdapter {id:string;label:string;capability:string;mode:'file_import';inputSchemaVersion:string;outputSchemaVersion:string;requiresLicense:boolean;requiresUserApproval:boolean}
export interface ProductionReadProfile {connectionId:string;database:string;table:string;columns:string[];batchColumn:string;rowLimit:number}
export const desktop = {
  listMaterialComputeAdapters:()=>call<MaterialComputeAdapter[]>('list_material_compute_adapters'),
  importMaterialComputeFile:(request:{projectId:string;sourcePath:string;adapterId:string;softwareVersion:string;rightsBasis:string;rightsConfirmed:boolean;batch:string;inputConditions:Record<string,{value:number;unit:string}>;outputUnits:Record<string,string>})=>call<SteelDatasetRecord>('import_material_compute_file',{request}),
  saveDatabaseReadProfile:(request:ProductionReadProfile)=>call<string>('save_database_read_profile',{request}),
  listDatabaseReadProfiles:()=>call<{id:string;profile:ProductionReadProfile}[]>('list_database_read_profiles'),
  submitProductionDatasetQuery:(projectId:string,profileId:string,batch:string)=>call<BackgroundTask>('submit_production_dataset_query',{projectId,profileId,batch}),
  importProductionQuerySnapshot:(projectId:string,taskId:string)=>call<SteelDatasetRecord>('import_production_query_snapshot',{projectId,taskId}),
  getProductionQueryPreview:(id:string)=>call<{taskId:string;rowCount:number;columns:string[];previewRows:(string|null)[][];truncated:boolean;queryTime:string}|null>('get_production_query_preview',{id}),

  createLiteratureEvidenceDataset:(projectId:string)=>call<SteelDatasetRecord>("create_literature_evidence_dataset",{projectId}),
  listLiteratureContextSources:(projectId:string,offset=0)=>call<import('./literatureContextTypes').ContextPage<import('./literatureContextTypes').LiteratureContextSource>>('list_literature_context_sources',{projectId,offset}),
  listLiteratureExperimentalContexts:(projectId:string,evidenceArtifactId:string,offset=0)=>call<import('./literatureContextTypes').ContextPage<import('./literatureContextTypes').LiteratureContextRecord>>('list_literature_experimental_contexts',{projectId,evidenceArtifactId,offset}),
  archiveLiteratureExperimentalContext:(projectId:string,request:import('./literatureContextTypes').LiteratureContextRequest)=>call<import('./literatureContextTypes').LiteratureContextReceipt>('archive_literature_experimental_context',{projectId,request}),
  previewLiteratureEvidenceQuality:(projectId:string)=>call<EvidenceQualityPreview>('preview_literature_evidence_quality',{projectId}),
  archiveLiteratureEvidenceQuality:(projectId:string,expectedSha256:string)=>call<EvidenceQualityArchive>('archive_literature_evidence_quality',{projectId,expectedSha256}),
  searchPublicLiterature:(request:{provider?:LiteratureMetadataProviderId;query:string;cursor?:string|null;fromYear?:number|null;toYear?:number|null})=>call<BackgroundTask>('search_public_literature',{request}),
  listDiscoveredLiterature:(query:string,offset=0)=>call<DiscoveredLiterature[]>('list_discovered_literature',{query,offset}),
  getLiteratureDiscoveryResult:(id:string)=>call<{records:DiscoveredLiterature[];nextCursor:string|null;provider:string;sampleScope:string;query:string;fromYear:number|null;toYear:number|null}|null>('get_literature_discovery_result',{id}),
  attachDiscoveredLiterature:(projectId:string,id:string)=>call<void>('attach_discovered_literature',{projectId,id}),
  linkLiteratureFulltext:(request:{projectId:string;id:string;documentId:string;versionId:string;rightsBasis:string})=>call<void>('link_literature_fulltext',request),
  archiveReviewedLiteratureEvidence:(projectId:string,request:{documentId:string;versionId:string;chunkId:string;quote:string;field:string;value:number;unit:string;conclusion:string;doi:string|null})=>call<string>('archive_reviewed_literature_evidence',{projectId,request}),
  getProjectLiteratureEvidence:(projectId:string)=>call<Record<string,unknown>[]>('get_project_literature_evidence',{projectId}),
  searchLocalLiteratureEvidence:(query:string)=>call<LocalLiteratureEvidence[]>('search_local_literature_evidence',{query}),
  listLocalKnowledgeBases:()=>call<KnowledgeBaseRecord[]>('list_knowledge_bases'),
  createLocalKnowledgeBase:(name:string)=>call<KnowledgeBaseRecord>('create_knowledge_base',{name}),
  importLocalKnowledgeDocument:(request:DocumentImportRequest)=>call<DocumentImportResponse>('import_local_document',{request}),

  importMicrostructureImage:(request:{sourcePath:string;projectId:string;sampleId:string;modality:string;sourceType:string;magnification?:number|null;acquiredAt?:string|null;notes?:string;gray16Mapping?:Gray16Mapping})=>call<MicrostructureImage>('import_microstructure_image',{request}),
  listMicrostructureImages:(projectId:string,offset=0)=>call<MicrostructureImage[]>('list_microstructure_images',{projectId,offset}),
  getMicrostructurePreview:(id:string)=>call<number[]>('get_microstructure_preview',{id}),
  saveMicrostructureAnnotation:(imageId:string,request:MicrostructureAnnotation)=>call<ImageAnnotationRecord>('save_microstructure_annotation',{imageId,request}),
  getMicrostructureAnnotation:(imageId:string)=>call<ImageAnnotationRecord|null>('get_microstructure_annotation',{imageId}),
  analyzeMicrostructureImages:(projectId:string,annotationIds:string[])=>call<BackgroundTask>('analyze_microstructure_images',{projectId,annotationIds}),
  listMicrostructureAnalyses:(imageId:string)=>call<ImageAnalysis[]>('list_microstructure_analyses',{imageId}),
  reviewMicrostructureAnalysis:(id:string,state:'accepted'|'rejected',note:string)=>call<void>('review_microstructure_analysis',{id,state,note}),
  getMicrostructureTaskResult:(id:string)=>call<{images:{imageId:string;result?:MicrostructureStatistics;error?:string}[]}|null>('get_microstructure_task_result',{id}),

  listResearchManagedAssets:(projectId:string)=>call<ManagedInventory>('list_research_managed_assets',{projectId}),
  listResearchPackageIsolations:(offset:number)=>call<IsolationList>('list_research_package_isolations',{offset}),
  openResearchPackageIsolation:(isolationId:string,offset:number)=>call<IsolationView>('open_research_package_isolation',{isolationId,offset}),
  previewResearchManagedPackage:(request:ManagedSelection)=>call<ManagedPreview>('preview_research_managed_package',{request}),
  exportResearchManagedPackage:(request:ManagedSelection,expectedSha256:string)=>call<ManagedSaved|null>('export_research_managed_package',{request,expectedSha256}),
  inspectResearchManagedPackageFile:()=>call<ManagedSummary|null>('inspect_research_managed_package_file',{}),
  importResearchManagedPackageIsolated:(expectedSha256:string,confirmed:true)=>call<ManagedIsolation|null>('import_research_managed_package_isolated',{expectedSha256,confirmed}),
  previewResearchPackage:(projectId:string)=>call<PackagePreview>('preview_research_package',{projectId}),
  exportResearchPackage:(projectId:string,expectedSha256:string)=>call<PackageSaved|null>('export_research_package',{projectId,expectedSha256}),
  inspectResearchPackageFile:()=>call<PackageInspection|null>('inspect_research_package_file',{}),
  exportResearchManifest:(projectId:string)=>call<Record<string,unknown>>('export_research_manifest',{projectId}),
  listResearchWorkflowTemplates:(limit=50,offset=0)=>call<TemplateSummary[]>('list_research_workflow_templates',{limit,offset}),
  getResearchWorkflowTemplate:(id:string,revision:number)=>call<SavedTemplate>('get_research_workflow_template',{id,revision}),
  saveResearchWorkflowTemplate:(template:ResearchWorkflowTemplate,expectedRevision:number)=>call<SavedTemplate>('save_research_workflow_template',{template,expectedRevision}),
  previewResearchWorkflow:(request:FrozenInput & {templateId:string;templateRevision:number})=>call<WorkflowPreview>('preview_research_workflow',{request}),
  startResearchWorkflow:(request:FrozenInput & {templateId:string;templateRevision:number;dryRunSha256:string;nonce:string;confirmed:true})=>call<WorkflowRun>('start_research_workflow',{request}),
  listResearchWorkflows:(projectId:string,limit=25,offset=0)=>call<WorkflowRun[]>('list_research_workflows',{projectId,limit,offset}),
  getResearchWorkflow:(projectId:string,id:string)=>call<WorkflowRun>('get_research_workflow',{projectId,id}),
  generateResearchProjectReport:(projectId:string)=>call<ReportRecord>('generate_research_project_report',{projectId}),
  getResearchRunNavigation:(taskId:string)=>call<{projectId:string;conversationId:string|null;agentRunId:string|null;kind:string}>('get_research_run_navigation',{taskId}),
  createResearchDesignCandidatePlan:(projectId:string,taskId:string,index:number,title:string)=>call<ExperimentPlanRecord>('create_research_design_candidate_plan',{projectId,taskId,index,title}),
  recommendNextResearchExperiments:(request:{projectId:string;datasetId:string;property:string;variables:MaterialVariable[];strategy:'exploitation'|'exploration'|'balanced';budget:number;direction:'maximize'|'minimize';seed:number;minDistance?:number})=>call<BackgroundTask>('recommend_next_research_experiments',{request}),
  getExperimentReplicateStatistics:(projectId:string,planId:string)=>call<{property:string;unit:string;count:number;mean:number;stddev:number}[]>('get_experiment_replicate_statistics',{projectId,planId}),
  getMaterialRegistry:(projectId?:string)=>call<MaterialRegistry>('get_material_registry',{projectId}),
  suggestMaterialFields:(names:string[],projectId?:string)=>call<{fieldId:string;confidence:number;reason:string}[][]>('suggest_material_fields',{names,projectId}),
  listMaterialRules:(projectId:string)=>call<VersionedMaterialRule[]>('list_material_rules',{projectId}),
  saveMaterialRule:(projectId:string,rule:MaterialRule,expectedVersion:number)=>call<VersionedMaterialRule>('save_material_rule',{projectId,rule,expectedVersion}),
  previewMaterialRules:(projectId:string,variables:MaterialVariable[],selected:string[])=>call<Record<string,unknown>>('preview_material_rules',{projectId,variables,selected}),
  saveMaterialSchemaOverlay:(projectId:string,fields:MaterialField[],overrides:string[])=>call<number>('save_material_schema_overlay',{projectId,fields,overrides}),
  normalizeMaterialDataset:(request:{projectId:string;datasetId:string;mappings:{ordinal:number;fieldId:string;sourceUnit:string}[]})=>call<SteelDatasetRecord>('normalize_material_dataset',{request}),
  recordExperimentExecution:(request:RecordExperimentExecution)=>call<ExperimentExecution>("record_experiment_execution",{request}),
  listExperimentExecutions:(projectId:string,limit=25,offset=0)=>call<ExperimentExecution[]>("list_experiment_executions",{projectId,limit,offset}),
  reviewExperimentExecution:(id:string,state:string,reason:string,expectedState:string)=>call<ExperimentExecution>("review_experiment_execution",{id,state,reason,expectedState}),
  createResearchCandidatePlan:(projectId:string,artifactId:string,index:number,title:string)=>call<ExperimentPlanRecord>("create_research_candidate_plan",{projectId,artifactId,index,title}),
  findResearchTaskArtifact:(projectId:string,taskId:string)=>call<string|null>("find_research_task_artifact",{projectId,taskId}),
  compareExperimentPredictions:(id:string,artifactId:string,candidate:number)=>call<ExperimentComparison[]>("compare_experiment_predictions",{id,artifactId,candidate}),
  createMeasurementDatasetVersion:(request:{projectId:string;executionIds:string[];features:string[];properties:string[];parentDatasetId?:string|null})=>call<SteelDatasetRecord>("create_measurement_dataset_version",{request}),
  listResearchRuns: (projectId:string,limit=50,offset=0)=>call<ResearchRun[]>("list_research_runs",{projectId,limit,offset}),
  listResearchArtifacts: (projectId:string,limit=50,offset=0)=>call<ResearchArtifact[]>("list_research_artifacts",{projectId,limit,offset}),
  getResearchArtifact: (id:string)=>call<ResearchArtifact>("get_research_artifact",{id}),
  listResearchArtifactEdges: (projectId:string,limit=50,offset=0)=>call<ResearchArtifactEdge[]>("list_research_artifact_edges",{projectId,limit,offset}),
  saveResearchProject: (request: SaveResearchProject) => call<ResearchProject>("save_research_project", { request }),
  getResearchProject: (id: string) => call<ResearchProject>("get_research_project", { id }),
  listResearchProjects: (options: { search?: string; status?: string; limit?: number; offset?: number } = {}) => call<ResearchProject[]>("list_research_projects", options),
  archiveResearchProject: (id: string, archived: boolean) => call<ResearchProject>("archive_research_project", { id, archived }),
  attachResearchObject: (request: ResearchObjectRequest) => call<void>("attach_research_object", { request }),
  detachResearchObject: (request: ResearchObjectRequest) => call<void>("detach_research_object", { request }),
  listResearchProjectObjects: (projectId: string, limit = 50, offset = 0) => call<ResearchObject[]>("list_research_project_objects", { projectId, limit, offset }),
  listResearchAttachableObjects: (kind: ResearchObjectKind, search = "", limit = 50, offset = 0) => call<ResearchObject[]>("list_research_attachable_objects", { kind, search, limit, offset }),
  getResearchProjectSummary: (id: string) => call<ResearchSummary>("get_research_project_summary", { id }),
  getCurrentResearchProject: () => call<ResearchProject | null>("get_current_research_project"),
  setCurrentResearchProject: (id: string | null) => call<void>("set_current_research_project", { id }),

  listenFileDrop: (callback: (event: NativeFileDragEvent) => void) =>
    getCurrentWebview().onDragDropEvent((event) => callback(event.payload)),
  minimizeMainWindow: () => getCurrentWindow().minimize(),
  toggleMainWindowMaximize: () => getCurrentWindow().toggleMaximize(),
  closeMainWindow: () => getCurrentWindow().close(),
  isMainWindowMaximized: () => getCurrentWindow().isMaximized(),
  onMainWindowResized: (handler: () => void) => getCurrentWindow().onResized(handler),
  setNativeTheme: async (theme: "light" | "dark") => {
    if (!isDesktopRuntime()) return;
    try {
      await setNativeTheme(theme);
    } catch {
      // ignore
    }
    try {
      await getCurrentWindow().setTheme(theme);
    } catch {
      // ignore
    }
  },
  async initialize() {
    if (!isDesktopRuntime()) return;
    await invoke<void>("db_init");
  },
  getSetting: (key: string) => call<string | null>("get_setting", { key }),
  openFileDialog: (options?: FileDialogOptions) => openNativeDialog(options),
  saveExportFile: (filename: string, bytes: number[]) => call<{ path: string; bytes: number } | null>("save_export_file", { filename, bytes }),
  saveFileDialog: (options?: SaveFileDialogOptions) => saveNativeDialog(options),
  setSetting: (key: string, valueJson: string) =>
    call<void>("set_setting", { key, valueJson }),
  checkForUpdates: () => call<UpdateCheckResult>("check_for_updates"),
  downloadUpdateInstaller: (downloadUrl: string, version: string) =>
    call<string>("download_update_installer", { downloadUrl, version }),
  installDownloadedUpdate: (installerPath: string) =>
    call<void>("install_downloaded_update", { installerPath }),
  listenUpdateDownloadProgress: (handler: (progress: UpdateDownloadProgress) => void) =>
    listen<UpdateDownloadProgress>("update-download-progress", (event) => {
      if (event?.payload) handler(event.payload);
    }),
  reportBootTiming: (stage: string, elapsedMs: number) => call<void>("boot_timing", { stage, elapsedMs }),
  listConversations: () => call<Conversation[]>("list_conversations"),
  searchHistory: (request: {
    query: string;
    conversationId?: string;
    excludeCurrent?: boolean;
    limit?: number;
  }) => call<HistoryHit[]>("search_history", {
    query: request.query,
    conversationId: request.conversationId,
    excludeCurrent: request.excludeCurrent,
    limit: request.limit,
  }),
  createConversation: (title: string) =>
    call<Conversation>("create_conversation", { title }),
  forkConversationFromMessage: (messageId: string) =>
    call<Conversation>("fork_conversation_from_message", { messageId }),
  updateConversationTitle: (conversationId: string, title: string) =>
    call<void>("update_conversation_title", { conversationId, title }),
  updateConversationPinned: (conversationId: string, pinned: boolean) =>
    call<void>("update_conversation_pinned", { conversationId, pinned }),
  archiveConversation: (conversationId: string) =>
    call<void>("archive_conversation", { conversationId }),
  restoreConversation: (conversationId: string) =>
    call<void>("restore_conversation", { conversationId }),
  listArchivedConversations: () =>
    call<Conversation[]>("list_archived_conversations"),
  deleteConversationLocal: (conversationId: string) =>
    call<void>("delete_conversation_local", { conversationId }),
  listMessages: (conversationId: string) =>
    call<Message[]>("list_messages", { conversationId }),
  saveAgentFeedback: (input: {
    conversationId: string;
    messageId: string;
    rating: "up" | "down";
    reason?: string;
    content: string;
  }) =>
    call<{ ok: boolean; id: number; createdAt: string }>("save_agent_feedback", { input }),
  getAgentFeedback: (conversationId: string, messageId: string) =>
    call<{
      id: number;
      conversationId: string;
      messageId: string;
      rating: "up" | "down";
      reason: string | null;
      content: string;
      createdAt: string;
    } | null>("get_agent_feedback", { conversationId, messageId }),
  listMessagesPage: (
    conversationId: string,
    options?: { limit?: number; beforeRowid?: number; beforeCreatedAt?: string },
  ) =>
    call<MessagePage>("list_messages_page", {
      request: {
        conversationId,
        limit: options?.limit,
        beforeRowid: options?.beforeRowid,
        beforeCreatedAt: options?.beforeCreatedAt,
      },
    }),
  getAgentRun: (runId: string) =>
    call<AgentRunRecord | null>("get_agent_run", { runId }),
  exportConversation: (conversationId: string, outputPath: string, format: ConversationExportFormat) =>
    call<ConversationExportSummary>("export_conversation", { conversationId, outputPath, format }),
  getConversationDraft: (conversationId: string) =>
    call<string>("get_conversation_draft", { conversationId }),
  saveConversationDraft: (conversationId: string, content: string) =>
    call<void>("save_conversation_draft", { conversationId, content }),
  desktopAgentChat: (request: LocalAgentChatRequest) =>
    call<LocalAgentChatResponse>("desktop_agent_chat", { request }),
  searchLiterature: (request: { query: string; knowledgeBaseIds?: string[]; limit?: number }) =>
    call<LiteratureSearchResponse>("search_literature", { request: { query: request.query, knowledge_base_ids: request.knowledgeBaseIds ?? [], limit: request.limit ?? 20 } }),
  readLiteratureSection: (request: { query: string; documentHint?: string; chapterNumber?: number; knowledgeBaseIds?: string[]; limit?: number }) =>
    call<LiteratureSectionResponse>("read_literature_section", { request: { query: request.query, document_hint: request.documentHint ?? "", chapter_number: request.chapterNumber, knowledge_base_ids: request.knowledgeBaseIds ?? [], limit: request.limit ?? 8 } }),
  processLiterature: (payload: Record<string, unknown>) => call<Record<string, unknown>>("process_literature", { arguments: payload }),
  resolveAgentPermission: (permissionId: string, decision: PermissionDecision) =>
    call<void>("resolve_agent_permission", { permissionId, decision }),
  listPermissionRules: () => call<PermissionRuleRecord[]>("list_permission_rules"),
  revokePermissionRule: (ruleId: string) =>
    call<void>("revoke_permission_rule", { ruleId }),
  listenAgentEvents: (handler: (event: AgentEventEnvelope) => void) => {
    if (!isDesktopRuntime()) return Promise.resolve(() => undefined);
    return listen<AgentEventEnvelope>("agent-event", (event) => handler(event.payload));
  },
  listenAgentChildEvents: (handler: (event: AgentEventEnvelope) => void) => {
    if (!isDesktopRuntime()) return Promise.resolve(() => undefined);
    return listen<AgentEventEnvelope>("child-agent-event", (event) => handler(event.payload));
  },
  listenSchedulerProgress: (handler: (event: SchedulerProgressEvent) => void) => {
    if (!isDesktopRuntime()) return Promise.resolve(() => undefined);
    return listen<{ Progress: SchedulerProgressEvent }>("scheduler:progress", (event) => {
      const progress = event.payload.Progress;
      if (progress) handler(progress);
    });
  },
  replayAgentRun: (runId: string, afterSequence = 0) =>
    call<AgentEventEnvelope[]>("replay_agent_run", {
      request: { runId, afterSequence },
    }),
  cancelAgentRun: (runId: string, assistantMessageId?: string) =>
    call<RunCommandResult>("cancel_agent_run", {
      runId,
      assistantMessageId,
    }),
  steerAgentRun: (runId: string, message: string) =>
    call<void>("steer_agent_run", { runId, message }),
  followUpAgentRun: (runId: string, message: string) =>
    call<void>("follow_up_agent_run", { runId, message }),
  recoverAgentRuns: () => call<RecoveredRun[]>("recover_agent_runs"),
  listAgentChildTurns: (parentTurnId?: string) =>
    call<AgentChildTurnRecord[]>("list_agent_child_turns", { parentTurnId }),
  replayAgentChildTurn: (childTurnId: string, afterSequence = 0) =>
    call<AgentEventEnvelope[]>("replay_agent_child_turn", {
      request: { childTurnId, afterSequence },
    }),
  cancelAgentChildTurn: (childTurnId: string) =>
    call<ChildTurnCommandResult>("cancel_agent_child_turn", { childTurnId }),
  calculateSteelCarbonEquivalent: (request: {
    formula: CarbonEquivalentFormula;
    unit: CompositionUnit;
    composition: Record<string, number>;
  }) => call<CarbonEquivalentResult>("calculate_steel_carbon_equivalent", { request }),
  previewSteelDataset: (request: { sourcePath: string; sheet?: string }) =>
    call<DatasetPreview>("preview_steel_dataset", { request }),
  listSteelDatasets: () => call<SteelDatasetRecord[]>("list_steel_datasets"),
  saveSteelDataset: (request: {
    sourcePath: string;
    sheet?: string;
    mappings?: DatasetColumnMapping[];
  }) => call<SteelDatasetRecord>("save_steel_dataset", { request }),
  activateSteelDataset: (datasetId: string, review?: {sourceSha256:string;updatedAt:string}) =>
    call<SteelDatasetRecord>("activate_steel_dataset", { datasetId, ...(review ? {review} : {}) }),
  analyzeSteelDataset: (request: {
    datasetId: string;
    selectedColumns?: number[];
    outlierIqrMultiplier?: number;
    groupByColumn?: number;
    correlationColumns?: number[];
  }) => call<DatasetAnalysis>("analyze_steel_dataset", { request }),
  readSteelDatasetSeries: (request: {
    datasetId: string;
    columns: number[];
    maxRows?: number;
  }) => call<DatasetSeries>("read_steel_dataset_series", { request }),
  analyzeSteelDatasetMultivariate: (request: {
    datasetId: string;
    columns: number[];
    components?: number;
    clusters?: number;
  }) => call<MultivariateResult>("analyze_steel_dataset_multivariate", { request }),
  explainSteelModel: (request: {
    modelId: string;
    features: number[];
  }) => call<ShapExplanation>("explain_steel_model", { request }),
  cleanSteelDataset: (request: { datasetId: string; plan: SteelCleaningPlan }) =>
    call<CleanedSteelDataset>("clean_steel_dataset", { request }),
  trainSteelDataset: (request: TrainSteelDatasetRequest) =>
    call<BackgroundTask>("train_steel_dataset", { request }),
  getComputeTrainingResult: (id: string) =>
    call<ComputeTrainingResult | null>("get_compute_training_result", { id }),
  predictSteelModel: (request: {
    datasetId: string;
    trainingTaskId: string;
    featureValues?: number[];
    featureRows?: number[][];
    inputSchema?: Array<{ name: string; unit?: string | null }>;
  }) => call<BackgroundTask>("predict_steel_model", { request }),
  getComputePredictionResult: (id: string) =>
    call<ComputePredictionResult | null>("get_compute_prediction_result", { id }),
  hashOnnxModelFile: (path: string) =>
    call<string>("hash_onnx_model_file", { path }),
  registerSteelModel: (request: { taskId: string; lineageId?: string }) =>
    call<SteelModelRecord>("register_steel_model", { request }),
  listAllSteelModels: (limit = 100, offset = 0) =>
    call<SteelModelListPage>("list_all_steel_models", { limit, offset }),
  getSteelModelScientificCards: (id:string) => call<ScientificCardsResponse>("get_steel_model_scientific_cards",{id}),
  createExperimentPlan: (request: {
    source: "optimization" | "manual";
    title: string;
    objectiveNote?: string;
    variables: ExperimentPlanVariable[];
    recommendation?: Record<string, unknown>;
  }) => call<ExperimentPlanRecord>("create_experiment_plan", { request }),
  designExperiments: (request: {
    method: ExperimentDesignResult["method"];
    variables: ExperimentVariableRange[];
    levels?: number;
    count?: number;
    direction?: "minimize" | "maximize";
    seed?: number;
    existing?: ExperimentDesignExisting;
  }) => call<BackgroundTask>("design_experiments", { request }),
  getComputeDesignResult: (id: string) =>
    call<ExperimentDesignResult | null>("get_compute_design_result", { id }),
  listExperimentPlans: () => call<ExperimentPlanRecord[]>("list_experiment_plans"),
  setExperimentPlanState: (id: string, state: ExperimentPlanRecord["state"]) =>
    call<ExperimentPlanRecord>("set_experiment_plan_state", { id, state }),
  deleteExperimentPlan: (id: string) => call<void>("delete_experiment_plan", { id }),
  saveReport: (request: SaveReportRequest) => call<ReportRecord>("save_report", { request }),
  listReports: () => call<ReportRecord[]>("list_reports"),
  deleteReport: (id: string) => call<void>("delete_report", { id }),
  listComputeTasks: (kind: "prediction" | "optimization") =>
    call<ComputeTaskRecord[]>("list_compute_tasks", { kind }),
  setActiveSteelModel: (id: string) =>
    call<SteelModelRecord>("set_active_steel_model", { id }),
  deleteSteelModel: (id: string) => call<void>("delete_steel_model", { id }),
optimizeSteelProcess: (request: ComputeOptimizationRequest) =>
    call<BackgroundTask>("optimize_steel_process", { request }),
getComputeOptimizationResult: (id: string) =>
    call<ComputeOptimizationResult | null>("get_compute_optimization_result", { id }),
  predictOnnxModel: (request: {
    modelPath: string;
    modelSha256: string;
    manifest: Record<string, unknown>;
    features: number[][];
  }) => call<BackgroundTask>("predict_onnx_model", { request }),
  getComputeOnnxPredictionResult: (id: string) =>
    call<ComputeOnnxPredictionResult | null>("get_compute_onnx_prediction_result", { id }),
  listProviderProfiles: () => call<ProviderProfileResponse[]>("list_provider_profiles"),
  saveProviderProfile: (profile: ProviderProfileInput) =>
    call<ProviderProfileResponse>("save_provider_profile", { profile }),
  setDefaultProvider: (capability: ProviderCapability, profileId: string | null) =>
    call<void>("set_default_provider_profile", { capability, profileId }),
  testProviderProfile: (id: string, capability?: ProviderCapability) =>
    call<ProviderProbeResponse>(
      "test_provider_profile",
      capability ? { id, capability } : { id },
    ),
  setProviderSecret: (profileId: string, credentialName: string, value: string) =>
    call<SecretStatus>("secret_set", { profileId, credentialName, value }),
  deleteProviderSecret: (profileId: string, credentialName: string) =>
    call<SecretStatus>("secret_delete", { profileId, credentialName }),
  deleteProviderProfile: (id: string) => call<void>("delete_provider_profile", { id }),
  copyProviderProfile: (id: string, displayName?: string | null) =>
    call<ProviderProfileResponse>("copy_provider_profile", { id, displayName }),
  listModelProviderCatalog: (modelType?: ProfileModelType | null) =>
    call<CatalogProvider[]>("list_model_provider_catalog", { modelType: modelType ?? null }),
  resolveModelCatalog: (providerId: string | null, modelId: string, modelType: ProfileModelType) =>
    call<Record<string, unknown>>("resolve_model_catalog", {
      providerId,
      modelId,
      modelType,
    }),
  listOllamaDownloadTasks: () =>
    call<{ id: string; model_name: string; status: string; progress: number; message: string }[]>(
      "list_ollama_download_tasks",
    ),
  checkOllamaStatus: (baseUrl?: string | null) =>
    call<OllamaStatus>("check_ollama_status", { baseUrl: baseUrl ?? null }),
  listOllamaModels: (baseUrl?: string | null) =>
    call<OllamaModelTag[]>("list_ollama_models", { baseUrl: baseUrl ?? null }),
  downloadOllamaModel: (modelName: string, baseUrl?: string | null) =>
    call<void>("download_ollama_model", { modelName, baseUrl: baseUrl ?? null }),
  debugProviderProfile: (payload: ProviderDebugInput) =>
    call<ProviderDebugResult>("debug_provider_profile", { payload }),
  listProviderCredentialFields: (profileId: string) =>
    call<CredentialFieldView[]>("list_provider_credential_fields", { profileId }),
  setProviderAuxiliarySecret: (profileId: string, credentialName: string, value: string) =>
    call<SecretStatus>("set_provider_auxiliary_secret", { profileId, credentialName, value }),
  deleteProviderAuxiliarySecret: (profileId: string, credentialName: string) =>
    call<SecretStatus>("delete_provider_auxiliary_secret", { profileId, credentialName }),
  listenOllamaDownloadProgress: (handler: (progress: OllamaDownloadProgress) => void) =>
    listen<OllamaDownloadProgress>("ollama-download-progress", (event) => {
      if (event?.payload) handler(event.payload);
    }),
  listSkills: () => call<SkillCatalog>("list_skills"),
  createSkill: (draft: SkillDraft) =>
    call<SkillCatalog>("create_skill", { draft }),
  updateSkill: (name: string, draft: SkillDraft) =>
    call<SkillCatalog>("update_skill", { name, draft }),
  duplicateSkill: (name: string) => call<SkillCatalog>("duplicate_skill", { name }),
  deleteSkill: (name: string) => call<SkillCatalog>("delete_skill", { name }),
  setSkillEnabled: (name: string, enabled: boolean) =>
    call<SkillCatalog>("set_skill_enabled", { name, enabled }),
  listAgentProfiles: () => call<AgentProfileSummary[]>("list_agent_profiles"),
  listAgentProfilePresets: () => call<AgentProfileSummary[]>("list_agent_profile_presets"),
  saveAgentProfile: (profile: AgentProfileSummary) =>
    call<AgentProfileSummary>("save_agent_profile", { profile }),
  resetAgentProfile: (id: string) => call<AgentProfileSummary>("reset_agent_profile", { id }),
  deleteAgentProfile: (id: string) => call<void>("delete_agent_profile", { id }),
  listAgentSchedules: () => call<AgentSchedule[]>("list_agent_schedules"),
  saveAgentSchedule: (request: SaveAgentScheduleRequest) => call<AgentSchedule>("save_agent_schedule", { request }),
  deleteAgentSchedule: (id: string) => call<void>("delete_agent_schedule", { id }),
  setAgentScheduleEnabled: (id: string, enabled: boolean) => call<void>("set_agent_schedule_enabled", { id, enabled }),
  listToolCapabilities: () => call<ToolCapabilitySummary[]>("list_tool_capabilities"),
  setToolEnabled: (id: string, enabled: boolean) =>
    call<ToolCapabilitySummary[]>("set_tool_enabled", { id, enabled }),
  listDomainPackages: () => call<DomainPackageRecord[]>("list_domain_packages"),
  installDomainPackage: (sourcePath: string) =>
    call<DomainInstallResult>("install_domain_package", { sourcePath }),
  installBundledSteelPackage: () =>
    call<DomainInstallResult>("install_bundled_steel_package"),
  activateDomainPackage: (packageId: string, version: string) =>
    call<DomainPackageRecord>("activate_domain_package", { packageId, version }),
  previewRemoveDomainPackage: (packageId: string, version: string) =>
    call<DomainPackageImpact>("preview_remove_domain_package", { packageId, version }),
  removeDomainPackage: (packageId: string, version: string) =>
    call<void>("remove_domain_package", { packageId, version }),
  listMcpServers: () => call<McpServerSummary[]>("list_mcp_servers"),
  saveMcpServer: (server: McpServerInput) =>
    call<McpServerSummary>("save_mcp_server", { input: server }),
  checkMcpServer: (id: string) => call<McpHealth>("check_mcp_server", { id }),
  restartMcpServer: (id: string) => call<McpHealth>("restart_mcp_server", { id }),
  listMcpTools: (id: string) => call<McpToolSummary[]>("list_mcp_tools", { id }),
  deleteMcpServer: (id: string) => call<void>("delete_mcp_server", { id }),
  listDatabaseConnections: () =>
    call<DatabaseConnectionSummary[]>("list_database_connections"),
  saveDatabaseConnection: (input: DatabaseConnectionInput) =>
    call<DatabaseConnectionSummary>("save_database_connection", { input }),
  deleteDatabaseConnection: (id: string) =>
    call<void>("delete_database_connection", { id }),
  testDatabaseConnection: (id: string) =>
    call<string>("test_database_connection", { id }),
  listDatabases: (id: string) => call<string[]>("list_databases", { id }),
  listDatabaseTables: (id: string, databaseName?: string) =>
    call<string[]>("list_database_tables", { id, databaseName: databaseName ?? null }),
  submitDatabaseQuery: (input: DatabaseQuerySubmitInput) =>
    call<BackgroundTask>("submit_database_query", { input }),
  getDatabaseQueryResult: (taskId: string) =>
    call<DatabaseQueryResult | null>("get_database_query_result", { taskId }),
  listDatabaseQueryResults: () =>
    call<DatabaseQuerySummary[]>("list_database_query_results"),
  listKnowledgeBases: () => call<KnowledgeBaseRecord[]>("list_postgres_knowledge_bases"),
  createKnowledgeBase: (input: { name: string; description?: string; library_type?: string; tags?: string[]; visibility?: string; embedding_model?: string; chunk_strategy?: string }) =>
    call<KnowledgeBaseRecord>("create_postgres_knowledge_base", { input }),
  renameKnowledgeBase: (id: string, name: string) =>
    call<KnowledgeBaseRecord>("rename_postgres_knowledge_base", { id, name }),
  updateKnowledgeBaseSettings: (id: string, input: { name: string; description?: string; library_type?: string; tags?: string[]; visibility?: string; embedding_model?: string; chunk_strategy?: string }) =>
    call<KnowledgeBaseRecord>("update_postgres_knowledge_base_settings", { id, input }),
  previewDeleteKnowledgeBase: (id: string) =>
    call<KnowledgeBaseDeleteImpact>("preview_delete_postgres_knowledge_base", { id }),
  deleteKnowledgeBaseConfirmed: (id: string) =>
    call<void>("delete_postgres_knowledge_base", { id }),
  listKnowledgeDocuments: (knowledgeBaseId: string) =>
    call<SourceDocumentRecord[]>("list_postgres_documents", { knowledgeBaseId }),
  listDocumentVersions: (documentId: string) =>
    call<DocumentVersionRecord[]>("list_postgres_document_versions", { documentId }),
  renameKnowledgeDocument: (id: string, displayName: string) =>
    call<SourceDocumentRecord>("rename_postgres_document", { documentId: id, displayName }),
  deleteKnowledgeDocument: (id: string) =>
    call<void>("delete_postgres_document", { documentId: id }),
  mergeKnowledgeBases: (request: KnowledgeBaseMergeRequest) =>
    call<KnowledgeBaseRecord>("merge_postgres_knowledge_bases", { request }),
  getKnowledgeDocumentPreview: (documentId: string) =>
    call<KnowledgeDocumentPreview>("get_postgres_document_preview", { documentId }),
  updatePostgresDocumentMetadata: (documentId: string, metadata: Record<string, unknown>) =>
    call<void>("update_postgres_document_metadata", { documentId, metadata }),
  getKnowledgeDocumentRaw: (documentId: string) =>
    call<KnowledgeDocumentRaw>("get_postgres_document_raw", { documentId }),
  exportPostgresDocument: (documentId: string, destination: string) =>
    call<void>("export_postgres_document", { documentId, destination }),
  getBackgroundTask: (id:string) => call<BackgroundTask>("get_background_task",{id}),
  listBackgroundTasks: () => call<BackgroundTask[]>("list_background_tasks"),
  cancelBackgroundTask: (id: string) =>
    call<BackgroundTask>("cancel_background_task", { id }),
  retryBackgroundTask: (id: string) =>
    call<BackgroundTask>("retry_background_task", { id }),
  rebuildKnowledgeIndex: (request: IndexRebuildRequest) =>
    call<string>("rebuild_knowledge_index", { request }),
  getIndexHealth: (request: IndexRebuildRequest) =>
    call<IndexHealthReport>("get_index_health", { request }),
  queryLocalKnowledge: (request: LocalKnowledgeQueryRequest) =>
    call<EvidencePack>("query_local_knowledge", { request }),
  resolveKnowledgeCitation: (auditId: string, citationNumber: number) =>
    call<PostgresCitation | null>("resolve_postgres_citation", { auditId, citationNumber }).then((citation) => {
      if (!citation) return null;
      const hit = citation.hit;
      return {
        audit_id: citation.audit_id,
        citation_number: citation.citation_number,
        label: hit.document_name,
        source_state: citation.source_state as ResolvedCitation["source_state"],
        chunk: {
          knowledge_base_id: hit.knowledge_base_id,
          document_id: hit.document_id,
          version_id: hit.version_id,
          chunk_id: hit.chunk_id,
          source_name: hit.document_name,
          source_location: hit.source_location as SourceLocation,
          text: hit.text,
          lexical_rank: null,
          dense_rank: null,
          rrf_score: hit.rank,
          rerank_score: null,
        },
        assets: [],
      };
    }),
  getKnowledgeHealth: () => call<KnowledgeHealth>("get_postgres_knowledge_health"),
  getKnowledgeBaseMetrics: () => call<KnowledgeBaseMetrics[]>("get_postgres_knowledge_base_metrics"),
  testKnowledgeDatabase: (config: KnowledgeDatabaseConfig, password: string) =>
    call<KnowledgeDatabaseHealth>("test_knowledge_database", { config, password }),
  configureKnowledgeDatabase: (config: KnowledgeDatabaseConfig, password: string) =>
    call<KnowledgeDatabaseHealth>("configure_knowledge_database", { config, password }),
  initializeKnowledgeDatabase: () =>
    call<KnowledgeDatabaseHealth>("initialize_knowledge_database"),
  getKnowledgeDatabaseHealth: () =>
    call<KnowledgeDatabaseHealth>("get_knowledge_database_health"),
  disconnectKnowledgeDatabase: () => call<void>("disconnect_knowledge_database"),
  listPostgresKnowledgeBases: () =>
    call<PostgresKnowledgeBase[]>("list_postgres_knowledge_bases"),
  createPostgresKnowledgeBase: (input: { name: string; description?: string; library_type?: string; tags?: string[]; visibility?: string; embedding_model?: string; chunk_strategy?: string }) =>
    call<PostgresKnowledgeBase>("create_postgres_knowledge_base", { input }),
  importPostgresDocument: (request: PostgresDocumentImportRequest) =>
    call<PostgresDocumentQueuedResponse>("import_postgres_document", { request }),
  importPostgresDirectory: (knowledgeBaseId: string, directoryPath: string) =>
    call<PostgresDocumentQueuedResponse[]>("import_postgres_directory", { knowledgeBaseId, directoryPath }),
  searchPostgresKnowledge: (request: PostgresKnowledgeSearchRequest) =>
    call<PostgresKnowledgeSearchHit[]>("search_postgres_knowledge", { request }),
  storePostgresChunkEmbeddings: (modelId: string, embeddings: PostgresChunkEmbeddingInput[]) =>
    call<number>("store_postgres_chunk_embeddings", { modelId, embeddings }),
  embedPostgresDocument: (request: { version_id: string; embedding_profile_id: string }) =>
    call<number>("embed_postgres_document", { request }),
  searchPostgresVectors: (request: PostgresVectorSearchRequest) =>
    call<PostgresKnowledgeSearchHit[]>("search_postgres_vectors", { request }),
  searchPostgresHybrid: (request: PostgresHybridSearchRequest) =>
    call<PostgresKnowledgeSearchHit[]>("search_postgres_hybrid", { request }),
  resolvePostgresCitation: (auditId: string, citationNumber: number) =>
    call<PostgresCitation | null>("resolve_postgres_citation", { auditId, citationNumber }),
  rerankPostgresKnowledge: (request: PostgresRerankRequest) =>
    call<PostgresKnowledgeSearchHit[]>("rerank_postgres_knowledge", { request }),
  listPostgresIngestionJobs: (knowledgeBaseId: string) =>
    call<PostgresIngestionJob[]>("list_postgres_ingestion_jobs", { knowledgeBaseId }),
  listPostgresProcessingFailures: (jobId: string) =>
    call<PostgresProcessingFailure[]>("list_postgres_processing_failures", { jobId }),
  retryPostgresIngestionJob: (jobId: string) =>
    call<PostgresIngestionJob>("retry_postgres_ingestion_job", { jobId }),
  cancelPostgresIngestionJob: (jobId: string) =>
    call<PostgresIngestionJob>("cancel_postgres_ingestion_job", { jobId }),
  listPostgresDocuments: (knowledgeBaseId: string) =>
    call<PostgresDocument[]>("list_postgres_documents", { knowledgeBaseId }),
  listPostgresKnowledgeChunks: (knowledgeBaseId: string) =>
    call<PostgresKnowledgeChunk[]>("list_postgres_knowledge_chunks", { knowledgeBaseId }),
  deletePostgresDocument: (documentId: string) =>
    call<void>("delete_postgres_document", { documentId }),
  reparsePostgresDocument: (documentId: string) =>
    call<PostgresDocumentQueuedResponse>("reparse_postgres_document", { documentId }),
  movePostgresDocument: (documentId: string, targetKnowledgeBaseId: string) =>
    call<PostgresDocument>("move_postgres_document", { documentId, targetKnowledgeBaseId }),
  listPostgresWikiPages: (knowledgeBaseId: string) =>
    call<PostgresWikiPage[]>("list_postgres_wiki_pages", { knowledgeBaseId }),
  createPostgresWikiPage: (input: PostgresWikiPageInput) =>
    call<PostgresWikiPage>("create_postgres_wiki_page", { input }),
  updatePostgresWikiPage: (pageId: string, title: string, bodyMarkdown: string, tags?: string[], sourceDocumentId?: string | null) =>
    call<PostgresWikiPage>("update_postgres_wiki_page", {
      pageId,
      title,
      bodyMarkdown,
      tags,
      sourceDocumentId: sourceDocumentId ?? null,
    }),
  listPostgresWikiRevisions: (pageId: string) =>
    call<PostgresWikiRevision[]>("list_postgres_wiki_revisions", { pageId }),
  restorePostgresWikiRevision: (pageId: string, revision: number) =>
    call<PostgresWikiPage>("restore_postgres_wiki_revision", { pageId, revision }),
  listPostgresKnowledgeEdges: (knowledgeBaseId: string) =>
    call<PostgresKnowledgeEdge[]>("list_postgres_knowledge_edges", { knowledgeBaseId }),
  listPostgresTags: (knowledgeBaseId: string) =>
    call<PostgresTag[]>("list_postgres_tags", { knowledgeBaseId }),
  listPostgresWikiPageTags: (pageId: string) =>
    call<PostgresTag[]>("list_postgres_wiki_page_tags", { pageId }),
  setPostgresWikiPageTags: (pageId: string, names: string[]) =>
    call<PostgresTag[]>("set_postgres_wiki_page_tags", { pageId, names }),
  createPostgresKnowledgeEdge: (input: PostgresKnowledgeEdgeInput) =>
    call<PostgresKnowledgeEdge>("create_postgres_knowledge_edge", { input }),
  deletePostgresKnowledgeEdge: (edgeId: string) =>
    call<void>("delete_postgres_knowledge_edge", { edgeId }),
  getStorageHealth: () => call<StorageHealth>("get_storage_health"),
  diagnoseComputeWorker: () => call<{
    state: "ready" | "degraded" | "unavailable"; errorCode?: string;
    workerVersion?: string; protocolVersion?: string; networkUsed: boolean;
    dependencies?: {name:string;status:string;version:string|null;errorCode:string|null}[];
    features?: Record<string,boolean>;
  }>("diagnose_compute_worker"),
  getStoragePaths: () => call<StoragePaths>("get_storage_paths"),
  openStoragePath: (kind: keyof StoragePaths) => call<void>("open_storage_path", { kind }),
  clearStorageCache: (kind: "cache" | "temp") => call<number>("clear_storage_cache", { kind }),
  changeDataDirectory: (directory: string) =>
    call<DataDirectoryChange>("change_data_directory", { directory }),
  getDataDirectoryChange: () => call<DataDirectoryChange>("get_data_directory_change"),
  cancelDataDirectoryChange: () => call<void>("cancel_data_directory_change"),
  restartForDataDirectory: () => call<void>("restart_for_data_directory"),
  exportDiagnostics: (lastErrorKind?: string) =>
    call<Record<string, unknown>>("export_diagnostics", lastErrorKind ? { lastErrorKind } : undefined),
  writeDiagnosticsExport: (outputPath: string, lastErrorKind?: string) =>
    call<void>("write_diagnostics_export", { outputPath, lastErrorKind }),
  createBackup: (archivePath: string) =>
    call<BackupSummary>("create_backup_archive", { archivePath }),
  previewBackup: (archivePath: string) =>
    call<BackupSummary>("preview_backup_archive", { archivePath }),
  restoreBackup: (archivePath: string) =>
    call<BackupSummary>("restore_backup_archive", { archivePath }),
};
