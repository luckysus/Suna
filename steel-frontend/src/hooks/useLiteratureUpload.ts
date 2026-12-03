import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KNOWLEDGE_MAX_PDF_BYTES, type LiteratureFolder, type LiteratureJob } from "../components/KnowledgeBaseWizard";
import { createLiteratureKnowledgeBase, deleteLiteratureDocument, deleteLiteratureFolder, deleteLiteratureJob, deleteLiteraturePdf, getLiteratureBatches, getLiteratureDocuments, getLiteratureFilePreview, getLiteratureFiles, getLiteratureFolders, getLiteratureJobLogs, getLiteratureJobs, getLiteratureKnowledgeBases, mergeLiteratureFolders, renameLiteratureDocument, renameLiteraturePdf, retryLiteratureBatch, startLiteratureProcessing, uploadLiteraturePdf, type LiteratureBatchInfo, type LiteratureFileInfo, type LiteratureFilePreview } from "../services/literature";
import { createClientRequestId } from "../services/requestId";
import { SUPPORTED_UPLOAD_EXTENSIONS } from "../services/literatureFormats";
import { prepareKnowledgeUpload, uploadKnowledgeBatchFiles } from "../utils/literatureUploadWorkflow";
import type { KnowledgeUploadFile } from "../types/literatureUpload";
import { pageVisible, refreshWhenVisible } from "../utils/polling";
export type KnowledgeViewMode = "create" | "detail";

export function useLiteratureUpload(authScopeKey: string) {
  const [showLiterature, setShowLiterature] = useState(false), [knowledgeViewMode, setKnowledgeViewMode] = useState<KnowledgeViewMode>("create");
  const [litFolders, setLitFolders] = useState<LiteratureFolder[]>([]), [litFoldersLoading, setLitFoldersLoading] = useState(false), [litFoldersLoaded, setLitFoldersLoaded] = useState(false);
  const [litJobs, setLitJobs] = useState<LiteratureJob[]>([]), [litBatches, setLitBatches] = useState<LiteratureBatchInfo[]>([]), [litBatchesLoading, setLitBatchesLoading] = useState(false);
  const [litLoading, setLitLoading] = useState<string | null>(null), [expandedJobLogs, setExpandedJobLogs] = useState<Record<string, string[]>>({}), [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [knowledgeStep, setKnowledgeStep] = useState<1 | 2 | 3>(1), [knowledgeName, setKnowledgeName] = useState(""), [knowledgeFolder, setKnowledgeFolder] = useState("");
  const [knowledgeBaseId, setKnowledgeBaseId] = useState(""), [knowledgeUploadedFiles, setKnowledgeUploadedFiles] = useState<KnowledgeUploadFile[]>([]), [knowledgeUploadBusy, setKnowledgeUploadBusy] = useState(false);
  const [knowledgeParseMode, setKnowledgeParseMode] = useState<"precise" | "fast">("precise"), [knowledgeExtractImages, setKnowledgeExtractImages] = useState(true), [knowledgeExtractOcr, setKnowledgeExtractOcr] = useState(true);
  const [knowledgeExtractTables, setKnowledgeExtractTables] = useState(true), [knowledgeEnableFormula, setKnowledgeEnableFormula] = useState(true), [knowledgePageRanges, setKnowledgePageRanges] = useState("");
  const [knowledgeFilterText, setKnowledgeFilterText] = useState(""), [knowledgeSegmentMode, setKnowledgeSegmentMode] = useState<"auto" | "custom" | "hierarchy">("auto");
  const [knowledgeMaxChunkSize, setKnowledgeMaxChunkSize] = useState(500), [knowledgeMinChunkSize, setKnowledgeMinChunkSize] = useState(50), [knowledgeChunkOverlap, setKnowledgeChunkOverlap] = useState(0);
  const [literatureFiles, setLiteratureFiles] = useState<LiteratureFileInfo[]>([]), [literatureFilesLoading, setLiteratureFilesLoading] = useState(false), [selectedLiteratureFile, setSelectedLiteratureFile] = useState("");
  const [literatureFilePreview, setLiteratureFilePreview] = useState<LiteratureFilePreview | null>(null), [literaturePreviewLoading, setLiteraturePreviewLoading] = useState(false);
  const selectedLiteratureFileRef = useRef(""), literatureFoldersRequestSeqRef = useRef(0), literatureJobsRequestSeqRef = useRef(0), literatureFoldersInFlightRef = useRef(false);
  const literatureJobsInFlightRef = useRef(false), literatureFilesRequestSeqRef = useRef(0), literaturePreviewRequestSeqRef = useRef(0), currentAuthScopeKeyRef = useRef(authScopeKey);
  currentAuthScopeKeyRef.current = authScopeKey;
  const isCurrentAuthScope = useCallback((scope: string) => Boolean(scope) && scope === currentAuthScopeKeyRef.current, []);
  const selectedKnowledgeFolder = knowledgeFolder || knowledgeName.trim();
  const selectedKnowledgeBase = useMemo(() => litFolders.find(folder => folder.name === selectedKnowledgeFolder), [litFolders, selectedKnowledgeFolder]);
  const selectedKnowledgeBaseId = knowledgeBaseId || selectedKnowledgeBase?.knowledge_base_id || "";
  const fetchLitFolders = useCallback(async (force = false) => {
    const requestScope = authScopeKey;
    if (!requestScope || requestScope !== currentAuthScopeKeyRef.current) return;
    if (literatureFoldersInFlightRef.current && !force) return;
    const requestSeq = ++literatureFoldersRequestSeqRef.current;
    literatureFoldersInFlightRef.current = true;
    setLitFoldersLoading(true);
    try {
      let folders: LiteratureFolder[] = [];
      try {
        const data = await getLiteratureKnowledgeBases();
        folders = (data.knowledge_bases || []).map(item => ({
          name: item.name || "",
          pdf_count: item.document_count || item.pdf_count || 0,
          knowledge_base_id: item.knowledge_base_id || item.id,
          access_mode: item.access_mode,
          revision: item.revision,
        })).filter(item => item.name);
      } catch {
        const data = await getLiteratureFolders();
        folders = data.folders || [];
      }
      if (requestSeq !== literatureFoldersRequestSeqRef.current || requestScope !== currentAuthScopeKeyRef.current) return;
      setLitFolders(folders);
      setLitFoldersLoaded(true);
    } catch (e) {
      console.error("Failed to fetch literature folders", e);
    } finally {
      if (requestSeq === literatureFoldersRequestSeqRef.current && requestScope === currentAuthScopeKeyRef.current) {
        literatureFoldersInFlightRef.current = false;
        setLitFoldersLoading(false);
      }
    }
  }, [authScopeKey]);

  const fetchLitJobs = useCallback(async (force = false) => {
    const requestScope = authScopeKey;
    if (!requestScope || requestScope !== currentAuthScopeKeyRef.current) return;
    if (literatureJobsInFlightRef.current && !force) return;
    const requestSeq = ++literatureJobsRequestSeqRef.current;
    literatureJobsInFlightRef.current = true;
    try {
      const data = await getLiteratureJobs();
      if (requestSeq !== literatureJobsRequestSeqRef.current || requestScope !== currentAuthScopeKeyRef.current) return;
      setLitJobs(data.jobs || []);
    } catch (e) {
      console.error("Failed to fetch literature jobs", e);
    } finally {
      if (requestSeq === literatureJobsRequestSeqRef.current && requestScope === currentAuthScopeKeyRef.current) {
        literatureJobsInFlightRef.current = false;
      }
    }
  }, [authScopeKey]);

  const fetchLitBatches = useCallback(async () => {
    const requestScope = authScopeKey;
    if (!requestScope || requestScope !== currentAuthScopeKeyRef.current) return;
    setLitBatchesLoading(true);
    try {
      const data = await getLiteratureBatches({ knowledgeBaseId: selectedKnowledgeBaseId || undefined });
      if (requestScope === currentAuthScopeKeyRef.current) setLitBatches(data.batches || []);
    } catch (error) {
      // Older servers may not expose batch endpoints yet; the existing job view remains usable.
      console.debug("Literature batch center unavailable", error);
    } finally {
      if (requestScope === currentAuthScopeKeyRef.current) setLitBatchesLoading(false);
    }
  }, [authScopeKey, selectedKnowledgeBaseId]);

  const retryLitBatch = useCallback(async (batchId: string) => {
    const requestScope = authScopeKey;
    if (!isCurrentAuthScope(requestScope)) return;
    await retryLiteratureBatch(batchId);
    if (!isCurrentAuthScope(requestScope)) return;
    await fetchLitBatches();
    await fetchLitJobs(true);
  }, [authScopeKey, fetchLitBatches, fetchLitJobs, isCurrentAuthScope]);

  useEffect(() => {
    selectedLiteratureFileRef.current = selectedLiteratureFile;
  }, [selectedLiteratureFile]);

  const fetchLiteratureFiles = useCallback(async (folder: string, preferredFile = "") => {
    const requestScope = authScopeKey;
    if (!requestScope || requestScope !== currentAuthScopeKeyRef.current) return;
    const targetFolder = folder.trim();
    const requestSeq = ++literatureFilesRequestSeqRef.current;
    if (!targetFolder) {
      setLiteratureFiles([]);
      setSelectedLiteratureFile("");
      setLiteratureFilePreview(null);
      return;
    }
    setLiteratureFilesLoading(true);
    setLiteratureFiles([]);
    setSelectedLiteratureFile("");
    setLiteratureFilePreview(null);
    try {
      let files: LiteratureFileInfo[] = [];
      const targetKnowledgeBaseId =
        knowledgeBaseId
        || litFolders.find(item => item.name === targetFolder)?.knowledge_base_id
        || "";
      if (targetKnowledgeBaseId) {
        const data = await getLiteratureDocuments(targetKnowledgeBaseId);
        files = (data.documents || []).map(document => ({
          ...document,
          name: document.source_file || document.paper_name || document.name || "",
          size: document.size || 0,
          document_id: document.id || document.document_id,
          knowledge_base_id: targetKnowledgeBaseId,
        })).filter(file => file.name);
      } else {
        const data = await getLiteratureFiles(targetFolder);
        files = data.files || [];
      }
      if (requestSeq !== literatureFilesRequestSeqRef.current || requestScope !== currentAuthScopeKeyRef.current) return;
      setLiteratureFiles(files);
      const nextFile = preferredFile || selectedLiteratureFileRef.current || files[0]?.name || "";
      setSelectedLiteratureFile(files.some(file => file.name === nextFile) ? nextFile : files[0]?.name || "");
    } catch (e) {
      console.error("Failed to fetch literature files", e);
      if (requestSeq !== literatureFilesRequestSeqRef.current || requestScope !== currentAuthScopeKeyRef.current) return;
      setLiteratureFiles([]);
      setSelectedLiteratureFile("");
      setLiteratureFilePreview(null);
    } finally {
      if (requestSeq === literatureFilesRequestSeqRef.current && requestScope === currentAuthScopeKeyRef.current) setLiteratureFilesLoading(false);
    }
  }, [authScopeKey, knowledgeBaseId, litFolders]);

  const openKnowledgeCreate = useCallback(() => {
    setKnowledgeViewMode("create");
    setKnowledgeStep(1);
    setKnowledgeName("");
    setKnowledgeFolder("");
    setKnowledgeBaseId("");
    setKnowledgeUploadedFiles([]);
    setKnowledgeParseMode("precise");
    setKnowledgeExtractImages(true);
    setKnowledgeExtractOcr(true);
    setKnowledgeExtractTables(true);
    setKnowledgeEnableFormula(true);
    setKnowledgePageRanges("");
    setKnowledgeFilterText("");
    setKnowledgeSegmentMode("auto");
    setKnowledgeMaxChunkSize(500);
    setKnowledgeMinChunkSize(50);
    setKnowledgeChunkOverlap(0);
    setSelectedLiteratureFile("");
    setLiteratureFilePreview(null);
  }, []);

  const openKnowledgeAppend = useCallback((folder: string) => {
    const targetFolder = folder.trim();
    if (!targetFolder) return;
    setKnowledgeViewMode("create");
    setKnowledgeStep(1);
    setKnowledgeName(targetFolder);
    setKnowledgeFolder(targetFolder);
    setKnowledgeBaseId(litFolders.find(folder => folder.name === targetFolder)?.knowledge_base_id || "");
    setKnowledgeUploadedFiles([]);
    setKnowledgeParseMode("precise");
    setKnowledgeExtractImages(true);
    setKnowledgeExtractOcr(true);
    setKnowledgeExtractTables(true);
    setKnowledgeEnableFormula(true);
    setKnowledgePageRanges("");
    setKnowledgeFilterText("");
    setKnowledgeSegmentMode("auto");
    setKnowledgeMaxChunkSize(500);
    setKnowledgeMinChunkSize(50);
    setKnowledgeChunkOverlap(0);
    setSelectedLiteratureFile("");
    setLiteratureFilePreview(null);
  }, [litFolders]);

  const openKnowledgeDetail = useCallback((folder: string) => {
    const targetFolder = folder.trim();
    if (!targetFolder) return;
    setKnowledgeViewMode("detail");
    setKnowledgeFolder(targetFolder);
    setKnowledgeName(targetFolder);
    setKnowledgeBaseId(litFolders.find(folder => folder.name === targetFolder)?.knowledge_base_id || "");
    setKnowledgeUploadedFiles([]);
    setSelectedLiteratureFile("");
    setLiteratureFilePreview(null);
  }, [litFolders]);

  const resetKnowledgeWizard = useCallback(() => {
    setKnowledgeViewMode("create");
    setKnowledgeStep(1);
    setKnowledgeName("");
    setKnowledgeFolder("");
    setKnowledgeBaseId("");
    setKnowledgeUploadedFiles([]);
    setKnowledgeParseMode("precise");
    setKnowledgeExtractImages(true);
    setKnowledgeExtractOcr(true);
    setKnowledgeExtractTables(true);
    setKnowledgeEnableFormula(true);
    setKnowledgePageRanges("");
    setKnowledgeFilterText("");
    setKnowledgeSegmentMode("auto");
    setKnowledgeMaxChunkSize(500);
    setKnowledgeMinChunkSize(50);
    setKnowledgeChunkOverlap(0);
    setExpandedJobId(null);
    setSelectedLiteratureFile("");
    setLiteratureFilePreview(null);
  }, []);

  useEffect(() => {
    literatureFoldersRequestSeqRef.current += 1;
    literatureJobsRequestSeqRef.current += 1;
    literatureFilesRequestSeqRef.current += 1;
    literaturePreviewRequestSeqRef.current += 1;
    literatureFoldersInFlightRef.current = false;
    literatureJobsInFlightRef.current = false;
    setShowLiterature(false);
    resetKnowledgeWizard();
    setLitFolders([]);
    setLitJobs([]);
    setLitFoldersLoading(Boolean(authScopeKey));
    setLitFoldersLoaded(false);
    setLitLoading(null);
    setExpandedJobLogs({});
    setKnowledgeUploadBusy(false);
    setLiteratureFiles([]);
    setLiteratureFilesLoading(false);
    selectedLiteratureFileRef.current = "";
    setLiteratureFilePreview(null);
    setLiteraturePreviewLoading(false);
    if (!authScopeKey) return;
    void Promise.all([fetchLitFolders(), fetchLitJobs()]);
  }, [authScopeKey, fetchLitFolders, fetchLitJobs, resetKnowledgeWizard]);

  const openKnowledgeWizard = useCallback(() => {
    resetKnowledgeWizard();
    setShowLiterature(true);
  }, [resetKnowledgeWizard]);

  const startLitProcessing = useCallback(async (folder: string, filenames: string[] = [], documentId = "", batchId = "") => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    setLitLoading(folder);
    try {
      if (!selectedKnowledgeBaseId || !documentId || filenames.length !== 1)
        throw new Error('文档身份信息缺失，请刷新知识库后重试');
      await startLiteratureProcessing({
        knowledge_base_id: selectedKnowledgeBaseId,
        document_id: documentId,
        batch_id: batchId || undefined,
        parse_mode: knowledgeParseMode,
        segment_mode: knowledgeSegmentMode,
        extract_images: knowledgeExtractImages,
        extract_ocr: knowledgeExtractOcr,
        extract_tables: knowledgeExtractTables,
        enable_formula: knowledgeEnableFormula,
        page_ranges: knowledgePageRanges.trim(),
        filter_text: knowledgeFilterText,
        max_chunk_size: knowledgeMaxChunkSize,
        min_chunk_size: knowledgeMinChunkSize,
        chunk_overlap: knowledgeChunkOverlap,
        filenames: [filenames[0]],
      });
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLitJobs(true);
      if (!isCurrentAuthScope(mutationScope)) return;
    } catch (e: any) {
      if (!isCurrentAuthScope(mutationScope)) return;
      alert(`启动处理失败：${e.message || e}`);
    } finally {
      if (!isCurrentAuthScope(mutationScope)) return;
      setLitLoading(null);
    }
  }, [authScopeKey, fetchLitJobs, isCurrentAuthScope, knowledgeChunkOverlap, knowledgeEnableFormula, knowledgeExtractImages, knowledgeExtractOcr, knowledgeExtractTables, knowledgeFilterText, knowledgeMaxChunkSize, knowledgeMinChunkSize, knowledgePageRanges, knowledgeParseMode, knowledgeSegmentMode, selectedKnowledgeBaseId]);

  const uploadKnowledgeFiles = useCallback(async (files: FileList | File[]) => {
    if (knowledgeUploadBusy) return;
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    const incomingFiles = Array.from(files);
    const invalidFiles = incomingFiles.filter(
      file => !SUPPORTED_UPLOAD_EXTENSIONS.some(ext => file.name.toLowerCase().endsWith(ext)),
    );
    if (incomingFiles.length === 0) return;
    if (invalidFiles.length > 0) {
      alert("不支持的文件类型，仅支持 PDF、图片、Office 文档");
      return;
    }
    const oversizeFile = incomingFiles.find(file => file.size > KNOWLEDGE_MAX_PDF_BYTES);
    if (oversizeFile) {
      alert(`单个文件不能超过 100MB：${oversizeFile.name}`);
      return;
    }
    if (incomingFiles.length > 300) {
      alert("单个知识库最多上传 300 个文件");
      return;
    }
    const folderName = (knowledgeFolder || knowledgeName.trim()).trim();
    if (!folderName) {
      alert("请先填写知识库名称");
      return;
    }
    setKnowledgeFolder(folderName);
    setKnowledgeName(folderName);
    setKnowledgeUploadBusy(true);
    let targetKnowledgeBaseId = selectedKnowledgeBaseId;
    try {
      if (!targetKnowledgeBaseId) {
        const created = await createLiteratureKnowledgeBase(folderName);
        if (!isCurrentAuthScope(mutationScope)) return;
        targetKnowledgeBaseId = String(created.knowledge_base_id || created.id || "");
        if (!targetKnowledgeBaseId) throw new Error("创建知识库失败：缺少 knowledge_base_id");
        setKnowledgeBaseId(targetKnowledgeBaseId);
      }
    } catch (error: any) {
      setKnowledgeUploadBusy(false);
      alert(`创建知识库失败：${error.message || error}`);
      return;
    }
    const queuedFiles = incomingFiles.map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      clientRequestId: createClientRequestId(),
      name: file.name,
      size: file.size,
      progress: 8,
      status: "prechecking" as const,
      precheckStatus: "pending" as const,
    }));
    setKnowledgeUploadedFiles(queuedFiles);
    let batchId: string;
    try {
      batchId = await prepareKnowledgeUpload({
        incomingFiles,
        queuedFiles,
        knowledgeBaseId: targetKnowledgeBaseId,
        options: {
          parseMode: knowledgeParseMode,
          extractImages: knowledgeExtractImages,
          extractOcr: knowledgeExtractOcr,
          extractTables: knowledgeExtractTables,
        },
        mutationScope,
        isCurrentAuthScope,
        setUploadedFiles: setKnowledgeUploadedFiles,
      });
    } catch (error: any) {
      setKnowledgeUploadBusy(false);
      setKnowledgeUploadedFiles(previous => previous.map(item => ({
        ...item,
        status: 'failed' as const,
        precheckStatus: 'failed' as const,
        error: error.message || String(error),
      })));
      alert(`准备上传批次失败：${error.message || error}`);
      return;
    }
    try {
      const uploadCompleted = await uploadKnowledgeBatchFiles({
        incomingFiles,
        queuedFiles,
        knowledgeBaseId: targetKnowledgeBaseId,
        batchId,
        mutationScope,
        isCurrentAuthScope,
        setUploadedFiles: setKnowledgeUploadedFiles,
      });
      if (!uploadCompleted) {
        setKnowledgeUploadBusy(false);
        return;
      }
      await fetchLitBatches();
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLitFolders(true);
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLiteratureFiles(folderName);
      if (!isCurrentAuthScope(mutationScope)) return;
    } catch (error: any) {
      if (!isCurrentAuthScope(mutationScope)) return;
      setKnowledgeUploadedFiles(prev => prev.map(item => ["prechecking", "uploading"].includes(item.status) ? { ...item, status: "failed", error: error.message || "上传失败" } : item));
      alert(`上传失败：${error.message || error}`);
    } finally {
      if (!isCurrentAuthScope(mutationScope)) return;
      setKnowledgeUploadBusy(false);
    }
  }, [authScopeKey, fetchLitBatches, fetchLitFolders, fetchLiteratureFiles, isCurrentAuthScope, knowledgeExtractImages, knowledgeExtractOcr, knowledgeExtractTables, knowledgeFolder, knowledgeName, knowledgeParseMode, selectedKnowledgeBaseId]);

  const renameKnowledgeFile = useCallback(async (filename: string, newFilename: string) => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    const folderName = selectedKnowledgeFolder.trim();
    const nextName = newFilename.trim();
    if (!folderName || !filename || !nextName || filename === nextName) return;
    try {
      const fileInfo = literatureFiles.find(file => file.name === filename);
      const result = selectedKnowledgeBaseId && fileInfo?.document_id
        ? await renameLiteratureDocument(selectedKnowledgeBaseId, fileInfo.document_id, nextName)
        : await renameLiteraturePdf(folderName, filename, nextName);
      if (!isCurrentAuthScope(mutationScope)) return;
      const finalName = ("filename" in result ? result.filename : undefined)
        || ("document" in result ? result.document?.source_file : undefined)
        || nextName;
      setKnowledgeUploadedFiles(prev => prev.map(item => (item.storageName || item.name) === filename ? { ...item, name: finalName, storageName: finalName } : item));
      await fetchLitFolders(true);
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLiteratureFiles(folderName, finalName);
      if (!isCurrentAuthScope(mutationScope)) return;
    } catch (error: any) {
      if (!isCurrentAuthScope(mutationScope)) return;
      alert(`重命名失败：${error.message || error}`);
    }
  }, [authScopeKey, fetchLitFolders, fetchLiteratureFiles, isCurrentAuthScope, literatureFiles, selectedKnowledgeBaseId, selectedKnowledgeFolder]);

  const deleteKnowledgeFile = useCallback(async (filename: string) => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    const folderName = selectedKnowledgeFolder.trim();
    if (!folderName || !filename) return;
    try {
      const fileInfo = literatureFiles.find(file => file.name === filename);
      if (selectedKnowledgeBaseId && fileInfo?.document_id) {
        await deleteLiteratureDocument(selectedKnowledgeBaseId, fileInfo.document_id);
      } else {
        await deleteLiteraturePdf(folderName, filename);
      }
      if (!isCurrentAuthScope(mutationScope)) return;
      setKnowledgeUploadedFiles(prev => prev.filter(item => (item.storageName || item.name) !== filename));
      setLiteratureFiles(prev => prev.filter(item => item.name !== filename));
      if (selectedLiteratureFile === filename) {
        setSelectedLiteratureFile("");
        setLiteratureFilePreview(null);
      }
      await fetchLitFolders(true);
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLiteratureFiles(folderName);
      if (!isCurrentAuthScope(mutationScope)) return;
    } catch (error: any) {
      if (!isCurrentAuthScope(mutationScope)) return;
      alert(`删除失败：${error.message || error}`);
    }
  }, [authScopeKey, fetchLitFolders, fetchLiteratureFiles, isCurrentAuthScope, literatureFiles, selectedKnowledgeBaseId, selectedKnowledgeFolder, selectedLiteratureFile]);

  const deleteKnowledgeFolder = useCallback(async (folder: string) => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    const targetFolder = folder.trim();
    if (!targetFolder) return;
    if (!window.confirm(`确定删除知识库「${targetFolder}」吗？这会删除该知识库的 PDF 和已生成的解析输出。`)) return;
    if (!isCurrentAuthScope(mutationScope)) return;
    try {
      await deleteLiteratureFolder(targetFolder);
      if (!isCurrentAuthScope(mutationScope)) return;
      if (selectedKnowledgeFolder === targetFolder) {
        openKnowledgeCreate();
      }
      await fetchLitFolders(true);
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLitJobs(true);
      if (!isCurrentAuthScope(mutationScope)) return;
    } catch (error: any) {
      if (!isCurrentAuthScope(mutationScope)) return;
      alert(`删除知识库失败：${error.message || error}`);
    }
  }, [authScopeKey, fetchLitFolders, fetchLitJobs, isCurrentAuthScope, openKnowledgeCreate, selectedKnowledgeFolder]);

  const mergeKnowledgeFolder = useCallback(async (
    source: string,
    target: string,
    options: { mode?: "new" | "existing"; destination?: string } = {},
  ) => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    const sourceFolder = source.trim();
    const targetFolder = target.trim();
    if (!sourceFolder || !targetFolder || sourceFolder === targetFolder) return;
    const destinationFolder = (options.destination || "").trim();
    if (options.mode === "new" && !destinationFolder) return;
    try {
      const result = await mergeLiteratureFolders(sourceFolder, targetFolder, {
        mode: options.mode || "existing",
        destination: destinationFolder,
      });
      if (!isCurrentAuthScope(mutationScope)) return;
      const selectedFolder = result.destination || destinationFolder || targetFolder;
      alert(`合并完成：复制 ${result.copied_pdfs || 0} 个 PDF${result.copied_output ? "，并复用已处理输出" : ""}`);
      await fetchLitFolders(true);
      if (!isCurrentAuthScope(mutationScope)) return;
      openKnowledgeDetail(selectedFolder);
    } catch (error: any) {
      if (!isCurrentAuthScope(mutationScope)) return;
      alert(`合并知识库失败：${error.message || error}`);
    }
  }, [authScopeKey, fetchLitFolders, isCurrentAuthScope, openKnowledgeDetail]);

  const selectedFolderInfo = useMemo(
    () => litFolders.find(folder => folder.name === selectedKnowledgeFolder),
    [litFolders, selectedKnowledgeFolder],
  );
  const canContinueKnowledgeUpload = Boolean(selectedKnowledgeFolder && knowledgeUploadedFiles.some(file => file.status === "done"));

  const processedUploadKeysRef = useRef<Set<string>>(new Set());
  const confirmKnowledgeProcessing = useCallback(async () => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    if (!selectedKnowledgeFolder) {
      alert("请先上传或选择 PDF");
      return;
    }
    const uploadedItems = knowledgeUploadedFiles
      .filter(file => file.status === "done")
      .map(file => ({
        filename: file.storageName || file.name,
        documentId: String(file.documentId || ""),
        batchId: String(file.batchId || ""),
      }))
      .filter(file => file.filename)
      .filter(item => !processedUploadKeysRef.current.has(`${item.documentId || item.filename}|${item.batchId}`));
    for (const item of uploadedItems) {
      await startLitProcessing(
        selectedKnowledgeFolder,
        [item.filename],
        item.documentId,
        item.batchId,
      );
      processedUploadKeysRef.current.add(`${item.documentId || item.filename}|${item.batchId}`);
    }
    if (!isCurrentAuthScope(mutationScope)) return;
    await fetchLitJobs(true);
    if (!isCurrentAuthScope(mutationScope)) return;
    setKnowledgeStep(3);
  }, [authScopeKey, fetchLitJobs, isCurrentAuthScope, knowledgeUploadedFiles, selectedKnowledgeFolder, startLitProcessing]);

  const deleteLitJob = useCallback(async (jobId: string) => {
    const mutationScope = authScopeKey;
    if (!isCurrentAuthScope(mutationScope)) return;
    try {
      await deleteLiteratureJob(jobId);
      if (!isCurrentAuthScope(mutationScope)) return;
      await fetchLitJobs(true);
      if (!isCurrentAuthScope(mutationScope)) return;
    } catch (e) {
      if (!isCurrentAuthScope(mutationScope)) return;
      console.error("Failed to delete job", e);
    }
  }, [authScopeKey, fetchLitJobs, isCurrentAuthScope]);

  useEffect(() => {
    if (showLiterature) {
      fetchLitFolders();
      fetchLitJobs();
      fetchLitBatches();
      const interval = setInterval(() => {
        if (!pageVisible()) return;
        fetchLitJobs();
        fetchLitBatches();
      }, 5000);
      const stopVisible = refreshWhenVisible(() => { fetchLitJobs(); fetchLitBatches(); });
      return () => { clearInterval(interval); stopVisible(); };
    }
  }, [showLiterature, fetchLitBatches, fetchLitFolders, fetchLitJobs]);

  useEffect(() => {
    if (!showLiterature || knowledgeViewMode !== "detail" || !selectedKnowledgeFolder) return;
    void fetchLiteratureFiles(selectedKnowledgeFolder);
  }, [fetchLiteratureFiles, knowledgeViewMode, selectedKnowledgeFolder, showLiterature]);

  useEffect(() => {
    const requestSeq = ++literaturePreviewRequestSeqRef.current;
    const requestScope = authScopeKey;
    if (!requestScope || requestScope !== currentAuthScopeKeyRef.current || !selectedKnowledgeFolder || !selectedLiteratureFile) {
      setLiteratureFilePreview(null);
      setLiteraturePreviewLoading(false);
      return;
    }
    let cancelled = false;
    setLiteraturePreviewLoading(true);
    getLiteratureFilePreview(selectedKnowledgeFolder, selectedLiteratureFile)
      .then(data => {
        if (!cancelled && requestSeq === literaturePreviewRequestSeqRef.current && requestScope === currentAuthScopeKeyRef.current) setLiteratureFilePreview(data);
      })
      .catch(error => {
        console.error("Failed to fetch literature preview", error);
        if (!cancelled && requestSeq === literaturePreviewRequestSeqRef.current && requestScope === currentAuthScopeKeyRef.current) setLiteratureFilePreview(null);
      })
      .finally(() => {
        if (!cancelled && requestSeq === literaturePreviewRequestSeqRef.current && requestScope === currentAuthScopeKeyRef.current) setLiteraturePreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authScopeKey, selectedKnowledgeFolder, selectedLiteratureFile]);

  useEffect(() => {
    const requestScope = authScopeKey;
    if (!requestScope || requestScope !== currentAuthScopeKeyRef.current || !expandedJobId) return;
    let cancelled = false;
    const fetchLogs = async () => {
      if (!pageVisible()) return;
      try {
        const data = await getLiteratureJobLogs(expandedJobId);
        if (!cancelled && requestScope === currentAuthScopeKeyRef.current && data.ok) {
          setExpandedJobLogs(prev => ({ ...prev, [expandedJobId]: data.logs as string[] }));
        }
      } catch {
        // ignore polling failures
      }
    };
    fetchLogs();
    const interval = setInterval(fetchLogs, 2000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [authScopeKey, expandedJobId]);

  return {
    showLiterature, setShowLiterature, knowledgeViewMode, setKnowledgeViewMode,
    openKnowledgeCreate, openKnowledgeAppend, openKnowledgeDetail,
    litFolders, litFoldersLoading, litFoldersLoaded, litJobs, litBatches, litBatchesLoading, litLoading,
    expandedJobLogs, expandedJobId, setExpandedJobId,
    knowledgeStep, setKnowledgeStep, knowledgeName, setKnowledgeName, knowledgeFolder, setKnowledgeFolder,
    knowledgeUploadedFiles, setKnowledgeUploadedFiles, knowledgeUploadBusy,
    knowledgeParseMode, setKnowledgeParseMode, knowledgeExtractImages, setKnowledgeExtractImages,
    knowledgeExtractOcr, setKnowledgeExtractOcr, knowledgeExtractTables, setKnowledgeExtractTables,
    knowledgeEnableFormula, setKnowledgeEnableFormula, knowledgePageRanges, setKnowledgePageRanges,
    knowledgeFilterText, setKnowledgeFilterText, knowledgeSegmentMode, setKnowledgeSegmentMode,
    knowledgeMaxChunkSize, setKnowledgeMaxChunkSize, knowledgeMinChunkSize, setKnowledgeMinChunkSize,
    knowledgeChunkOverlap, setKnowledgeChunkOverlap,
    literatureFiles, literatureFilesLoading, selectedLiteratureFile, setSelectedLiteratureFile,
    literatureFilePreview, literaturePreviewLoading,
    fetchLitFolders, fetchLitJobs, fetchLitBatches, retryLitBatch, fetchLiteratureFiles, startLitProcessing,
    resetKnowledgeWizard, openKnowledgeWizard, uploadKnowledgeFiles, renameKnowledgeFile, deleteKnowledgeFile,
    deleteKnowledgeFolder, mergeKnowledgeFolder, selectedKnowledgeFolder, selectedFolderInfo,
    canContinueKnowledgeUpload, confirmKnowledgeProcessing, deleteLitJob,
  };
}
