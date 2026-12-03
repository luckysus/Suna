import { useEffect, useRef, useState } from "react";
import {
  kbPath,
  knowledgeRequest,
  documentProcessingConfig,
  type DocumentProcessSnapshot,
  type KnowledgeBase,
  type KnowledgeDocument,
} from "../../services/knowledgeWorkspace";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import { formatBeijingTime } from "../../utils/date";
import KnowledgeChunkQuestions from "./KnowledgeChunkQuestions";
import KnowledgeDialog from "./KnowledgeDialog";
import { SourceLocationLink } from "./SourceDocumentPreview";
import type { SourceLocator } from "../../types/sourceLocations";
import { isSteelDesktop } from "../../desktop/api";

export type Chunk = {
  id: number;
  content: string;
  header_path?: string;
  source_locators: SourceLocator[];
  revision: number;
  is_enabled: boolean;
  content_revision: number;
  generated_questions: { id: string; question: string; content_revision: number }[];
};
type Revision = { revision: number; content: string; created_at: string };
export default function KnowledgeChunks({
  kb,
  document,
}: {
  kb: KnowledgeBase;
  document: KnowledgeDocument;
}) {
  const [chunks, setChunks] = useState<Chunk[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [processConfig, setProcessConfig] = useState<DocumentProcessSnapshot | null>(null);
  useEffect(() => {let active = true;documentProcessingConfig(kb.id, document.id).then(result => {if (active) setProcessConfig(result);}).catch(() => {});return () => {active = false;};}, [kb.id, document.id, document.status]);
  const [editing, setEditing] = useState<Chunk | null>(null),
    [content, setContent] = useState(""),
    [busy, setBusy] = useState(false),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0);
  const [history, setHistory] = useState<{
    id: number;
    revisions: Revision[];
  } | null>(null);
  const [total, setTotal] = useState(0);
  const [snapshot, setSnapshot] = useState("");
  const [removing, setRemoving] = useState<Chunk | "all" | null>(null);
  const path = `${kbPath(kb.id)}/documents/${encodeURIComponent(document.id)}/chunks`;
  const pagePath = `${path}?offset=${page * 10}&limit=10&query=${encodeURIComponent(query)}`;
  const currentPage = useRef(pagePath);
  currentPage.current = pagePath;
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setChunks([]);
    setTotal(0);
    setEditing(null);
    setHistory(null);
    setRemoving(null);
    setSnapshot("");
    knowledgeRequest<{ chunks: Chunk[]; total: number; snapshot: string }>(pagePath)
      .then((data) => {
        if (active) { setChunks(data.chunks); setTotal(data.total); setSnapshot(data.snapshot); }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pagePath]);
  const mutate = async (chunk: Chunk, suffix: string, method: string, body?: unknown): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      await knowledgeRequest(`${path}/${chunk.id}${suffix}`, method, body);
      const result = await knowledgeRequest<{ chunks: Chunk[]; total: number; snapshot: string }>(pagePath);
      if (currentPage.current !== pagePath) return false;
      setChunks(result.chunks);
      setTotal(result.total);
      setSnapshot(result.snapshot);
      setEditing(null);
      setHistory(null);
      return true;
    } catch (e) {
      if (currentPage.current === pagePath) setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true); setError("");
    try {
      const target = removing === "all" ? `${path}?expected_snapshot=${snapshot}` : `${path}/${removing.id}?expected_revision=${removing.revision}`;
      await knowledgeRequest(target, "DELETE");
      const result = await knowledgeRequest<{ chunks: Chunk[]; total: number; snapshot: string }>(pagePath);
      if (currentPage.current !== pagePath) return;
      setChunks(result.chunks); setTotal(result.total); setSnapshot(result.snapshot);
      setRemoving(null); setEditing(null); setHistory(null);
      if (page > 0 && !result.chunks.length) setPage(page - 1);
    } catch (e) {
      if (currentPage.current === pagePath) setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  const revert = async (chunk: Chunk, targetRevision: number) => {
    setBusy(true); setError("");
    try {
      const result = await knowledgeRequest<{chunk: Chunk}>("/chunks/by-id/" + chunk.id + "/revert", "POST", {expected_revision: chunk.revision, target_revision: targetRevision});
      setChunks(current => current.map(item => item.id === result.chunk.id ? result.chunk : item));
      setHistory(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {processConfig?.config && <p className="text-xs text-slate-500">
        当前分块由第 {processConfig.revision || 1} 版解析配置生成
        {processConfig.fingerprint ? `（${processConfig.fingerprint.slice(0, 8)}）` : ""}
        ：最大 {processConfig.config.processing.max_chunk_size} 字符
        {processConfig.config.processing.enable_parent_child ? `，父子 ${processConfig.config.processing.parent_chunk_size}/${processConfig.config.processing.child_chunk_size}` : ""}。
      </p>}
      <input
        aria-label="搜索分块"
        className={inputClass}
        placeholder="搜索分块内容"
        value={query}
        disabled={busy}
        onChange={(e) => {
          setQuery(e.target.value);
          setPage(0);
        }}
      />
      <p className="text-xs text-slate-500">
        {total} 个分块 · 编辑后会重新生成该分块向量，原始文件保持不变
      </p>
      {kb.can_write && <button className={buttonClass} disabled={busy || loading || !snapshot || editing !== null} onClick={() => { setError(""); setRemoving("all"); }}>清空文档分块</button>}
      {error && !removing && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-sm">
          加载分块…
        </p>
      ) : (
        chunks.map((chunk) => (
          <article key={chunk.id} className="rounded-lg border p-4">
            <div className="mb-3 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
              <span>
                #{chunk.id} {chunk.header_path} · 版本 {chunk.revision}
                {chunk.is_enabled === false ? " · 已停用（不参与检索）" : " · 已启用"}
              </span>
              <div className="flex gap-3">
                <SourceLocationLink reference={{knowledge_base_id: kb.id, document_id: document.id, source_locators: chunk.source_locators, desktop_chunk_id: isSteelDesktop() ? chunk.id : undefined}}/>
                <button
                  disabled={busy}
                  onClick={async () => {
                    setError("");
                    try {
                      const data = await knowledgeRequest<{
                        revisions: Revision[];
                      }>(`${path}/${chunk.id}/revisions`);
                      if (currentPage.current === pagePath) setHistory({ id: chunk.id, revisions: data.revisions });
                    } catch (e) {
                      setError(e instanceof Error ? e.message : String(e));
                    }
                  }}
                >
                  历史版本
                </button>
                {kb.can_write && <button disabled={busy || editing !== null} className={buttonClass} onClick={() => void mutate(chunk, "", "PUT", { is_enabled: chunk.is_enabled === false, expected_revision: chunk.revision })}>
                  {chunk.is_enabled === false ? "启用分块" : "停用分块"}
                </button>}
                {kb.can_write && (
                  <button
                    disabled={busy}
                    className="text-emerald-700"
                    onClick={() => {
                      setEditing(chunk);
                      setContent(chunk.content);
                    }}
                  >
                    编辑
                  </button>
                )}
                {kb.can_write && <button className="text-red-600" disabled={busy || editing !== null} onClick={() => { setError(""); setRemoving(chunk); }}>删除分块</button>}
              </div>
            </div>
            {editing?.id === chunk.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void mutate(editing, "", "PUT", { content, expected_revision: editing.revision });
                }}
              >
                <textarea
                  autoFocus
                  required
                  maxLength={50000}
                  rows={10}
                  aria-label="分块正文"
                  disabled={busy}
                  className={inputClass}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    className={buttonClass}
                    onClick={() => setEditing(null)}
                  >
                    取消
                  </button>
                  <button disabled={busy} className={primaryClass}>
                    {busy ? "保存并更新向量…" : "保存"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-6">
                {chunk.content}
              </p>
            )}
            <KnowledgeChunkQuestions chunk={chunk} canWrite={kb.can_write} busy={busy || editing !== null} mutate={(suffix, method, body) => mutate(chunk, suffix, method, body)} />
            {history?.id === chunk.id && (
              <div className="mt-4 space-y-3 border-t pt-3">
                {!history.revisions.length && (
                  <p className="text-xs text-slate-500">暂无修改记录</p>
                )}
                {history.revisions.map((revision) => (
                  <details key={revision.revision} className="text-xs">
                    <summary className="cursor-pointer">
                      版本 {revision.revision} ·{" "}
                      {formatBeijingTime(revision.created_at)}
                    </summary>
                    <p className="my-3 whitespace-pre-wrap leading-6">
                      {revision.content}
                    </p>
                    {kb.can_write && (
                      <button
                        disabled={busy || revision.revision === chunk.revision}
                        className={buttonClass}
                        onClick={() => void revert(chunk, revision.revision)}
                      >
                        回退到此版本
                      </button>
                    )}
                  </details>
                ))}
              </div>
            )}
          </article>
        ))
      )}
      {!loading && !chunks.length && (
        <p className="py-10 text-center text-sm text-slate-500">暂无匹配分块</p>
      )}
      <div className="flex justify-end gap-3">
        <button
          className={buttonClass}
          disabled={page === 0 || busy || loading}
          onClick={() => setPage(page - 1)}
        >
          上一页
        </button>
        <span className="py-2 text-xs">
          {page + 1} / {Math.max(1, Math.ceil(total / 10))}
        </span>
        <button
          className={buttonClass}
          disabled={(page + 1) * 10 >= total || busy || loading}
          onClick={() => setPage(page + 1)}
        >
          下一页
        </button>
      </div>
      {removing && <KnowledgeDialog title={removing === "all" ? "确认清空文档分块" : "确认删除分块"} onClose={() => { if (!busy) setRemoving(null); }}>
        <p className="text-sm">{removing === "all" ? "将删除本文档的所有分块，包括搜索条件之外的分块。" : `将删除分块 #${removing.id}。`}相关问题、修改历史和分块向量也会删除，原始文件保留。此操作不可撤销；重新解析可从原始文件生成分块。</p>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button className={buttonClass} disabled={busy} onClick={() => setRemoving(null)}>取消</button>
          <button className="rounded bg-red-600 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={busy} onClick={() => void remove()}>{busy ? "删除中…" : "确认删除"}</button>
        </div>
      </KnowledgeDialog>}
    </div>
  );
}
