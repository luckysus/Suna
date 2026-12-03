import type { DesktopSource } from "../desktop/api";

/**
 * SSE payload types emitted by the backend on /api/agent/stream.
 *
 * Single source of truth for every stream consumer (useAgentRuntime for the
 * main chat, useAgentStream for the knowledge assistant). Mirrors the dict
 * literals yielded by backend/services/agent_streaming.py, backend/agent/
 * streaming.py and backend/agent/runtime.py — keep it in sync with those.
 * scripts/test-agent-sse-contract.mjs enforces that both hooks stay aligned.
 */
export const AGENT_SSE_PAYLOAD_TYPES = [
  "started",
  "heartbeat",
  "tool_progress",
  "tool_progress_update",
  "direct_stream",
  "stream_fallback",
  "workflow",
  "workflow_progress",
  "node_completed",
  "plan",
  "evidence",
  "agent_event",
  "event_gap",
  "web_sources",
  "answer_delta",
  "answer_done",
  "interaction_settled",
  "final",
] as const;

export type AgentSSEPayloadType = (typeof AGENT_SSE_PAYLOAD_TYPES)[number];

export interface AgentSSEPayload {
  type: AgentSSEPayloadType;
  [key: string]: unknown;
}

/**
 * Loose view for dispatchers that read payload fields untyped. `type` stays
 * checked against the union, so a stale or misspelled event name fails `tsc`.
 * It is optional because the SSE reader hands over whatever parsed, and the
 * dispatchers guard with `payload?.type` before use.
 */
export type AgentSSEDispatchPayload = { type?: AgentSSEPayloadType } & Record<string, any>;

export interface AgentPlanStep {
  step_id: string;
  title: string;
  description?: string;
  tool_name?: string | null;
  status: string;
  summary?: string;
  error?: string | null;
}

export interface AgentToolCall {
  call_id: string;
  action_id: string;
  tool_name: string;
  user_id?: number;
  title?: string;
  permission: "auto" | "confirm" | "danger" | string;
  arguments: Record<string, unknown>;
  status: string;
  started_at?: string | null;
  ended_at?: string | null;
  duration_ms?: number | null;
  result_summary?: string;
  error?: string | null;
  cache_hit?: boolean;
  retry_count?: number;
  artifact_ref?: string;
  remote_job_id?: string;
  namespace?: string;
  metadata?: Record<string, unknown>;
}

export interface AgentEvidence {
  evidence_id: string;
  type: string;
  title: string;
  source_id?: string;
  source_label?: string;
  content?: string;
  score?: number | null;
  evidence_level?: "direct" | "indirect" | "empirical" | "predicted" | "generated" | string;
  metadata?: Record<string, unknown>;
}

export interface AgentRecommendation {
  title: string;
  category?: string;
  summary?: string;
  details?: Record<string, unknown>;
  risks?: string[];
  evidence_ids?: string[];
}

export interface AgentVerification {
  status?: string;
  decision?: string;
  issues?: string[];
  confidence: "high" | "medium" | "low" | string;
  citation_count: number;
  missing_citations: string[];
  numeric_warnings: string[];
  unsupported_claims: string[];
  summary: string;
  dimensions?: Record<string, string>;
  check_details?: Record<string, unknown>;
}

export interface AgentResearchGoal {
  goal_id: string;
  run_id: string;
  user_id: number;
  session_id: string;
  material_system: string;
  objective: string;
  target_properties: Record<string, unknown>;
  constraints: Record<string, unknown>;
  assumptions: string[];
  missing_information: string[];
  status: string;
}

export interface AgentResearchTask {
  task_id: string;
  agent_id: string;
  objective: string;
  status: string;
  dependencies: string[];
  parallel_group?: string | null;
  error?: string;
}

export interface AgentResearchResult {
  task_id: string;
  agent_id: string;
  status: string;
  provenance: string;
  evidence_refs: string[];
  uncertainty: string;
  missing_information: string[];
  error?: string;
}

export interface AgentResearchDecision {
  decision_id: string;
  chosen_option: string;
  rationale: string;
  evidence_refs: string[];
  uncertainty: string;
  next_actions: string[];
}

export interface AgentResearchSnapshot {
  goal: AgentResearchGoal;
  plan: {
    plan_id: string;
    goal_id: string;
    version: number;
    status: string;
    steps: AgentResearchTask[];
  };
  tasks: AgentResearchTask[];
  results: AgentResearchResult[];
  evidence: Array<{
    bundle_id: string;
    claims: string[];
    source_refs: string[];
    evidence_level: string;
  }>;
  decisions: AgentResearchDecision[];
  verification_issues: Array<{
    code: string;
    severity: string;
    message: string;
    recommended_action?: string;
  }>;
  available_capabilities: string[];
  todo?: AgentResearchTodo;
  current_action: string;
  next_actions: string[];
  status: string;
  replan_count: number;
}

export interface AgentResearchTodoItem {
  id: string;
  content: string;
  status: "pending" | "in_progress" | "completed" | "blocked";
  task_ref: string;
  updated_at: string;
}

export interface AgentResearchTodo {
  items: AgentResearchTodoItem[];
  reminder: string;
  updated_at: string;
}

export interface AgentTokenCalibration {
  input_tokens: number;
  request_bytes: number;
  cjk_bytes: number;
}

export interface AgentTokenEstimationState {
  scope: string;
  calibration: AgentTokenCalibration | null;
  anchor: (AgentTokenCalibration & {
    message_count: number;
    messages_hash: string;
    tools_hash: string;
  }) | null;
}

export interface AgentMemory {
  session_id: string;
  snapshot_version: number;
  token_estimation?: AgentTokenEstimationState | null;
  target_yield?: number | null;
  target_tensile?: number | null;
  target_elongation?: number | null;
  steel_mark?: string;
  steel_grade?: string;
  last_intent?: string;
  last_filters?: Record<string, unknown>;
  last_tool_summaries?: string[];
  constraints?: Record<string, unknown>;
  notes?: string[];
  updated_at?: string;
}

export interface AgentIntent {
  intent_type: string;
  domain: string;
  risk_level: string;
  needs_evidence: boolean;
  needs_tools: string[];
  missing_slots: string[];
  answer_policy: string;
  reason: string;
  /** 鎰忓浘缃俊搴?0-1 */
  confidence?: number;
  routing_flags?: Record<string, boolean>;
}

export interface AgentWorkflowTrace {
  route: string;
  tools_selected: string[];
  tools_skipped: string[];
  evidence_policy: string;
  answer_policy: string;
  model_provider: string;
  model_name: string;
  notes: string[];
}

export interface AgentWorkflowNode {
  node_id: string;
  type: string;
  title: string;
  description?: string;
  status: string;
  started_at?: string | null;
  ended_at?: string | null;
  duration_ms?: number | null;
  inputs_summary?: string;
  outputs_summary?: string;
  tool_name?: string | null;
  evidence_count?: number;
  error?: string | null;
  metadata?: Record<string, unknown>;
}

export interface AgentWorkflowEdge {
  source: string;
  target: string;
  label?: string;
}

export interface AgentWorkflowRun {
  run_id: string;
  state: string;
  nodes: AgentWorkflowNode[];
  edges: AgentWorkflowEdge[];
  events: Array<Record<string, unknown>>;
  summary?: string;
  started_at?: string;
  ended_at?: string | null;
}

export interface AgentModelConfigSummary {
  profile_id?: string | null;
  provider: string;
  base_url: string;
  model_name: string;
  has_api_key: boolean;
  context_window?: import("../types/modelContext").ResolvedContextWindow | null;
}

export interface AgentQueryRewrite {
  original_query: string;
  normalized_query: string;
  contextual_query?: string;
  rewritten_query: string;
  retrieval_query: string;
  changed: boolean;
  mode: string;
  reason: string;
  alias_queries?: string[];
  multi_queries?: string[];
  hyde_used?: boolean;
  step_back_query?: string;
  decomposed_queries?: string[];
  trace?: Record<string, unknown>;
}

export interface AgentPlanStepPreview {
  title?: string;
  tool_name?: string;
  description?: string;
}

export interface AgentPendingConfirmation {
  action_id: string;
  tool_name: string;
  title: string;
  permission: string;
  arguments: Record<string, unknown>;
  warning?: string;
  plan_steps?: AgentPlanStepPreview[];
}

export interface AgentQuestionOrigin {
  knowledge_base_id: string;
  document_id?: string;
  suggestion_set_id?: string;
  question_id?: string;
}

export interface AgentSuggestedQuestion {
  id: string;
  question: string;
  source: "llm" | "document" | "faq" | "curated";
  knowledge_base_id?: string | null;
  knowledge_base_name?: string | null;
  document_id?: string | null;
}

export type AgentSuggestedQuestionStatus = "generating" | "ready" | "degraded" | "failed" | "suppressed";

export interface AgentSuggestedQuestionSet {
  id: string;
  run_id: string;
  session_id: string;
  placement: "after_answer";
  status: AgentSuggestedQuestionStatus;
  questions: AgentSuggestedQuestion[];
  can_refresh: boolean;
  locale: string;
  model: string;
  error_kind: string;
  created_at: string;
  updated_at: string;
}

export interface AgentExecutionState {
  status: string;
  is_active: boolean;
  recovering: boolean;
  recoverable: boolean;
  reason: string;
  recovery_count: number;
  phase?: "running" | "cancelling" | "finalizing" | "recovering" | "waiting_user" | "blocked" | "interrupted" | "finished" | "unknown";
  is_finished?: boolean;
  response_ready?: boolean;
}

export type AgentChatMode = "quick" | "agent";

export interface AgentResponse {
  desktop_sources?: DesktopSource[];
  chat_mode?: AgentChatMode;
  run_id: string;
  session_id: string;
  trace_id?: string | null;
  environment?: string | null;
  client_request_id?: string | null;
  status: string;
  execution_status?: string;
  quality_status?: "passed" | "failed" | "not_evaluated" | string;
  execution?: AgentExecutionState | null;
  answer: string;
  /** 当前回答需要用户补充的必要信息，不是回答后的推荐追问。 */
  follow_up_questions: string[];
  input_action_id?: string | null;
  interaction_receipt?: { action_id: string; status: string; decision: { approved?: boolean; allow_in_session?: boolean; answer?: string }; run_id: string; error?: string; replayed?: boolean } | null;
  /** 回答后的可选推荐追问；独立于 follow_up_questions。 */
  suggested_questions?: AgentSuggestedQuestion[];
  suggested_question_set_id?: string | null;
  plan_steps: AgentPlanStep[];
  tool_calls: AgentToolCall[];
  evidence: AgentEvidence[];
  web_sources?: AgentWebSource[];
  recommendations: AgentRecommendation[];
  verification: AgentVerification;
  memory: AgentMemory;
  pending_confirmations: AgentPendingConfirmation[];
  intent: AgentIntent;
  workflow_trace: AgentWorkflowTrace;
  workflow: AgentWorkflowRun;
  llm_config: AgentModelConfigSummary;
  query_rewrite?: AgentQueryRewrite;
  research?: AgentResearchSnapshot | null;
  agentEvents?: AgentRunEvent[];
}

export interface AgentWebSource {
  index: number;
  title: string;
  url: string;
  author?: string;
  site?: string;
  date?: string;
  snippet?: string;
}

/** Latest context watermark, persisted with its request/compaction boundary. */
export interface AgentContextUsage {
  budget?: { context_window_tokens?: number; input_budget_tokens?: number; compression_threshold_tokens?: number;
    reserved_output_tokens?: number; safety_tokens?: number };
  request_id: string | null;
  provider: string;
  base_url: string;
  model_name: string;
  input_tokens: number | null;
  output_tokens: number | null;
  used_tokens: number | null;
  cache_read_tokens: number | null;
  measurement: "unavailable" | "provider" | "estimated";
  update_kind: "request_started" | "model_completed" | "compacted";
  section_chars: Record<"messages" | "system_prompt" | "meta_user_context" | "skills" | "tool_prompt" | "system_tool_schemas" | "mcp_tool_schemas", number>;
}

/** Derived from unique completed main requests across this conversation. */
export interface AgentContextCacheUsage {
  request_count: number;
  input_tokens: number | null;
  cache_read_tokens: number | null;
  hit_rate: number | null;
}

export interface AgentRunEvent {
  event_id: string;
  run_id: string;
  seq: number;
  parent_id?: string | null;
  actor_type: string;
  actor_id: string;
  actor_name: string;
  phase: string;
  status: string;
  title: string;
  detail?: string;
  task_id?: string | null;
  graph_id?: string | null;
  depends_on?: string[];
  tool_name?: string | null;
  payload_summary?: Record<string, unknown>;
  reasoning_channel?: string;
  turn_id?: string | null;
  timestamp: string;
}

export interface AgentMessageContextFile {
  id: string;
  name: string;
  mime?: string;
  size?: number;
}

export interface AgentMessageContextImage {
  id: string;
  name?: string;
  mime?: string;
  size?: number;
}

export type AgentPageContext = {knowledge_base_id: string; document_id?: string; wiki_page_id?: string; browser_id?: string; snapshot?: {id: string; text: string; selected_text: string; fields: {ref: string; label: string; kind: 'text' | 'textarea' | 'select' | 'number' | 'checkbox'; value: string; editable: boolean; options: string[]; total_chars: number; total_lines: number; offset: number; has_more: boolean}[]}};
export interface AgentMessageContext {
  pageContext?: AgentPageContext;
  knowledgeBases?: string[];
  files?: AgentMessageContextFile[];
  images?: AgentMessageContextImage[];
  tags?: string[];
}

export interface AgentMessage {
  role: "user" | "assistant";
  content: string;
  /** The text stream can finish while the run still waits for its final response. */
  answerTextComplete?: boolean;
  /** Text already shown for this live reply. Kept only in the client. */
  answerReveal?: { text: string };
  runId?: string;
  /** Saved per attempt so clarification task boundaries survive history reloads. */
  executionStatus?: string;
  chatMode?: AgentChatMode;
  teamInstruction?: { run_id: string; message_id: string; status: "sending" | "failed" | "received" | "read"; client_request_id?: string; seq?: number; timestamp?: string; after_seq?: number };
  /** 客户端本轮运行时间，保证编辑后重新提问从新一轮开始计时。 */
  runStartedAt?: number;
  runEndedAt?: number;
  context?: AgentMessageContext;
  response?: AgentResponse;
  streamEvidence?: AgentEvidence[];
  /** 联网搜索返回的来源列表，用于展示“已搜索N个网页”与回答内 [n] 角标悬浮卡。 */
  webSources?: AgentWebSource[];
  /** 主智能体、子智能体和工具的统一真实事件流。 */
  agentEvents?: AgentRunEvent[];
  action?: {
    type: "process_optimization";
    label: string;
  };
}

export interface AgentConversationSummary {
  selectedMemberId?: string;
  selectedModelId?: string;
  sessionId: string;
  title: string;
  updatedAt: string;
  pinned?: boolean;
}

export interface AgentConversation extends AgentConversationSummary {
  chatMode?: AgentChatMode;
  messages: AgentMessage[];
  response: AgentResponse | null;
}

export interface AgentEvalSummary {
  total: number;
  passed: number;
  average_score: number;
  results?: Array<{
    case_id: string;
    passed: boolean;
    score: number;
    expected_tools?: string[];
    actual_tools?: string[];
    issues?: string[];
    response_status?: string;
  }>;
  ran_at?: string;
}

/** P0-1: 工具进度 SSE 事件 */
export interface ToolProgressEvent {
  type: 'tool_progress';
  tool_name: string;
  status: 'started' | 'running' | 'completed' | 'error';
  elapsed: number;
  message?: string;
}

/** P0-1: 当前活跃工具状态（供组件展示） */
export interface ActiveTool {
  name: string;
  status: string;
  elapsed: number;
}

