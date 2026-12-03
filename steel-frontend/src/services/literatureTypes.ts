export type LiteratureFolderInfo = {
  name: string;
  pdf_count: number;
  knowledge_base_id?: string;
  description?: string;
  access_mode?: "private" | "public";
  revision?: number;
  document_count?: number;
  completed_count?: number;
};

export type LiteratureFileInfo = {
  name: string;
  size: number;
  updated_at?: number;
  document_id?: string;
  knowledge_base_id?: string;
  status?: string;
  searchable?: boolean;
  source_file?: string;
};

export type KnowledgeBaseInfo = LiteratureFolderInfo & {
  id?: string;
  owner_user_id?: number;
  status?: string;
};

export type LiteratureDocumentInfo = LiteratureFileInfo & {
  id?: string;
  paper_name?: string;
  access_mode?: "inherit" | "private" | "public";
  is_active?: boolean;
  error_message?: string | null;
  summary?: string;
  summary_status?: "not_started" | "pending" | "processing" | "completed" | "failed";
  description?: string;
  authors?: string;
  year?: number | null;
  doi?: string;
  created_at?: string | number;
  tags?: Array<{ id: string; name: string; color?: string }>;
};

export type LiteraturePreviewBlock = {
  content: string;
};

export type LiteratureFilePreview = {
  folder: string;
  filename: string;
  processed: boolean;
  source?: string;
  content?: string;
  blocks: LiteraturePreviewBlock[];
};

export type LiteratureJobInfo = {
  job_id: string;
  attempt: number;
  folder: string;
  status: string;
  progress: string;
  error?: string;
  paper_count?: number;
  pdf_count?: number;
  filenames?: string[];
  created_at?: string;
  duration?: string;
  elapsed_seconds?: number;
  duration_seconds?: number;
  current_page?: number;
  total_pages?: number;
  progress_percent?: number;
  eta_seconds?: number | null;
  estimate_method?: string;
};

export type LiteratureBatchInfo = {
  batch_id: string;
  knowledge_base_id: string;
  owner_user_id?: number;
  source_type?: string;
  total_count?: number;
  uploaded_count?: number;
  parsing_count?: number;
  parsed_count?: number;
  indexing_count?: number;
  completed_count?: number;
  failed_count?: number;
  status?: string;
  error_summary?: string;
  created_at?: string;
  finished_at?: string | null;
  cleanup_after?: string | null;
};

export type LiteratureUploadSession = {
  session_id: string;
  client_request_id: string;
  knowledge_base_id: string;
  batch_id?: string | null;
  document_id?: string | null;
  filename: string;
  mime_type?: string;
  size_bytes: number;
  file_sha256?: string | null;
  part_size: number;
  total_parts: number;
  status: string;
  storage_key?: string | null;
  received_parts?: number[];
  expires_at?: string;
  completed_at?: string | null;
};

export type LiteratureUploadResult = {
  document_id?: string;
  knowledge_base_id?: string;
  status?: string;
  source_file?: string;
  reused?: boolean;
  batch_id?: string;
  session?: LiteratureUploadSession;
};

export type LiteraturePrecheckRequest = {
  filename: string;
  size_bytes?: number;
  file_sha256?: string;
  parse_mode?: string;
  extract_images?: boolean;
  extract_ocr?: boolean;
  extract_tables?: boolean;
};

export type LiteraturePrecheckResult = {
  knowledge_base_id: string;
  filename: string;
  size_bytes: number;
  file_sha256?: string;
  supported: boolean;
  can_parse: boolean;
  duplicate: boolean;
  duplicate_document_id?: string | null;
  suggested_upload_mode: "single" | "resumable";
  suggested_parser: "mineru_cloud" | "builtin" | "markitdown" | "anydoc" | "paddleocr_vl_cloud" | "opendataloader" | "asr" | "unsupported";
  needs_ocr: boolean;
  ocr_risk: "low" | "medium" | "high";
  table_risk: "low" | "medium" | "high";
  image_risk: "low" | "medium" | "high";
  parse_risk: "low" | "medium" | "high";
  needs_manual_confirmation: boolean;
  reasons: string[];
  hints: string[];
};

export type LiteratureProcessingOptions = {
  process_config?: import("./knowledgeProcessing").KnowledgeProcessOverrides;
  parse_mode?: string;
  segment_mode?: string;
  extract_images?: boolean;
  extract_ocr?: boolean;
  extract_tables?: boolean;
  enable_formula?: boolean;
  page_ranges?: string;
  filter_text?: string;
  max_chunk_size?: number;
  min_chunk_size?: number;
  chunk_overlap?: number;
  separators?: string[];
  enable_parent_child?: boolean;
  parent_chunk_size?: number;
  child_chunk_size?: number;
  strategy?: "auto" | "heading" | "heuristic" | "recursive";
  token_limit?: number;
  languages?: string[];
  embedding_model_id?: string | null;
};

export type LiteratureProcessingRequest = LiteratureProcessingOptions & {
  knowledge_base_id: string;
  document_id: string;
  batch_id?: string | null;
  filenames: [string];
  process_source?: "upload" | "reparse" | "datasource";
};

export type LiteratureBatchLog = {
  id?: number;
  batch_id: string;
  document_id?: string | null;
  stage?: string;
  level?: string;
  message?: string;
  created_at?: string;
};

export type LiteratureMergeMode = "existing" | "new";
