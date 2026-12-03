import KnowledgeDocumentDialogs from "./KnowledgeDocumentDialogs";
import { SUPPORTED_UPLOAD_ACCEPT } from "../../services/literatureFormats";
import KnowledgeDocumentAccess from "./KnowledgeDocumentAccess";
import KnowledgeTransfers from "./KnowledgeTransfers";
import KnowledgeUploadConfirm from "./KnowledgeUploadConfirm";
import { useState } from "react";
import KnowledgeManualEditor from "./KnowledgeManualEditor";
import { kbPath, type KnowledgeBase, type KnowledgeDocument } from "../../services/knowledgeWorkspace";
import { safeHttpUrl } from "../../utils/safeUrl";
import useKnowledgeDocuments, { filename, documentTime, type DocumentLocation } from "./useKnowledgeDocuments";
import KnowledgeDocumentFilters from "./KnowledgeDocumentFilters";
import KnowledgePopover from "./KnowledgePopover";
import KnowledgeDialog from "./KnowledgeDialog";
import {
  Download,
  FileText,
  FolderInput,
  ArrowRightLeft,
  RefreshCw,
  Sparkles,
  Search,
  Tags,
  Trash2,
  Upload,
} from "lucide-react";
import KnowledgeReparseDialog from "./KnowledgeReparseDialog";
import KnowledgeDocumentCardView from "./KnowledgeDocumentCardView";
import useKnowledgeMarquee from './useKnowledgeMarquee';
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";
import { API_BASE } from "../../services/api";
import { formatBeijingTime } from "../../utils/date";
import { desktopDocumentTypes, desktopFetch, isSteelDesktop } from "../../desktop/api";
import { desktopKnowledgeArchivePath } from "../../desktop/knowledge";

const statusLabels: Record<string, string> = {
  draft: "草稿",
  uploaded: "待解析",
  parsing: "解析中",
  parsed: "待入库",
  indexing: "入库中",
  completed: "已完成",
  failed: "失败", cancelled: "已取消",
};

export default function KnowledgeDocuments({ kb, documentId, onDocumentChange }: { kb: KnowledgeBase } & DocumentLocation) {
  const [manual, setManual] = useState<KnowledgeDocument | "new" | null>(null);
  const [reparse, setReparse] = useState<KnowledgeDocument | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [pendingUrls, setPendingUrls] = useState<string[]>([]);
  const [transferDocument, setTransferDocument] = useState<KnowledgeDocument | null>(null);
  const [wikiJobsOpen, setWikiJobsOpen] = useState(false);
  const stageFiles = (files: File[]) => {if (kb.can_write && !state.busy && files.length) setPendingFiles(files);};
  const state = useKnowledgeDocuments(kb, {documentId, onDocumentChange});
  const {
    folders,
    setName,
    error,
    downloadURL,
    loading,
    query,
    setQuery,
    status,
    tag,
    setTag,
    selection,
    setSelection,
    loadedDocuments,
    busy,
    progress,
    setPreviewDoc,
    openPreview,
    setAction,
    setTarget,
    setFolderValue,
    setTags,
    uploadInput,
    directoryInput,
    reload,
    run,
    process,
    cancelParse,
    batch,
    batchReparse,
    recompileWiki,
    uploadFiles,
    visible,
    selectedDocs,
  } = state;
  const marquee = useKnowledgeMarquee(kb.can_write && !busy, selection, setSelection, `${kb.id}:${state.view}:${state.pageDocuments.map(doc => doc.id).join(',')}`);
  const hasFilters = Boolean(query || status || tag.length || state.fileType || state.source || state.dateFrom || state.dateTo);
  const emptyDocuments = (
    <div className="py-16 text-center text-sm text-slate-500">
      {error ? "文档加载失败，请重试" : hasFilters ? "没有匹配的文档" : "暂无文档，可点击添加文件或拖拽文件到这里"}
    </div>
  );
  const startWikiRecompile = async (documents: KnowledgeDocument[]) => {
    const result = await recompileWiki(documents);
    if (!result.job) throw new Error("该文档没有创建新的Wiki任务");
    setWikiJobsOpen(true);
  };
  const downloadSelectedZip = async () => {
    const ids = selectedDocs.map(doc => doc.id);
    const response = isSteelDesktop() ? await desktopFetch(desktopKnowledgeArchivePath(kb.id), {
      method: "POST", body: JSON.stringify({ ids }),
    }) : await fetch(`${API_BASE}/api/knowledge-workspace${kbPath(kb.id)}/documents/download-zip`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kb_id: kb.id, document_ids: ids }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(typeof payload.detail === "string" ? payload.detail : `下载失败（${response.status}）`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "knowledge-documents.zip";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="min-w-0 flex-1 space-y-4"
        onDragOver={(e) => {
          if (kb.can_write) e.preventDefault();
        }}
        onDrop={(e) => {
          e.preventDefault();
          stageFiles(Array.from(e.dataTransfer.files));
        }}
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <label className="relative min-w-48 flex-1">
            <Search
              size={16}
              className="absolute left-3 top-3 text-slate-400"
            />
            <input
              aria-label="搜索文档"
              className={`${inputClass} pl-9`}
              placeholder="搜索文档名称"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <KnowledgeDocumentFilters state={state} kbId={kb.id} />
          <button type="button" disabled={busy} className={`${buttonClass} p-2`} onClick={() => void run(reload)} aria-label="刷新文档" title="刷新文档"><RefreshCw size={16} /></button>
          {kb.can_write && <KnowledgePopover closeOnAction>
            <summary className={`${primaryClass} cursor-pointer list-none px-3 py-2`} aria-label="添加文档" title="添加文档"><Upload size={16} /><span className="hidden sm:inline">添加文档</span></summary>
            <div className="absolute right-0 z-30 mt-2 w-40 rounded-lg border border-slate-200 bg-white p-1 shadow-xl">
              <button type="button" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => setManual("new")}>新建文档</button>
              <button type="button" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => uploadInput.current?.click()}>添加文件</button>
              <button type="button" className="block w-full rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => setPendingFiles([])}>导入网页</button>
              <button type="button" className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-sm hover:bg-slate-50" disabled={busy} onClick={() => directoryInput.current?.click()}><FolderInput size={14} />上传文件夹</button>
            </div>
          </KnowledgePopover>}
          <input ref={uploadInput} type="file" multiple accept={isSteelDesktop() ? desktopDocumentTypes : SUPPORTED_UPLOAD_ACCEPT} hidden onChange={(e) => {stageFiles(Array.from(e.target.files || []));e.target.value = "";}} />
          {kb.can_write && <input type="file" multiple hidden ref={node => {directoryInput.current = node;node?.setAttribute("webkitdirectory", "");}} onChange={e => {stageFiles(Array.from(e.target.files || []));e.target.value = "";}} />}
        </div>
        <div className="kb-count flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-medium text-[var(--app-text-muted)]">{loading && !state.total ? "正在加载…" : `${state.total} 个文档`}</span><div className="flex items-center gap-3 text-sm">{(query || status || tag.length || state.fileType || state.source || state.dateFrom || state.dateTo) && <span className="font-medium text-emerald-700">已应用筛选</span>}{kb.can_write && loadedDocuments.length > state.pageDocuments.length && <button type="button" className="font-medium text-emerald-700 underline underline-offset-2 disabled:text-slate-400" disabled={busy} onClick={() => setSelection([...new Set([...selection, ...loadedDocuments.map(doc => doc.id)])])}>全选已加载 {loadedDocuments.length} 项</button>}</div></div>
        {selection.length > 0 && kb.can_write && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm">
            <span>已选 {selection.length} 项</span>
            <button type="button" className="text-emerald-700 underline" disabled={busy} onClick={() => setSelection([])}>清除选择</button>
            <KnowledgeDocumentAccess kb={kb} documents={selectedDocs} onUpdated={reload} disabled={busy} />
            <KnowledgeTransfers kb={kb} documentIds={selectedDocs.map(doc => doc.id)} onUpdated={reload} disabled={busy} />
            <button type="button" disabled={busy || selectedDocs.length === 0} className={buttonClass} onClick={() => void run(downloadSelectedZip)} title="下载所选文档"><Download size={14} />下载 ZIP</button>
            <button
              disabled={busy}
              className={buttonClass}
              onClick={() => {
                setTarget(null);
                setFolderValue("");
                setTags([]);
                setAction("move");
              }}
            >
              <FolderInput size={14} />
              移动到文件夹
            </button>
            <button disabled={busy} className={buttonClass} onClick={() => {
              setTarget(null); setTags([]); setAction("tag");
            }}><Tags size={14} />设置标签</button>
            <button
              disabled={busy}
              className={buttonClass}
              onClick={() => void run(() => batchReparse(selectedDocs))}
            >
              <RefreshCw size={14} />
              重新解析
            </button>
            <button
              disabled={busy || !selectedDocs.every((doc) => doc.status === "completed")}
              className={buttonClass}
              title="只重新生成所选文档的Wiki"
              onClick={() => void run(async () => {
                await startWikiRecompile(selectedDocs);
                setSelection([]);
              })}
            >
              <Sparkles size={14} />
              重新Wiki
            </button>
            <button
              disabled={busy}
              className={`${buttonClass} text-red-600`}
              onClick={() => {
                setTarget(null);
                setAction("delete");
              }}
            >
              <Trash2 size={14} />
              删除
            </button>
          </div>
        )}
        {progress && (
          <p
            role="status"
            className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"
          >
            {progress}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="whitespace-pre-wrap rounded-lg bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}
        <div ref={marquee.ref} {...marquee.handlers} className={`overflow-x-auto rounded-lg border border-slate-200 bg-white ${marquee.box ? 'select-none' : ''}`}>
          {marquee.box && <div aria-hidden="true" className="pointer-events-none fixed z-40 border border-emerald-500 bg-emerald-400/15" style={marquee.box}/>}
          {state.view === "grid" ? (
            <KnowledgeDocumentCardView
              kb={kb}
              documents={state.pageDocuments}
              selection={marquee.selection}
              setSelection={setSelection}
              busy={busy}
              statusLabels={statusLabels}
              filename={filename}
              documentTime={documentTime}
              downloadURL={downloadURL}
              downloadDocument={state.downloadDocument}
              onPreview={setPreviewDoc}
              onTrace={(doc) => openPreview(doc, "stages")}
              onOrganize={(doc) => {
                setTarget(doc);
                setFolderValue(doc.folder || "");
                setTags(doc.tag_ids || []);
                setAction("organize");
              }}
              onReparse={(doc) => doc.source_type === "manual" ? setManual(doc) : setReparse(doc)}
              onWikiRecompile={(doc) => void run(async () => {
                await startWikiRecompile([doc]);
              })}
              onCancelParse={(doc) => void run(() => cancelParse(doc))}
              onRename={(doc) => {
                if (doc.source_type === "manual") {
                  setManual(doc);
                  return;
                }
                setTarget(doc);
                setName(filename(doc));
                setAction("rename");
              }}
              onDelete={(doc) => {
                setTarget(doc);
                setAction("delete");
              }}
              onTransfer={setTransferDocument}
            />
          ) : <table className="w-full text-left text-base">
            <thead className="bg-slate-50 text-sm font-medium text-slate-500">
              <tr>
                <th className="w-10 p-3">
                  {kb.can_write && (
                    <input
                      aria-label="全选当前文档"
                      type="checkbox"
                      checked={
                        state.pageDocuments.length > 0 &&
                        state.pageDocuments.every((doc) => selection.includes(doc.id))
                      }
                      onChange={(e) =>
                        setSelection(prev => e.target.checked
                          ? [...new Set([...prev, ...state.pageDocuments.map(doc => doc.id)])]
                          : prev.filter(id => !state.pageDocuments.some(doc => doc.id === id)))
                      }
                    />
                  )}
                </th>
                <th className="p-3">文档名称</th>
                <th className="p-3">状态</th>
                <th className="p-3">标签</th>
                <th className="p-3">来源 / 更新时间</th>
                <th className="p-3">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.pageDocuments.map((doc) => (
                <tr key={doc.id} data-document-id={doc.id} className={marquee.selection.includes(doc.id) ? 'bg-emerald-50' : 'hover:bg-slate-50/60'}>
                  <td className="p-3">
                    {kb.can_write && (
                      <input
                        aria-label={`选择${filename(doc)}`}
                        type="checkbox"
                        checked={marquee.selection.includes(doc.id)}
                        onChange={(e) =>
                          setSelection((prev) =>
                            e.target.checked
                              ? [...prev, doc.id]
                              : prev.filter((id) => id !== doc.id),
                          )
                        }
                      />
                    )}
                  </td>
                  <td className="p-3">
                    <button
                      className="flex max-w-sm items-center gap-2 text-left hover:text-emerald-700"
                      onClick={() => setPreviewDoc(doc)}
                    >
                      <FileText size={18} className="shrink-0 text-slate-400" />
                      <span className="kb-doc-title truncate" title={filename(doc)}>
                        {filename(doc)}
                      </span>
                    </button>
                    <span className="kb-doc-meta mt-1 block">
                      {((doc.size_bytes || doc.size || 0) / 1024).toFixed(1)} KB{" "}
                      {doc.folder ? `· ${doc.folder}` : ""}
                    </span>
                    {doc.description && <span className="kb-doc-meta mt-1 block max-w-sm truncate" title={doc.description}>{doc.description}</span>}
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      className={`whitespace-nowrap rounded px-2.5 py-1 text-sm font-medium ${doc.status === "completed" ? "bg-emerald-50 text-emerald-700" : doc.status === "failed" ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-600"}`}
                      title="查看处理状态"
                      onClick={() => openPreview(doc, "stages")}
                    >
                      {statusLabels[doc.status || ""] || doc.status}
                    </button>
                    {doc.error_message && (
                      <p className="mt-2 max-w-xs text-sm text-red-600">
                        {doc.error_message}
                      </p>
                    )}
                  </td>
                  <td className="kb-doc-meta p-3">
                    {doc.tags?.length ? doc.tags.map(tag => tag.name).join("、") : "—"}
                  </td>
                  <td className="kb-doc-meta p-3">
                    {safeHttpUrl(doc.source_url) ? <a href={safeHttpUrl(doc.source_url)} target="_blank" rel="noopener noreferrer" className="text-emerald-700 underline">网页导入</a> : <span>{doc.source_type === "manual" ? "手动文档" : "文件上传"}</span>}
                    <time className="mt-1 block whitespace-nowrap">{documentTime(doc) ? formatBeijingTime(documentTime(doc)) : "—"}</time>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      {kb.can_write && <a
                        className="rounded p-2 text-slate-500 hover:bg-slate-100"
                        href={downloadURL(doc)}
                        onClick={event => state.downloadDocument(event, doc)}
                        download={filename(doc)}
                        title="下载原文"
                        aria-label={`下载${filename(doc)}`}
                      >
                        <Download size={16} />
                      </a>}
                      {kb.can_write && (
                        <>
                          <button disabled={busy} className="rounded p-2 text-slate-500 hover:bg-slate-100" title="目录与标签" aria-label="目录与标签" onClick={() => {setTarget(doc); setFolderValue(doc.folder || ""); setTags(doc.tag_ids || []); setAction("organize");}}><Tags size={16} /></button>
                          <button disabled={busy} className="rounded p-2 text-slate-500 hover:bg-slate-100" title="复制或移动" aria-label={`复制或移动${filename(doc)}`} onClick={() => setTransferDocument(doc)}><ArrowRightLeft size={16} /></button>
                          {(doc.status === "parsing" || doc.status === "indexing") && <button
                            disabled={busy}
                            title="取消解析"
                            aria-label={`取消解析${filename(doc)}`}
                            className="rounded p-2 text-amber-600 hover:bg-amber-50"
                            onClick={() => void run(() => cancelParse(doc))}
                          >
                            <span aria-hidden="true">■</span>
                          </button>}
                          <button
                            disabled={busy}
                            title="重新解析"
                            aria-label="重新解析"
                            className="rounded p-2 text-slate-500 hover:bg-slate-100"
                            onClick={() =>
                              doc.source_type === "manual"
                                ? setManual(doc)
                                : setReparse(doc)
                            }
                          >
                            <RefreshCw size={16} />
                          </button>
                          {doc.status === "completed" && <button
                            disabled={busy}
                            title="重新生成Wiki"
                            aria-label={`重新生成Wiki：${filename(doc)}`}
                            className="rounded p-2 text-slate-500 hover:bg-slate-100"
                            onClick={() => void run(async () => {
                              await startWikiRecompile([doc]);
                            })}
                          >
                            <Sparkles size={16} />
                          </button>}
                          <button
                            disabled={busy}
                            className="px-2 text-xs text-emerald-700"
                            onClick={() => {
                              if (doc.source_type === "manual") {
                                setManual(doc);
                                return;
                              }
                              setTarget(doc);
                              setName(filename(doc));
                              setAction("rename");
                            }}
                          >
                            重命名
                          </button>
                          <button
                            disabled={busy}
                            title="删除"
                            aria-label={`删除${filename(doc)}`}
                            className="rounded p-2 text-red-500 hover:bg-red-50"
                            onClick={() => {
                              setTarget(doc);
                              setAction("delete");
                            }}
                          >
                            <Trash2 size={16} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>}
          {!visible.length && !hasFilters && kb.document_count === 0 ? emptyDocuments : !visible.length && loading ? (
            // Reserve the finished layout while the first page loads so switching
            // knowledge bases does not collapse the content and flash. An empty
            // knowledge base skips straight to its final state for the same reason.
            kb.document_count > 0 ? (
              <div aria-hidden="true" className="p-3">
                {state.view === "grid" ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-60 animate-pulse rounded-lg border border-slate-200 bg-[var(--app-surface-muted)]" />)}
                  </div>
                ) : (
                  <div className="space-y-2">{Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-12 animate-pulse rounded bg-[var(--app-surface-muted)]" />)}</div>
                )}
              </div>
            ) : <p role="status" className="py-16 text-center text-sm text-slate-500">正在加载文档…</p>
          ) : !visible.length ? emptyDocuments : null}
        </div>
        <nav aria-label="文档分页" className="flex flex-wrap items-center justify-end gap-3 text-sm">
          <label className="inline-flex items-center gap-2">每页 <AppSelect aria-label="每页文档数量" className="w-20" triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium" value={String(state.pageSize)} onChange={value => state.setPageSize(Number(value))} options={[20, 50, 100].map(size => ({ value: String(size), label: String(size) }))}/> 项</label>
          <button className={buttonClass} disabled={state.currentPage <= 1} onClick={() => state.setPage(state.currentPage - 1)}>上一页</button>
          <span>{state.currentPage} / {state.pageCount}</span>
          <button className={buttonClass} disabled={state.currentPage >= state.pageCount} onClick={() => state.setPage(state.currentPage + 1)}>下一页</button>
        </nav>
      </div>
      <KnowledgeDocumentDialogs kb={kb} state={state} />
      {pendingFiles && <KnowledgeUploadConfirm kb={kb} files={pendingFiles} urls={pendingUrls} onUrls={setPendingUrls} folder="" folders={folders} busy={busy} error={error} progress={progress} onFiles={setPendingFiles} onClose={() => {setPendingFiles(null);setPendingUrls([]);}} onSubmit={async options => {
        const failed = await uploadFiles(pendingFiles, options);
        setPendingFiles(failed.files.length || failed.urls.length ? failed.files : null);
        setPendingUrls(failed.urls);
      }}/>}
      {manual && (
        <KnowledgeManualEditor
          kb={kb}
          document={manual === "new" ? null : manual}
          onClose={() => setManual(null)}
          onSaved={reload}
        />
      )}
      {reparse && <KnowledgeReparseDialog kb={kb} document={reparse} busy={busy} onClose={() => setReparse(null)} onSubmit={async (modelId, processing) => { const ok = await run(() => process(reparse, modelId, processing)); if (ok) setReparse(null); else throw new Error("重新解析未启动，请检查页面提示后重试。"); }} />}
      {wikiJobsOpen && <KnowledgeDialog title="Wiki生成任务" onClose={() => {setWikiJobsOpen(false);void reload();}}><KnowledgeTransfers kb={kb} panel jobsOnly onUpdated={reload}/></KnowledgeDialog>}
      {transferDocument && <KnowledgeTransfers
        key={transferDocument.id}
        kb={kb}
        documentIds={[transferDocument.id]}
        onUpdated={reload}
        openOnMount
        onClosed={() => setTransferDocument(null)}
      />}
    </div>
  );
}
