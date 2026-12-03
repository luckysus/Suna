import { enqueueLiteratureUpload } from "./literatureUploadTasks";
import { startLiteratureProcessing } from "./literature";
import { kbPath, knowledgeRequest, type KnowledgeBase, type KnowledgeDocument } from "./knowledgeWorkspace";
import type { LiteratureProcessingOptions } from "./literatureTypes";

export function queueKnowledgeFiles(kb: KnowledgeBase, files: File[], options?: {folder: string; tag_ids: string[]; processing: LiteratureProcessingOptions}) {
  return files.map(file => enqueueLiteratureUpload({kbId: kb.id, kbName: kb.name, file,
    trackProcessing: true,
    finalize: async (result, signal) => {
      const documentPath = `${kbPath(kb.id)}/documents/${encodeURIComponent(result.document_id!)}`;
      const folder = [options?.folder || "", file.webkitRelativePath.split("/").slice(0, -1).join("/")].filter(Boolean).join("/");
      if (folder || options?.tag_ids.length) await knowledgeRequest(`${documentPath}/organization`, "PUT", {folder, ...(options?.tag_ids.length ? {tag_ids: options.tag_ids} : {})}, {signal});
      const {document} = await knowledgeRequest<{document: KnowledgeDocument}>(documentPath, "GET", undefined, {signal});
      // An interrupted request may already have started processing; inspect the formal document state before retrying.
      if (document.status !== "uploaded") return;
      await startLiteratureProcessing({...kb.processing, ...options?.processing, knowledge_base_id: kb.id, document_id: document.id,
        batch_id: result.batch_id || result.session?.batch_id || undefined, process_source: "upload",
        filenames: [result.source_file || result.session?.filename || file.name]}, signal);
    },
  }));
}
