import KnowledgeWikiSources from './KnowledgeWikiSources';
import { useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import type { WikiPage } from "./KnowledgeWikiEditor";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

type Draft = {
  draft_id: string; revision: number; truncated: boolean;
  before: {content: string; summary: string}; after: {content: string; summary: string};
  sources: {document_id: string; title: string}[];
};

export default function KnowledgeWikiFixAssistant({kb, page, onClose, onApplied}: {
  kb: KnowledgeBase; page: WikiPage; onClose: () => void; onApplied: (id: string) => Promise<void>;
}) {
  const [sources, setSources] = useState(page.sources.map(source => source.document_id));
  const [instructions, setInstructions] = useState("根据最新来源修复页面及摘要，删除没有证据支持的结论，保留正确内容。");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false), [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(""), [confirm, setConfirm] = useState(false);
  const [applied, setApplied] = useState(false);
  const path = `${kbPath(kb.id)}/wiki/${encodeURIComponent(page.id)}`;
  const [missing, setMissing] = useState<string[]>([]);
  const generate = async () => {
    setBusy(true);setError("");setConfirm(false);
    const previous = draft;
    setDraft(null); // Failed continuation cannot leave the older draft applicable.
    try {
      setDraft(await knowledgeRequest<Draft>(`${path}/fix-draft`, "POST", {
        expected_revision: page.revision, document_ids: sources, instructions,
        previous_draft_id: previous?.draft_id || null,
      }));
    } catch(e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  };
  const apply = async () => {
    if (!draft) return;
    setBusy(true);setError("");
    try {
      await knowledgeRequest(`${path}/fix-apply`, "POST", {draft_id: draft.draft_id});
      setApplied(true);setDraft(null);setConfirm(false);
      await onApplied(page.id);
    } catch(e) {setDraft(null);setConfirm(false);setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  };
  return <KnowledgeDialog title={`Wiki修复助手 · ${page.title}`} wide onClose={() => {if (!busy) onClose();}}>
    <div className="space-y-4 text-sm">
      <p>基于版本 {page.revision} 生成草稿；只有确认应用才会更新原文及摘要。草稿一小时内有效，应用时仍会检查版本和来源。</p>
      {applied && <p role="status">修复已应用。若列表刷新失败，请关闭助手并刷新页面。</p>}
      <fieldset disabled={busy || applied} className="space-y-3 rounded border p-3">
        <legend>选择可访问的来源（最多20篇）</legend>
        <p>无来源或来源缺失时，请先移除失效项并选择已入库文档；助手不会凭空补写。</p>
        <KnowledgeWikiSources kbId={kb.id} value={sources} initial={page.sources} onChange={ids => {setSources(ids);setDraft(null);setConfirm(false);}} onAvailabilityChange={(ready, invalid) => {setLoaded(ready);setMissing(invalid);}}/>
        <label className="block">{draft ? "继续输入修复要求（基于当前草稿）" : "修复要求"}<textarea className={inputClass} maxLength={4000} rows={3} value={instructions} onChange={event => {setInstructions(event.target.value);setConfirm(false);}}/></label>
        <button className={buttonClass} disabled={!loaded || !sources.length || sources.length > 20 || !!missing.length} onClick={() => void generate()}>{busy ? "处理中…" : draft ? "继续修复并预览" : "生成修复草稿"}</button>
        {draft && <button className={`${buttonClass} ml-2`} onClick={() => {setDraft(null);setConfirm(false);}}>清除草稿重新开始</button>}
      </fieldset>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {draft && <section aria-label="修复预览" className="space-y-3">
        {draft.truncated && <p className="text-amber-700">来源超过预算，仅使用各文档的正文片段；请逐项核对修复内容。</p>}
        <p>引用对应：{draft.sources.map((source, index) => `[${index + 1}] ${source.title}`).join("；")}</p>
        <div className="grid gap-3 md:grid-cols-2">{(["before", "after"] as const).map(side => <article key={side} className="min-w-0 rounded border p-3">
          <h3 className="font-semibold">{side === "before" ? "原文" : "修改草稿"}</h3>
          <h4 className="mt-2">摘要</h4><pre className="whitespace-pre-wrap break-words">{draft[side].summary || "（空）"}</pre>
          <h4 className="mt-3">正文（Markdown）</h4><pre className="max-h-96 overflow-auto whitespace-pre-wrap break-words">{draft[side].content}</pre>
        </article>)}</div>
        <label className="flex gap-2"><input type="checkbox" checked={confirm} disabled={busy} onChange={event => setConfirm(event.target.checked)}/>我已核对引用及修改，确认用此草稿替换正文、摘要和来源。</label>
        <button className={primaryClass} disabled={busy || !confirm} onClick={() => void apply()}>确认应用修复</button>
      </section>}
    </div>
  </KnowledgeDialog>;
}
