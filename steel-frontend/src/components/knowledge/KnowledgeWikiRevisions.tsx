import useKnowledgeInteraction from './useKnowledgeInteraction';
import {useCallback, useEffect, useRef, useState} from 'react';
import {kbPath, knowledgeRequest, type KnowledgeBase} from '../../services/knowledgeWorkspace';
import KnowledgeDialog from './KnowledgeDialog';
import KnowledgeWikiDiff, {type WikiRevisionDiff} from './KnowledgeWikiDiff';
import KnowledgeMarkdown from './KnowledgeMarkdown';
import AppSelect from '../ui/AppSelect';
import {buttonClass, inputClass} from './KnowledgeSettingsForm';
import type {WikiPage} from './KnowledgeWikiEditor';
import { formatBeijingTime } from '../../utils/date';

type Revision = {revision: number; previous_revision: number | null; title: string; edit_source: string | null; created_at: string};
type RevisionPage = {revisions: Revision[]; total: number; next_offset: number | null};
type Mode = 'incremental' | 'cumulative' | 'raw' | 'custom';
export default function KnowledgeWikiRevisions({kb, page, onClose, onRestored}: {kb: KnowledgeBase; page: WikiPage; onClose: () => void; onRestored: () => Promise<void>}) {
  const interactions = useKnowledgeInteraction();
  const path = `${kbPath(kb.id)}/wiki/${encodeURIComponent(page.id)}`;
  const [rows, setRows] = useState<Revision[]>([]), [total, setTotal] = useState(0), [offset, setOffset] = useState<number | null>(0);
  const [selected, setSelected] = useState(page.revision), [mode, setMode] = useState<Mode>('incremental');
  const [currentRevision, setCurrentRevision] = useState(page.revision);
  const [before, setBefore] = useState(0), [after, setAfter] = useState(page.revision), [rawSource, setRawSource] = useState(false);
  const [diff, setDiff] = useState<WikiRevisionDiff | null>(null), [content, setContent] = useState('');
  const [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [reload, setReload] = useState(0);
  const generation = useRef(0), fetching = useRef(false);
  const load = useCallback(async (start: number) => {
    if (fetching.current) return;fetching.current = true;const token = generation.current;setLoading(true);
    try {
      const result = await knowledgeRequest<RevisionPage>(`${path}/revisions?offset=${start}&limit=50`);
      if (token !== generation.current) return;
      setRows(current => start ? [...current, ...result.revisions] : result.revisions);setTotal(result.total);setOffset(result.next_offset);setError('');
      if (!start && result.revisions.length) {
        setCurrentRevision(result.revisions[0].revision);setAfter(result.revisions[0].revision);
        setSelected(current => result.revisions.some(row => row.revision === current) ? current : result.revisions[0].revision);
      }
    } catch (reason) {if (token === generation.current) setError(reason instanceof Error ? reason.message : String(reason));}
    finally {if (token === generation.current) {fetching.current = false;setLoading(false);}}
  }, [path]);
  useEffect(() => {generation.current++;fetching.current = false;setRows([]);setOffset(0);void load(0);return () => {generation.current++;};}, [load, reload]);
  const previous = rows.find(row => row.revision === selected)?.previous_revision ?? 0;
  useEffect(() => {
    if (!rows.some(row => row.revision === selected)) return;
    const controller = new AbortController();setDiff(null);setContent('');setError('');
    const request = mode === 'raw' ? `${path}/revisions/${selected}` : `${path}/diff?previous=${mode === 'incremental' ? previous : mode === 'custom' ? before : selected}&revision=${mode === 'incremental' ? selected : mode === 'custom' ? after : currentRevision}`;
    knowledgeRequest<WikiRevisionDiff | WikiPage>(request, 'GET', undefined, {signal: controller.signal})
      .then(result => {if (!controller.signal.aborted) {if ('changes' in result) setDiff(result);else setContent(result.content);}})
      .catch(reason => {if (!controller.signal.aborted) setError(reason.message);});
    return () => controller.abort();
  }, [path, selected, mode, previous, before, after, currentRevision, rows]);
  const act = async (action: () => Promise<void>) => {setBusy(true);setError('');try {await action();} catch(reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setBusy(false);}};
  return <KnowledgeDialog title="Wiki版本历史" drawer resizable widthKey="knowledge.wiki.revisions.width" onClose={onClose}>
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-500">共 {total} 个可见版本</span><button className={buttonClass} disabled={loading || busy} onClick={() => setReload(value => value + 1)}>刷新版本</button>
        {kb.can_write && total > 50 && <button className={buttonClass} disabled={busy} onClick={async () => {if (await interactions.confirm('仅保留最近50个版本？较早的历史版本将永久删除。')) void act(async () => {await knowledgeRequest(`${path}/revisions/cleanup?keep=50`, 'POST');setSelected(currentRevision);setReload(value => value + 1);});}}>清理旧版本</button>}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Wiki版本列表" className="overflow-auto border-r pr-2">{rows.map(row => <div key={row.revision} className={`mb-2 rounded-lg border p-2 text-xs ${selected === row.revision ? 'border-emerald-500 bg-emerald-50' : ''}`}><button className="w-full text-left" aria-pressed={selected === row.revision} onClick={() => setSelected(row.revision)}><strong>版本 {row.revision}{row.revision === currentRevision ? ' · 当前' : ''}</strong><span className="mt-1 block">{({manual: '人工编辑', auto: '自动生成', agent: '智能体', rollback: '回滚'} as Record<string, string>)[row.edit_source || ''] || '未知来源'}</span><time className="mt-1 block text-slate-500">{formatBeijingTime(row.created_at)}</time></button>
          {kb.can_write && row.revision !== currentRevision && <button className="mt-2 text-emerald-700 underline" disabled={busy} onClick={async () => {if (await interactions.confirm(`恢复到版本 ${row.revision}？当前版本将保留。`)) void act(async () => {await knowledgeRequest(`${path}/revert?revision=${row.revision}&expected_revision=${currentRevision}`, 'POST');await onRestored();});}}>恢复此版本</button>}
        </div>)}{offset !== null && <button className={buttonClass} disabled={loading} onClick={() => void load(offset)}>{loading ? '正在加载…' : '加载更多版本'}</button>}</nav>
        <section className="min-w-0 overflow-auto"><div role="group" aria-label="版本查看模式" className="flex flex-wrap gap-1">{([['incremental', '逐次变更'], ['cumulative', '累计变更'], ['raw', '原始内容'], ['custom', '双栏对比']] as const).map(([value, label]) => <button key={value} className={buttonClass} aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</button>)}</div>
          <p className="my-2 text-xs text-slate-500">{mode === 'incremental' ? `版本 ${previous || '初始空白'} → ${selected}` : mode === 'cumulative' ? `版本 ${selected} → 当前版本 ${currentRevision}` : mode === 'raw' ? `版本 ${selected} 的原始内容` : '选择两个已加载的版本'}</p>
          {mode === 'custom' && <div className="flex flex-wrap gap-2"><label className="text-xs">旧版本<AppSelect aria-label="比较旧版本" className="w-full" triggerClassName={inputClass} value={String(before)} onChange={v => setBefore(Number(v))} options={[{ value: "0", label: "初始空白" }, ...rows.filter(row => row.revision < after).map(row => ({ value: String(row.revision), label: String(row.revision) }))]} /></label><label className="text-xs">新版本<AppSelect aria-label="比较新版本" className="w-full" triggerClassName={inputClass} value={String(after)} onChange={v => {setAfter(Number(v));setBefore(0);}} options={rows.map(row => ({ value: String(row.revision), label: String(row.revision) }))} /></label></div>}
          {mode === 'raw' ? <><label className="text-xs"><input type="checkbox" checked={rawSource} onChange={event => setRawSource(event.target.checked)}/> 查看 Markdown 源码</label>{rawSource ? <pre className="mt-3 whitespace-pre-wrap break-words text-xs">{content}</pre> : <div className="prose mt-3 max-w-none text-sm"><KnowledgeMarkdown content={content}/></div>}</> : diff ? <KnowledgeWikiDiff value={diff}/> : !error && <p role="status" className="py-5 text-sm text-slate-500">正在加载版本内容…</p>}
        </section>
      </div>
    </div>
  {interactions.dialog}</KnowledgeDialog>;
}
