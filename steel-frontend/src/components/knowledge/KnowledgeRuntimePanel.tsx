import {useEffect, useState} from 'react';
import {fetchJson} from '../../services/api';
import KnowledgeDialog from './KnowledgeDialog';
import useKnowledgeInteraction from './useKnowledgeInteraction';
import {buttonClass, inputClass, primaryClass} from './KnowledgeSettingsForm';
import {pageVisible} from '../../utils/polling';

type Policy = {capacities: Record<string, number>; model_default: number; model_limits: Record<string, number>; revision: number};
type Snapshot = {policy: Policy; counts: Record<string, Record<string, number>>; truncated: boolean;
  leases: {resource: string; task_id: string; category: string; label: string}[];
  jobs: {id: string; category: string; knowledge_base_id: string; document_id: string; user_id: number; state: string; status: string; can_cancel: boolean}[]};
const labels: Record<string, string> = {parse: '文档解析', sync: '数据源同步', wiki: 'Wiki与知识编译', transfer: '复制迁移与FAQ索引', summary: '文档摘要', profile: '知识库简介', web: '网页导入'};

export default function KnowledgeRuntimePanel({onClose}: {onClose: () => void}) {
  const [value, setValue] = useState<Snapshot>(), [policy, setPolicy] = useState<Policy>(), [dirty, setDirty] = useState(false);
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const interactions = useKnowledgeInteraction();
  const load = async () => {const result = await fetchJson<Snapshot>('/api/knowledge-runtime');setValue(result);return result;};
  useEffect(() => {
    let active = true;
    const refresh = () => fetchJson<Snapshot>('/api/knowledge-runtime').then(result => {if (active) {setValue(result);setPolicy(previous => previous || result.policy);}}).catch(reason => {if (active) setError(reason.message);});
    void refresh();const timer = setInterval(() => {if (pageVisible()) void refresh();}, 10000);
    return () => {active = false;clearInterval(timer);};
  }, []);
  return <KnowledgeDialog title="平台任务与模型容量" wide stableHeight onClose={onClose}>
    <p className="mb-4 text-sm text-slate-500">各类任务分别保留处理容量；同一模型的后台请求共享并发上限。配置对所有工作进程生效，降低上限会等待已运行的任务释放容量。</p>
    {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
    {!value || !policy ? (
      <div className="space-y-5 animate-pulse">
        <div className="space-y-3 rounded-lg border border-slate-200 p-4">
          <div className="h-5 w-32 rounded bg-slate-200" />
          <div className="grid gap-3 sm:grid-cols-3">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <div className="h-4 w-20 rounded bg-slate-200" />
                <div className="h-9 w-full rounded bg-slate-100 border border-slate-200" />
                <div className="h-3 w-28 rounded bg-slate-200" />
              </div>
            ))}
          </div>
          <div className="space-y-1.5 pt-2">
            <div className="h-4 w-28 rounded bg-slate-200" />
            <div className="h-9 w-32 rounded bg-slate-100 border border-slate-200" />
          </div>
          <div className="flex gap-2 pt-1">
            <div className="h-9 w-28 rounded bg-slate-200" />
            <div className="h-9 w-20 rounded bg-slate-200" />
          </div>
        </div>
        <div className="space-y-2">
          <div className="h-5 w-32 rounded bg-slate-200" />
          <div className="h-32 w-full rounded border border-slate-200 bg-slate-50/50" />
        </div>
      </div>
    ) : <div className="space-y-5">
      <form className="space-y-3 rounded-lg border p-4" onSubmit={async event => {
        event.preventDefault();setBusy(true);setError('');
        try {const updated = await fetchJson<Policy>('/api/knowledge-runtime/policy', {method: 'PUT', body: JSON.stringify({capacities: policy.capacities, model_default: policy.model_default, model_limits: policy.model_limits, expected_revision: policy.revision})});setPolicy(updated);setDirty(false);await load();}
        catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setBusy(false);}
      }}><h3 className="font-medium">保留的任务容量</h3><div className="grid gap-3 sm:grid-cols-3">{Object.entries(policy.capacities).map(([category, cap]) => <label key={category} className="text-sm">{labels[category] || category}<input aria-label={`${labels[category] || category}容量`} className={`${inputClass} mt-1`} type="number" min={1} max={32} required value={cap} onChange={event => {setDirty(true);setPolicy({...policy, capacities: {...policy.capacities, [category]: Number(event.target.value)}});}}/><span className="mt-1 block text-xs text-slate-500">运行 {value.leases.filter(item => item.resource === `task:${category}`).length} · 任务 {Object.values(value.counts[category] || {}).reduce((a, b) => a + b, 0)}</span></label>)}</div>
        <label className="block text-sm">默认模型后台并发<input aria-label="默认模型后台并发" type="number" min={1} max={32} required className={`${inputClass} mt-1 max-w-32`} value={policy.model_default} onChange={event => {setDirty(true);setPolicy({...policy, model_default: Number(event.target.value)});}}/></label>
        {[...new Map(value.leases.filter(item => item.resource.startsWith('model:')).map(item => [item.resource, item])).values()].map(item => {const key = item.resource.slice(6);return <label key={key} className="flex items-center gap-3 text-xs"><span className="min-w-0 flex-1 break-all">{item.label}</span><input aria-label={`${item.label}并发`} type="number" min={1} max={32} className={`${inputClass} w-24`} value={policy.model_limits[key] || policy.model_default} onChange={event => {setDirty(true);setPolicy({...policy, model_limits: {...policy.model_limits, [key]: Number(event.target.value)}});}}/></label>;})}
        <div className="flex gap-2"><button className={primaryClass} disabled={busy || !dirty}>保存容量配置</button><button type="button" className={buttonClass} disabled={busy} onClick={() => void load().then(result => {setPolicy(result.policy);setDirty(false);}).catch(reason => setError(reason.message))}>刷新</button></div>
      </form>
      <div className="overflow-auto"><table className="w-full text-left text-xs"><caption className="mb-3 text-left text-sm font-medium">当前任务 · {value.jobs.length} 项</caption><thead><tr>{['任务', '类别', '用户', '状态', '操作'].map(label => <th key={label} className="border-b p-2">{label}</th>)}</tr></thead><tbody>{value.jobs.map(item => <tr key={`${item.category}:${item.id}`}><td className="max-w-64 break-all border-b p-2">{item.id}<span className="block text-slate-400">{item.document_id || item.knowledge_base_id}</span></td><td className="border-b p-2">{labels[item.category]}</td><td className="border-b p-2">{item.user_id}</td><td className="border-b p-2">{item.state === 'running' ? '运行中' : '排队／等待恢复'}<span className="ml-1 text-slate-400">{item.status}</span></td><td className="border-b p-2">{item.can_cancel && <button type="button" className={`${buttonClass} text-red-600`} disabled={busy} onClick={async () => {if (!await interactions.confirm(`取消${labels[item.category]}任务 ${item.id}？已完成步骤会保留。`)) return;setBusy(true);try {await fetchJson(`/api/knowledge-runtime/${item.category}/${encodeURIComponent(item.id)}/cancel`, {method: 'POST'});await load();} catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setBusy(false);}}}>请求取消</button>}</td></tr>)}</tbody></table>{!value.jobs.length && <p className="py-6 text-sm text-slate-500">当前没有等待或执行中的任务</p>}{value.truncated && <p className="mt-2 text-xs text-slate-500">每类显示最早的100项；完整处理记录可在对应知识库查看。</p>}</div>
    </div>}
    {interactions.dialog}
  </KnowledgeDialog>;
}
