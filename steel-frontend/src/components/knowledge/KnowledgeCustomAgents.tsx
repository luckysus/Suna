import {useEffect, useState} from 'react';
import {Bot, ChevronRight} from 'lucide-react';
import {knowledgeRequest} from '../../services/knowledgeWorkspace';
import {mcpToolLabels, mcpWriteTools, type McpToolName} from '../../services/knowledgeMcp';
import KnowledgeDialog from './KnowledgeDialog';
import {buttonClass, inputClass, primaryClass} from './KnowledgeSettingsForm';

type Definition = {id: string; name: string; description: string; role_prompt: string; tools: McpToolName[]; max_rounds: number; mcp_publishable: boolean; revision: number};
const empty = () => ({name: '', description: '', role_prompt: '', tools: ['search_knowledge', 'read_document', 'search_wiki', 'read_wiki_page'] as McpToolName[], max_rounds: 8, mcp_publishable: false});
export default function KnowledgeCustomAgents({onUpdated}: {onUpdated: () => void}) {
  const [items, setItems] = useState<Definition[]>([]), [editing, setEditing] = useState<Definition | 'new' | null>(null);
  const [value, setValue] = useState(empty), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const load = () => knowledgeRequest<{agents: Definition[]}>('/agents').then(result => setItems(result.agents));
  useEffect(() => {void load().catch(reason => setError(reason.message));}, []);
  const run = async (action: () => Promise<unknown>) => {setBusy(true);setError('');try {await action();await load();onUpdated();} catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));} finally {setBusy(false);}};
  return <details className="group overflow-hidden rounded-xl border border-[var(--app-border)]">
    <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-semibold text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-muted)] [&::-webkit-details-marker]:hidden">
      <Bot size={16} className="shrink-0 text-[var(--app-text-muted)]" aria-hidden="true"/>
      自定义知识库 Agent
      {items.length ? <span className="kb-count">{items.length}</span> : null}
      <ChevronRight size={16} className="ml-auto shrink-0 text-[var(--app-text-muted)] transition-transform group-open:rotate-90" aria-hidden="true"/>
    </summary>
    <div className="space-y-3 border-t border-[var(--app-border)] p-4">
      <p className="text-xs leading-5 text-[var(--app-text-muted)]">定义角色提示词和只读工具；允许发布后可绑定到 MCP 发布的问答工具。</p>
      <button className={buttonClass} onClick={() => {setValue(empty());setEditing('new');}}>新建 Agent</button>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {items.map(item => <div key={item.id} className="flex items-center justify-between gap-3 border-t pt-2 text-sm"><span>{item.name} · {item.mcp_publishable ? '允许MCP发布' : '私有'}</span><button className={buttonClass} onClick={() => {setEditing(item);setValue(item);}}>编辑</button></div>)}
    </div>
    {editing && <KnowledgeDialog title="自定义知识库 Agent" onClose={() => {if (!busy) setEditing(null);}}><form className="space-y-3" onSubmit={event => {event.preventDefault();void run(async () => {await knowledgeRequest(`/agents${editing === 'new' ? '' : '/' + editing.id}`, editing === 'new' ? 'POST' : 'PUT', {...empty(), name: value.name, description: value.description, role_prompt: value.role_prompt, tools: value.tools, max_rounds: value.max_rounds, mcp_publishable: value.mcp_publishable, expected_revision: editing === 'new' ? 0 : editing.revision});setEditing(null);});}}>
      <label className="block text-sm">名称<input required className={inputClass} maxLength={100} value={value.name} onChange={event => setValue({...value, name: event.target.value})}/></label>
      <label className="block text-sm">简介<input className={inputClass} maxLength={1000} value={value.description} onChange={event => setValue({...value, description: event.target.value})}/></label>
      <label className="block text-sm">角色提示词<textarea required className={`${inputClass} min-h-40`} maxLength={20000} value={value.role_prompt} onChange={event => setValue({...value, role_prompt: event.target.value})}/></label>
      <fieldset><legend className="text-sm">可使用的只读知识库工具</legend><div className="grid gap-2 sm:grid-cols-2">{(Object.keys(mcpToolLabels) as McpToolName[]).filter(name => !mcpWriteTools.has(name) && name !== 'ask').map(name => <label key={name} className="flex gap-2 text-sm"><input type="checkbox" checked={value.tools.includes(name)} onChange={event => setValue({...value, tools: event.target.checked ? [...value.tools, name] : value.tools.filter(item => item !== name)})}/>{mcpToolLabels[name]}</label>)}</div></fieldset>
      <label className="block text-sm">最大执行轮数<input className={inputClass} type="number" min={1} max={20} value={value.max_rounds} onChange={event => setValue({...value, max_rounds: Number(event.target.value)})}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={value.mcp_publishable} onChange={event => setValue({...value, mcp_publishable: event.target.checked})}/>允许绑定到我的 MCP 发布</label>
      <button className={primaryClass} disabled={busy} type="submit">保存</button>
      {editing !== 'new' && <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {await knowledgeRequest(`/agents/${editing.id}?expected_revision=${editing.revision}`, 'DELETE');setEditing(null);})}>删除此 Agent</button>}
    </form></KnowledgeDialog>}
  </details>;
}
