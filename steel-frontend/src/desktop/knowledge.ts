import { desktopFetch, desktopJson, DesktopRequestError, type DesktopSource } from "./api";
import { knowledgeChangeEvent } from "../services/knowledgeChanges";
import { defaultEnrichment, defaultParserRules, emptySettings, type KnowledgeBase, type KnowledgeDocument, type KnowledgeSettings } from "../services/knowledgeWorkspace";
import type { LiteratureUploadResult } from "../services/literatureTypes";
import type { OriginalDocument, SourceLocator } from "../types/sourceLocations";

type DocumentTag = { id: number; name: string; color: string };
type LocalTag = DocumentTag & { sort_order: number; count: number };
type LocalMetadata = { revision: number; metadata: Record<string, unknown> };

type Library = {
  id: string;
  name: string;
  description: string;
  pinned: boolean;
  favorite: boolean;
  last_visited: string | null;
  updated_at: string;
  document_count: number;
  ready_count: number;
  faq_count: number;
  access_mode: KnowledgeBase["access_mode"];
  shared_spaces: KnowledgeBase["shared_spaces"];
  options: {
    kind: KnowledgeSettings["kind"];
    wiki_enabled: boolean;
    graph_enabled: boolean;
    graph: Pick<NonNullable<KnowledgeSettings["enrichment"]>["graph"], "custom_instructions" | "entity_types" | "relation_types" | "sample_text">;
    vector_enabled: boolean;
    keyword_disabled: boolean;
    faq_index_mode: "question_only" | "question_answer";
    faq_question_mode: "combined" | "separate";
  };
  processing_count: number;
  chunk_count: number;
};

type LocalDocument = {
  id: string;
  file_name: string;
  display_name: string;
  file_size: number;
  status: "processing" | "ready" | "failed";
  error_message: string;
  chunk_count: number;
  created_at: string;
  updated_at: string;
  folder: string;
  tags: DocumentTag[];
  access_mode: "inherit" | "private";
};

type DocumentPage = {
  items: LocalDocument[];
  total: number;
  page: number;
  page_count: number;
  folders: string[];
  extensions: string[];
  tag_ids: number[];
};

type ChunkPage = { chunks: DesktopSource[]; total: number; sha256: string };
type LocalSearchResult = {
  matches: { source: DesktopSource; sha256: string; score: number; vector_score: number | null; lexical_score: number | null }[];
  elapsed_ms: number; mode: "keyword" | "vector" | "hybrid"; degraded_reason: string | null;
};

export const desktopKnowledgeRoot = "/api/desktop/knowledge";
const root = desktopKnowledgeRoot;
const libraries = `${root}/libraries`;
export const desktopLibraryPath = (id: string) => `${libraries}/${encodeURIComponent(id)}`;
const libraryPath = desktopLibraryPath;
export const desktopKnowledgeDocumentPath = (library: string, document: string) => `${libraryPath(library)}/documents/${encodeURIComponent(document)}`;
export const desktopKnowledgeFilePath = (library: string, document: string) => `${desktopKnowledgeDocumentPath(library, document)}/file`;
export const desktopKnowledgeArchivePath = (library: string) => `${libraryPath(library)}/documents/download`;
export const desktopKnowledgeReadPath = (path: string) => `${libraries}${path}/file`;
const frontendStatus = { processing: "parsing", ready: "completed", failed: "failed" } as const;

export function desktopKnowledgeSettings(): KnowledgeSettings {
  const settings = emptySettings();
  const enrichment = defaultEnrichment();
  return {
    ...settings,
    assistant_max_mode: "read_only",
    parser_engine: "builtin",
    parser_rules: defaultParserRules("builtin").filter(rule => rule.engine === "builtin"),
    search_enabled: true,
    vector_enabled: false,
    keyword_enabled: true,
    processing: { ...settings.processing, extract_images: false, extract_ocr: false, enable_formula: false },
    enrichment: {
      ...enrichment,
      graph: { ...enrichment.graph, enabled: false },
      question_generation: { ...enrichment.question_generation, enabled: false },
    },
  };
}

function asKnowledgeBase(value: Library): KnowledgeBase {
  const defaults = desktopKnowledgeSettings();
  const options = value.options;
  return {
    ...defaults,
    ...value,
    kind: options.kind,
    vector_enabled: options.vector_enabled,
    keyword_enabled: !options.keyword_disabled,
    search_enabled: !options.keyword_disabled || options.vector_enabled,
    faq_config: { index_mode: options.faq_index_mode, question_index_mode: options.faq_question_mode },
    enrichment: { ...defaults.enrichment!,
      wiki: { ...defaults.enrichment!.wiki, enabled: options.wiki_enabled || options.kind === "wiki" },
      graph: { ...defaults.enrichment!.graph, ...options.graph, enabled: options.graph_enabled },
    },
    last_visited: value.last_visited ?? undefined,
    owner_user_id: 0,
    storage_folder: "",
    access_source: "owner",
    completed_count: value.ready_count,
    is_processing: value.processing_count > 0,
    image_count: 0,
    can_write: true,
    can_manage: true,
    is_mine: true,
    capabilities: { wiki: options.kind !== "faq", graph: options.kind !== "faq", image: false, question_generation: false, auto_tag: false },
  };
}

function asKnowledgeDocument(doc: LocalDocument, library: string): KnowledgeDocument {
  return {
    id: doc.id,
    document_id: doc.id,
    knowledge_base_id: library,
    name: doc.display_name,
    paper_name: doc.display_name,
    source_file: doc.file_name,
    original_filename: doc.display_name,
    size: doc.file_size,
    size_bytes: doc.file_size,
    status: frontendStatus[doc.status],
    error_message: doc.error_message,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    searchable: doc.status === "ready",
    is_active: true,
    folder: doc.folder,
    tag_ids: doc.tags.map(tag => String(tag.id)),
    tags: doc.tags.map(tag => ({ ...tag, id: String(tag.id) })),
    access_mode: doc.access_mode,
  };
}

function unavailable(detail = "这项功能尚未接入 Suna 桌面端。"): never {
  throw new DesktopRequestError(501, detail);
}

function libraryInput(value: KnowledgeSettings) {
  const defaults = desktopKnowledgeSettings();
  const wikiOnly = (value.kind === "wiki" || value.enrichment?.wiki.enabled) && value.search_enabled === false;
  const processing = { ...defaults.processing, ...value.processing };
  const expected = wikiOnly ? { ...defaults.processing, max_chunk_size: 2048, enable_parent_child: false } : defaults.processing;
  if (value.parser_engine !== "builtin"
    || (value.embedding_model_id && value.embedding_model_id !== "desktop-embedding") || (value.summary_model_id && value.summary_model_id !== "desktop-chat") || value.summary_provider || value.reranker_model_id || value.wiki_model_id
    || value.audio_model_id || value.asr_enabled || value.image_enabled || value.image_model_id || value.image_vector_enabled
    || value.enrichment?.auto_tag.enabled || (value.kind !== "faq" && value.enrichment?.question_generation.enabled)
    || value.profile_config.enabled || value.vector_store_id || value.storage_backend_id
    || (value.assistant_max_mode ?? "read_only") !== "read_only"
    || Object.keys(processing).some(key => JSON.stringify(processing[key as keyof typeof processing]) !== JSON.stringify(expected[key as keyof typeof expected]))
    || Object.keys(defaults.retrieval).some(key => value.retrieval[key as keyof typeof defaults.retrieval] !== defaults.retrieval[key as keyof typeof defaults.retrieval])
    || JSON.stringify(value.parser_rules ?? defaults.parser_rules) !== JSON.stringify(defaults.parser_rules)) {
    unavailable("桌面端文档库使用内置解析和关键词索引。当前修改包含尚未接入的处理配置。");
  }
  return { name: value.name, description: value.description, options: {
    kind: value.kind,
    wiki_enabled: value.kind === "wiki" || Boolean(value.enrichment?.wiki.enabled),
    graph_enabled: value.kind !== "faq" && Boolean(value.enrichment?.graph.enabled),
    graph: value.enrichment?.graph && {
      custom_instructions: value.enrichment.graph.custom_instructions,
      entity_types: value.enrichment.graph.entity_types,
      relation_types: value.enrichment.graph.relation_types,
      sample_text: value.enrichment.graph.sample_text,
    },
    vector_enabled: Boolean(value.vector_enabled),
    keyword_disabled: value.keyword_enabled === false || value.search_enabled === false,
    faq_index_mode: value.faq_config?.index_mode ?? "question_only",
    faq_question_mode: value.faq_config?.question_index_mode ?? "separate",
  } };
}

async function modelProfiles(signal?: AbortSignal) {
  const models = await Promise.all([
    request<{ model: string; base_url: string; has_key: boolean } | null>("/api/agent/settings/chat-model", "GET", undefined, signal),
    request<{ model: string; base_url: string; has_key: boolean } | null>(`${root}/embedding-model`, "GET", undefined, signal),
  ]);
  return { models: models.flatMap((model, i) => model ? [{ id: i === 0 ? "desktop-chat" : "desktop-embedding", name: model.model,
    model_name: model.model, api_key_configured: model.has_key, base_url: model.base_url, kind: i === 0 ? "chat" : "embedding", provider: "openai_compatible" }] : []) };
}

function locator(source: DesktopSource, sha256: string): SourceLocator | null {
  const location = source.location;
  const evidence = { quote: source.text, source_hash: sha256 };
  if (location.kind === "pdf_page") {
    const box = location.bbox;
    return { ...evidence, type: "pdf", page: location.page,
      ...(box ? { bbox: [box.x, box.y, box.x + box.width, box.y + box.height] } : {}) };
  }
  if (location.kind === "sheet_range") {
    const rows = location.range.match(/^[A-Z]+(\d+)(?::[A-Z]+(\d+))?$/i);
    if (rows) return { ...evidence, type: "sheet", sheet: location.sheet === "CSV" ? source.file_name.replace(/\.csv$/i, "") : location.sheet,
      row_start: Number(rows[1]), row_end: Number(rows[2] ?? rows[1]) };
  }
  return null;
}

function locators(source: DesktopSource, sha256: string): SourceLocator[] {
  const value = locator(source, sha256);
  return value ? [value] : [];
}

function request<T>(path: string, method = "GET", data?: unknown, signal?: AbortSignal) {
  return desktopJson<T>(path, { method, signal, ...(data !== undefined ? { body: JSON.stringify(data) } : {}) });
}

export async function uploadDesktopKnowledge(library: string, file: File, requestId: string, signal?: AbortSignal): Promise<LiteratureUploadResult> {
  const query = new URLSearchParams({ filename: file.name, request_id: requestId });
  const doc = await desktopJson<LocalDocument>(`${libraryPath(library)}/documents?${query}`, { method: "POST", body: file, signal });
  reportChange(library, doc.id);
  return { document_id: doc.id, knowledge_base_id: library, source_file: doc.file_name, status: frontendStatus[doc.status] };
}

export async function renameDesktopKnowledge(library: string, id: string, displayName: string) {
  const doc = await request<LocalDocument>(desktopKnowledgeDocumentPath(library, id), "PATCH", { display_name: displayName });
  return { document_id: doc.id, document: asKnowledgeDocument(doc, library) };
}

export async function reparseDesktopKnowledge(library: string, id: string, signal?: AbortSignal) {
  const doc = await request<LocalDocument>(`${desktopKnowledgeDocumentPath(library, id)}/reparse`, "POST", undefined, signal);
  reportChange(library, id);
  if (doc.status === "failed") throw new Error(doc.error_message);
}

function reportChange(library: string, id: string, resource: "document" | "tag" = "document") {
  window.dispatchEvent(new CustomEvent(knowledgeChangeEvent, {
    detail: { knowledge_base_id: library, resource, resource_id: id, action: "updated" },
  }));
}

function listQuery(input: URLSearchParams) {
  const query = new URLSearchParams();
  for (const [legacy, local] of Object.entries({ page: "page", page_size: "per_page", keyword: "keyword", file_type: "extension", start_time: "from", end_time: "until", sort_by: "sort", tag_ids: "tags" })) {
    const value = input.get(legacy);
    if (value) query.set(local, value);
  }
  if (input.has("source")) query.set("source", input.get("source") === "file" ? "file" : "other");
  if (input.get("sort_order") === "asc") query.set("ascending", "true");
  const status = input.get("parse_status");
  if (status === "completed" || status === "parsing" || status === "failed") {
    query.set("status", status === "completed" ? "ready" : status === "parsing" ? "processing" : "failed");
  } else if (status) query.set("source", "other");
  return query;
}

async function readOriginal(library: string, document: string, query: URLSearchParams, signal?: AbortSignal): Promise<OriginalDocument> {
  const path = desktopKnowledgeDocumentPath(library, document);
  const doc = await request<LocalDocument>(path, "GET", undefined, signal);
  const chunk = query.get("chunk_id");
  const page = await request<ChunkPage>(`${path}/chunks?${chunk ? `chunk_id=${encodeURIComponent(chunk)}` : "limit=100"}`, "GET", undefined, signal);
  if (query.has("source_hash") && query.get("source_hash") !== page.sha256) throw new DesktopRequestError(409, "原文版本已变化，请重新检索。");
  const blocks = page.chunks.flatMap(source => locators(source, page.sha256).map(locator => ({ locator })));
  const result: OriginalDocument = { filename: doc.file_name, source_hash: page.sha256, blocks };
  if (/\.(txt|md|markdown|html?|json)$/i.test(doc.file_name) && doc.file_size <= 2 * 1024 * 1024) {
    const content = await (await desktopFetch(`${path}/file`, { signal })).text();
    const kind = /\.json$/i.test(doc.file_name) ? "json" : /\.html?$/i.test(doc.file_name) ? "html" : "markdown";
    let fenceSize = 3;
    for (const match of content.matchAll(/`+/g)) fenceSize = Math.max(fenceSize, match[0].length + 1);
    const fence = "`".repeat(fenceSize);
    result.reading = { kind, sections: [], content: /\.(txt|json)$/i.test(doc.file_name) ? `${fence}${kind === "json" ? "json" : "text"}\n${content}\n${fence}` : content };
  }
  return result;
}

async function bodyResponse(path: string, method: string, body: unknown, signal?: AbortSignal) {
  const response = await desktopFetch(path, { method, signal, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  return response.status === 204 ? undefined : response.json();
}

export function requestDesktopKnowledgeInfrastructure(path: string, method: string, body?: unknown) {
  const space = path.match(/^\/knowledge-spaces(\/[^/?]+)?(?:\/(members|knowledge-bases)(\/[^/?]+)?)?$/);
  if (!space) unavailable("这项基础设施功能尚未接入 Suna 桌面端。");
  const endpoint = `${root}/spaces${space[1] || ""}${space[2] ? `/${space[2] === "knowledge-bases" ? "libraries" : space[2]}` : ""}${space[3] || ""}`;
  return bodyResponse(endpoint, method, body);
}

export async function requestDesktopKnowledge(path: string, method: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  const [pathname, queryString] = path.split("?", 2);
  const query = new URLSearchParams(queryString);
  const read = method === "GET";
  if (!pathname && read) return { knowledge_bases: (await request<Library[]>(libraries, method, undefined, signal)).map(asKnowledgeBase) };
  if (!pathname && method === "POST") return { knowledge_base: asKnowledgeBase(await request<Library>(libraries, method, libraryInput(body as KnowledgeSettings), signal)) };
  if (pathname === "/storage-usage" && read) return { ...await request<{ used_bytes: number }>(`${root}/storage-usage`, method, undefined, signal), scope_type: "local", quota_bytes: null, reserved_bytes: 0 };
  if (read && pathname === "/models") return { models: [] };
  if (read && ["/model-profiles", "/model-profiles/available"].includes(pathname)) return modelProfiles(signal);
  const job = pathname.match(/^\/transfers\/([\da-f-]+)\/(cancel|resume)$/i);
  if (job && method === "POST") return bodyResponse(`${root}/jobs/${job[1]}/${job[2]}`, method, body, signal);
  if (/^\/mcp-publications(?:\/[\da-f-]+(?:\/rotate-token)?)?$/i.test(pathname) || (pathname === "/mcp-agents" && read)
    || /^\/agents(?:\/custom_[\da-f]+)?$/i.test(pathname)
    || /^\/api-keys(?:\/[\da-f-]+(?:\/rotate)?)?$/i.test(pathname)
    || (pathname === "/share-users/rotate" && method === "POST")) {
    return bodyResponse(`${root}${path}`, method, body, signal);
  }
  if (pathname === "/batch-delete" && method === "POST") {
    const data = body as { kb_id: string; document_ids: string[] };
    return request(`${libraryPath(data.kb_id)}/documents/remove`, "POST", { ids: data.document_ids }, signal);
  }
  if (pathname === "/batch-reparse" && method === "POST") {
    const data = body as { kb_id: string; document_ids: string[] };
    const queued: string[] = [], failed: { document_id: string; detail: string }[] = [];
    for (const id of data.document_ids) {
      signal?.throwIfAborted();
      try { await reparseDesktopKnowledge(data.kb_id, id, signal); queued.push(id); }
      catch (error) { failed.push({ document_id: id, detail: error instanceof Error ? error.message : String(error) }); }
    }
    return { queued, failed };
  }

  const [id, section, docId, action, extra] = pathname.slice(1).split("/").map(decodeURIComponent);
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) unavailable();
  const base = libraryPath(id);
  if (!section && read) return { knowledge_base: asKnowledgeBase(await request<Library>(base, method, undefined, signal)) };
  if (!section && method === "PUT") return { knowledge_base: asKnowledgeBase(await request<Library>(base, method, libraryInput(body as KnowledgeSettings), signal)) };
  if (!section && method === "DELETE") { await desktopFetch(base, { method, signal }); return; }
  if (section === "duplicate" && method === "POST") return { knowledge_base: asKnowledgeBase(await request<Library>(`${base}/duplicate`, method, undefined, signal)) };
  if (section === "preference" && method === "PATCH") return { knowledge_base: asKnowledgeBase(await request<Library>(`${base}/preferences`, method, body, signal)) };
  if (section === "model-profiles" && read) return modelProfiles(signal);
  if (section === "members" && !docId && (method === "GET" || method === "POST")) return bodyResponse(`${base}/members`, method, body, signal);
  if (section === "space-shares") return bodyResponse(`${base}/space-shares${docId ? `/${encodeURIComponent(docId)}` : ""}`, method, body, signal);
  if (section === "transfers" && read) {
    const result = await request<{ jobs: { id: string; completed: number; status: string; error_message: string }[] }>(`${base}/jobs`, method, undefined, signal);
    return { jobs: result.jobs.map(job => ({ ...job, source_id: id, target_id: id,
      items: job.error_message ? [{ id: job.id, title: "任务", status: "failed", error: job.error_message }] : [] })) };
  }
  if (section === "faq-metadata" && method === "PATCH") {
    const { entry_ids: ids, ...changes } = body as { entry_ids: string[] };
    return request(`${base}/faq/metadata`, method, { ids, ...changes }, signal);
  }
  if (section === "faq-jobs" && method === "POST") return request(`${base}/faq/jobs`, method, body, signal);
  if (section === "faq-preview" && method === "POST") return request(`${base}/faq/preview`, method, body, signal);
  if (section === "faq") {
    const faq = `${base}/faq`;
    if (docId === "search" && method === "POST") {
      const data = body as { query: string; top_k: number; score_threshold: number; mode?: string };
      const result = await request<{ matches: unknown[]; elapsed_ms: number }>(`${faq}/search`, method,
        { query: data.query, limit: data.top_k, threshold: data.score_threshold, vector: data.mode === "vector" }, signal);
      return { literature_results: result.matches, elapsed_ms: result.elapsed_ms };
    }
    if (docId === "entries" && method === "DELETE") return request(`${faq}/entries`, method, { ids: query.getAll("entry_ids") }, signal);
    if (!docId && read) {
      const tags = query.getAll("tag_ids"); query.delete("tag_ids");
      if (tags.length) query.set("tags", tags.join(","));
      return request(`${faq}?${query}`, method, undefined, signal);
    }
    const path = [faq, docId, action, extra].filter(Boolean).join("/");
    const response = await desktopFetch(path, { method, signal, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return response.status === 204 ? undefined : response.json();
  }
  if (section === "wiki" || section === "wiki-search" || section === "wiki-index" || section === "wiki-issues" || section === "wiki-by-slug"
    || section === "wiki-generate" || section === "wiki-generate-batch" || section === "wiki-recompile" || section === "compile") {
    let next = `${base}/wiki`;
    let input = body;
    if (section === "wiki-by-slug") {
      next += "/by-slug";
      query.set("slug", [docId, action, extra, ...pathname.slice(1).split("/").slice(5).map(decodeURIComponent)].filter(Boolean).join("/"));
    } else if (section === "wiki" && docId) {
      next += "/" + [docId, action, extra].filter(Boolean).map(encodeURIComponent).join("/");
    } else if (section === "wiki-index") next += "/index";
    else if (section === "wiki-issues") next += `/issues${docId ? `/${encodeURIComponent(docId)}` : ""}`;
    else if (section === "wiki-generate") next += "/generate";
    else if (["wiki-generate-batch", "wiki-recompile", "compile"].includes(section)) {
      next += "/compile";
      input = { ...(body as object), ...(section === "wiki-recompile" ? { update_existing: true } : {}) };
    }
    const types = query.getAll("types");
    if (types.length) query.set("types", types.join(","));
    const response = await desktopFetch(`${next}${query.size ? `?${query}` : ""}`, { method, signal, ...(input !== undefined ? { body: JSON.stringify(input) } : {}) });
    return response.status === 204 ? undefined : response.json();
  }
  const graphs: Record<string, string> = { "wiki-graph": "wiki", "wiki-graph-search": "wiki/search", "wiki-graph-neighbors": "wiki/neighbors", "wiki-graph-folders": "folders", "entity-graph": "entities" };
  if (graphs[section] && (read || (section === "entity-graph" && method === "POST" && !docId))) {
    const types = query.getAll("types");
    if (types.length) query.set("types", types.join(","));
    for (const [from, to] of [["cursor", "offset"], ["query", "q"], ["node_limit", "limit"]]) {
      const value = query.get(from);
      if (value) { query.set(to, value); query.delete(from); }
    }
    return request(`${base}/graph/${graphs[section]}${query.size ? `?${query}` : ""}`, method, body, signal);
  }
  if (section === "tags") {
    const tagPath = `${base}/tags${docId ? `/${encodeURIComponent(docId)}` : ""}`;
    const toTag = (tag: LocalTag) => ({ ...tag, id: String(tag.id), seq_id: tag.id });
    if (!docId && read) {
      const page = Math.max(Number(query.get("page")) || 1, 1), page_size = Math.max(Number(query.get("page_size")) || 20, 1);
      const keyword = query.get("keyword")?.trim().toLowerCase() ?? "";
      const all = (await request<LocalTag[]>(tagPath, method, undefined, signal)).filter(item => item.name.toLowerCase().includes(keyword));
      return { success: true, data: { total: all.length, page, page_size, data: all.slice((page - 1) * page_size, page * page_size).map(toTag) } };
    }
    if (method === "POST" || method === "PUT") {
      const input = body as { name?: string; color?: string; sort_order?: number };
      const tag = toTag(await request<LocalTag>(tagPath, method, { ...input, color: input.color || undefined }, signal));
      reportChange(id, tag.id, "tag");
      return { success: true, tag };
    }
    if (docId && method === "DELETE") {
      const result = await request<{ deleted_references: number }>(`${tagPath}?force=${query.get("force") === "true"}`, method, undefined, signal);
      reportChange(id, docId, "tag");
      return { ok: true, ...result };
    }
    unavailable();
  }
  if (section === "folders" && method === "POST") {
    const { action, path } = body as { action: string; path: string };
    if (action !== "create") unavailable();
    await desktopFetch(`${base}/folders`, { method, signal, body: JSON.stringify({ path }) });
    return;
  }
  if (section === "search" && method === "POST") {
    const data = body as { query: string; top_k: number; mode: string; rerank: boolean; score_threshold: number };
    const result = await request<LocalSearchResult>(`${base}/search`, method,
      { query: data.query, limit: data.top_k, mode: data.mode, threshold: data.score_threshold }, signal);
    const diagnostics = [];
    if (result.degraded_reason) diagnostics.push({ code: "embedding_keyword_fallback", message: result.degraded_reason });
    if (data.rerank) diagnostics.push({ code: "reranker_skipped", message: "当前未配置重排服务。" });
    return { success: true, image_results: [], elapsed_ms: result.elapsed_ms, requested_mode: data.mode, retrieval_mode: result.mode, rerank_requested: data.rerank,
      reranked: false, degraded: diagnostics.length > 0, diagnostics,
      literature_results: result.matches.map(({ source, sha256, score, lexical_score, vector_score }) => ({ knowledge_base_id: id, document_id: source.document_id,
        paper_name: source.file_name, content: source.text, similarity_score: score, lexical_score: lexical_score ?? undefined, vector_score: vector_score ?? undefined,
        source_type: result.mode === "hybrid" ? "混合" : result.mode === "vector" ? "向量" : "关键词", source_locators: locators(source, sha256), desktop_chunk_id: source.chunk_id })),
    };
  }
  if (section !== "documents") unavailable();
  if (!docId && read) {
    const page = await request<DocumentPage>(`${base}/documents?${listQuery(query)}`, "GET", undefined, signal);
    return { documents: page.items.map(document => asKnowledgeDocument(document, id)), total: page.total, page: page.page,
      total_pages: page.page_count, folders: page.folders, tag_ids: page.tag_ids.map(String), file_types: page.extensions };
  }
  if (docId === "tags" && !action && method === "PUT") {
    const data = body as { document_ids: string[]; tag_ids: string[] };
    await desktopFetch(`${base}/documents/tags`, { method, signal, body: JSON.stringify({ ids: data.document_ids, tags: data.tag_ids.map(Number) }) });
    return;
  }
  if (!docId || extra) unavailable();
  const documentPath = desktopKnowledgeDocumentPath(id, docId);
  const loadDocument = () => request<LocalDocument>(documentPath, "GET", undefined, signal);
  if (!action && read) return { document: asKnowledgeDocument(await loadDocument(), id) };
  if (action === "organization" && method === "PUT") {
    const data = body as { folder?: string; tag_ids?: string[] };
    return request(documentPath, "PATCH", { folder: data.folder, tags: data.tag_ids?.map(Number) }, signal);
  }
  if (action === "stages" && read) {
    const doc = await loadDocument();
    return { status: frontendStatus[doc.status], error: doc.error_message, tasks: [] };
  }
  if (action === "retry-processing" && method === "POST") return reparseDesktopKnowledge(id, docId, signal);
  if (action === "processing" && read) return { jobs: [] };
  if (action === "processing-config" && read) { await loadDocument(); return { config: null, revision: 0, fingerprint: null, source: null, created_at: null }; }
  if (action === "preview" && read) {
    const doc = await loadDocument();
    const page = await request<ChunkPage>(`${documentPath}/chunks?limit=30`, "GET", undefined, signal);
    return { filename: doc.file_name, folder: doc.folder, processed: doc.status === "ready", content: page.chunks.map(chunk => chunk.text).join("\n\n"), blocks: page.chunks.map(chunk => ({ content: chunk.text })) };
  }
  if (action === "source-preview" && read) return readOriginal(id, docId, query, signal);
  if (action === "chunks" && read) {
    const params = new URLSearchParams({ offset: query.get("offset") || "0", limit: query.get("limit") || "10", keyword: query.get("query") || "" });
    const page = await request<ChunkPage>(`${documentPath}/chunks?${params}`, "GET", undefined, signal);
    return { total: page.total, snapshot: page.sha256, chunks: page.chunks.map(source => ({ id: source.chunk_id, content: source.text,
      revision: 1, is_enabled: true, content_revision: 1, generated_questions: [], source_locators: locators(source, page.sha256) })) };
  }
  if (action === "details") {
    const metadataPath = `${documentPath}/metadata`;
    if (read) {
      const value = await request<LocalMetadata>(metadataPath, method, undefined, signal);
      return { ...value.metadata, revision: value.revision, semantic_profile: null, summary_status: "not_started" };
    }
    if (method === "PUT") {
      const { expected_revision, semantic_profile, ...metadata } = body as Record<string, unknown>;
      if (semantic_profile) unavailable("自动生成文档画像尚未接入 Suna 桌面端。");
      return request<LocalMetadata>(metadataPath, method, { expected_revision, metadata }, signal);
    }
  }
  unavailable();
}

