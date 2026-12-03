import type { Dispatch, SetStateAction } from "react";
import {
  createLiteratureBatch,
  getLiteratureFileSha256,
  precheckLiteratureDocument,
} from "../services/literature";
import { enqueueLiteratureUpload, getUploadTasks, subscribeUploadTasks } from "../services/literatureUploadTasks";
import { createClientRequestId } from "../services/requestId";
import type { KnowledgeUploadFile } from "../types/literatureUpload";

type SetUploadedFiles = Dispatch<SetStateAction<KnowledgeUploadFile[]>>;
type ScopeCheck = (scope: string) => boolean;

type KnowledgePrecheckOptions = {
  parseMode: "precise" | "fast";
  extractImages: boolean;
  extractOcr: boolean;
  extractTables: boolean;
};

export async function prepareKnowledgeUpload({
  incomingFiles,
  queuedFiles,
  knowledgeBaseId,
  options,
  mutationScope,
  isCurrentAuthScope,
  setUploadedFiles,
}: {
  incomingFiles: File[];
  queuedFiles: KnowledgeUploadFile[];
  knowledgeBaseId: string;
  options: KnowledgePrecheckOptions;
  mutationScope: string;
  isCurrentAuthScope: ScopeCheck;
  setUploadedFiles: SetUploadedFiles;
}): Promise<string> {
  for (const [index, file] of incomingFiles.entries()) {
    const uploadId = queuedFiles[index].id;
    try {
      const fileSha256 = await getLiteratureFileSha256(file);
      if (!isCurrentAuthScope(mutationScope)) throw new Error("上传上下文已失效，请重新打开知识库后重试");
      const report = await precheckLiteratureDocument(knowledgeBaseId, {
        filename: file.name,
        size_bytes: file.size,
        file_sha256: fileSha256,
        parse_mode: options.parseMode,
        extract_images: options.extractImages,
        extract_ocr: options.extractOcr,
        extract_tables: options.extractTables,
      });
      if (!isCurrentAuthScope(mutationScope)) throw new Error("上传上下文已失效，请重新打开知识库后重试");
      setUploadedFiles(previous => previous.map(item => item.id === uploadId ? {
        ...item,
        precheckStatus: "ready",
        precheck: report,
      } : item));
    } catch (error) {
      // Precheck is advisory; an older server or a transient failure must not block upload.
      console.debug(`Literature precheck unavailable; continuing upload for ${file.name}`, error);
      if (!isCurrentAuthScope(mutationScope)) throw new Error("上传上下文已失效，请重新打开知识库后重试");
      setUploadedFiles(previous => previous.map(item => item.id === uploadId ? {
        ...item,
        precheckStatus: "failed",
      } : item));
    }
  }

  if (!isCurrentAuthScope(mutationScope)) throw new Error("上传上下文已失效，请重新打开知识库后重试");
  const batch = await createLiteratureBatch(knowledgeBaseId, incomingFiles.length, "local_upload", createClientRequestId());
  const batchId = batch.batch_id;
  if (!isCurrentAuthScope(mutationScope)) throw new Error("上传上下文已失效，请重新打开知识库后重试");
  setUploadedFiles(previous => previous.map(item => ({ ...item, batchId })));
  return batchId;
}

export async function uploadKnowledgeBatchFiles({
  incomingFiles,
  queuedFiles,
  knowledgeBaseId,
  batchId,
  mutationScope,
  isCurrentAuthScope,
  setUploadedFiles,
}: {
  incomingFiles: File[];
  queuedFiles: KnowledgeUploadFile[];
  knowledgeBaseId: string;
  batchId: string;
  mutationScope: string;
  isCurrentAuthScope: ScopeCheck;
  setUploadedFiles: SetUploadedFiles;
}): Promise<boolean> {
  if (!isCurrentAuthScope(mutationScope)) return false;
  const handles = incomingFiles.map((file, index) => enqueueLiteratureUpload({
    kbId: knowledgeBaseId, kbName: "知识库上传", file, batchId: batchId || undefined, requestId: queuedFiles[index].clientRequestId,
    finalize: async (result, signal) => {
      signal.throwIfAborted();
      if (!isCurrentAuthScope(mutationScope)) throw new Error("上传上下文已失效，请重新打开知识库后重试");
      setUploadedFiles(previous => previous.map(item => item.id === queuedFiles[index].id ? {
        ...item, documentId: result.document_id, name: result.source_file || result.session?.filename || item.name,
        storageName: result.source_file || result.session?.filename || item.name, progress: 100, status: "done",
      } : item));
    },
  }));
  const unsubscribe = subscribeUploadTasks(() => {
    if (!isCurrentAuthScope(mutationScope)) return;
    const tasks = getUploadTasks();
    setUploadedFiles(previous => previous.map(item => {
      const index = queuedFiles.findIndex(file => file.id === item.id);
      const task = index >= 0 ? tasks.find(value => value.id === handles[index].id) : null;
      return task ? {...item, progress: Math.round(task.loaded / Math.max(1, task.size) * 100), status: task.status === "completed" ? "done" : task.status === "failed" || task.status === "cancelled" ? "failed" : "uploading"} : item;
    }));
  });
  try {
    const outcomes = await Promise.all(handles.map(handle => handle.done));
    if (!isCurrentAuthScope(mutationScope)) return false;
    const failed = outcomes.filter(outcome => outcome.status !== "completed");
    if (failed.length) throw new Error(failed.map(outcome => outcome.error).join("\n"));
    return true;
  } finally {unsubscribe();}
}
