import { API_BASE } from "./api";
import { createClientRequestId } from "./requestId";
import { sha256Hex } from "../utils/sha256";
import { uploadBinary } from "./uploadBinary";
import { desktopFetch, isSteelDesktop } from "../desktop/api";
import { desktopKnowledgeDocumentPath, renameDesktopKnowledge, reparseDesktopKnowledge, uploadDesktopKnowledge } from "../desktop/knowledge";
import type {
  KnowledgeBaseInfo,
  LiteratureBatchInfo,
  LiteratureDocumentInfo,
  LiteratureFileInfo,
  LiteratureFilePreview,
  LiteratureFolderInfo,
  LiteratureJobInfo,
  LiteratureMergeMode,
  LiteraturePrecheckRequest,
  LiteraturePrecheckResult,
  LiteratureProcessingRequest,
  LiteratureUploadResult,
  LiteratureUploadSession,
} from "./literatureTypes";

export type * from "./literatureTypes";

async function requireOk(response: Response, fallback: string) {
  if (!response.ok) {
    const text = await response.text();
    let message = "";
    try {
      const payload = JSON.parse(text) as { detail?: unknown; message?: unknown };
      message = typeof payload.detail === "string"
        ? payload.detail
        : typeof payload.message === "string" ? payload.message : "";
    } catch {
      // Some proxy and storage failures return plain text instead of JSON.
    }
    throw new Error(message || text || fallback);
  }
}

export async function getLiteratureFolders(): Promise<{ folders?: LiteratureFolderInfo[] }> {
  const response = await fetch(`${API_BASE}/api/literature/folders`, { credentials: "include" });
  await requireOk(response, "获取知识库列表失败");
  return response.json() as Promise<{ folders?: LiteratureFolderInfo[] }>;
}

export async function getLiteratureKnowledgeBases(): Promise<{ knowledge_bases?: KnowledgeBaseInfo[] }> {
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases`, { credentials: "include" });
  await requireOk(response, "获取知识库列表失败");
  return response.json() as Promise<{ knowledge_bases?: KnowledgeBaseInfo[] }>;
}

export async function createLiteratureKnowledgeBase(name: string): Promise<KnowledgeBaseInfo> {
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name }),
  });
  await requireOk(response, "创建知识库失败");
  const payload = await response.json() as { knowledge_base?: KnowledgeBaseInfo };
  return payload.knowledge_base || { name, pdf_count: 0 };
}

export async function getLiteratureDocuments(knowledgeBaseId: string): Promise<{ documents?: LiteratureDocumentInfo[] }> {
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/documents`, { credentials: "include" });
  await requireOk(response, "获取文档列表失败");
  return response.json() as Promise<{ documents?: LiteratureDocumentInfo[] }>;
}

export async function uploadLiteratureDocument(
  knowledgeBaseId: string,
  file: File,
  options: { batchId?: string; clientRequestId?: string } = {},
): Promise<LiteratureUploadResult> {
  const params = new URLSearchParams({ filename: file.name });
  if (options.batchId) params.set("batch_id", options.batchId);
  params.set("client_request_id", options.clientRequestId || createClientRequestId());
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/documents/upload?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    credentials: "include",
    body: file,
    cache: "no-store",
  });
  await requireOk(response, `上传失败：${file.name}`);
  return response.json() as Promise<LiteratureUploadResult>;
}

export async function precheckLiteratureDocument(
  knowledgeBaseId: string,
  payload: LiteraturePrecheckRequest,
): Promise<LiteraturePrecheckResult> {
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/documents/precheck`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });
  await requireOk(response, `预检失败：${payload.filename}`);
  return response.json() as Promise<LiteraturePrecheckResult>;
}

export async function createLiteratureBatch(
  knowledgeBaseId: string,
  totalCount: number,
  sourceType = "local_upload",
  clientRequestId?: string,
): Promise<LiteratureBatchInfo> {
  const response = await fetch(`${API_BASE}/api/literature/batches`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      knowledge_base_id: knowledgeBaseId,
      total_count: totalCount,
      source_type: sourceType,
      client_request_id: clientRequestId,
    }),
  });
  await requireOk(response, "创建文献批次失败");
  const payload = await response.json() as { batch?: LiteratureBatchInfo };
  if (!payload.batch) throw new Error("创建文献批次失败：缺少 batch_id");
  return payload.batch;
}

export async function getLiteratureBatches(options: { knowledgeBaseId?: string; status?: string } = {}): Promise<{ batches: LiteratureBatchInfo[] }> {
  const params = new URLSearchParams();
  if (options.knowledgeBaseId) params.set("knowledge_base_id", options.knowledgeBaseId);
  if (options.status) params.set("status", options.status);
  const query = params.toString();
  const response = await fetch(`${API_BASE}/api/literature/batches${query ? `?${query}` : ""}`, { credentials: "include", cache: "no-store" });
  await requireOk(response, "获取文献批次失败");
  return response.json() as Promise<{ batches: LiteratureBatchInfo[] }>;
}

export async function getLiteratureBatch(batchId: string): Promise<{ batch: LiteratureBatchInfo; documents?: LiteratureDocumentInfo[] }> {
  const response = await fetch(`${API_BASE}/api/literature/batches/${encodeURIComponent(batchId)}`, { credentials: "include", cache: "no-store" });
  await requireOk(response, "获取批次详情失败");
  return response.json() as Promise<{ batch: LiteratureBatchInfo; documents?: LiteratureDocumentInfo[] }>;
}

export async function getLiteratureBatchLogs(batchId: string, afterId = 0): Promise<{ logs?: Array<{ id?: number; stage?: string; level?: string; message?: string }> }> {
  const response = await fetch(`${API_BASE}/api/literature/batches/${encodeURIComponent(batchId)}/logs?after_id=${afterId}`, { credentials: "include", cache: "no-store" });
  await requireOk(response, "获取批次日志失败");
  return response.json() as Promise<{ logs?: Array<{ id?: number; stage?: string; level?: string; message?: string }> }>;
}

export async function retryLiteratureBatch(batchId: string, documentIds: string[] = [], stage = ""): Promise<{ batch?: LiteratureBatchInfo; retried_document_ids?: string[] }> {
  const response = await fetch(`${API_BASE}/api/literature/batches/${encodeURIComponent(batchId)}/retry`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ document_ids: documentIds, stage: stage || undefined }),
  });
  await requireOk(response, "重试文献批次失败");
  return response.json() as Promise<{ batch?: LiteratureBatchInfo; retried_document_ids?: string[] }>;
}

export async function createLiteratureUploadSession(
  knowledgeBaseId: string,
  file: File,
  options: { batchId?: string; clientRequestId?: string; fileSha256?: string; partSize?: number; signal?: AbortSignal } = {},
): Promise<LiteratureUploadResult & { session: LiteratureUploadSession }> {
  const response = await fetch(`${API_BASE}/api/literature/uploads/sessions`, {
    signal: options.signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      knowledge_base_id: knowledgeBaseId,
      batch_id: options.batchId,
      filename: file.name,
      mime_type: file.type || "application/octet-stream",
      size_bytes: file.size,
      file_sha256: options.fileSha256,
      part_size: options.partSize || 8 * 1024 * 1024,
      client_request_id: options.clientRequestId || createClientRequestId(),
    }),
  });
  await requireOk(response, `创建上传会话失败：${file.name}`);
  return response.json() as Promise<LiteratureUploadResult & { session: LiteratureUploadSession }>;
}

export async function getLiteratureFileSha256(file: File): Promise<string> {
  return sha256Hex(await file.arrayBuffer());
}

export async function uploadLiteratureResumable(
  knowledgeBaseId: string,
  file: File,
  options: { batchId?: string; clientRequestId?: string; onProgress?: (progress: number) => void; onBytes?: (loaded: number) => void; onPhase?: (phase: "hashing" | "uploading" | "saving") => void; signal?: AbortSignal } = {},
): Promise<LiteratureUploadResult> {
  const clientRequestId = options.clientRequestId || createClientRequestId();
  options.signal?.throwIfAborted();
  if (isSteelDesktop()) {
    options.onPhase?.("uploading");
    const result = await uploadDesktopKnowledge(knowledgeBaseId, file, clientRequestId, options.signal);
    options.onBytes?.(file.size);
    options.onProgress?.(100);
    return result;
  }
  options.onPhase?.("hashing");
  const fileBuffer = await file.arrayBuffer();
  const fileSha256 = await sha256Hex(fileBuffer);
  options.signal?.throwIfAborted();
  const sessionResult = await createLiteratureUploadSession(knowledgeBaseId, file, { ...options, clientRequestId, fileSha256 });
  const session = sessionResult.session;
  if (session.status === "completed") {
    options.onProgress?.(100);
    options.onBytes?.(file.size);
    return { ...sessionResult, document_id: sessionResult.document_id || session.document_id || undefined, session, reused: true };
  }
  if (session.status !== "uploading") throw new Error(`上传会话已结束，请重新上传：${file.name}`);
  const partSize = Math.max(1, session.part_size || 8 * 1024 * 1024);
  const receivedParts = new Set(session.received_parts || []);
  const parts: Array<{ part_number: number; sha256: string; size_bytes: number }> = [];
  let loaded = [...receivedParts].reduce((total, part) => total + Math.max(0, Math.min(partSize, file.size - (part - 1) * partSize)), 0);
  const progress = (bytes: number) => {options.onBytes?.(bytes);options.onProgress?.(file.size ? Math.round(bytes / file.size * 100) : 100);};
  options.onPhase?.("uploading");progress(loaded);
  for (let partNumber = 1; partNumber <= session.total_parts; partNumber += 1) {
    options.signal?.throwIfAborted();
    const start = (partNumber - 1) * partSize;
    const content = fileBuffer.slice(start, Math.min(file.size, start + partSize));
    const sha256 = await sha256Hex(content);
    const sizeBytes = content.byteLength;
    parts.push({ part_number: partNumber, sha256, size_bytes: sizeBytes });
    if (!receivedParts.has(partNumber)) {
      const response = await uploadBinary(`${API_BASE}/api/literature/uploads/sessions/${encodeURIComponent(session.session_id)}/parts/${partNumber}?sha256=${sha256}`, content, {
        signal: options.signal,
        onBytes: bytes => progress(Math.min(file.size, loaded + bytes)),
        headers: { "Content-Type": "application/octet-stream", "X-Part-SHA256": sha256 },
      });
      await requireOk(response, `上传分片失败：${file.name} (${partNumber}/${session.total_parts})`);
      loaded += sizeBytes;
    }
    progress(loaded);
  }
  options.signal?.throwIfAborted();options.onPhase?.("saving");
  const complete = await fetch(`${API_BASE}/api/literature/uploads/sessions/${encodeURIComponent(session.session_id)}/complete`, {
    signal: options.signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ file_sha256: fileSha256, parts }),
  });
  await requireOk(complete, `合并上传失败：${file.name}`);
  return complete.json() as Promise<LiteratureUploadResult>;
}

export async function renameLiteratureDocument(
  knowledgeBaseId: string,
  documentId: string,
  newFilename: string,
): Promise<{ document_id?: string; document?: LiteratureDocumentInfo }> {
  if (isSteelDesktop()) {
    const result = await renameDesktopKnowledge(knowledgeBaseId, documentId, newFilename);
    return { document_id: result.document_id };
  }
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/documents/${encodeURIComponent(documentId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ new_filename: newFilename }),
  });
  await requireOk(response, `重命名失败：${newFilename}`);
  return response.json() as Promise<{ document_id?: string; document?: LiteratureDocumentInfo }>;
}

export async function setLiteratureDocumentAccess(
  knowledgeBaseId: string,
  documentId: string,
  accessMode: "inherit" | "private",
): Promise<void> {
  if (isSteelDesktop()) {
    await desktopFetch(`${desktopKnowledgeDocumentPath(knowledgeBaseId, documentId)}/visibility`, { method: "PUT", body: JSON.stringify({ access_mode: accessMode }) });
    return;
  }
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/documents/${encodeURIComponent(documentId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ access_mode: accessMode }),
  });
  await requireOk(response, "更新文档权限失败");
}

export async function deleteLiteratureDocument(knowledgeBaseId: string, documentId: string): Promise<void> {
  const response = await fetch(`${API_BASE}/api/literature/knowledge-bases/${encodeURIComponent(knowledgeBaseId)}/documents/${encodeURIComponent(documentId)}`, {
    method: "DELETE",
    credentials: "include",
  });
  await requireOk(response, "删除文档失败");
}

export async function getLiteratureFiles(folder: string): Promise<{ folder?: string; files?: LiteratureFileInfo[] }> {
  const params = new URLSearchParams({ folder });
  const response = await fetch(`${API_BASE}/api/literature/files?${params.toString()}`, { credentials: "include" });
  await requireOk(response, `获取文档列表失败：${folder}`);
  return response.json() as Promise<{ folder?: string; files?: LiteratureFileInfo[] }>;
}

export async function getLiteratureFilePreview(folder: string, filename: string): Promise<LiteratureFilePreview> {
  const params = new URLSearchParams({ folder, filename });
  const response = await fetch(`${API_BASE}/api/literature/files/preview?${params.toString()}`, { credentials: "include" });
  await requireOk(response, `获取文档预览失败：${filename}`);
  return response.json() as Promise<LiteratureFilePreview>;
}

export function getLiteraturePdfUrl(folder: string, filename: string): string {
  const params = new URLSearchParams({ folder, filename });
  return `${API_BASE}/api/literature/files/raw?${params.toString()}`;
}

// 原始上传文件的字节流地址，适用于所有格式（PDF/图片/DOCX/XLSX/PPTX），用于预览与下载
export function getLiteratureRawUrl(folder: string, filename: string): string {
  return getLiteraturePdfUrl(folder, filename);
}

export function getLiteratureImageUrl(folder: string, filename: string, image: string): string {
  const params = new URLSearchParams({ folder, filename, image });
  return `${API_BASE}/api/literature/files/image?${params.toString()}`;
}

export async function getLiteratureJobs(): Promise<{ jobs?: LiteratureJobInfo[] }> {
  const response = await fetch(`${API_BASE}/api/literature/jobs`, { credentials: "include" });
  await requireOk(response, "获取处理任务失败");
  return response.json() as Promise<{ jobs?: LiteratureJobInfo[] }>;
}

export async function startLiteratureProcessing(options: LiteratureProcessingRequest, signal?: AbortSignal): Promise<void> {
  if (isSteelDesktop()) {
    if (!options.knowledge_base_id || !options.document_id) throw new Error("重新解析需要知识库和文档 ID。");
    return reparseDesktopKnowledge(options.knowledge_base_id, options.document_id, signal);
  }
  const response = await fetch(`${API_BASE}/api/literature/process`, {
    signal,
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(options),
  });
  await requireOk(response, `启动处理失败：${options.filenames[0]}`);
}

export async function uploadLiteraturePdf(folder: string, file: File): Promise<{ filename?: string; size?: number }> {
  const params = new URLSearchParams({ folder, filename: file.name });
  const response = await fetch(`${API_BASE}/api/literature/upload?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/pdf" },
    credentials: "include",
    body: file,
    cache: "no-store",
  });
  await requireOk(response, `上传失败：${file.name}`);
  return response.json() as Promise<{ filename?: string; size?: number }>;
}

export async function renameLiteraturePdf(folder: string, filename: string, newFilename: string): Promise<{ filename?: string }> {
  const response = await fetch(`${API_BASE}/api/literature/files/rename`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ folder, filename, new_filename: newFilename }),
  });
  await requireOk(response, `重命名失败：${filename}`);
  return response.json() as Promise<{ filename?: string }>;
}

export async function deleteLiteraturePdf(folder: string, filename: string): Promise<void> {
  const params = new URLSearchParams({ folder, filename });
  const response = await fetch(`${API_BASE}/api/literature/files?${params.toString()}`, {
    method: "DELETE",
    credentials: "include",
  });
  await requireOk(response, `删除失败：${filename}`);
}

export async function deleteLiteratureFolder(folder: string): Promise<void> {
  const params = new URLSearchParams({ folder });
  const response = await fetch(`${API_BASE}/api/literature/folders?${params.toString()}`, {
    method: "DELETE",
    credentials: "include",
  });
  await requireOk(response, `删除知识库失败：${folder}`);
}

export async function mergeLiteratureFolders(
  source: string,
  target: string,
  options: { mode?: LiteratureMergeMode; destination?: string } = {},
): Promise<{ copied_pdfs?: number; copied_output?: boolean; pdf_count?: number; destination?: string; mode?: LiteratureMergeMode }> {
  const response = await fetch(`${API_BASE}/api/literature/folders/merge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ source, target, ...options }),
  });
  await requireOk(response, `合并知识库失败：${source}`);
  return response.json() as Promise<{ copied_pdfs?: number; copied_output?: boolean; pdf_count?: number; destination?: string; mode?: LiteratureMergeMode }>;
}

export async function deleteLiteratureJob(jobId: string): Promise<void> {
  await fetch(`${API_BASE}/api/literature/jobs/${jobId}`, { method: "DELETE", credentials: "include" });
}

export async function getLiteratureJobLogs(jobId: string): Promise<{ ok: boolean; logs?: string[] }> {
  const response = await fetch(`${API_BASE}/api/literature/jobs/${jobId}/logs`, { credentials: "include" });
  if (!response.ok) return { ok: false };
  const data = await response.json() as { logs?: string[] };
  return { ok: true, logs: data.logs };
}
