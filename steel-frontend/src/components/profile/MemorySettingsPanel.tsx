import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import { memoryRequest, type MemoryConsolidation, type MemoryItem, type MemoryKind, type MemorySettings, type MemorySpace } from "../../services/memory";
import type { KnowledgeModelProfile } from "../../types/knowledgeModels";
import AppSelect from "../ui/AppSelect";
import SettingsSwitch from "../common/SettingsSwitch";
import MemoryLearningSettings from "./MemoryLearningSettings";
import MemoryObservations from "./MemoryObservations";

const kinds = [{ value: "profile", label: "资料" }, { value: "preference", label: "偏好" },
  { value: "fact", label: "事实" }, { value: "task", label: "事项" }, { value: "interest", label: "兴趣" }];
const statuses: Record<string, string> = { active: "使用中", pending: "待确认", superseded: "已替换", archived: "已归档", quarantined: "待核对", rejected: "已拒绝" };
const origins: Record<string, string> = { manual: "手工维护", explicit: "对话中明确记住", auto: "自动提取", topic: "长期关注", tool_observed: "工具经历" };
const buttonClass = "rounded-lg border border-[var(--app-border)] px-3 py-2 text-sm hover:bg-[var(--app-surface-hover)] disabled:opacity-40";
const tabs = [{ id: "items", title: "记忆条目" }, { id: "topics", title: "关注主题" }, { id: "documents", title: "文档偏好" }] as const;

export default function MemorySettingsPanel() {
  const { authUser } = useAuth();
  const [spaces, setSpaces] = useState<MemorySpace[]>([]);
  const [space, setSpace] = useState("");
  const [settings, setSettings] = useState<MemorySettings | null>(null);
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [models, setModels] = useState<KnowledgeModelProfile[]>([]);
  const [filter, setFilter] = useState("");
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("items");
  const [clearPrompt, setClearPrompt] = useState(false);
  const [offset, setOffset] = useState(0);
  const [total, setTotal] = useState(0);
  const [reload, setReload] = useState(0);
  const [bootstrap, setBootstrap] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<MemoryItem | "new" | null>(null);
  const [kind, setKind] = useState<MemoryKind>("preference");
  const [content, setContent] = useState("");
  const [importance, setImportance] = useState(3);
  const [factSubject, setFactSubject] = useState("");
  const [factPredicate, setFactPredicate] = useState("");
  const [factValue, setFactValue] = useState("");
  const [history, setHistory] = useState<{ id: string; rows: Array<{ item: MemoryItem; recorded_at: string }> } | null>(null);
  const selection = useRef("");
  const operationActive = useRef(false);
  selection.current = `${authUser?.username}:${space}`;
  const suffix = `?space_id=${encodeURIComponent(space)}`;

  useEffect(() => {
    const controller = new AbortController();
    setSpaces([]); setSpace(""); setSettings(null); setItems([]); setEditing(null); setHistory(null); setLoading(true); setError(""); setNotice("");
    setTab("items"); setClearPrompt(false); setFilter(""); setOffset(0);
    void memoryRequest<{ spaces: MemorySpace[]; selected_space_id: string }>("/spaces", { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) { setSpaces(result.spaces); setSpace(result.selected_space_id); } })
      .catch(cause => { if (!controller.signal.aborted) { setError(String(cause.message)); setLoading(false); } });
    return () => controller.abort();
  }, [authUser?.username, bootstrap]);

  useEffect(() => {
    if (!space) return;
    const controller = new AbortController();
    setLoading(true); setError(""); setSettings(null); setItems([]); setEditing(null); setHistory(null);
    void Promise.all([
      memoryRequest<MemorySettings>(`/settings${suffix}`, { signal: controller.signal }),
      memoryRequest<{ items: MemoryItem[]; total: number }>(`/items${suffix}${filter ? `&status=${filter}` : ""}&limit=20&offset=${offset}`, { signal: controller.signal }),
    ]).then(([config, memories]) => {
      if (!controller.signal.aborted) { setSettings(config); setItems(memories.items); setTotal(memories.total); }
    }).catch(cause => { if (!controller.signal.aborted) setError(String(cause.message)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [space, filter, offset, reload]);

  useEffect(() => {
    const controller = new AbortController();
    setModels([]);
    void knowledgeRequest<{ models: KnowledgeModelProfile[] }>("/model-profiles", "GET", undefined, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setModels(Array.isArray(result.models) ? result.models : []); })
      .catch(() => {});
    return () => controller.abort();
  }, [authUser?.username]);

  const act = async (operation: () => Promise<unknown>, success: string | (() => string) = "已保存", refresh = true) => {
    if (operationActive.current) return;
    const owner = selection.current;
    operationActive.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      await operation();
      if (selection.current === owner) { setNotice(typeof success === "function" ? success() : success); if (refresh) setReload(value => value + 1); }
    } catch (cause) {
      if (selection.current === owner) setError(cause instanceof Error ? cause.message : "操作失败，请重试");
    } finally { operationActive.current = false; setBusy(false); }
  };
  const configure = (changes: Partial<MemorySettings["config"]>) => {
    if (settings) void act(() => memoryRequest(`/workspace-config${suffix}`, { method: "PUT", body: JSON.stringify({ ...settings.config, ...changes }) }));
  };
  const exportItems = () => void act(async () => {
    const result = await memoryRequest<unknown>(`/export${suffix}`, { cache: "no-store" });
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = "personal-memory.json"; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "", false);
  const consolidateItems = () => {
    let result: MemoryConsolidation;
    void act(async () => { result = await memoryRequest<MemoryConsolidation>(`/consolidate${suffix}`, { method: "POST" }); setOffset(0); },
      () => `已归档 ${result.archived} 条，合并 ${result.merged} 条${result.semantic_checked ? "" : "。本次仅整理可直接核对的条目"}`);
  };
  const decideItem = (item: MemoryItem, decision: "accept" | "reject") =>
    void act(() => memoryRequest(`/items/${item.id}/decision${suffix}`, {
      method: "POST", body: JSON.stringify({ revision: item.revision, decision }),
    }), decision === "accept" ? "已确认" : "已拒绝");
  const edit = (item: MemoryItem | "new") => {
    setEditing(item); setContent(item === "new" ? "" : item.content);
    setKind(item === "new" ? "preference" : item.kind); setImportance(item === "new" ? 3 : item.importance);
    const claim = item === "new" ? null : item.fact?.claim;
    setFactSubject(claim?.subject || ""); setFactPredicate(claim?.predicate || "");
    setFactValue(claim ? typeof claim.value === "string" ? claim.value : JSON.stringify(claim.value) : "");
  };
  const save = () => {
    if (!editing || !content.trim()) return;
    const update = editing !== "new";
    let fact: object = {};
    if (editing !== "new" && editing.fact) {
      let value: unknown = factValue;
      try { value = JSON.parse(factValue); } catch { /* Plain text is a valid fact value. */ }
      fact = { claim: { ...editing.fact.claim, subject: factSubject, predicate: factPredicate, value },
        valid_from: editing.fact.valid_from, valid_to: editing.fact.valid_to };
    }
    void act(() => memoryRequest(`/items${update ? `/${editing.id}` : ""}${suffix}`, {
      method: update ? "PUT" : "POST", body: JSON.stringify({ kind, content: content.trim(), importance,
        ...fact,
        ...(update ? { revision: editing.revision, expires_at: editing.expires_at } : {}) }),
    }));
  };
  return <section className="settings-content space-y-5 text-[var(--app-text)]" aria-label="长期记忆">
    <h2 className="text-xl font-bold">长期记忆</h2>
    {error && <div role="alert" className="rounded-xl border border-red-300 p-3 text-sm text-red-600">{error}
      <button type="button" className="ml-3 underline" onClick={() => space ? setReload(value => value + 1) : setBootstrap(value => value + 1)}>重试</button></div>}
    {notice && <p role="status" className="text-sm text-[var(--app-text-muted)]">{notice}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="text-sm font-medium">新对话使用的空间</div>
        <div className="mt-0.5 text-xs text-[var(--app-text-muted)]">已有对话沿用原空间</div>
      </div>
      <AppSelect aria-label="记忆空间" className="w-56 sm:w-64" value={space} disabled={busy}
        options={spaces.map(row => ({ value: row.id, label: row.name }))}
        onChange={value => void act(async () => { await memoryRequest("/selection", { method: "PUT", body: JSON.stringify({ space_id: value }) }); setSpace(value); setOffset(0); setClearPrompt(false); }, "")}/>
    </div>
    {loading && <p role="status" className="text-sm text-[var(--app-text-muted)]">正在读取记忆…</p>}
    {settings && <>
      <div className="divide-y divide-[var(--app-border)] rounded-xl border border-[var(--app-border)] px-4">
        <div className="flex items-center justify-between gap-3 py-4"><div className="text-sm font-medium">启用空间长期记忆</div>
          <SettingsSwitch label="启用空间长期记忆" checked={settings.workspace_enabled} disabled={busy || !settings.can_manage}
            onChange={enabled => configure({ enabled })}/></div>
        <div className="flex items-center justify-between gap-3 py-4"><span className="text-sm">使用我的记忆</span>
          <SettingsSwitch label="使用我的记忆" checked={settings.user_enabled} disabled={busy}
            onChange={enabled => void act(() => memoryRequest(`/settings${suffix}`, { method: "PUT", body: JSON.stringify({ enabled }) }))}/></div>
        <MemoryLearningSettings key={settings.config.revision} config={settings.config} canManage={settings.can_manage} busy={busy}
          models={models} configure={configure}/>
        {settings.can_manage && <div className="space-y-3 py-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>记忆召回向量模型</span>
            <AppSelect aria-label="记忆召回向量模型" className="w-56 sm:w-64"
              value={settings.config.embedding_model_id} placeholder="已绑定模型" disabled={busy}
              onChange={embedding_model_id => configure({ embedding_model_id })}
              options={[{ value: "", label: "仅关键词匹配" }, ...models.filter(row => row.kind === "embedding").map(row => ({ value: row.id, label: row.name }))]}/>
          </div>
          {settings.config.embedding_model_id && <div className="flex items-center justify-between gap-3 pt-1">
            <span>启用语义召回</span>
            <SettingsSwitch label="启用语义召回" checked={settings.config.vector_recall} disabled={busy} onChange={vector_recall => configure({ vector_recall })}/>
          </div>}
        </div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] pb-3">
        <div className="flex flex-wrap gap-2" aria-label="记忆分类">{tabs.map(row =>
          <button key={row.id} type="button" aria-pressed={tab === row.id} disabled={busy}
            className="rounded-lg px-3 py-2 text-sm aria-pressed:bg-[var(--app-surface-hover)] aria-pressed:font-semibold"
            onClick={() => { setTab(row.id); setEditing(null); }}>{row.title}</button>)}</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={buttonClass} onClick={exportItems}>导出</button>
          <button type="button" disabled={busy || !settings.item_count} className={buttonClass} onClick={consolidateItems}>整理</button>
          <button type="button" disabled={busy} className={buttonClass} onClick={() => setClearPrompt(true)}>清空</button>
        </div>
      </div>
      {clearPrompt && <div role="group" aria-label="清空记忆" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--app-border)] p-4">
        <span className="text-sm">清空当前空间的个人记忆和偏好？</span>
        <div className="flex gap-2">
          <button type="button" disabled={busy} className={buttonClass} onClick={() => setClearPrompt(false)}>取消</button>
          <button type="button" disabled={busy} className={buttonClass} onClick={() => void act(async () => {
            await memoryRequest(`/clear${suffix}`, { method: "POST", body: JSON.stringify({ generation: settings.generation }) });
            setClearPrompt(false); setOffset(0);
          }, "已清空记忆")}>确认清空</button>
        </div>
      </div>}
      {tab !== "items" ? <MemoryObservations key={`${space}:${tab}`} kind={tab} suffix={suffix} busy={busy}
        canPromote={settings.workspace_enabled && settings.user_enabled} act={act}/> : <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppSelect aria-label="记忆状态" value={filter} onChange={value => { setFilter(value); setOffset(0); }}
          options={[{ value: "", label: "全部记忆" }, ...Object.entries(statuses).map(([value, label]) => ({ value, label }))]}/>
        <button type="button" onClick={() => edit("new")} disabled={busy || !settings.workspace_enabled || !settings.user_enabled} className={buttonClass}>
          <Plus size={15} className="mr-1 inline"/>新增记忆</button>
      </div>
      {editing && <form aria-label={editing === "new" ? "新增记忆" : "编辑记忆"} className="space-y-3 rounded-xl border border-[var(--app-border)] p-4"
        onSubmit={event => { event.preventDefault(); save(); }}>
        <div className="flex items-center justify-between"><span className="font-medium">{editing === "new" ? "新增记忆" : "编辑记忆"}</span>
          <button type="button" aria-label="取消编辑记忆" onClick={() => setEditing(null)}><X size={16}/></button></div>
        <AppSelect aria-label="记忆类别" value={kind} disabled={editing !== "new" && Boolean(editing.fact)} onChange={value => setKind(value as MemoryKind)} options={kinds}/>
        <textarea aria-label="记忆内容" value={content} maxLength={300} rows={2} required onChange={event => setContent(event.target.value)}
          className="min-h-20 w-full rounded-lg border border-[var(--app-border)] bg-transparent p-3 outline-none focus:border-[var(--app-accent)]"/>
        {editing !== "new" && editing.fact && <div className="grid gap-3 md:grid-cols-3">
          {[{ label: "事实对象", value: factSubject, set: setFactSubject }, { label: "事实属性", value: factPredicate, set: setFactPredicate },
            { label: "事实值", value: factValue, set: setFactValue }].map(field => <label key={field.label} className="text-sm">{field.label}
              <input required value={field.value} onChange={event => field.set(event.target.value)} className="mt-1 w-full rounded-lg border border-[var(--app-border)] bg-transparent p-2"/>
            </label>)}
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-3"><AppSelect aria-label="记忆重要度" value={String(importance)}
          onChange={value => setImportance(Number(value))} options={[1, 2, 3, 4, 5].map(value => ({ value: String(value), label: `重要度 ${value}` }))}/>
          <button type="submit" disabled={busy || !content.trim()} className={buttonClass}>保存记忆</button></div>
      </form>}
      {!items.length && <p className="py-5 text-center text-sm text-[var(--app-text-muted)]">暂无记忆</p>}
      <div className="space-y-3">{items.map(item => <article key={item.id} className="rounded-xl border border-[var(--app-border)] p-4">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1">
          <div className="mb-2 flex gap-2 text-xs text-[var(--app-text-muted)]"><span>{kinds.find(row => row.value === item.kind)?.label}</span><span>{statuses[item.status] || item.status}</span></div>
          <p className="whitespace-pre-wrap break-words text-sm">{item.content}</p></div>
          {item.status !== "pending" && <button type="button" aria-label="编辑这条记忆" className="rounded-lg p-2 hover:bg-[var(--app-surface-hover)]" disabled={busy || !settings.workspace_enabled || !settings.user_enabled} onClick={() => edit(item)}><Pencil size={15}/></button>}
          <button type="button" aria-label="删除这条记忆" className="rounded-lg p-2 hover:bg-[var(--app-surface-hover)]" disabled={busy}
            onClick={() => void act(() => memoryRequest(`/items/${item.id}${suffix}`, { method: "DELETE", body: JSON.stringify({ revision: item.revision }) }), "已删除记忆")}><Trash2 size={15}/></button>
        </div>
        {item.status === "pending" && item.review?.decision === "pending" && <div className="mt-3 space-y-2 text-sm">
          {item.review.target_content && <p className="break-words"><span className="text-[var(--app-text-muted)]">原记忆 </span>{item.review.target_content}</p>}
          {item.review.quote && <p className="whitespace-pre-wrap break-words"><span className="text-[var(--app-text-muted)]">用户原话 </span>{item.review.quote}</p>}
          {item.review.claim && <p className="break-words">{item.review.claim.subject} · {item.review.claim.predicate} · {JSON.stringify(item.review.claim.value)}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} disabled={busy || !settings.workspace_enabled || !settings.user_enabled}
              onClick={() => decideItem(item, "accept")}>{item.review.action === "delete" ? "确认归档" : item.review.action === "update" ? "确认替换" : "确认记住"}</button>
            <button type="button" className={buttonClass} disabled={busy} onClick={() => decideItem(item, "reject")}>拒绝</button>
          </div>
        </div>}
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[var(--app-text-muted)]"><span>{origins[item.origin] || item.origin}</span>
          <span>{new Date(item.updated_at).toLocaleString()}</span><span>版本 {item.revision}</span>
          <button type="button" className="underline" onClick={() => void act(async () => {
            const result = await memoryRequest<{ versions: Array<{ item: MemoryItem; recorded_at: string }> }>(`/items/${item.id}/history${suffix}`);
            setHistory({ id: item.id, rows: result.versions });
          }, "", false)}>查看变更记录</button>
        </div>
        {history?.id === item.id && <ol className="mt-3 space-y-2 border-t border-[var(--app-border)] pt-3 text-sm">{history.rows.map(row =>
          <li key={row.item.revision}><span className="text-xs text-[var(--app-text-muted)]">{new Date(row.recorded_at).toLocaleString()} · 版本 {row.item.revision}</span><p className="whitespace-pre-wrap break-words">{row.item.content}</p></li>)}</ol>}
      </article>)}</div>
      <div className="flex items-center justify-between text-sm text-[var(--app-text-muted)]"><span>共 {total} 条</span><div className="flex gap-2">
        <button type="button" className={buttonClass} disabled={busy || offset === 0} onClick={() => setOffset(value => Math.max(0, value - 20))}>上一页</button>
        <button type="button" className={buttonClass} disabled={busy || offset + 20 >= total} onClick={() => setOffset(value => value + 20)}>下一页</button></div></div>
      </>}
    </>}
  </section>;
}
