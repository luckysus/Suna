import { Activity, Download } from "lucide-react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import { renameLiteratureDocument } from "../../services/literature";
import useKnowledgeDocuments, { filename } from "./useKnowledgeDocuments";
import KnowledgeParsedDocument from "./KnowledgeParsedDocument";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeTagPicker from "./KnowledgeTagPicker";
import KnowledgeChunks from "./KnowledgeChunks";
import KnowledgeSourceHistory from "./KnowledgeSourceHistory";
import KnowledgeDocumentDetails from "./KnowledgeDocumentDetails";
import KnowledgeDocumentOverview from "./KnowledgeDocumentOverview";
import KnowledgeDocumentStages from "./KnowledgeDocumentStages";
import KnowledgeFolderPicker from "./KnowledgeFolderPicker";
import KnowledgePageAssistant from './KnowledgePageAssistant';
import KnowledgeOriginalPreview from './KnowledgeOriginalPreview';
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
export default function KnowledgeDocumentDialogs({
  kb,
  state,
}: {
  kb: KnowledgeBase;
  state: ReturnType<typeof useKnowledgeDocuments>;
}) {
  const {
    error,
    busy,
    previewDoc,
    setPreviewDoc,
    preview,
    previewError,
    previewTab,
    setPreviewTab,
    action,
    setAction,
    target,
    name,
    setName,
    folderValue,
    setFolderValue,
    tags: tag_ids,
    setTags: setTagIds,
    path,
    run,
    batch,
    batchDelete,
    folders,
    selectedDocs,
    rawURL,
    downloadURL,
    downloadDocument,
    traceOpen,
    setTraceOpen,
    selection,
    setSelection,
  } = state;
  return (
    <>
      {" "}
      {previewDoc && (
        <KnowledgeDialog
          title={filename(previewDoc)}
          drawer resizable widthKey="knowledge.document.sidebar.width"
          onClose={() => setPreviewDoc(null)}
          actions={<>
            <a href={downloadURL(previewDoc)} download={filename(previewDoc)} onClick={event => downloadDocument(event, previewDoc)} title="下载原文" aria-label="下载原文" className="rounded p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><Download size={18}/></a>
            <button type="button" title="查看处理流水线" aria-label="查看处理流水线" onClick={() => setTraceOpen(true)} className="rounded p-2 text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><Activity size={18}/></button>
            <KnowledgePageAssistant key={previewDoc.id} iconOnly context={{knowledge_base_id: kb.id, document_id: previewDoc.id}} title={`${kb.name} / ${filename(previewDoc)}`}/>
          </>}
        >
          <nav aria-label="文档内容" className="mb-4 flex shrink-0 flex-wrap gap-2">
            <button
              className={previewTab === "overview" ? primaryClass : buttonClass}
              onClick={() => setPreviewTab("overview")}
            >
              概览
            </button>
            <button
              className={previewTab === "preview" ? primaryClass : buttonClass}
              onClick={() => setPreviewTab("preview")}
            >
              原文与解析
            </button>
            <button
              className={previewTab === "chunks" ? primaryClass : buttonClass}
              onClick={() => setPreviewTab("chunks")}
            >
              分块与版本
            </button>
            {previewDoc.source_type !== "manual" && <button className={previewTab === "source" ? primaryClass : buttonClass} onClick={() => setPreviewTab("source")}>原文版本</button>}
            <button className={previewTab === "details" ? primaryClass : buttonClass} onClick={() => setPreviewTab("details")}>元数据与问题</button>
          </nav>
          {previewTab === "overview" ? (
            <KnowledgeDocumentOverview key={state.previewRevision} kb={kb} document={previewDoc} onPreview={() => setPreviewTab("preview")} onChunks={() => setPreviewTab("chunks")} onEdit={() => setPreviewTab("details")}/>
          ) : previewTab === "details" ? (
            <KnowledgeDocumentDetails key={state.previewRevision} kb={kb} document={previewDoc} onUpdated={state.reload}/>
          ) : previewTab === "source" ? (
            <KnowledgeSourceHistory key={state.previewRevision} kb={kb} document={previewDoc} onUpdated={async () => {await state.reload();setPreviewDoc({...previewDoc});}}/>
          ) : previewTab === "chunks" ? (
            <KnowledgeChunks key={state.previewRevision} kb={kb} document={previewDoc} />
          ) : (
            <div className="grid min-h-0 flex-1 gap-3" style={{gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))"}}>
              <div className="min-h-48 overflow-auto rounded-lg border">
                {previewDoc.source_type === "manual" ? (
                  <pre className="whitespace-pre-wrap break-words p-4 text-sm">
                    {preview?.content || "加载中…"}
                  </pre>
                ) : (
                  <KnowledgeOriginalPreview
                    url={rawURL(previewDoc)}
                    title={filename(previewDoc)}
                    path={`${path}/${encodeURIComponent(previewDoc.id)}`}
                  />
                )}
              </div>
              <div className="min-h-48 overflow-auto rounded-lg border p-4">
                {previewError ? (
                  <p role="alert" className="text-sm text-red-600">
                    {previewError}
                  </p>
                ) : preview ? (
                  preview.content ? (
                    <KnowledgeParsedDocument
                      canWrite={kb.can_write}
                      content={preview.content}
                      path={`${path}/${encodeURIComponent(previewDoc.id)}`}
                    />
                  ) : (
                    <p className="text-sm text-slate-500">暂无解析内容</p>
                  )
                ) : (
                  <p role="status" className="text-sm text-slate-500">
                    加载解析内容…
                  </p>
                )}
              </div>
            </div>
          )}
        </KnowledgeDialog>
      )}
      {previewDoc && traceOpen && (
        <KnowledgeDialog title={`处理流水线：${filename(previewDoc)}`} drawer resizable widthKey="knowledge.document.trace.width" onClose={() => setTraceOpen(false)}>
          <KnowledgeDocumentStages key={state.previewRevision} kb={kb} document={previewDoc} onUpdated={state.reload}/>
        </KnowledgeDialog>
      )}
      {action && (
        <KnowledgeDialog
          title={
            action === "delete"
              ? "删除文档"
              : action === "rename"
                ? "重命名文档"
                : action === "move" ? "移动到文件夹" : action === "tag" ? "设置标签" : "目录与标签"
          }
          onClose={() => {
            if (!busy) setAction(null);
          }}
        >
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await run(async () => {
                const targets = target ? [target] : selectedDocs;
                if (action === "tag") {
                  await knowledgeRequest(`${kbPath(kb.id)}/documents/tags`, "PUT", {
                    kb_id: kb.id,
                    document_ids: targets.map(doc => doc.id),
                    tag_ids,
                  });
                  return;
                }
                if (action === "delete") {
                  await batchDelete(targets);
                  return;
                }
                await batch(targets, async (doc) => {
                  if (action === "rename")
                    await renameLiteratureDocument(kb.id, doc.id, name);
                  else
                    await knowledgeRequest(
                      `${path}/${encodeURIComponent(doc.id)}/organization`,
                      "PUT",
                      {
                        folder: folderValue,
                        ...(action !== "move" ? { tag_ids } : {}),
                      },
                    );
                });
              });
              if (ok) {
                setAction(null);
                setSelection([]);
              }
            }}
          >
            {action === "delete" ? (
              <p className="text-sm leading-6">
                确定删除
                {target
                  ? `“${filename(target)}”`
                  : `选中的 ${selection.length} 个文档`}
                ？对应的检索数据也将被移除。
              </p>
            ) : action === "rename" ? (
              <label className="block text-sm">
                文件名称
                <input
                  autoFocus
                  required
                  className={`${inputClass} mt-2`}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            ) : (
              <>
                {action === "move" ? <KnowledgeFolderPicker folders={folders} value={folderValue} onChange={setFolderValue} disabled={busy} onCreate={async folder => {
                  const created = await run(async () => {
                    await knowledgeRequest(`${kbPath(kb.id)}/folders`, "POST", { action: "create", path: folder });
                  });
                  if (!created) throw new Error(error || "文件夹创建失败");
                }} /> : action !== "tag" && <label className="block text-sm">
                  文件夹
                  <input
                    autoFocus
                    className={`${inputClass} mt-2`}
                    value={folderValue}
                    onChange={(e) => setFolderValue(e.target.value)}
                    placeholder="例如：耐磨钢/热处理，留空为未分类"
                    list="knowledge-folders"
                  />
                  <datalist id="knowledge-folders">
                    {folders.map((value) => (
                      <option key={value} value={value} />
                    ))}
                  </datalist>
                </label>}
                {action !== "move" && <>
                  <KnowledgeTagPicker kbId={kb.id} value={tag_ids} onChange={setTagIds} disabled={busy}/>
                  <p className="text-xs text-slate-500">将替换所选文档的标签；留空会清除标签。</p>
                </>}
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <div className="flex justify-end">
              <button
                disabled={busy}
                className={
                  action === "delete"
                    ? `${buttonClass} text-red-600`
                    : primaryClass
                }
              >
                {busy ? "处理中…" : "确认"}
              </button>
            </div>
          </form>
        </KnowledgeDialog>
      )}
    </>
  );
}
