import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { API_BASE } from "../../services/api";
import useKnowledgeChanges from './useKnowledgeChanges';
import {
  startLiteratureProcessing,
} from "../../services/literature";
import {queueKnowledgeFiles} from "../../services/knowledgeDocumentUploads";
import {getUploadTasks, subscribeUploadTasks} from "../../services/literatureUploadTasks";
import {
  kbPath,
  knowledgeRequest,
  type KnowledgeBase,
  type KnowledgeDocument,
} from "../../services/knowledgeWorkspace";
import type { LiteratureFilePreview, LiteratureProcessingOptions } from "../../services/literatureTypes";
import { pageVisible, refreshWhenVisible } from "../../utils/polling";
import { downloadDesktopFile, isSteelDesktop } from "../../desktop/api";
import { desktopKnowledgeFilePath } from "../../desktop/knowledge";
export const filename = (doc: KnowledgeDocument) =>
  (doc.source_type === "manual" ? doc.paper_name : doc.original_filename) ||
  doc.source_file ||
  doc.paper_name ||
  doc.name;
export const documentType = (doc: KnowledgeDocument) =>
  doc.source_type === "manual" ? "md" : (filename(doc).match(/\.([^.]+)$/)?.[1].toLowerCase() || "unknown");
export const documentTime = (doc: KnowledgeDocument) => {
  const value = doc.updated_at;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  return value ? Date.parse(value) || 0 : 0;
};
export type DocumentLocation = {
  documentId?: string | null;
  onDocumentChange?: (id: string | null, replace?: boolean) => void;
};
export default function useKnowledgeDocuments(kb: KnowledgeBase, location: DocumentLocation = {}) {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const documentsRef = useRef<KnowledgeDocument[]>([]);
  documentsRef.current = documents;
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [tag, setTag] = useState<string[]>([]);
  const [fileType, setFileType] = useState(""), [source, setSource] = useState("");
  const [dateFrom, setDateFrom] = useState(""), [dateTo, setDateTo] = useState("");
  const [sort, setSort] = useState("created-desc"), [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [view, setView] = useState<"list" | "grid">(() => {
    try { return localStorage.getItem("knowledge.documents.view") === "grid" ? "grid" : "list"; }
    catch { return "list"; }
  });
  useEffect(() => { try { localStorage.setItem("knowledge.documents.view", view); } catch { /* Storage can be disabled. */ } }, [view]);
  useEffect(() => {
    setPage(1);
    setSelection([]);
    setDocumentCache(new Map());
  }, [query, status, tag, fileType, source, dateFrom, dateTo, sort, pageSize, kb.id]);
  const [selection, setSelection] = useState<string[]>([]),
    [documentCache, setDocumentCache] = useState<Map<string, KnowledgeDocument>>(new Map()),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState("");
  const [previewDoc, updatePreviewDoc] = useState<KnowledgeDocument | null>(null),
    [preview, setPreview] = useState<LiteratureFilePreview | null>(null),
    [previewError, setPreviewError] = useState("");
  const [previewTab, setPreviewTab] = useState("overview");
  const [traceOpen, setTraceOpen] = useState(false);
  const [previewRevision, setPreviewRevision] = useState(0);
  const setPreviewDoc = (document: KnowledgeDocument | null) => {
    updatePreviewDoc(document);
    setPreviewTab("overview");
    setTraceOpen(false);
    if (document?.id !== previewDoc?.id) location.onDocumentChange?.(document?.id ?? null);
  };
  const openPreview = (document: KnowledgeDocument, tab: string = "overview") => {
    updatePreviewDoc(document);
    setPreviewTab(tab === "stages" ? "overview" : tab);
    setTraceOpen(tab === "stages");
    if (document.id !== previewDoc?.id) location.onDocumentChange?.(document.id);
  };
  useEffect(() => {
    if (location.documentId === undefined || loading || loadError) return;
    let active = true;
    const document = documentsRef.current.find(item => item.id === location.documentId) ?? null;
    if (document || !location.documentId) updatePreviewDoc(document);
    else void knowledgeRequest<{document: KnowledgeDocument}>(`${kbPath(kb.id)}/documents/${encodeURIComponent(location.documentId)}`)
      .then(result => {if (active) updatePreviewDoc(result.document);})
      .catch(reason => {if (active) {setError(reason.message);location.onDocumentChange?.(null, true);}});
    return () => {active = false;};
  }, [kb.id, location.documentId, location.onDocumentChange, loading, loadError]);
  const [action, setAction] = useState<"delete" | "rename" | "organize" | "move" | "tag" | null>(
      null,
    ),
    [target, setTarget] = useState<KnowledgeDocument | null>(null),
    [name, setName] = useState(""),
    [folderValue, setFolderValue] = useState(""),
    [tags, setTags] = useState<string[]>([]);
  const uploadInput = useRef<HTMLInputElement>(null);
  const directoryInput = useRef<HTMLInputElement | null>(null);
  const importedUrls = useRef(new Map<string, string>());
  const requestSeq = useRef(0);
  const path = `${kbPath(kb.id)}/documents`;
  const requestPath = (() => {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (tag.length) params.set("tag_ids", tag.join(","));
    if (query) params.set("keyword", query);
    if (status) params.set("parse_status", status);
    if (fileType) params.set("file_type", fileType);
    if (source) params.set("source", source);
    if (dateFrom) params.set("start_time", dateFrom);
    if (dateTo) params.set("end_time", dateTo);
    const [sortBy, sortOrder] = sort.split("-");
    params.set("sort_by", sortBy);
    params.set("sort_order", sortOrder);
    return `${path}?${params.toString()}`;
  })();
  const applyDocumentResult = (result: {
    documents: KnowledgeDocument[];
    total?: number;
    page?: number;
    total_pages?: number;
    folders?: string[];
    tag_ids?: string[];
    file_types?: string[];
  }) => {
    setDocuments(result.documents);
    updatePreviewDoc(current => current ? result.documents.find(document => document.id === current.id) ?? current : null);
    setDocumentCache((previous) => {
      const next = new Map(previous);
      result.documents.forEach((document) => next.set(document.id, document));
      return next;
    });
    setServerTotal(result.total ?? result.documents.length);
    setServerPageCount(result.total_pages ?? 1);
    setFacetFolders(result.folders ?? []);
    setFacetTags(result.tag_ids ?? []);
    setFacetFileTypes(result.file_types ?? []);
    if (result.page && result.total_pages && result.page > result.total_pages) setPage(result.total_pages);
  };
  const [serverTotal, setServerTotal] = useState(0);
  const [serverPageCount, setServerPageCount] = useState(1);
  const [facetFolders, setFacetFolders] = useState<string[]>([]);
  const [facetTags, setFacetTags] = useState<string[]>([]);
  const [facetFileTypes, setFacetFileTypes] = useState<string[]>([]);
  const reload = useCallback(async () => {
    const seq = ++requestSeq.current;
    const result = await knowledgeRequest<{
      documents: KnowledgeDocument[];
      total?: number;
      page?: number;
      total_pages?: number;
      folders?: string[];
      tag_ids?: string[];
      file_types?: string[];
    }>(requestPath);
    if (seq === requestSeq.current) applyDocumentResult(result);
  }, [requestPath]);
  useKnowledgeChanges(kb.id, async change => {
    if (change.resource === 'wiki') return;
    if (change.resource === 'document' && change.action === 'deleted') {
      setDocuments(current => current.filter(document => document.id !== change.resource_id));
      setSelection(current => current.filter(id => id !== change.resource_id));
      setDocumentCache(current => {const next = new Map(current);next.delete(change.resource_id);return next;});
    }
    if (change.resource === 'document' && change.resource_id === previewDoc?.id) {
      if (change.action === 'deleted') {updatePreviewDoc(null);location.onDocumentChange?.(null, true);}
      else setPreviewRevision(value => value + 1);
    }
    try {await reload();} catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
  });
  useEffect(() => {
    const completed = new Set(getUploadTasks().filter(task => task.status === "completed").map(task => task.id));
    return subscribeUploadTasks(() => {
      const changed = getUploadTasks().filter(task => task.kbId === kb.id && task.status === "completed" && !completed.has(task.id));
      if (changed.length) {changed.forEach(task => completed.add(task.id));void reload().catch(reason => setError(reason.message));}
    });
  }, [kb.id, reload]);
  useEffect(() => {
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending) return;
      pending = true;
      const seq = ++requestSeq.current;
      try {
        const result = await knowledgeRequest<{
          documents: KnowledgeDocument[];
          total?: number;
          page?: number;
          total_pages?: number;
          folders?: string[];
          tag_ids?: string[];
          file_types?: string[];
        }>(requestPath);
        if (active && seq === requestSeq.current) {
          applyDocumentResult(result);
          setLoadError("");
        }
      } catch (e) {
        if (active) setLoadError(e instanceof Error ? e.message : String(e));
      } finally {
        pending = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = setInterval(() => { if (pageVisible()) void load(); }, 5000);
    const stopVisible = refreshWhenVisible(() => void load());
    return () => {
      active = false;
      clearInterval(timer);
      stopVisible();
    };
  }, [requestPath]);
  useEffect(() => {
    setPreview(null);
    setPreviewError("");
    if (!previewDoc) return;
    let active = true;
    knowledgeRequest<LiteratureFilePreview>(
      `${path}/${encodeURIComponent(previewDoc.id)}/preview`,
    )
      .then((data) => {
        if (active) setPreview(data);
      })
      .catch((e) => {
        if (active) setPreviewError(e.message);
      });
    return () => {
      active = false;
    };
  }, [previewDoc?.id, path, previewRevision]);
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    setBusy(true);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      try {
        await reload();
      } catch {
        /* Keep the original operation failure visible. */
      }
      return false;
    } finally {
      setBusy(false);
      setProgress("");
    }
  };
  const process = (doc: KnowledgeDocument, embeddingModelId?: string | null, processing?: LiteratureProcessingOptions) => {
    if (doc.source_type === "manual")
      return Promise.reject(new Error("手动文档请通过编辑并保存更新索引"));
    if (["parsing", "indexing"].includes(doc.status || ""))
      return Promise.reject(new Error("文档正在处理中，请等待当前任务结束"));
    return startLiteratureProcessing({
      ...kb.processing,
      ...processing,
      knowledge_base_id: kb.id,
      document_id: doc.id,
      batch_id: doc.batch_id,
      process_source: "reparse",
      embedding_model_id: embeddingModelId || undefined,
      filenames: [doc.source_file || filename(doc)],
    });
  };
  const cancelParse = async (doc: KnowledgeDocument) => {
    const active = await knowledgeRequest<{ jobs: Array<{ job_id: string }> }>(
      `${path}/${encodeURIComponent(doc.id)}/processing`,
    );
    if (!active.jobs.length) throw new Error("没有找到可取消的解析任务，请刷新后重试");
    await Promise.all(active.jobs.map(job => knowledgeRequest(
      `${path}/${encodeURIComponent(doc.id)}/cancel-parse?job_id=${encodeURIComponent(job.job_id)}`,
      "POST",
    )));
    await reload();
  };
  const batch = async (
    items: KnowledgeDocument[],
    operation: (doc: KnowledgeDocument) => Promise<unknown>,
  ) => {
    const failures: string[] = [],
      succeeded: string[] = [];
    for (const [index, doc] of items.entries()) {
      setProgress(`处理 ${index + 1}/${items.length}：${filename(doc)}`);
      try {
        await operation(doc);
        succeeded.push(doc.id);
      } catch (e) {
        failures.push(
          `${filename(doc)}：${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    setSelection((ids) => ids.filter((id) => !succeeded.includes(id)));
    if (failures.length)
      throw new Error(
        `成功 ${succeeded.length} 项，失败 ${failures.length} 项\n${failures.join("\n")}`,
      );
  };
  const batchReparse = async (items: KnowledgeDocument[]) => {
    const result = await knowledgeRequest<{queued: string[]; failed: {document_id: string; detail: string}[]}>(
      "/batch-reparse",
      "POST",
      {kb_id: kb.id, document_ids: items.map((doc) => doc.id)},
    );
    if (result.failed.length) {
      const failed = result.failed.map((item) => `${item.document_id}：${item.detail}`).join("\n");
      throw new Error(`已提交 ${result.queued.length} 项，失败 ${result.failed.length} 项\n${failed}`);
    }
    setSelection((ids) => ids.filter((id) => !result.queued.includes(id)));
    return result;
  };
  const recompileWiki = (items: KnowledgeDocument[]) => knowledgeRequest<{job: {id: string} | null; skipped: number}>(
    `${kbPath(kb.id)}/wiki-recompile`,
    "POST",
    {document_ids: items.map((doc) => doc.id)},
  );
  const batchDelete = (items: KnowledgeDocument[]) => knowledgeRequest<{deleted: number}>(
    "/batch-delete",
    "POST",
    {kb_id: kb.id, document_ids: items.map((doc) => doc.id)},
  );
  const uploadFiles = async (files: File[], options?: {folder: string; tag_ids: string[]; processing: LiteratureProcessingOptions; urls?: string[]}) => {
    if (!kb.can_write || busy || (!files.length && !options?.urls?.length)) return {files, urls: options?.urls || []};
    const failedFiles: File[] = [];
    const failedUrls: string[] = [];
    try {queueKnowledgeFiles(kb, files, options);} catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));return {files, urls: options?.urls || []};}
    if (!options?.urls?.length) return {files: [], urls: []};
    await run(async () => {
      const failures: string[] = [];
      for (const url of options?.urls || []) {
        try {
          setProgress(`导入网页：${url}`);
          let documentId = importedUrls.current.get(url);
          if (!documentId) {
            const page = await knowledgeRequest<{title: string; content: string; url: string}>(`${kbPath(kb.id)}/web-preview`, "POST", {url});
            const saved = await knowledgeRequest<{document_id: string}>(`${kbPath(kb.id)}/manual`, "POST", {title: page.title.slice(0, 200), content: page.content, source_url: page.url, processing: options?.processing});
            if (!saved.document_id) throw new Error("导入结果缺少文档ID，请刷新列表核对");
            documentId = saved.document_id;
            importedUrls.current.set(url, documentId);
          }
          await knowledgeRequest(`${path}/${encodeURIComponent(documentId)}/organization`, "PUT", {folder: options?.folder || "", tag_ids: options?.tag_ids || []});
        } catch (error) {
          failedUrls.push(url);
          failures.push(`${url}：${error instanceof Error ? error.message : String(error)}`);
        }
      }
      await reload();
      if (failures.length) throw new Error(failures.join("\n"));
    });
    return {files: failedFiles, urls: failedUrls};
  };
  const folders = facetFolders;
  const allTags = facetTags;
  const visible = documents;
  const pageCount = serverPageCount;
  const currentPage = Math.min(page, pageCount);
  const pageDocuments = documents;
  const loadedDocuments = [...documentCache.values()];
  const fileTypes = facetFileTypes;
  const resetFilters = () => {
    setQuery(""); setStatus(""); setTag([]); setFileType("");
    setSource(""); setDateFrom(""); setDateTo("");
  };
  const selectedDocs = selection.map((id) => documentCache.get(id)).filter((doc): doc is KnowledgeDocument => Boolean(doc));
  const rawURL = (doc: KnowledgeDocument) =>
    isSteelDesktop() ? desktopKnowledgeFilePath(kb.id, doc.id) : `${API_BASE}/api/knowledge-workspace${path}/${encodeURIComponent(doc.id)}/raw`;
  const downloadURL = (doc: KnowledgeDocument) =>
    isSteelDesktop() ? rawURL(doc) : `${API_BASE}/api/knowledge-workspace${path}/${encodeURIComponent(doc.id)}/download`;
  const downloadDocument = (event: MouseEvent<HTMLAnchorElement>, doc: KnowledgeDocument) => {
    if (!isSteelDesktop()) return;
    event.preventDefault();
    void downloadDesktopFile(rawURL(doc), filename(doc)).catch(error => setError(error.message));
  };
  return {
    documents,
    total: serverTotal,
    loading,
    error: error || loadError,
    query,
    setQuery,
    status,
    setStatus,
    tag,
    setTag,
    selection,
    setSelection,
    loadedDocuments,
    busy,
    progress,
    previewDoc,
    previewRevision,
    traceOpen,
    setTraceOpen,
    setPreviewDoc,
    openPreview,
    preview,
    previewError,
    previewTab,
    setPreviewTab,
    action,
    setAction,
    target,
    setTarget,
    name,
    setName,
    folderValue,
    setFolderValue,
    tags,
    setTags,
    uploadInput,
    directoryInput,
    path,
    reload,
    run,
    process,
    cancelParse,
    batch,
    batchReparse,
    recompileWiki,
    batchDelete,
    uploadFiles,
    folders,
    allTags,
    visible,
    fileType, setFileType, fileTypes, source, setSource, dateFrom, setDateFrom,
    dateTo, setDateTo, sort, setSort, view, setView, pageSize, setPageSize,
    currentPage, pageCount, setPage, pageDocuments, resetFilters,
    selectedDocs,
    rawURL,
    downloadURL,
    downloadDocument,
  };
}
