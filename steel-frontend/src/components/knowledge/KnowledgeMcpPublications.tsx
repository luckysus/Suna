import useKnowledgeInteraction from './useKnowledgeInteraction';
import { useEffect, useState } from "react";
import { knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import { createMcpPublication, listMcpAgents, type McpAgent, listMcpPublications, updateMcpPublication, rotateMcpToken,
  deleteMcpPublication, mcpClientConfig, mcpToolLabels, mcpWriteTools, type McpPublication, type McpPublicationSettings, type McpToolName } from "../../services/knowledgeMcp";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeCustomAgents from './KnowledgeCustomAgents';
import KnowledgeApiKeys from './KnowledgeApiKeys';
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

const defaults = (kb?: KnowledgeBase): McpPublicationSettings => ({name: kb?.name || "知识库服务", knowledge_base_ids: kb ? [kb.id] : [], enabled: true,
  allowed_tools: (Object.keys(mcpToolLabels) as McpToolName[]).filter(name => !mcpWriteTools.has(name)), requests_per_minute: 60, default_agent_id: 'supervisor'});

const publicationStatus = {active: "已启用", invalid: "授权失效", disabled: "已停用", expired: "已过期"} as const;
const publicationStatusClass = {
  active: "bg-slate-100",
  invalid: "bg-amber-50 text-amber-700",
  disabled: "bg-slate-100",
  expired: "bg-amber-50 text-amber-700",
} as const;

export default function KnowledgeMcpPublications({kb}: {kb?: KnowledgeBase}) {
  const interactions = useKnowledgeInteraction();
  const [items, setItems] = useState<McpPublication[]>([]);
  const [bases, setBases] = useState<KnowledgeBase[]>([]);
  const [agents, setAgents] = useState<McpAgent[]>([]);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [editor, setEditor] = useState<"create" | McpPublication | null>(null);
  const [values, setValues] = useState<McpPublicationSettings>(() => defaults(kb));
  const [days, setDays] = useState(90), [connection, setConnection] = useState<McpPublication | null>(null);
  const [token, setToken] = useState(""), [freshToken, setFreshToken] = useState(false);
  const [format, setFormat] = useState<"cursor" | "claude-code" | "claude-desktop">("cursor");
  const [copied, setCopied] = useState(false);
  const reload = async () => setItems((await listMcpPublications()).publications);
  useEffect(() => {
    let active = true;
    Promise.all([listMcpPublications(), knowledgeRequest<{knowledge_bases: KnowledgeBase[]}>(""), listMcpAgents()]).then(([result, catalog, agentCatalog]) => {if (active) {setItems(result.publications); setBases(catalog.knowledge_bases.filter(base => base.can_manage));setAgents(agentCatalog.agents);}})
      .catch(e => {if (active) setError(String(e.message || e));}).finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  }, [kb?.id]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(""); setCopied(false);
    try {await action();} catch (e) {setError(e instanceof Error ? e.message : String(e));} finally {setBusy(false);}
  };
  const openConnection = (item: McpPublication, secret = "") => {
    setConnection(item); setToken(secret); setFreshToken(Boolean(secret)); setCopied(false); setDays(90);
  };
  const closeConnection = () => {if (!busy) {setConnection(null); setToken(""); setFreshToken(false);}};
  const settings = (item: McpPublication): McpPublicationSettings => ({name: item.name, enabled: item.enabled,
    knowledge_base_ids: item.knowledge_base_ids, allowed_tools: item.allowed_tools, requests_per_minute: item.requests_per_minute, default_agent_id: item.default_agent_id});
  return <section className="space-y-5" aria-label="MCP 发布管理">
    <KnowledgeCustomAgents onUpdated={() => {void listMcpAgents().then(result => setAgents(result.agents)).catch(reason => setError(reason.message));}}/>
    <KnowledgeApiKeys bases={bases}/>
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">MCP 发布</h2>
      <p className="mt-1 text-sm text-slate-500">统一管理多知识库服务。按发布者实时权限访问；文档写操作需单独授权。</p></div>
      <button className={primaryClass} disabled={busy} onClick={() => {setValues(defaults(kb)); setDays(90); setEditor("create"); setError("");}}>新建发布</button></header>
    {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-700">{error}<button className="ml-3 underline" disabled={busy} onClick={() => void run(reload)}>刷新</button></p>}
    {loading ? <p className="text-sm text-slate-500">加载中…</p> : !items.length && <p className="rounded-lg border border-dashed p-8 text-center text-sm text-slate-500">尚未发布 MCP 服务</p>}
    {items.map(item => <article key={item.id} className="space-y-3 rounded-lg border p-4" aria-label={item.name}>
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-medium">{item.name}</h3><span className={`rounded px-2 py-0.5 text-xs ${publicationStatusClass[item.status] ?? "bg-slate-100"}`}>{publicationStatus[item.status] ?? (item.enabled ? "已启用" : "已停用")}</span></div>
      {item.invalid_reasons?.length ? <p role="status" className="text-xs leading-5 text-amber-700">授权失效：{item.invalid_reasons.join("；")}</p> : null}
      <p className="break-all text-xs text-slate-500">{item.endpoint_path}</p>
      <p className="text-xs text-slate-500">{item.knowledge_base_ids.length} 个知识库 · {item.allowed_tools.length} 个工具（含 {item.allowed_tools.filter(name => mcpWriteTools.has(name)).length} 个写工具） · 每分钟 {item.requests_per_minute} 次 · 到期：{new Date(item.expires_at).toLocaleString()} · 最近使用：{item.last_used_at ? new Date(item.last_used_at).toLocaleString() : "尚未使用"}</p>
      <div className="flex flex-wrap gap-2"><button className={buttonClass} disabled={busy} onClick={() => openConnection(item)}>连接配置</button>
        <button className={buttonClass} disabled={busy} onClick={() => {setValues(settings(item)); setEditor(item); setError("");}}>编辑授权</button>
        <button className={buttonClass} disabled={busy} onClick={() => void run(async () => {await updateMcpPublication(item.id, {...settings(item), enabled: !item.enabled}, item.revision); await reload();})}>{item.enabled ? "停用" : "启用"}</button>
        <button className={buttonClass} disabled={busy} onClick={() => void run(async () => {if (await interactions.confirm("删除发布并立即撤销访问令牌？")) {await deleteMcpPublication(item.id, item.revision); await reload();}})}>删除发布</button></div>
    </article>)}
    {editor && <KnowledgeDialog title={editor === "create" ? "新建 MCP 发布" : "编辑 MCP 授权"} onClose={() => {if (!busy) setEditor(null);}}>
      <form className="space-y-4" onSubmit={event => {event.preventDefault(); void run(async () => {
        if (editor === "create") {const result = await createMcpPublication(values, days); setEditor(null); openConnection(result.publication, result.token); await reload();}
        else {await updateMcpPublication(editor.id, values, editor.revision); await reload(); setEditor(null);}
      });}}>
        <label className="block text-sm">发布名称<input className={inputClass} required maxLength={80} value={values.name} onChange={e => setValues({...values, name: e.target.value})}/></label>
        <fieldset className="max-h-48 space-y-2 overflow-y-auto"><legend className="mb-2 text-sm font-medium">知识库范围</legend>{bases.map(base => <label key={base.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values.knowledge_base_ids.includes(base.id)} onChange={event => setValues({...values, knowledge_base_ids: event.target.checked ? [...values.knowledge_base_ids, base.id] : values.knowledge_base_ids.filter(id => id !== base.id)})}/>{base.name}</label>)}{values.knowledge_base_ids.filter(id => !bases.some(base => base.id === id)).map(id => <label key={id} className="flex items-center gap-2 text-sm text-red-600"><input type="checkbox" checked onChange={() => setValues({...values, knowledge_base_ids: values.knowledge_base_ids.filter(value => value !== id)})}/>权限已失效：{id}（取消选择后保存）</label>)}</fieldset>
        <fieldset className="grid grid-cols-2 gap-3"><legend className="mb-2 text-sm font-medium">授权工具</legend>{(Object.keys(mcpToolLabels) as McpToolName[]).map(name => <label key={name} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={values.allowed_tools.includes(name)} onChange={e => setValues({...values, allowed_tools: e.target.checked ? [...values.allowed_tools, name] : values.allowed_tools.filter(value => value !== name)})}/>{mcpToolLabels[name]}</label>)}</fieldset>
        {values.allowed_tools.some(name => mcpWriteTools.has(name)) && <p role="note" className="text-sm text-amber-700">已选择写工具：持有令牌的客户端可以直接执行相应新增、修改或删除操作。请仅向可信客户端提供令牌。</p>}
        {values.allowed_tools.includes('ask') && <label className="block text-sm">问答智能体<AppSelect className="w-full" triggerClassName={inputClass} value={values.default_agent_id} onChange={v => setValues({...values, default_agent_id: v})} options={[...(!agents.some(agent => agent.id === values.default_agent_id) ? [{ value: values.default_agent_id, label: "智能体已不可发布，请重新选择", disabled: true }] : []), ...agents.map(agent => ({ value: agent.id, label: agent.name }))]} /></label>}
        <label className="block text-sm">每分钟调用上限<input className={inputClass} type="number" min={1} max={600} required value={values.requests_per_minute} onChange={e => setValues({...values, requests_per_minute: Number(e.target.value)})}/></label>
        {editor === "create" && <label className="block text-sm">令牌有效天数<input className={inputClass} type="number" min={1} max={365} required value={days} onChange={e => setDays(Number(e.target.value))}/></label>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button className={primaryClass} disabled={busy || !values.knowledge_base_ids.length || !values.allowed_tools.length || !values.name.trim()}>{busy ? "保存中…" : "保存发布"}</button>
      </form>
    </KnowledgeDialog>}
    {connection && <KnowledgeDialog title="MCP 连接配置" onClose={closeConnection}>
      <div className="space-y-4">
        <p className="text-sm">{connection.name} · {connection.knowledge_base_ids.length} 个知识库</p>
        {freshToken && <p role="status" className="rounded bg-amber-50 p-3 text-sm text-amber-800">请保存访问令牌。本次关闭后无法再次查看，可轮换生成新令牌。</p>}
        <label className="block text-sm">访问令牌<input className={inputClass} type="password" autoComplete="off" value={token} placeholder="粘贴已保存的令牌，或使用下方按钮轮换" onChange={e => {setToken(e.target.value); setCopied(false);}}/></label>
        <label className="block text-sm">客户端<AppSelect aria-label="MCP 客户端类型" className="w-full" triggerClassName={inputClass} value={format} onChange={v => {setFormat(v as typeof format); setCopied(false);}} options={[{ value: "cursor", label: "Cursor / HTTP 客户端" }, { value: "claude-code", label: "Claude Code（PowerShell）" }, { value: "claude-desktop", label: "Claude Desktop（mcp-remote 桥接）" }]} /></label>
        <textarea aria-label="MCP 客户端配置" data-page-assistant-secret="true" readOnly rows={9} className={`${inputClass} font-mono text-xs`} value={mcpClientConfig(connection, token, format)}/>
        <button className={buttonClass} disabled={busy} onClick={() => void run(async () => {await navigator.clipboard.writeText(mcpClientConfig(connection, token, format)); setCopied(true);})}>{copied ? "已复制" : "复制配置"}</button>
        <div className="flex flex-wrap items-end gap-2 border-t pt-4"><label className="text-sm">新令牌有效天数<input className={inputClass} type="number" min={1} max={365} value={days} onChange={e => setDays(Number(e.target.value))}/></label>
          <button className={buttonClass} disabled={busy || !Number.isInteger(days) || days < 1 || days > 365} onClick={() => void run(async () => {
            if (!await interactions.confirm("轮换后旧令牌立即失效，确定继续？")) return;
            const result = await rotateMcpToken(connection.id, connection.revision, days); openConnection(result.publication, result.token); await reload();
          })}>轮换令牌</button></div>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
    </KnowledgeDialog>}
  {interactions.dialog}</section>;
}
