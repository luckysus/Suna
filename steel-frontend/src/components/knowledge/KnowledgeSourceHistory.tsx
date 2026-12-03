import { useEffect, useState } from "react";
import { API_BASE } from "../../services/api";
import { kbPath, knowledgeRequest, type KnowledgeBase, type KnowledgeDocument } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import {SUPPORTED_UPLOAD_ACCEPT} from '../../services/literatureFormats';
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

type Revision = {revision: number; filename: string; size_bytes: number; created_at: string};
export default function KnowledgeSourceHistory({kb, document, onUpdated}: {kb: KnowledgeBase; document: KnowledgeDocument; onUpdated: () => Promise<void>}) {
  const path = `${kbPath(kb.id)}/documents/${encodeURIComponent(document.id)}/source-revisions`;
  const [revisions, setRevisions] = useState<Revision[]>([]), [current, setCurrent] = useState(0);
  const [file, setFile] = useState<File | null>(null), [restore, setRestore] = useState<Revision | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    knowledgeRequest<{revisions: Revision[]; current_revision: number}>(path).then(result => {if (active) {setRevisions(result.revisions);setCurrent(result.current_revision);}}).catch(e => {if (active) setError(e.message);});
    return () => {active = false;};
  }, [path, refresh]);
  const save = async (revision?: number) => {
    setBusy(true);setError("");setMessage("");
    try {
      const form = new FormData();form.set("expected_revision", String(current));
      if (revision === undefined) {if (!file) return; form.set("file", file);}
      const response = await fetch(`${API_BASE}/api/knowledge-workspace${path}${revision === undefined ? "" : `/${revision}/restore`}`, {method: "POST", credentials: "include", body: form});
      const result = await response.json(); if (!response.ok) throw new Error(typeof result.detail === "string" ? result.detail : "原文更新失败");
      setFile(null);setRestore(null);setRefresh(value => value + 1);await onUpdated();setMessage("原文已更新并保留历史版本。请在文档列表重新解析后使用新内容检索。");
    } catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  };
  return <div className="space-y-4">
    <p className="text-sm text-slate-500">更新原文保留文档身份和历史文件，当前索引暂停参与检索，重新解析成功后恢复。历史分块可在“分块与版本”中查看。</p>
    {kb.can_write && <form className="space-y-3" onSubmit={event => {event.preventDefault();void save();}}>
      <label className="block text-sm">选择新版本（文档最大100MB，音频最大25MB）<input className={inputClass} type="file" accept={SUPPORTED_UPLOAD_ACCEPT} disabled={busy} required onChange={event => setFile(event.target.files?.[0] || null)}/></label>
      <button className={primaryClass} disabled={busy || !file}>确认更新原文</button>
    </form>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
    {!revisions.length && <p className="text-sm text-slate-500">尚无更换记录。首次更换时会保留当前原文。</p>}
    {revisions.map(row => <article key={row.revision} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <span>版本 {row.revision}{row.revision === current ? "（当前）" : ""} · {row.filename} · {(row.size_bytes / 1024).toFixed(1)} KB</span>
      <div className="flex gap-3"><a className={buttonClass} href={`${API_BASE}/api/knowledge-workspace${path}/${row.revision}/raw`} download>下载</a>
        {kb.can_write && row.revision !== current && <button className={buttonClass} disabled={busy} onClick={() => setRestore(row)}>恢复</button>}
      </div>
    </article>)}
    {restore && <KnowledgeDialog title="恢复历史原文" onClose={() => {if (!busy) setRestore(null);}}>
      <p>将版本 {restore.revision} 保存为一个新版本，当前原文会保留。恢复后需要重新解析。</p>
      {error && <p role="alert" className="mt-3 text-red-600">{error}</p>}
      <button className={`${primaryClass} mt-4`} disabled={busy} onClick={() => void save(restore.revision)}>确认恢复</button>
    </KnowledgeDialog>}
  </div>;
}
