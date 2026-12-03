import { API_BASE } from "./api";
import { desktopFetch, DesktopRequestError, isSteelDesktop } from "../desktop/api";
import { desktopLibraryPath, requestDesktopKnowledge, requestDesktopKnowledgeInfrastructure } from "../desktop/knowledge";
import type {
  LiteratureProcessingOptions,
  LiteratureDocumentInfo,
} from "./literatureTypes";

export type ImagePipeline = {mode: "manual"; caption: boolean; ocr: boolean; caption_thinking: boolean; ocr_thinking: boolean} |
  {mode: "smartocr"; caption_thinking: boolean; ocr_thinking: boolean};

export type KnowledgeSettings = {
  name: string;
  description: string;
  kind: "document" | "faq" | "wiki";
  assistant_max_mode?: 'read_only' | 'confirm' | 'auto_write';
  profile_config: { enabled: boolean; model_id?: string | null; custom_instructions: string };
  faq_config?: { index_mode: "question_only" | "question_answer"; question_index_mode: "combined" | "separate" };
  retrieval: KnowledgeRetrievalSettings;
  processing: LiteratureProcessingOptions;
  summary_provider?: string | null;
  summary_model_id?: string | null;
  wiki_model_id?: string | null;
  embedding_model_id?: string | null;
  reranker_model_id?: string | null;
  audio_model_id?: string | null;
  asr_enabled?: boolean;
  image_enabled?: boolean;
  image_model_id?: string | null;
  image_description_language?: string;
  image_instructions?: string;
  image_pipeline?: ImagePipeline;
  image_vector_enabled?: boolean;
  image_actions?: { ocr: { on: { prop: string; is: string }[]; on_unobserved: boolean } };
  search_enabled?: boolean;
  vector_enabled?: boolean;
  keyword_enabled?: boolean;
  parser_engine?: "mineru" | "builtin" | "markitdown" | "anydoc" | "paddleocr_vl_cloud" | "opendataloader";
  parser_rules?: KnowledgeParserRule[];
  opendataloader_hybrid?: "off" | "docling";
  opendataloader_hybrid_url?: string;
  opendataloader_hybrid_mode?: "auto" | "full";
  opendataloader_hybrid_ocr?: "auto" | "force";
  opendataloader_hybrid_fallback?: boolean;
  enrichment?: KnowledgeEnrichment;
  storage_backend_id?: string | null;
  vector_store_id?: string | null;
  xlsx_first_row_header?: boolean;
};
export type DocumentSemanticProfile = {gist: string; topics: string[]; doc_type: string; typical_question: string};
export type KnowledgeGeneratedProfile = {
  source_document_ids: string[];
  gist: string; topics: string[]; typical_questions: string[];
  stats: {document_count: number; profiled_count: number; file_types: {name: string; count: number}[];
    tags: {name: string; count: number}[]; raw_topics: {name: string; count: number}[];
    doc_types: {name: string; count: number}[]; folders: string[]; earliest_at: string | null; latest_at: string | null};
  status: "pending" | "stale" | "ready" | "empty" | "failed";
  aggregate_hash: string; generation_config_hash: string; error: string; model_id: string; generated_at: string | null;
};
export type KnowledgeProfileJob = {
  id: string; knowledge_base_id: string; user_id: number; force: boolean;
  status: "pending" | "running" | "completed" | "failed"; attempt: number; error_message: string;
  created_at: string; updated_at: string; started_at: string | null; finished_at: string | null;
};
export type KnowledgeRetrievalSettings = {
  embedding_top_k: number;
  rerank_top_k: number;
  embedding_score_threshold: number;
  keyword_score_threshold: number;
  rrf_k: number;
  rrf_vector_weight: number;
  rrf_keyword_weight: number;
  rrf_graph_weight: number;
  graph_top_k: number;
  graph_score_threshold: number;
  rerank_score_threshold: number;
  query_expansion_enabled: boolean;
};
export type KnowledgeParserRule = {
  file_types: string[];
  engine: NonNullable<KnowledgeSettings["parser_engine"]> | "asr";
  xlsx_first_row_as_header?: boolean;
  xlsx_percentages_as_text?: boolean;
  html_main_content_only?: boolean;
};
export type KnowledgeDataSourceSyncLog = {
  id: string; data_source_id: string; actor_user_id: number; attempt: number;
  status: 'running' | 'completed' | 'failed' | 'partial';
  total: number; created: number; updated: number; skipped: number; deleted: number; failed: number;
  discovery_complete: boolean; error_message: string; failure_details: {external_id: string; title: string; error: string}[];
  started_at: string; finished_at: string | null;
};
export type KnowledgeEnrichment = {wiki: {enabled: boolean; auto_generate: boolean; extraction_granularity: "focused" | "standard" | "exhaustive"; max_pages_per_ingest: number; batch_size: number; extraction_concurrency: number; merge_concurrency: number; max_concurrent_batches: number; content_instructions: string; extraction_instructions: string; instructions: string}; graph: {enabled: boolean; custom_instructions: string; entity_types: {name: string; attributes: string[]}[]; relation_types: {name: string; source_type?: string; target_type?: string}[]; sample_text: string; sample_entities: Record<string, unknown>[]; sample_relations: Record<string, unknown>[]}; question_generation: {enabled: boolean; question_count: number; instructions: string}; auto_tag: {enabled: boolean; model_id?: string | null; max_tags: number; skip_if_tagged: boolean}; table_metadata_instructions: string};
export const defaultEnrichment = (): KnowledgeEnrichment => ({wiki: {enabled: false, auto_generate: true, extraction_granularity: "standard", max_pages_per_ingest: 0, batch_size: 5, extraction_concurrency: 4, merge_concurrency: 4, max_concurrent_batches: 2, content_instructions: "", extraction_instructions: "", instructions: ""}, graph: {enabled: true, custom_instructions: "", entity_types: [], relation_types: [], sample_text: "", sample_entities: [], sample_relations: []}, question_generation: {enabled: true, question_count: 3, instructions: ""}, auto_tag: {enabled: false, model_id: null, max_tags: 3, skip_if_tagged: true}, table_metadata_instructions: ""});
export type KnowledgeBase = KnowledgeSettings & {
  id: string;
  storage_folder: string;
  owner_user_id: number;
  access_mode: "private" | "public";
  access_source: "owner" | "member" | "space" | "public" | "public_document" | "admin";
  shared_spaces: { id: string; name: string; permission: "viewer" | "editor" }[];
  document_count: number;
  image_count: number;
  chunk_count: number;
  completed_count: number;
  knowledge_count?: number;
  processing_count?: number;
  is_processing?: boolean;
  share_count?: number;
  creator_name?: string;
  is_temporary?: boolean;
  capabilities?: { wiki: boolean; graph: boolean; question_generation: boolean; image: boolean; auto_tag: boolean };
  generated_profile?: KnowledgeGeneratedProfile | null;
  faq_count: number;
  can_write: boolean;
  can_manage?: boolean;
  member_role?: "viewer" | "editor" | "manager" | null;
  is_mine: boolean;
  favorite?: boolean;
  pinned?: boolean;
  last_visited?: string;
  updated_at: string;
};
export type KnowledgeDocument = Omit<LiteratureDocumentInfo, "updated_at"> & {
  updated_at?: string | number;
  id: string;
  folder?: string;
  tag_ids: string[];
  size_bytes?: number;
  original_filename?: string;
  batch_id?: string;
  source_type?: "manual";
  source_url?: string;
  revision?: number;
  summary_status?: "not_started" | "pending" | "processing" | "completed" | "failed";
};
export type FAQEntry = {
  id?: string;
  index_status?: string;
  question: string;
  answers: string[];
  answer_strategy?: "all" | "random";
  negative_questions?: string[];
  similar_questions: string[];
  tag_ids: string[];
  enabled: boolean;
  recommended: boolean;
};

export type KnowledgeSummaryJob = {
  id: string;
  user_id: number;
  knowledge_base_id: string;
  document_id: string;
  status: "pending" | "processing" | "completed" | "failed";
  attempt: number;
  error_code: string;
  error_message: string;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
};

export class KnowledgeRequestError extends Error {
  constructor(message: string, public readonly status: number) {super(message);this.name = "KnowledgeRequestError";}
}
export async function knowledgeRequest<T>(
  path: string,
  method = "GET",
  body?: unknown,
  options?: { signal?: AbortSignal },
): Promise<T> {
  if (isSteelDesktop()) {
    try {
      return await requestDesktopKnowledge(path, method, body, options?.signal) as T;
    } catch (error) {
      if (error instanceof DesktopRequestError) throw new KnowledgeRequestError(error.message, error.status);
      throw error;
    }
  }
  const response = await fetch(`${API_BASE}/api/knowledge-workspace${path}`, {
    method,
    credentials: "include",
    cache: "no-store",
    signal: options?.signal ?? AbortSignal.timeout(30000),
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new KnowledgeRequestError(
      typeof payload.detail === "string"
        ? payload.detail
        : `请求失败（${response.status}），请检查输入后重试`,
      response.status,
    );
  return payload as T;
}

export type ChatModelProfile = {
  id: string;
  name: string;
  provider: string;
  kind: "chat" | "embedding" | "reranker" | "asr" | "vision";
  model_name: string;
  base_url: string;
  api_key_configured: boolean;
  context_window: import("../types/modelContext").ResolvedContextWindow;
};

export function listChatModelProfiles() {
  return knowledgeRequest<{ models: ChatModelProfile[] }>("/model-profiles");
}

export async function knowledgeInfrastructureRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (isSteelDesktop()) {
    return await requestDesktopKnowledgeInfrastructure(path, method, body) as T;
  }
  const response = await fetch(`${API_BASE}/api${path}`, {
    method, credentials: "include", cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : `请求失败（${response.status}）`);
  return payload as T;
}

export const kbPath = (id: string) => `/${encodeURIComponent(id)}`;

export type DocumentProcessSnapshot = {
  config: KnowledgeSettings | null;
  revision: number;
  fingerprint: string | null;
  source: "upload" | "reparse" | "datasource" | "parse" | null;
  created_at: string | null;
};

export function documentProcessingConfig(kbId: string, documentId: string) {
  return knowledgeRequest<DocumentProcessSnapshot>(
    `${kbPath(kbId)}/documents/${encodeURIComponent(documentId)}/processing-config`);
}

export function rebuildKnowledgeBaseIndex(kbId: string) {
  return knowledgeRequest<{ queued: string[]; skipped: { document_id: string; reason: string }[]; total: number }>(
    `${kbPath(kbId)}/rebuild-index`,
    "POST",
  );
}

export function listKnowledgeTags(kbId: string, params?: { page?: number; page_size?: number; keyword?: string }) {
  const query = new URLSearchParams();
  if (params?.page) query.set("page", String(params.page));
  if (params?.page_size) query.set("page_size", String(params.page_size));
  if (params?.keyword) query.set("keyword", params.keyword);
  return knowledgeRequest<{ success: boolean; data: { total: number; page: number; page_size: number; data: KnowledgeTag[] } }>(
    `${kbPath(kbId)}/tags${query.toString() ? `?${query}` : ""}`,
  );
}

export type KnowledgeTag = {
  id: string;
  seq_id: number;
  name: string;
  color: string;
  sort_order: number;
  count: number;
};

export function createKnowledgeTag(kbId: string, data: { name: string; color?: string; sort_order?: number }) {
  return knowledgeRequest<{ success: boolean; tag: KnowledgeTag }>(`${kbPath(kbId)}/tags`, "POST", data);
}

export function updateKnowledgeTag(kbId: string, tagId: string, data: { name?: string; color?: string; sort_order?: number }) {
  return knowledgeRequest<{ success: boolean; tag: KnowledgeTag }>(`${kbPath(kbId)}/tags/${encodeURIComponent(tagId)}`, "PUT", data);
}

export function deleteKnowledgeTag(kbId: string, tagId: string, force = false) {
  return knowledgeRequest<{ ok: boolean; deleted_references: number }>(
    `${kbPath(kbId)}/tags/${encodeURIComponent(tagId)}${force ? "?force=true" : ""}`,
    "DELETE",
  );
}

export function searchAcrossKnowledgeBases(data: {
  query: string;
  knowledge_base_ids?: string[];
  top_k?: number;
  mode?: "hybrid" | "keyword" | "vector";
  rerank?: boolean;
  score_threshold?: number;
}) {
  return knowledgeInfrastructureRequest<{
    success: boolean;
    knowledge_base_ids: string[];
    literature_results: Record<string, unknown>[];
    errors: { knowledge_base_id: string; detail: string }[];
  }>("/knowledge-search", "POST", data);
}

export async function setKnowledgeSharing(
  id: string,
  accessMode: "private" | "public",
) {
  if (isSteelDesktop()) {
    await desktopFetch(`${desktopLibraryPath(id)}/visibility`, { method: "PUT", body: JSON.stringify({ access_mode: accessMode }) });
    return;
  }
  const response = await fetch(
    `${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(id)}/sharing`,
    {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_mode: accessMode }),
    },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      typeof payload.detail === "string" ? payload.detail : "更新共享范围失败",
    );
}
export const emptySettings = (): KnowledgeSettings => ({
  assistant_max_mode: 'auto_write',
  name: "",
  description: "",
  kind: "document",
  profile_config: { enabled: false, model_id: null, custom_instructions: "" },
  faq_config: { index_mode: "question_only", question_index_mode: "separate" },
  retrieval: { embedding_top_k: 20, rerank_top_k: 50, embedding_score_threshold: 0, keyword_score_threshold: 0, rrf_k: 60, rrf_vector_weight: 0.7, rrf_keyword_weight: 0.3, rrf_graph_weight: 0.2, graph_top_k: 20, graph_score_threshold: 0, rerank_score_threshold: 0.15, query_expansion_enabled: true },
  processing: {
    parse_mode: "precise",
    extract_images: true,
    extract_ocr: true,
    extract_tables: true,
    enable_formula: true,
    segment_mode: "auto",
    max_chunk_size: 512,
    min_chunk_size: 50,
    chunk_overlap: 0,
    separators: ["\n\n", "\n", "。", "！", "？", ";", "；"],
    enable_parent_child: true,
    parent_chunk_size: 4096,
    child_chunk_size: 384,
  },
  parser_engine: "mineru",
  opendataloader_hybrid: "off",
  opendataloader_hybrid_url: "",
  opendataloader_hybrid_mode: "auto",
  opendataloader_hybrid_ocr: "auto",
  opendataloader_hybrid_fallback: true,
  asr_enabled: false,
  image_enabled: false,
  image_model_id: null,
  image_description_language: "",
  image_instructions: "",
  image_pipeline: {mode: "manual", caption: true, ocr: true, caption_thinking: false, ocr_thinking: false},
  image_vector_enabled: false,
  image_actions: { ocr: { on: [{prop: "contain.text", is: "block"}, {prop: "contain.data_visual", is: "true"}], on_unobserved: true } },
  parser_rules: defaultParserRules("mineru"),
  enrichment: defaultEnrichment(),
});

export const defaultParserRules = (fallback: NonNullable<KnowledgeSettings["parser_engine"]> = "mineru"): KnowledgeParserRule[] => [
  {file_types: ["pdf"], engine: ["builtin", "markitdown", "anydoc", "paddleocr_vl_cloud", "opendataloader"].includes(fallback) ? fallback : "mineru", xlsx_first_row_as_header: true},
  {file_types: ["png", "jpg", "jpeg"], engine: ["builtin", "paddleocr_vl_cloud"].includes(fallback) ? fallback : "mineru", xlsx_first_row_as_header: true},
  {file_types: ["gif", "bmp", "tif", "tiff", "webp"], engine: "builtin", xlsx_first_row_as_header: true},
  {file_types: ["doc", "docx", "ppt", "pptx", "xlsx"], engine: ["builtin", "markitdown", "anydoc"].includes(fallback) ? fallback : "mineru", xlsx_first_row_as_header: true},
  {file_types: ["docm", "pptm", "xlsm"], engine: fallback === "anydoc" ? "anydoc" : "builtin", xlsx_first_row_as_header: true},
  {file_types: ["rtf"], engine: fallback === "anydoc" ? "anydoc" : "builtin", xlsx_first_row_as_header: true},
  {file_types: ["odt", "odp", "ods", "xlsb"], engine: fallback === "anydoc" ? "anydoc" : "builtin", xlsx_first_row_as_header: true},
  {file_types: ["xls"], engine: ["anydoc", "markitdown"].includes(fallback) ? fallback : "builtin", xlsx_first_row_as_header: true},
  {file_types: ["xmind"], engine: "builtin", xlsx_first_row_as_header: true},
  {file_types: ["csv", "epub"], engine: ["anydoc", "markitdown"].includes(fallback) ? fallback : "builtin", xlsx_first_row_as_header: true},
  {file_types: ["txt", "md", "markdown", "json", "html", "htm", "mhtml"], engine: "builtin", xlsx_first_row_as_header: true},
  {file_types: ["mp3", "wav", "m4a", "flac", "ogg"], engine: "asr", xlsx_first_row_as_header: true},
];

export function settingsOf(kb: KnowledgeBase): KnowledgeSettings {
  const defaults = defaultEnrichment();
  const enrichment = {
    ...defaults,
    ...(kb.enrichment || {}),
    wiki: {
      ...defaults.wiki,
      ...(kb.enrichment?.wiki || {}),
      enabled: kb.kind === "wiki" ? true : (kb.enrichment?.wiki?.enabled ?? defaults.wiki.enabled),
    },
    graph: {
      ...defaults.graph,
      ...(kb.enrichment?.graph || {}),
    },
  };
  return {
    name: kb.name,
    assistant_max_mode: kb.assistant_max_mode || 'auto_write',
    description: kb.description || "",
    kind: kb.kind === "faq" ? "faq" : kb.kind === "wiki" ? "wiki" : "document",
    profile_config: { ...emptySettings().profile_config, ...(kb.profile_config || {}) },
    faq_config: kb.faq_config || emptySettings().faq_config,
    retrieval: { ...emptySettings().retrieval, ...(kb.retrieval || {}) },
    processing: { ...emptySettings().processing, ...kb.processing },
    summary_provider: kb.summary_provider || null,
    summary_model_id: kb.summary_model_id || null,
    wiki_model_id: kb.wiki_model_id || null,
    embedding_model_id: kb.embedding_model_id || null,
    reranker_model_id: kb.reranker_model_id || null,
    audio_model_id: kb.audio_model_id || null,
    asr_enabled: kb.asr_enabled ?? Boolean(kb.audio_model_id),
    image_enabled: kb.image_enabled ?? false,
    image_model_id: kb.image_model_id || null,
    image_description_language: kb.image_description_language || "",
    image_instructions: kb.image_instructions || "",
    image_pipeline: kb.image_pipeline || emptySettings().image_pipeline,
    image_vector_enabled: kb.image_vector_enabled ?? false,
    image_actions: kb.image_actions || emptySettings().image_actions,
    enrichment,
    search_enabled: kb.search_enabled ?? true,
    vector_enabled: kb.vector_enabled ?? true,
    keyword_enabled: kb.keyword_enabled ?? true,
    parser_engine: kb.parser_engine ?? "mineru",
    parser_rules: kb.parser_rules?.length ? kb.parser_rules : defaultParserRules(kb.parser_engine ?? "mineru"),
    opendataloader_hybrid: kb.opendataloader_hybrid ?? "off",
    opendataloader_hybrid_url: kb.opendataloader_hybrid_url || "",
    opendataloader_hybrid_mode: kb.opendataloader_hybrid_mode ?? "auto",
    opendataloader_hybrid_ocr: kb.opendataloader_hybrid_ocr ?? "auto",
    opendataloader_hybrid_fallback: kb.opendataloader_hybrid_fallback ?? true,
    xlsx_first_row_header: kb.xlsx_first_row_header ?? true,
    storage_backend_id: kb.storage_backend_id || null,
    vector_store_id: kb.vector_store_id || null,
  };
}
