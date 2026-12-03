import { useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import useKnowledgeWikiCatalog, {type WikiPageSummary} from "./useKnowledgeWikiCatalog";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass } from "./KnowledgeSettingsForm";

export default function KnowledgeWikiArchive({kb, onClose, onUpdated}: {kb: KnowledgeBase; onClose: () => void; onUpdated: () => Promise<void>}) {
  const catalog = useKnowledgeWikiCatalog(kb.id, {archived: true});
  const [restoring, setRestoring] = useState<WikiPageSummary | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  return <KnowledgeDialog title="已归档Wiki页面" onClose={() => {if (!busy) onClose();}}>
    {(error || catalog.error) && <p role="alert" className="text-red-600">{error || catalog.error}</p>}
    {!catalog.pages.length && !catalog.loading && <p className="text-sm text-slate-500">暂无已归档页面</p>}
    {catalog.pages.map(item => <div key={item.id} className="flex items-center justify-between gap-3 border-b py-3 text-sm"><span>{item.title}<small className="block text-slate-500">{item.slug}</small></span><button className={buttonClass} disabled={busy} onClick={() => setRestoring(item)}>恢复页面</button></div>)}
    {catalog.next_offset !== null && <button className={buttonClass} disabled={catalog.loading} onClick={() => void catalog.loadMore()}>加载更多归档页面</button>}
    {catalog.loading && <p role="status">正在加载…</p>}
    {restoring && <div className="mt-4 rounded-lg border p-3 text-sm"><p>恢复“{restoring.title}”后，此页面将重新显示在目录中。</p><div className="mt-3 flex gap-2"><button className={buttonClass} disabled={busy} onClick={async () => {
      setBusy(true);setError("");
      try {
        await knowledgeRequest(`${kbPath(kb.id)}/wiki/${encodeURIComponent(restoring.id)}/restore?expected_revision=${restoring.revision}`, "POST");
        setRestoring(null);await catalog.reload();await onUpdated();
      } catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setBusy(false);}
    }}>确认恢复</button><button className={buttonClass} disabled={busy} onClick={() => setRestoring(null)}>取消</button></div></div>}
  </KnowledgeDialog>;
}
