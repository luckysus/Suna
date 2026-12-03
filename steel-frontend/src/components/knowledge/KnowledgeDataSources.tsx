import useKnowledgeInteraction from './useKnowledgeInteraction';
import { useCallback, useEffect, useRef, useState } from "react";
import { Database, Pause, Pencil, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import KnowledgeSourceResources from "./KnowledgeSourceResources";
import type { KnowledgeBase, KnowledgeDataSourceSyncLog } from "../../services/knowledgeWorkspace";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

type Source = {
  id: string;
  name: string;
  connector_type: "web" | "sitemap" | "rss" | "local_directory" | "gitlab" | "notion" | "yuque" | "ima" | "feishu" | "lark" | "feishu_drive" | "lark_drive" | "confluence" | "dingtalk" | "seafile";
  config: Record<string, string | number | boolean | string[]>;
  sync_mode: "incremental" | "full";
  conflict_strategy: "overwrite" | "skip";
  sync_deletions: boolean;
  schedule: string;
  revision: number;
  status: "active" | "paused" | "error";
  last_sync_at?: string | null;
  last_sync_result?: { created?: number; updated?: number; skipped?: number; failed?: number; error?: string };
  latest_sync_log: KnowledgeDataSourceSyncLog | null;
};

const labels = { web: "网页", sitemap: "站点地图", rss: "RSS / Atom", local_directory: "本地目录", gitlab: "GitLab", notion: "Notion", yuque: "语雀", ima: "腾讯IMA", feishu: "飞书知识库", lark: "Lark知识库", feishu_drive: "飞书云盘", lark_drive: "Lark Drive", confluence: "Confluence", dingtalk: "钉钉知识库", seafile: "Seafile" };
const empty = { name: "", connector_type: "web" as Source["connector_type"], value: "", token: "", appId: "", appSecret: "", clientId: "", apiKey: "", baseUrl: "", projectId: "", folderToken: "", parseMode: "blocks" as "blocks" | "export", yuqueFolderMode: "flat" as "flat" | "mirror", yuqueTocOnly: false, confluenceEdition: "cloud" as "cloud" | "server", username: "", operatorId: "", resourceIds: [] as string[], sync_mode: "incremental" as Source["sync_mode"], conflict_strategy: "overwrite" as Source["conflict_strategy"], sync_deletions: false, schedule: "manual" };
const saasTypes: Source["connector_type"][] = ["gitlab", "notion", "yuque", "ima", "feishu", "lark", "feishu_drive", "lark_drive", "confluence", "dingtalk", "seafile"];
const isSaas = (kind: Source["connector_type"]) => saasTypes.includes(kind);
const needsBaseUrl = (kind: Source["connector_type"]) => ["gitlab", "yuque", "ima", "feishu", "lark", "feishu_drive", "lark_drive", "confluence", "seafile"].includes(kind);
const connectorConfig = (draft: typeof empty) => {
  const common = {...(draft.baseUrl.trim() ? {base_url: draft.baseUrl.trim()} : {}), resource_ids: draft.resourceIds};
  if (draft.connector_type === "gitlab") return {...common, project_id: draft.projectId, token: draft.token};
  if (draft.connector_type === "notion") return {...common, api_key: draft.token};
  if (draft.connector_type === "yuque") return {...common, api_token: draft.token, folder_mode: draft.yuqueFolderMode, toc_only: draft.yuqueTocOnly};
  if (draft.connector_type === "ima") return {...common, client_id: draft.clientId, api_key: draft.apiKey};
  if (draft.connector_type === "confluence") return {...common, edition: draft.confluenceEdition, ...(draft.confluenceEdition === "cloud" ? {username: draft.username, api_token: draft.token} : {personal_access_token: draft.token})};
  if (draft.connector_type === "dingtalk") return {...common, client_id: draft.clientId, client_secret: draft.appSecret, operator_id: draft.operatorId};
  if (draft.connector_type === "seafile") return {...common, api_token: draft.token};
  if (["feishu", "lark", "feishu_drive", "lark_drive"].includes(draft.connector_type)) return {...common, app_id: draft.appId, app_secret: draft.appSecret, parse_mode: draft.parseMode, ...(["feishu_drive", "lark_drive"].includes(draft.connector_type) ? {folder_token: draft.folderToken} : {})};
  return common;
};
const canProbe = (draft: typeof empty) => draft.connector_type === "gitlab" ? Boolean(draft.token.trim()) : draft.connector_type === "ima" ? Boolean(draft.clientId.trim() && draft.apiKey.trim()) : draft.connector_type === "confluence" ? Boolean(draft.baseUrl.trim() && draft.token.trim() && (draft.confluenceEdition === "server" || draft.username.trim())) : draft.connector_type === "dingtalk" ? Boolean(draft.clientId.trim() && draft.appSecret.trim() && draft.operatorId.trim()) : draft.connector_type === "seafile" ? Boolean(draft.baseUrl.trim() && draft.token.trim()) : ["feishu", "lark", "feishu_drive", "lark_drive"].includes(draft.connector_type) ? Boolean(draft.appId.trim() && draft.appSecret.trim() && (!["feishu_drive", "lark_drive"].includes(draft.connector_type) || draft.folderToken.trim())) : Boolean(draft.token.trim());
const canSave = (draft: typeof empty, editing: boolean) => {
  const selected = draft.connector_type === "gitlab" ? Boolean(draft.projectId) : draft.resourceIds.length > 0;
  const libraryCount = draft.connector_type === "seafile" ? new Set(draft.resourceIds.map(id => id.split(":", 1)[0])).size : 1;
  return selected && libraryCount === 1 && (canProbe(draft) || editing);
};

export default function KnowledgeDataSources({ kb, onUpdated }: { kb: KnowledgeBase; onUpdated: () => Promise<void> }) {
  const interactions = useKnowledgeInteraction();
  const [items, setItems] = useState<Source[]>([]);
  const [draft, setDraft] = useState(empty);
  const [editing, setEditing] = useState<Source | null>(null);
  const [logs, setLogs] = useState<KnowledgeDataSourceSyncLog[]>([]);
  const [trackingSource, setTrackingSource] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {if (editing) {setStep(1);setWizardOpen(true);}}, [editing]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const currentKb = useRef(kb.id), knownLogs = useRef(new Map<string, {id: string; status: string}>()), updated = useRef(onUpdated);
  const requests = useRef(new AbortController());
  const requestSeq = useRef(0);
  currentKb.current = kb.id;updated.current = onUpdated;

  const load = useCallback(async () => {
    const controller = requests.current;
    const seq = ++requestSeq.current;
    const result = await knowledgeRequest<{ data_sources: Source[] }>(`/${kb.id}/data-sources`, 'GET', undefined, {signal: controller.signal});
    if (controller.signal.aborted || controller !== requests.current || currentKb.current !== kb.id || seq !== requestSeq.current) return;
    let completed = false;
    for (const source of result.data_sources) {
      const log = source.latest_sync_log;if (!log) continue;
      const previous = knownLogs.current.get(source.id);
      if (previous && log.status !== 'running' && (previous.id !== log.id || previous.status === 'running')) completed = true;
      knownLogs.current.set(source.id, {id: log.id, status: log.status});
    }
    setItems(result.data_sources);
    if (completed) await updated.current();
  }, [kb.id]);
  useEffect(() => {
    let active = true, timer: ReturnType<typeof setTimeout>;
    requests.current.abort();requests.current = new AbortController();
    const controller = requests.current;
    knownLogs.current.clear();setItems([]);setLogs([]);setTrackingSource('');
    const poll = async () => {try {await load();} catch (reason) {if (active) setError(String(reason));} finally {if (active) timer = setTimeout(poll, 4000);}};
    void poll();return () => {active = false;controller.abort();clearTimeout(timer);};
  }, [load]);
  useEffect(() => {if (!trackingSource) {const running = items.find(item => item.latest_sync_log?.status === 'running');if (running) setTrackingSource(running.id);}}, [items, trackingSource]);

  useEffect(() => {
    if (!trackingSource) return;
    let active = true;
    let timer: number | undefined;
    const refresh = async () => {
      let keepPolling = false;
      try {
        const result = await knowledgeRequest<{ logs: KnowledgeDataSourceSyncLog[] }>(`/${kb.id}/data-sources/${trackingSource}/logs`);
        if (!active) return;
        setLogs(result.logs);
        keepPolling = result.logs.length === 0 || result.logs.some(log => log.status === 'running');
      } catch (reason) {
        if (active) setError(String(reason));
      }
      if (active && keepPolling) timer = window.setTimeout(() => void refresh(), 2000);
    };
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [kb.id, trackingSource]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError("");
    try { await action(); await load(); } catch (reason) { setError(String(reason)); } finally { setBusy(false); }
  };
  const save = () => run(async () => {
    const config = draft.connector_type === "web" || draft.connector_type === "sitemap" || draft.connector_type === "rss" || draft.connector_type === "local_directory"
      ? { [draft.connector_type === "local_directory" ? "path" : "url"]: draft.value }
      : connectorConfig(draft);
    const body = { name: draft.name, connector_type: draft.connector_type, config, sync_mode: draft.sync_mode, conflict_strategy: draft.conflict_strategy, sync_deletions: draft.sync_deletions, schedule: draft.schedule, ...(editing ? { expected_revision: editing.revision } : {}) };
    if (editing) await knowledgeRequest(`/${kb.id}/data-sources/${editing.id}`, "PUT", body);
    else {
      const result = await knowledgeRequest<{data_source: Source; initial_sync: {log_id: string; status: "running"}}>(`/${kb.id}/data-sources`, "POST", body);
      setLogs([]);setTrackingSource(result.data_source.id);
    }
    setDraft(empty); setEditing(null);
    setWizardOpen(false);setStep(0);
  });
  const edit = (item: Source) => { setEditing(item); setDraft({ ...empty, name: item.name, connector_type: item.connector_type, value: String(item.config.url || item.config.path || ""), baseUrl: String(item.config.base_url || ""), projectId: String(item.config.project_id || ""), appId: String(item.config.app_id || ""), clientId: String(item.config.client_id || ""), folderToken: String(item.config.folder_token || ""), parseMode: item.config.parse_mode === "export" ? "export" : "blocks", yuqueFolderMode: item.config.folder_mode === "mirror" ? "mirror" : "flat", yuqueTocOnly: item.config.toc_only === true, confluenceEdition: item.config.edition === "server" ? "server" : "cloud", username: String(item.config.username || ""), operatorId: String(item.config.operator_id || ""), resourceIds: Array.isArray(item.config.resource_ids) ? item.config.resource_ids as string[] : [], sync_mode: item.sync_mode, conflict_strategy: item.conflict_strategy, sync_deletions: item.sync_deletions, schedule: item.schedule || "manual" }); };
  const showLogs = (id: string) => {setLogs([]);setTrackingSource(id);};

  return <section className="space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-slate-900">数据源连接器</h2><p className="mt-1 text-sm text-slate-500">将网页、订阅或本地目录增量同步到当前知识库。</p></div><div className="flex gap-2"><button className={primaryClass} disabled={busy} onClick={() => {setDraft(empty);setEditing(null);setStep(0);setWizardOpen(true);}}><Plus size={16}/>添加数据源</button><button className={buttonClass} onClick={() => void run(load)} disabled={busy} title="刷新"><RefreshCw size={16} />刷新</button></div></header>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {wizardOpen && <div aria-label="数据源配置向导" className="grid gap-3 rounded-lg border border-slate-200 p-4 md:grid-cols-2">
      <ol aria-label="配置步骤" className="mb-2 flex gap-4 border-b pb-3 text-sm md:col-span-2">{["连接配置", "选择范围", "同步策略"].map((label, index) => <li key={label} aria-current={step === index ? "step" : undefined} className={step === index ? "font-medium text-emerald-700" : "text-slate-400"}>{index + 1}. {label}</li>)}</ol>
      <div className={step === 0 ? "contents" : "hidden"}>
      <label className="text-sm">名称<input className={inputClass} value={draft.name} onChange={e => setDraft({...draft, name: e.target.value})} placeholder="例如：钢材标准订阅" /></label>
      <label className="text-sm">类型<AppSelect aria-label="类型" className="w-full" triggerClassName={inputClass} disabled={editing !== null} value={draft.connector_type} onChange={v => { setDraft({...empty, name: draft.name, connector_type: v as Source["connector_type"], sync_mode: draft.sync_mode, conflict_strategy: draft.conflict_strategy, schedule: draft.schedule, sync_deletions: draft.sync_deletions}); }} options={Object.entries(labels).map(([id, label]) => ({ value: id, label }))} /></label>
      {isSaas(draft.connector_type) ? <>
        {needsBaseUrl(draft.connector_type) && <label className="text-sm">服务地址<input className={inputClass} value={draft.baseUrl} onChange={e => setDraft({...draft, baseUrl: e.target.value})} placeholder={draft.connector_type === "gitlab" ? "https://gitlab.com" : draft.connector_type === "seafile" ? "https://seafile.example.com" : "默认官方服务"} /></label>}
        {draft.connector_type === "confluence" ? <>
          <label className="text-sm">版本<AppSelect className="w-full" triggerClassName={inputClass} value={draft.confluenceEdition} onChange={v => setDraft({...draft, confluenceEdition: v as "cloud" | "server"})} options={[{ value: "cloud", label: "Cloud" }, { value: "server", label: "Server / Data Center" }]} /></label>
          {draft.confluenceEdition === "cloud" && <label className="text-sm">用户名或邮箱<input className={inputClass} value={draft.username} onChange={e => setDraft({...draft, username: e.target.value})} /></label>}
          <label className="text-sm md:col-span-2">{draft.confluenceEdition === "cloud" ? "API Token" : "Personal Access Token"}<input className={inputClass} type="password" autoComplete="new-password" value={draft.token} onChange={e => setDraft({...draft, token: e.target.value})} placeholder={editing ? "留空保留已保存密钥" : "Confluence 凭据"} /></label>
        </> : draft.connector_type === "dingtalk" ? <>
          <label className="text-sm">App Key<input className={inputClass} value={draft.clientId} onChange={e => setDraft({...draft, clientId: e.target.value})} /></label>
          <label className="text-sm">App Secret<input className={inputClass} type="password" autoComplete="new-password" value={draft.appSecret} onChange={e => setDraft({...draft, appSecret: e.target.value})} /></label>
          <label className="text-sm md:col-span-2">操作人 ID<input className={inputClass} value={draft.operatorId} onChange={e => setDraft({...draft, operatorId: e.target.value})} /></label>
        </> : draft.connector_type === "feishu" || draft.connector_type === "lark" || draft.connector_type === "feishu_drive" || draft.connector_type === "lark_drive" ? <>
          <label className="text-sm">App ID<input className={inputClass} value={draft.appId} onChange={e => setDraft({...draft, appId: e.target.value})} /></label>
          <label className="text-sm">App Secret<input className={inputClass} type="password" autoComplete="new-password" value={draft.appSecret} onChange={e => setDraft({...draft, appSecret: e.target.value})} placeholder={editing ? "留空保留已保存密钥" : "自建应用密钥"} /></label>
        </> : draft.connector_type === "ima" ? <>
          <label className="text-sm">IMA Client ID<input className={inputClass} value={draft.clientId} onChange={e => setDraft({...draft, clientId: e.target.value})} /></label>
          <label className="text-sm">IMA API Key<input className={inputClass} type="password" autoComplete="new-password" value={draft.apiKey} onChange={e => setDraft({...draft, apiKey: e.target.value})} placeholder={editing ? "留空保留已保存密钥" : "IMA OpenAPI Key"} /></label>
        </> : <label className="text-sm md:col-span-2">{draft.connector_type === "gitlab" ? "GitLab Token" : draft.connector_type === "notion" ? "Notion Integration Token" : draft.connector_type === "seafile" ? "Seafile API Token" : "语雀 Token"}<input className={inputClass} type="password" autoComplete="new-password" value={draft.token} onChange={e => setDraft({...draft, token: e.target.value})} placeholder={editing ? "留空保留已保存密钥" : "访问令牌"} /></label>}
        {["feishu","lark","feishu_drive","lark_drive"].includes(draft.connector_type) && <label className="text-sm md:col-span-2">文档解析方式<AppSelect aria-label="飞书文档解析方式" className="w-full" triggerClassName={inputClass} value={draft.parseMode} onChange={v => setDraft({...draft, parseMode: v as "blocks" | "export"})} options={[{ value: "blocks", label: "结构化文档块（保留内嵌图片、表格与附件）" }, { value: "export", label: "导出原文件（附件单独同步）" }]} /><span className="text-xs text-slate-500">图片或画板超过30个时自动导出。云盘目录重命名后请执行全量同步。</span></label>}
        {draft.connector_type==="yuque" && <div className="flex flex-wrap items-center gap-3"><label className="text-sm">目录镜像<AppSelect className="w-full" triggerClassName={inputClass} value={draft.yuqueFolderMode} onChange={v => setDraft({...draft,yuqueFolderMode: v as "flat"|"mirror"})} options={[{ value: "flat", label: "平铺文档" }, { value: "mirror", label: "镜像语雀目录" }]} /></label><label className="text-sm"><input type="checkbox" checked={draft.yuqueTocOnly} onChange={e=>setDraft({...draft,yuqueTocOnly:e.target.checked})}/> 只同步目录内文档</label></div>}
        {(draft.connector_type === "feishu_drive" || draft.connector_type === "lark_drive") && <label className="text-sm md:col-span-2">云盘根文件夹 Token<input className={inputClass} value={draft.folderToken} onChange={e => setDraft({...draft, folderToken: e.target.value})} /></label>}
        {draft.connector_type === "gitlab" && <label className="text-sm md:col-span-2">项目 ID<input className={inputClass} value={draft.projectId} onChange={e => setDraft({...draft, projectId: e.target.value})} placeholder="先读取资源，再选择项目" /></label>}
      </> : null}
      </div>
      {step === 1 && <div className="md:col-span-2">{isSaas(draft.connector_type) ? <>
        {draft.connector_type === "seafile" && <p className="mb-2 text-xs text-slate-500">每个数据源只能选择一个资料库；同步多个资料库时请分别创建数据源。</p>}
        <KnowledgeSourceResources kbId={kb.id} sourceId={editing?.id} connector={draft.connector_type} config={connectorConfig(draft)} selected={draft.connector_type === "gitlab" ? draft.projectId ? [draft.projectId] : [] : draft.resourceIds} disabled={busy} onChange={ids => setDraft(current => ({...current, resourceIds: ids, ...(current.connector_type === "gitlab" ? {projectId: ids[0] || ""} : {})}))}/>
      </> : <label className="block text-sm">{draft.connector_type === "local_directory" ? "目录路径" : "URL"}<input className={inputClass} value={draft.value} onChange={e => setDraft({...draft, value: e.target.value})} placeholder={draft.connector_type === "local_directory" ? "D:\\knowledge" : "https://example.com/feed.xml"} /></label>}</div>}
      {step === 2 && <div className="contents">
      <label className="text-sm">同步方式<AppSelect className="w-full" triggerClassName={inputClass} value={draft.sync_mode} onChange={v => setDraft({...draft, sync_mode: v as Source["sync_mode"]})} options={[{ value: "incremental", label: "增量" }, { value: "full", label: "全量" }]} /></label>
      <label className="text-sm">冲突处理<AppSelect className="w-full" triggerClassName={inputClass} value={draft.conflict_strategy} onChange={v => setDraft({...draft, conflict_strategy: v as Source["conflict_strategy"]})} options={[{ value: "overwrite", label: "覆盖更新" }, { value: "skip", label: "跳过变更" }]} /></label>
      <label className="text-sm md:col-span-2">同步计划（UTC cron，留空则手动）<input className={inputClass} value={draft.schedule === "manual" ? "" : draft.schedule} onChange={e => setDraft({...draft, schedule: e.target.value.trim() || "manual"})} placeholder="例如：0 3 * * *（每天 03:00 UTC）" /></label>
      <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" checked={draft.sync_deletions} onChange={e => setDraft({...draft, sync_deletions: e.target.checked})} />同步标记远端已删除的条目</label>
      {!editing && <p className="text-xs text-slate-500 md:col-span-2">创建后会立即开始首次同步。</p>}
      </div>}
      <div className="mt-2 flex items-center justify-between gap-2 border-t pt-3 md:col-span-2"><button className={buttonClass} disabled={busy} onClick={() => {setWizardOpen(false);setEditing(null);setDraft(empty);}}>取消</button><div className="flex gap-2">
        {step > 0 && <button className={buttonClass} disabled={busy} onClick={() => setStep(value => value - 1)}>上一步</button>}
        {step < 2 ? <button className={primaryClass} disabled={busy || !draft.name.trim() || (step === 0 ? isSaas(draft.connector_type) && !canProbe(draft) && !editing : isSaas(draft.connector_type) ? !canSave(draft, Boolean(editing)) : !draft.value.trim())} onClick={() => void run(async () => {
          if (step === 0 && isSaas(draft.connector_type) && !editing) await knowledgeRequest("/data-sources/validate-credentials", "POST", {connector_type: draft.connector_type, config: connectorConfig(draft)});
          setStep(value => value + 1);
        })}>{busy ? "验证中…" : "下一步"}</button> : <button className={primaryClass} onClick={() => void save()} disabled={busy || !draft.name.trim() || (isSaas(draft.connector_type) ? !canSave(draft, Boolean(editing)) : !draft.value.trim())}>{busy ? "保存中…" : editing ? "保存修改" : "创建并首次同步"}</button>}
      </div></div>
    </div>}
    {!items.length ? <p className="py-8 text-center text-sm text-slate-500"><Database className="mx-auto mb-2 text-slate-300" size={28} />还没有配置数据源</p> : <div className="divide-y rounded-lg border border-slate-200">{items.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0"><p className="font-medium text-slate-900">{item.name}{item.status === "paused" ? <span className="ml-2 text-xs text-amber-700">已暂停</span> : null}</p><p className="text-xs text-slate-500">{labels[item.connector_type]} · {item.connector_type === "gitlab" ? `项目 ${String(item.config.project_id)} · ${item.config.token_configured ? "令牌已配置" : "令牌未配置"}` : isSaas(item.connector_type) ? `${Array.isArray(item.config.resource_ids) ? item.config.resource_ids.length : 0} 个资源` : String(item.config.url || item.config.path)} · {item.schedule !== "manual" ? `计划 ${item.schedule} UTC · ` : ""}{item.last_sync_at ? `最近同步 ${new Date(item.last_sync_at).toLocaleString()}` : "尚未同步"}</p></div><div className="flex gap-1"><button className={buttonClass} onClick={() => void run(async () => { await knowledgeRequest(`/${kb.id}/data-sources/${item.id}/validate`, "POST"); })} disabled={busy} title="测试连接">测试</button><button className={buttonClass} onClick={() => void run(async () => { await knowledgeRequest(`/${kb.id}/data-sources/${item.id}/sync`, "POST", { force_full: item.sync_mode === "full" }); setLogs([]); setTrackingSource(item.id); })} disabled={busy || item.latest_sync_log?.status === 'running' || item.status === "paused"} title="立即同步"><Play size={15} /></button><button className={buttonClass} onClick={() => void run(async () => { await knowledgeRequest(`/${kb.id}/data-sources/${item.id}/${item.status === "paused" ? "resume" : "pause"}`, "POST"); })} disabled={busy} title={item.status === "paused" ? "恢复同步" : "暂停同步"}>{item.status === "paused" ? <Play size={15} /> : <Pause size={15} />}</button><button className={buttonClass} onClick={() => void showLogs(item.id)} disabled={busy} title="查看日志">日志</button><button className={buttonClass} onClick={() => edit(item)} disabled={busy} title="编辑"><Pencil size={15} /></button><button className={buttonClass} onClick={() => void run(async () => { if (!await interactions.confirm(`删除数据源“${item.name}”？`)) return; await knowledgeRequest(`/${kb.id}/data-sources/${item.id}`, "DELETE"); setTrackingSource('');setLogs([]); })} disabled={busy} title="删除"><Trash2 size={15} /></button></div></div>)}</div>}
    {items.some(item => item.latest_sync_log?.status === 'running') && <div aria-label="正在同步的数据源" className="space-y-2 rounded-lg border border-sky-100 bg-sky-50 p-3">{items.filter(item => item.latest_sync_log?.status === 'running').map(item => {const log = item.latest_sync_log!;const done = log.created + log.updated + log.skipped + log.failed;return <button key={item.id} className="block w-full text-left text-sm text-sky-800" onClick={() => showLogs(item.id)}>{item.name} · {log.discovery_complete ? `${done}/${log.total}` : `已处理 ${done}，扫描中…`}<progress className="mt-1 block w-full" aria-label={`${item.name}同步进度`} value={log.discovery_complete ? done : undefined} max={Math.max(1, log.total)}/></button>;})}</div>}
    {logs.length > 0 && <div className="rounded-lg border border-slate-200 p-4"><h3 className="font-medium">最近同步日志</h3><div className="mt-3 space-y-3 text-sm">{logs.map((log, index) => {
      const total = Number(log.total || 0);
      const processed = Number(log.created || 0) + Number(log.updated || 0) + Number(log.skipped || 0) + Number(log.failed || 0);
      const percent = total > 0 ? Math.min(100, Math.round(processed * 100 / total)) : 0;
      const running = log.status === "running";
      const scanning = running && !log.discovery_complete;
      const progressLabel = scanning ? `已处理 ${processed} 个资源，继续扫描中…`
        : total > 0 ? `已处理 ${Math.min(processed, total)}/${total}${log.discovery_complete ? "" : "，资源扫描未完成"}`
        : running ? "正在读取资源"
          : log.status === "completed" ? "没有可同步的资源" : "无法获取资源清单";
      return <div key={log.id} className="text-slate-600">
        <p>{log.status} · {log.finished_at || log.started_at} · {progressLabel} · 新增 {log.created}，更新 {log.updated}，跳过 {log.skipped}，删除 {log.deleted}，失败 {log.failed}{log.error_message ? ` · ${log.error_message}` : ""}</p>
        {running && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={scanning ? "正在扫描并同步资源" : "数据源同步进度"} aria-valuemin={scanning ? undefined : 0} aria-valuemax={scanning ? undefined : total} aria-valuenow={scanning ? undefined : Math.min(processed, total)}><div className={`h-full bg-sky-600 ${scanning ? "w-1/3 motion-safe:animate-pulse" : "transition-[width] duration-300"}`} style={scanning ? undefined : {width: `${percent}%`}} /></div>}
        {log.failure_details.length > 0 && <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-red-700">{log.failure_details.slice(0, 5).map((failure, failureIndex) => <li key={failureIndex}>{failure.title || failure.external_id || "未命名资源"}：{failure.error}</li>)}</ul>}
      </div>;
    })}</div></div>}
  {interactions.dialog}</section>;
}

