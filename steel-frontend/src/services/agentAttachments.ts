import { API_BASE } from "./api";
import { desktopFetch, isSteelDesktop, steelDesktopToken } from "../desktop/api";
import type { AgentMessageContext } from "../agent/types";
import type { KnowledgeSettings } from "./knowledgeWorkspace";

export type AttachmentOptions = {
  parser_engine: NonNullable<KnowledgeSettings["parser_engine"]>;
  asr_model_id: string | null;
};
export type TemporaryAttachment = {
  id: string; session_id: string; file_name: string; mime_type: string; file_size: number;
  status: "uploaded" | "processing" | "ready" | "failed";
  token_count: number; chunk_count: number; error_message: string; expires_at: string;
};
export type AttachmentSnapshot = { sessionId: string; attachments: TemporaryAttachment[] };
export type AttachmentDraft = Partial<Omit<TemporaryAttachment, "status">> & {
  key: string; file_name: string; status: TemporaryAttachment["status"] | "uploading" | "upload_failed";
  progress: number; error_message: string; localPreviewUrl?: string;
};
export const attachmentPath = (session: string, id?: string) =>
  `${isSteelDesktop() ? "" : API_BASE}/api/agent/sessions/${encodeURIComponent(session)}/attachments${id ? `/${encodeURIComponent(id)}` : ""}`;
export const attachmentFileUrl = (session: string, id: string) => `${attachmentPath(session, id)}/file`;

const uuidPathSegment = "[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}";
const grainReportPath = new RegExp(
  `^/api/agent/sessions/((?:[A-Za-z0-9._~-]|%[0-9a-fA-F]{2})+)/attachments/${uuidPathSegment}/grain-analysis/${uuidPathSegment}$`,
);

export function grainAnalysisDownloadUrl(path?: string): string | undefined {
  if (path && /^\/downloads\/[0-9a-f]{32}$/.exec(path)?.[0] === path) return `${API_BASE}${path}`;
  const match = path?.match(grainReportPath);
  if (!match || match[0] !== path) return;
  try {
    const session = decodeURIComponent(match[1]);
    if (session === "." || session === ".." || /[/\\\u0000-\u001f\u007f]/u.test(session)) return;
    return `${API_BASE}${path}`;
  } catch {
    return undefined;
  }
}

async function request<T>(url: string, signal: AbortSignal, method = "GET", body?: unknown): Promise<T> {
  if (isSteelDesktop()) {
    const response = await desktopFetch(url, {
      method, signal, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return response.status === 204 ? undefined as T : await response.json() as T;
  }
  const response = await fetch(url, {method, credentials: "include", signal, cache: "no-store",
    headers: body === undefined ? undefined : {"Content-Type": "application/json"},
    body: body === undefined ? undefined : JSON.stringify(body)});
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.detail === "string" ? payload.detail : `附件请求失败（${response.status}）`);
  return payload as T;
}
export const listAttachments = (session: string, signal: AbortSignal) =>
  request<{attachments: TemporaryAttachment[]}>(attachmentPath(session), signal);
export const retryAttachment = (session: string, id: string, options: AttachmentOptions, signal: AbortSignal) =>
  request<TemporaryAttachment>(`${attachmentPath(session, id)}/retry`, signal, "POST", {options});
export const removeAttachment = (session: string, id: string, signal: AbortSignal) =>
  request(attachmentPath(session, id), signal, "DELETE");

export function uploadAttachment(session: string, file: File, options: AttachmentOptions,
  signal: AbortSignal, onProgress: (value: number) => void): Promise<TemporaryAttachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const finish = () => signal.removeEventListener("abort", abort);
    if (signal.aborted) {reject(new DOMException("已取消", "AbortError")); return;}
    xhr.open("POST", `${attachmentPath(session)}?${new URLSearchParams({filename: file.name, options: JSON.stringify(options)})}`);
    const token = steelDesktopToken();
    if (token) xhr.setRequestHeader("x-steel-desktop-token", token);
    xhr.withCredentials = true;
    xhr.upload.onloadstart = () => onProgress(1);
    xhr.upload.onprogress = event => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.max(1, Math.round(event.loaded / event.total * 100)));
      else if (event.loaded > 0) onProgress(1);
    };
    xhr.onload = () => {
      finish();
      let payload: any; try {payload = JSON.parse(xhr.responseText);} catch {reject(new Error("附件服务返回无效结果")); return;}
      if (xhr.status >= 200 && xhr.status < 300) resolve(payload);
      else reject(new Error(typeof payload.detail === "string" ? payload.detail : `上传失败（${xhr.status}）`));
    };
    xhr.onerror = () => {finish(); reject(new Error("附件上传失败，请检查网络后重试"));};
    xhr.onabort = () => {finish(); reject(new DOMException("已取消", "AbortError"));};
    signal.addEventListener("abort", abort, {once: true});
    xhr.send(file);
  });
}

export function buildAttachmentMessageContext(attachments: TemporaryAttachment[], webSearch: boolean): AgentMessageContext | undefined {
  const items = attachments.map(item => ({id: item.id, name: item.file_name, mime: item.mime_type, size: item.file_size}));
  const files = items.filter(item => !item.mime.startsWith("image/"));
  const images = items.filter(item => item.mime.startsWith("image/"));
  const tags = webSearch ? ["联网搜索"] : [];
  return items.length || tags.length ? {files, images, tags} : undefined;
}
export function attachmentReferences(context?: AgentMessageContext) {
  return [...new Set([...(context?.files ?? []), ...(context?.images ?? [])].map(item => item.id).filter(Boolean))]
    .map(id => ({id}));
}
