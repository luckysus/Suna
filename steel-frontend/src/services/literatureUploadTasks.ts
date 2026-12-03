import { uploadLiteratureResumable, type LiteratureUploadResult } from "./literature";
import { createClientRequestId } from "./requestId";
import { SUPPORTED_UPLOAD_EXTENSIONS } from "./literatureFormats";
import {kbPath, knowledgeRequest, KnowledgeRequestError} from "./knowledgeWorkspace";
import { isSteelDesktop } from "../desktop/api";

export type UploadTaskStatus = "queued" | "hashing" | "uploading" | "saving" | "finalizing" | "processing" | "completed" | "failed" | "cancelled";
export type UploadTask = {
  id: string; kbId: string; kbName: string; name: string; size: number; loaded: number;
  speed: number; eta: number | null; status: UploadTaskStatus; error: string; documentId: string | null;
  processingProgress: number; processingLabel: string; processingJobId: string | null; processingFailed: boolean;
};
export type UploadOutcome = {status: "completed"; result: LiteratureUploadResult} | {status: "failed" | "cancelled"; error: string};
type Entry = {
  task: UploadTask; scope: string; file: File | null; batchId?: string; requestId: string;
  result?: LiteratureUploadResult; controller?: AbortController;
  finalize?: (result: LiteratureUploadResult, signal: AbortSignal) => Promise<void>;
  trackProcessing?: boolean;
  settle: (outcome: UploadOutcome) => void; sample?: {at: number; loaded: number};
};
let scope = "";
let snapshot: UploadTask[] = [];
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
const active = new Set<string>();
let pollTimer: ReturnType<typeof setTimeout> | undefined;
let pollController: AbortController | undefined;
export const isUploadActive = (task: UploadTask) => !["completed", "failed", "cancelled"].includes(task.status);
export const getUploadTasks = () => snapshot;
export const subscribeUploadTasks = (listener: () => void) => {listeners.add(listener);return () => {listeners.delete(listener);};};
const emit = () => {snapshot = [...entries.values()].map(entry => entry.task);listeners.forEach(listener => listener());};
function update(entry: Entry, patch: Partial<UploadTask>) {
  if (entry.scope !== scope || !entries.has(entry.task.id)) return;
  entry.task = {...entry.task, ...patch};emit();
}
export function setUploadScope(value: string) {
  if (scope === value) return;
  scope = value;
  clearTimeout(pollTimer);pollTimer = undefined;pollController?.abort();pollController = undefined;
  entries.forEach(entry => {entry.controller?.abort();entry.settle({status: "cancelled", error: "登录身份已改变"});});
  entries.clear();emit();
}
function monitorProcessing() {
  if (pollTimer || pollController) return;
  pollTimer = setTimeout(async () => {
    pollTimer = undefined;
    const controller = new AbortController();pollController = controller;
    const pending = [...entries.values()].filter(entry => entry.task.status === "processing");
    for (let offset = 0; offset < pending.length && !controller.signal.aborted; offset += 10) {
      await Promise.allSettled(pending.slice(offset, offset + 10).map(async entry => {
        try {
          const data = await knowledgeRequest<{status: string; error: string; tasks: {kind: string; job_id: string; status: string; stage: string; progress_current: number; progress_total: number; error: string}[]}>(`${kbPath(entry.task.kbId)}/documents/${encodeURIComponent(entry.task.documentId!)}/stages`, "GET", undefined, {signal: controller.signal});
          if (controller.signal.aborted) return;
          const job = data.tasks.find(item => item.kind === "parse");
          const status = job?.status ?? data.status;
          const failed = status === "failed" || status === "cancelled";
          update(entry, {status: status === "completed" ? "completed" : failed ? status : "processing", processingFailed: failed,
            processingJobId: job?.job_id ?? null, processingLabel: job?.stage || "等待解析", error: job?.error || data.error || "",
            processingProgress: status === "completed" ? 100 : Math.max(0, Math.min(99, (job?.progress_current ?? 0) * 100 / (job?.progress_total || 100)))});
        } catch (reason) {
          if (reason instanceof KnowledgeRequestError && [401, 403, 404].includes(reason.status)) {
            if (!controller.signal.aborted) update(entry, {status: 'failed', processingFailed: true, processingLabel: '无法继续查看解析', error: reason.message});
            return;
          }
          if (!controller.signal.aborted) update(entry, {error: `解析状态暂时无法更新，将自动重试：${reason instanceof Error ? reason.message : String(reason)}`});
        }
      }));
    }
    if (pollController === controller) pollController = undefined;
    if (!controller.signal.aborted && [...entries.values()].some(entry => entry.task.status === "processing")) monitorProcessing();
  }, 3000);
}
function drain() {
  for (const entry of entries.values()) {
    if (active.size >= 3) break;
    if (entry.task.status !== "queued" || active.has(entry.task.id)) continue;
    active.add(entry.task.id);void execute(entry);
  }
}
async function execute(entry: Entry) {
  const controller = new AbortController();entry.controller = controller;entry.sample = undefined;
  try {
    controller.signal.throwIfAborted();
    if (!entry.result) {
      if (!entry.file) throw new Error("文件已释放，请重新选择文件");
      const suffix = entry.file.name.match(/\.([^.]+)$/)?.[1].toLowerCase();
      if (!suffix || !SUPPORTED_UPLOAD_EXTENSIONS.includes(`.${suffix}`)) throw new Error("不支持的文件格式");
      if (entry.file.size > 100 * 1024 * 1024) throw new Error("单个文件不能超过 100 MiB");
      if (/^(mp3|wav|m4a|aac|flac|ogg|opus|webm)$/.test(suffix) && entry.file.size > 25 * 1024 * 1024) throw new Error("音频文件不能超过 25 MiB");
      entry.result = await uploadLiteratureResumable(entry.task.kbId, entry.file, {
        batchId: entry.batchId, clientRequestId: entry.requestId, signal: controller.signal,
        onPhase: status => update(entry, {status}),
        onBytes: loaded => {
          const now = performance.now(), previous = entry.sample;
          if (!previous || now - previous.at >= 150 || loaded === entry.task.size) {
            const speed = previous && now > previous.at ? Math.max(0, loaded - previous.loaded) * 1000 / (now - previous.at) : 0;
            entry.sample = {at: now, loaded};
            update(entry, {loaded, speed, eta: speed > 0 ? Math.max(0, entry.task.size - loaded) / speed : null});
          }
        },
      });
    }
    controller.signal.throwIfAborted();
    if (!entry.result.document_id) throw new Error("上传结果缺少文档 ID");
    update(entry, {documentId: entry.result.document_id, status: "finalizing", loaded: entry.task.size, speed: 0, eta: null});
    if (entry.finalize) await entry.finalize(entry.result, controller.signal);
    controller.signal.throwIfAborted();
    update(entry, {status: entry.trackProcessing ? "processing" : "completed", error: "", processingLabel: entry.trackProcessing ? "等待解析" : ""});entry.file = null;
    entry.settle({status: "completed", result: entry.result});
    if (entry.trackProcessing) monitorProcessing();
  } catch (reason) {
    const cancelled = controller.signal.aborted;
    const error = cancelled ? (isSteelDesktop() ? "上传已取消，可重试同一上传任务" : "上传已取消，已接收的分片保留，可重试继续") : reason instanceof Error ? reason.message : String(reason);
    update(entry, {status: cancelled ? "cancelled" : "failed", error, speed: 0, eta: null});
    entry.settle({status: cancelled ? "cancelled" : "failed", error});
  } finally {
    active.delete(entry.task.id);entry.controller = undefined;drain();
  }
}
export function enqueueLiteratureUpload(options: {
  kbId: string; kbName: string; file: File; batchId?: string; requestId?: string;
  finalize?: Entry["finalize"];
  trackProcessing?: boolean;
}): {id: string; done: Promise<UploadOutcome>} {
  if (!scope) throw new Error("请登录后上传");
  const id = createClientRequestId();
  let settle!: Entry["settle"];
  const done = new Promise<UploadOutcome>(resolve => {settle = resolve;});
  entries.set(id, {task: {id, kbId: options.kbId, kbName: options.kbName, name: options.file.webkitRelativePath || options.file.name,
    size: options.file.size, loaded: 0, speed: 0, eta: null, status: "queued", error: "", documentId: null,
    processingProgress: 0, processingLabel: "", processingJobId: null, processingFailed: false},
    scope, file: options.file, batchId: options.batchId, requestId: options.requestId || id, finalize: options.finalize, trackProcessing: options.trackProcessing, settle});
  emit();drain();return {id, done};
}
export function cancelUploadTask(id: string) {
  const entry = entries.get(id);
  // Metadata/processing submission is a short commit step; avoid an ambiguous cancellation after acceptance.
  if (!entry || !isUploadActive(entry.task) || entry.task.status === "finalizing") return;
  if (entry.task.status === "processing") {
    if (entry.task.processingJobId) void knowledgeRequest(`${kbPath(entry.task.kbId)}/documents/${encodeURIComponent(entry.task.documentId!)}/cancel-parse?job_id=${encodeURIComponent(entry.task.processingJobId)}`, "POST")
      .then(() => update(entry, {processingLabel: "正在停止解析"})).catch(reason => update(entry, {error: reason.message}));
    return;
  }
  entry.controller?.abort();
  if (!active.has(id)) {update(entry, {status: "cancelled", error: "上传已取消"});entry.settle({status: "cancelled", error: "上传已取消"});}
}
export function retryUploadTask(id: string) {
  const entry = entries.get(id);
  if (!entry || active.has(id) || !["failed", "cancelled"].includes(entry.task.status)) return;
  if (entry.task.processingFailed) {
    const query = entry.task.processingJobId ? `?job_id=${encodeURIComponent(entry.task.processingJobId)}` : "";
    update(entry, {status: "finalizing", error: ""});
    void knowledgeRequest(`${kbPath(entry.task.kbId)}/documents/${encodeURIComponent(entry.task.documentId!)}/retry-processing${query}`, "POST")
      .then(() => {update(entry, {status: "processing", processingFailed: false, processingProgress: 0, processingLabel: "等待重试解析"});monitorProcessing();})
      .catch(reason => update(entry, {status: "failed", error: reason.message}));
    return;
  }
  entry.sample = undefined;update(entry, {status: "queued", error: "", speed: 0, eta: null});drain();
}
export function clearFinishedUploads() {
  entries.forEach((entry, id) => {if (!isUploadActive(entry.task) && !active.has(id)) entries.delete(id);});emit();
}
