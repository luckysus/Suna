import {useEffect, useState} from 'react';
import {ChevronRight, KeyRound} from 'lucide-react';
import {knowledgeRequest, type KnowledgeBase} from '../../services/knowledgeWorkspace';
import KnowledgeDialog from './KnowledgeDialog';
import {buttonClass, inputClass, primaryClass} from './KnowledgeSettingsForm';
type Key = {id: string; name: string; capabilities: string[]; knowledge_base_ids: string[]; all_knowledge_bases: boolean; enabled: boolean; expires_at: number; requests_per_minute: number; revision: number; token_prefix: string};
const empty = () => ({name: '', capabilities: ['retrieve'], knowledge_base_ids: [] as string[], all_knowledge_bases: false, enabled: true, expires_in_days: 90, requests_per_minute: 60});
export default function KnowledgeApiKeys({bases}: {bases: KnowledgeBase[]}) {
  const [items, setItems] = useState<Key[]>([]), [editing, setEditing] = useState<Key | 'new' | null>(null), [value, setValue] = useState(empty);
  const [token, setToken] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const load = () => knowledgeRequest<{api_keys: Key[]}>('/api-keys').then(result => setItems(result.api_keys));
  useEffect(() => {void load().catch(reason => setError(reason.message));}, []);
  const run = async (fn: () => Promise<unknown>) => {setBusy(true);setError('');try {await fn();await load();} catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setBusy(false);}};
  return <details className="group overflow-hidden rounded-xl border border-[var(--app-border)]"><summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-muted)] [&::-webkit-details-marker]:hidden"><KeyRound size={16} className="shrink-0 text-[var(--app-text-muted)]" aria-hidden="true"/>REST API Key{items.length ? <span className="kb-count">{items.length}</span> : null}<ChevronRight size={16} className="ml-auto shrink-0 text-[var(--app-text-muted)] transition-transform group-open:rotate-90" aria-hidden="true"/></summary><div className="space-y-3 border-t border-[var(--app-border)] p-4">
    <p className="text-xs leading-5 text-[var(--app-text-muted)]">使用 Authorization: Bearer 调用知识库接口。分别授权检索、入库和管理，并限定知识库范围。</p>
    <button className={buttonClass} onClick={() => {setValue(empty());setEditing('new');}}>新建 API Key</button>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {items.map(item => <div key={item.id} className="space-y-2 border-t pt-2 text-sm"><p>{item.name} · {item.enabled ? '启用' : '停用'} · {item.token_prefix}… · {item.all_knowledge_bases ? '全部可访问知识库' : `${item.knowledge_base_ids.length}个知识库`}</p><div className="flex flex-wrap gap-2">
      <button className={buttonClass} onClick={() => {setValue({...empty(), ...item});setEditing(item);}}>编辑权限</button>
      <button className={buttonClass} disabled={busy} onClick={() => {if (!window.confirm('轮换后旧密钥立即失效，确定继续？')) return;void run(async () => {const result = await knowledgeRequest<{token: string}>(`/api-keys/${item.id}/rotate?expected_revision=${item.revision}`, 'POST');setToken(result.token);});}}>轮换密钥</button>
      <button className={buttonClass} disabled={busy} onClick={() => {if (!window.confirm('撤销后该密钥立即失效且不可恢复，确定继续？')) return;void run(() => knowledgeRequest(`/api-keys/${item.id}`, 'DELETE'));}}>撤销</button>
    </div></div>)}
  </div>
    {editing && <KnowledgeDialog title="REST API 授权" onClose={() => {if (!busy) setEditing(null);}}><form className="space-y-4" onSubmit={event => {event.preventDefault();void run(async () => {const result = await knowledgeRequest<{token?: string}>(`/api-keys${editing === 'new' ? '' : '/' + editing.id}`, editing === 'new' ? 'POST' : 'PUT', {name: value.name, capabilities: value.capabilities, knowledge_base_ids: value.knowledge_base_ids, all_knowledge_bases: value.all_knowledge_bases, enabled: value.enabled, expires_in_days: value.expires_in_days, requests_per_minute: value.requests_per_minute, expected_revision: editing === 'new' ? 0 : editing.revision});if (result.token) setToken(result.token);setEditing(null);});}}>
      <label className="block text-sm">名称<input required className={inputClass} value={value.name} onChange={event => setValue({...value, name: event.target.value})}/></label>
      <fieldset><legend>授权能力</legend>{[['retrieve', '检索与阅读'], ['ingest', '文档入库与修改'], ['manage_kbs', '知识库管理']].map(([capability, label]) => <label key={capability} className="mr-3 inline-flex gap-2 text-sm"><input type="checkbox" checked={value.capabilities.includes(capability)} onChange={event => setValue({...value, capabilities: event.target.checked ? [...value.capabilities, capability] : value.capabilities.filter(item => item !== capability)})}/>{label}</label>)}</fieldset>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={value.all_knowledge_bases} onChange={event => setValue({...value, all_knowledge_bases: event.target.checked, knowledge_base_ids: []})}/>全部当前及以后有权限的知识库</label>
      {!value.all_knowledge_bases && bases.map(base => <label key={base.id} className="flex gap-2 text-sm"><input type="checkbox" checked={value.knowledge_base_ids.includes(base.id)} onChange={event => setValue({...value, knowledge_base_ids: event.target.checked ? [...value.knowledge_base_ids, base.id] : value.knowledge_base_ids.filter(id => id !== base.id)})}/>{base.name}</label>)}
      <label className="block text-sm">有效天数<input className={inputClass} type="number" min={1} max={365} value={value.expires_in_days} onChange={event => setValue({...value, expires_in_days: Number(event.target.value)})}/></label>
      <label className="block text-sm">每分钟请求数<input className={inputClass} type="number" min={1} max={600} value={value.requests_per_minute} onChange={event => setValue({...value, requests_per_minute: Number(event.target.value)})}/></label>
      <label className="flex gap-2"><input type="checkbox" checked={value.enabled} onChange={event => setValue({...value, enabled: event.target.checked})}/>启用</label><button className={primaryClass} disabled={busy} type="submit">保存</button>
    </form></KnowledgeDialog>}
    {token && <KnowledgeDialog title="保存 API Key" onClose={() => setToken('')}><p className="text-sm">密钥仅在本次显示，请妥善保存。</p><pre data-page-assistant-secret="true" className="my-3 whitespace-pre-wrap break-all rounded bg-slate-100 p-3 text-sm">{token}</pre><button className={buttonClass} onClick={() => void navigator.clipboard.writeText(token).catch(reason => setError(reason.message))}>复制</button></KnowledgeDialog>}
  </details>;
}
