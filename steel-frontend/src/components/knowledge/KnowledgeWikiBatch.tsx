import KnowledgeWikiSources from './KnowledgeWikiSources';
import { useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass, primaryClass } from "./KnowledgeSettingsForm";

export default function KnowledgeWikiBatch({ kb, onClose, onQueued }: { kb: KnowledgeBase; onClose: () => void; onQueued: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [update, setUpdate] = useState(false), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const [error, setError] = useState(""), [message, setMessage] = useState("");
  return <KnowledgeDialog title="批量生成Wiki摘要" onClose={() => {if (!busy) onClose();}}>
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault();setBusy(true);setError("");setMessage("");
      try {
        const result = await knowledgeRequest<{job: {id: string} | null; skipped: number}>(`${kbPath(kb.id)}/wiki-generate-batch`, "POST", {document_ids: selected, update_existing: update});
        if (result.job) onQueued(); else setMessage(`所选 ${result.skipped} 篇文档已有摘要或已归档，本次无需生成。`);
      } catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
    }}>
      <p className="text-sm text-slate-500">为已入库文档分别生成带来源引用的摘要，每次最多100篇。任务在后台执行，可在生成任务中查看进度、取消或重试。</p>
      <fieldset disabled={busy} className="space-y-3">
        <KnowledgeWikiSources kbId={kb.id} value={selected} onChange={setSelected} limit={100} onAvailabilityChange={(ready, unavailable) => setLoading(!ready || unavailable.length > 0)}/>
        <label className="flex gap-2 text-sm"><input type="checkbox" checked={update} onChange={e => setUpdate(e.target.checked)}/>重新生成已有摘要，保留历史版本</label>
        {update && <p className="text-sm text-amber-700">已有摘要中的人工编辑可能被新的生成内容替换；已归档页面不会自动恢复。</p>}
      </fieldset>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {message && <p role="status" className="text-emerald-700">{message}</p>}
      <div className="flex justify-end gap-2"><button type="button" disabled={busy} className={buttonClass} onClick={onClose}>取消</button><button disabled={busy || loading || !selected.length} className={primaryClass}>{busy ? "正在提交…" : "开始生成"}</button></div>
    </form>
  </KnowledgeDialog>;
}
