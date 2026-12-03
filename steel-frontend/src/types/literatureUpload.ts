import type { LiteraturePrecheckResult } from "../services/literature";

export type KnowledgeUploadFile = {
  id: string;
  clientRequestId?: string;
  batchId?: string;
  documentId?: string;
  name: string;
  storageName?: string;
  size: number;
  progress: number;
  status: "prechecking" | "uploading" | "done" | "failed";
  precheckStatus?: "pending" | "ready" | "failed";
  precheck?: LiteraturePrecheckResult;
  error?: string;
};
