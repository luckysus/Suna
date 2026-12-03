import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Database, Eye, EyeOff, Filter, Image, Loader2, MessageSquare, Mic, Pencil, Plus, PlayCircle, Server, Trash2, X } from "lucide-react";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import { postUserLlmModels } from "../../services/user";
import type { LLMModelInfo } from "../../types/llm";
import { contextWindowSettings, recommendedContextWindow, validContextWindow } from "../../types/modelContext";
import {defaultAsrOptions, defaultRerankLimits, type KnowledgeModelProfile as ModelProfile, type ModelDraft as Draft} from '../../types/knowledgeModels';
import ModelProtocolFields from './ModelProtocolFields';
import ModelContextWindowEditor from "./ModelContextWindowEditor";
import AppSelect from "../ui/AppSelect";

type ModelKind = "chat" | "embedding" | "reranker" | "vision" | "asr";
type Category = "all" | ModelKind;

type ConnectionState = "idle" | "testing" | "success" | "failure";

type ProviderOption = { id: string; name: string; base_url: string; kinds: string[] };

const KIND_META: Record<ModelKind, { label: string; icon: typeof MessageSquare; tone: string }> = {
  chat: { label: "对话", icon: MessageSquare, tone: "bg-[var(--app-surface-muted)] text-[var(--app-text)]" },
  embedding: { label: "Embedding", icon: Database, tone: "bg-[var(--app-surface-muted)] text-[var(--app-text)]" },
  reranker: { label: "ReRank", icon: Filter, tone: "bg-[var(--app-surface-muted)] text-[var(--app-text)]" },
  vision: { label: "视觉", icon: Image, tone: "bg-[var(--app-surface-muted)] text-[var(--app-text)]" },
  asr: { label: "语音", icon: Mic, tone: "bg-[var(--app-surface-muted)] text-[var(--app-text)]" },
};

const CATEGORIES: Array<{ value: Category; label: string }> = [
  { value: "all", label: "全部" },
  ...Object.entries(KIND_META).map(([value, meta]) => ({ value: value as ModelKind, label: meta.label })),
];

const blankDraft = (kind: ModelKind = "chat", provider = "custom", baseUrl = ""): Draft => ({ name: "", provider, kind, model_name: "", base_url: baseUrl, dimension: kind === "embedding" ? 1024 : null, context_window: kind === "chat" ? recommendedContextWindow() : null, input_format: "text", api_key: "", secret_key: '', region: '', thinking_format: 'none', rerank_limits: kind === 'reranker' ? defaultRerankLimits() : null, asr_options: kind === 'asr' ? defaultAsrOptions() : null });

function endpointLabel(baseUrl: string) {
  try { return new URL(baseUrl).host; } catch { return "API"; }
}

export default function ProfileModelManager() {
  const [profiles, setProfiles] = useState<ModelProfile[]>([]);
  const [category, setCategory] = useState<Category>("all");
  const [editing, setEditing] = useState<ModelProfile | null | undefined>();
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [provider, setProvider] = useState("custom");
  const [providerOptions, setProviderOptions] = useState<ProviderOption[]>([]);
  const [providerLoadState, setProviderLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [candidates, setCandidates] = useState<LLMModelInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [remove, setRemove] = useState<ModelProfile | null>(null);
  const [testState, setTestState] = useState<ConnectionState>("idle");

  useEffect(() => {
    setTestState("idle");
  }, [draft.base_url, draft.api_key, draft.model_name, draft.kind, draft.input_format]);

  const reload = async () => {
    const result = await knowledgeRequest<{ models: ModelProfile[] }>("/model-profiles");
    // 平台模型由管理员维护，只在「用量与配额」展示，不在个人模型列表里出现。
    setProfiles((Array.isArray(result.models) ? result.models : []).filter(model => !model.id.startsWith("platform-")));
  };

  useEffect(() => {
    let active = true;
    knowledgeRequest<{ models: ModelProfile[] }>("/model-profiles")
      .then(result => { if (active) setProfiles(Array.isArray(result.models) ? result.models : []); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : String(err)); });
    knowledgeRequest<{ providers: ProviderOption[] }>("/model-providers")
      .then(result => {
        if (!active) return;
        if (Array.isArray(result.providers) && result.providers.length) {
          setProviderOptions(result.providers);
          setProviderLoadState("ready");
        } else {
          setProviderLoadState("error");
          setError("后端没有返回服务商配置，请检查后端版本和服务状态。");
        }
      })
      .catch(err => {
        if (!active) return;
        setProviderLoadState("error");
        const message = err instanceof Error ? err.message : String(err);
        setError(message.includes("知识库不存在")
          ? "当前后端未识别服务商接口。请重启并更新后端后再配置模型。"
          : `无法加载服务商配置：${message}`);
      });
    return () => { active = false; };
  }, []);

  const visible = useMemo(() => category === "all" ? profiles : profiles.filter(item => item.kind === category), [category, profiles]);
  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map(item => [item.value, item.value === "all" ? profiles.length : profiles.filter(model => model.kind === item.value).length])) as Record<Category, number>, [profiles]);

  const openCreate = (selectedCategory: Category) => {
    if (!providerOptions.length) return;
    const kind: ModelKind = selectedCategory === "all" ? "chat" : selectedCategory;
    const preset = providerOptions.find(item => item.kinds.includes(kind)) || providerOptions[0];
    setEditing(null);
    setDraft(blankDraft(kind, preset.id, preset.base_url));
    setProvider(preset.id);
    setCandidates([]); setRemove(null); setError(""); setNotice(""); setTestState("idle");
  };
  const openEdit = (model: ModelProfile) => {
    setEditing(model);
    setDraft({ name: model.name, provider: model.provider, kind: model.kind, model_name: model.model_name, base_url: model.base_url, dimension: model.dimension, context_window: model.context_window ? contextWindowSettings(model.context_window) : null, input_format: model.input_format, api_key: "", secret_key: '', region: model.region, thinking_format: model.thinking_format, rerank_limits: model.rerank_limits, asr_options: model.asr_options });
    setProvider(model.provider || providerOptions.find(item => item.base_url === model.base_url)?.id || "custom");
    setCandidates([]);
    setRemove(null); setError(""); setNotice(""); setTestState("idle");
  };

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError(""); setNotice("");
    try {
      await action();
      setEditing(undefined);
      setRemove(null);
      setDraft(blankDraft());
      await reload();
      window.dispatchEvent(new Event("steel-agent:model-profiles-changed"));
    }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };

  const testDraft = async () => {
    if (!draft.base_url.trim() || !validContextWindow(draft.context_window)) return;
    setBusy(true); setError(""); setNotice(""); setTestState("testing");
    try {
      // Empty api_key while editing → server reuses saved ciphertext.
      // A newly typed api_key is probed immediately; saving is not required to test.
      await knowledgeRequest<{ message?: string }>("/model-profiles/test", "POST", { ...draft, name: draft.name.trim() || draft.model_name.trim(), api_key: editing && !draft.api_key ? null : draft.api_key, secret_key: draft.secret_key || null, profile_id: editing?.id ?? null, expected_revision: editing?.revision ?? 0 });
      setTestState("success");
    } catch (err) {
      setTestState("failure");
      const msg = err instanceof Error ? err.message : String(err);
      if (editing && !draft.api_key.trim() && /无法解密|凭证/.test(msg)) {
        setError("已保存的 API Key 无法解密。请在上方粘贴新的 Key 后直接点「测试连接」（改完即可测，无需先保存），通过后再保存。");
      } else if (draft.api_key.trim() && /连接或协议|502|验证失败/.test(msg)) {
        setError("已用你粘贴的新 Key 测试（未读已保存密文），但模型服务未通过。请核对 Base URL、模型名、协议，以及 Key 本身是否有效。");
      } else {
        setError(msg);
      }
    }
    finally { setBusy(false); }
  };

  return <section className="rounded-xl border border-slate-200 bg-white p-4 max-md:p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold text-slate-900">模型配置</h2><p className="mt-1 text-sm text-slate-500">添加并管理实际使用的模型，密钥会加密保存。</p></div>
    </div>
    <div className="mt-4 flex gap-5 overflow-x-auto border-b border-slate-200 text-sm font-medium text-slate-500">
      {CATEGORIES.map(item => <button key={item.value} type="button" onClick={() => setCategory(item.value)} className={`shrink-0 border-b-2 px-0.5 pb-2 transition-colors ${category === item.value ? "border-emerald-500 text-emerald-600" : "border-transparent hover:text-slate-800"}`}>{item.label}({counts[item.value]})</button>)}
    </div>
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      {visible.map(model => <ProfileModelCard key={model.id} model={model} onEdit={() => openEdit(model)} onRemove={() => { setError(""); setRemove(model); }} />)}
      <button type="button" onClick={() => openCreate(category)} disabled={providerLoadState !== "ready" || !providerOptions.length} className="flex min-h-[88px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--app-border)] bg-[var(--app-surface)] text-sm font-semibold text-[var(--app-text-muted)] transition-colors hover:border-[var(--app-border-strong)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={20} aria-hidden="true" />{providerLoadState === "loading" ? "服务商加载中…" : providerLoadState === "error" ? "服务商不可用" : "添加模型"}</button>
      {!visible.length && <div className="col-span-full rounded-lg border border-dashed border-slate-200 px-4 py-5 text-center text-sm text-slate-400">还没有配置此类型模型，点击“添加模型”开始配置。</div>}
    </div>
    {!remove && (error || notice) && <div role={error ? "alert" : "status"} aria-live="polite" className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${error ? "bg-red-50 text-red-600" : "bg-emerald-50 text-emerald-700"}`}>{error ? <X size={16} aria-hidden="true" className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} aria-hidden="true" className="mt-0.5 shrink-0" />}{error || notice}</div>}
    {editing !== undefined && <ModelDrawer draft={draft} setDraft={setDraft} provider={provider} setProvider={setProvider} providerOptions={providerOptions} candidates={candidates} setCandidates={setCandidates} editing={editing} busy={busy} testState={testState} onClose={() => setEditing(undefined)} onTest={testDraft} onSave={() => void run(() => knowledgeRequest(editing ? `/model-profiles/${encodeURIComponent(editing.id)}` : "/model-profiles", editing ? "PUT" : "POST", { ...draft, name: draft.name.trim() || draft.model_name.trim(), api_key: editing && !draft.api_key ? null : draft.api_key, secret_key: draft.secret_key || null, expected_revision: editing?.revision ?? 0 }))} onError={setError} />}
    {remove && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/30 p-4 overscroll-contain" onPointerDown={() => setRemove(null)}>
      <div role="dialog" aria-modal="true" aria-label="删除模型配置" className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl" onPointerDown={event => event.stopPropagation()} onKeyDown={event => { if (event.key === "Escape") setRemove(null); }}>
        <h3 className="font-semibold text-slate-900">删除模型配置？</h3>
        <p className="mt-2 text-sm text-slate-500">{remove.name}</p>
        {error && <p role="alert" aria-live="polite" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400" onClick={() => setRemove(null)}>取消</button>
          <button type="button" className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-50" disabled={busy}
            onClick={() => void run(() => knowledgeRequest(`/model-profiles/${encodeURIComponent(remove.id)}?expected_revision=${remove.revision}`, "DELETE"))}>确认删除</button>
        </div>
      </div>
    </div>}
  </section>;
}

function ProfileModelCard({ model, onEdit, onRemove }: { model: ModelProfile; onEdit: () => void; onRemove: () => void }) {
  const meta = KIND_META[model.kind];
  const Icon = meta.icon;
  return <div className="group flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 px-4 py-3"><div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}><Icon size={18} aria-hidden="true" /></div><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold text-slate-900">{model.name}</div><div className="mt-1 flex min-w-0 items-center gap-1.5 truncate text-xs text-slate-500"><span className="truncate">{model.model_name}</span><span>·</span><span className="truncate">{endpointLabel(model.base_url)}</span>{model.kind === "embedding" && model.dimension ? <><span>·</span><span className="tabular-nums">{model.dimension}维</span></> : null}</div></div><div className="flex shrink-0 items-center gap-1"><span title={model.api_key_configured ? "API密钥已配置" : "未配置API密钥"} className={model.api_key_configured ? "text-emerald-500" : "text-amber-500"}><Server size={15} aria-hidden="true" /></span><button type="button" aria-label={`编辑${model.name}`} onClick={onEdit} className="rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-slate-100 hover:text-slate-700 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><Pencil size={15} aria-hidden="true" /></button><button type="button" aria-label={`删除${model.name}`} onClick={onRemove} className="rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"><Trash2 size={15} aria-hidden="true" /></button></div></div>;
}

function formatApiDetail(detail: unknown): string {
  if (typeof detail === "string" && detail.trim()) return detail;
  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (!item || typeof item !== "object") return "";
        const row = item as { msg?: string; loc?: unknown[] };
        const where = Array.isArray(row.loc) ? row.loc.filter((part) => part !== "body").join(".") : "";
        return [where, row.msg].filter(Boolean).join(": ");
      })
      .filter(Boolean);
    if (parts.length) return parts.join("；");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail);
  return "";
}

function ModelDrawer({ draft, setDraft, provider, setProvider, providerOptions, candidates, setCandidates, editing, busy, testState, onClose, onTest, onSave, onError }: { draft: Draft; setDraft: (value: Draft) => void; provider: string; setProvider: (value: string) => void; providerOptions: ProviderOption[]; candidates: LLMModelInfo[]; setCandidates: (value: LLMModelInfo[]) => void; editing: ModelProfile | null; busy: boolean; testState: ConnectionState; onClose: () => void; onTest: () => void; onSave: () => void; onError: (message: string) => void }) {
  const [showKey, setShowKey] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [discoverNote, setDiscoverNote] = useState("");
  const canDiscover =
    Boolean(draft.base_url.trim()) &&
    (Boolean(draft.api_key.trim()) || Boolean(editing?.api_key_configured));
  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    next.context_window = next.kind === "chat" ? next.context_window ?? recommendedContextWindow() : null;
    setDraft(next);
  };
  const changeProvider = (value: string) => {
    const preset = providerOptions.find(item => item.id === value);
    if (!preset) return;
    const kind = preset.kinds.includes(draft.kind) ? draft.kind : preset.kinds[0] as ModelKind;
    setProvider(value);
    update({ provider: value, base_url: preset.base_url || draft.base_url, api_key: "", kind, dimension: kind === "embedding" ? (draft.dimension || 1024) : null, input_format: "text", thinking_format: "none", region: "", secret_key: "", rerank_limits: kind === "reranker" ? defaultRerankLimits() : null, asr_options: kind === "asr" ? defaultAsrOptions() : null });
  };
  const selectModel = (modelName: string) => update({ model_name: modelName, name: draft.name || modelName });
  const discover = async () => {
    if (!canDiscover || discovering) return;
    setDiscovering(true);
    setDiscoverNote("");
    setCandidates([]);
    onError("");
    try {
      const response = await postUserLlmModels({
        provider: provider || "custom",
        base_url: draft.base_url.trim(),
        api_key: draft.api_key.trim() || null,
      });
      const payload = await response.json().catch(() => ({})) as {
        models?: LLMModelInfo[];
        error?: string;
        detail?: unknown;
      };
      if (!response.ok) {
        const message =
          formatApiDetail(payload.detail) ||
          payload.error ||
          `获取模型列表失败（${response.status}）`;
        setDiscoverNote(message);
        onError(message);
        return;
      }
      const models = Array.isArray(payload.models) ? payload.models : [];
      setCandidates(models);
      if (!models.length) {
        setDiscoverNote(payload.error || "远端未返回可用模型，请核对 Base URL / API Key，或手动填写模型名称。");
      } else {
        setDiscoverNote(`已获取 ${models.length} 个模型，请在下方下拉框选择。`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setDiscoverNote(message || "获取模型列表失败");
      onError(message || "获取模型列表失败");
      setCandidates([]);
    } finally {
      setDiscovering(false);
    }
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return <div className="fixed inset-0 z-[90] bg-slate-950/30 overscroll-contain" onPointerDown={onClose}><aside role="dialog" aria-modal="true" aria-label={editing ? "编辑模型" : "添加模型"} className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col overflow-y-auto overscroll-contain bg-white shadow-2xl" onPointerDown={event => event.stopPropagation()}>
    <header className="flex items-start justify-between border-b border-slate-200 px-5 py-4"><div><h3 className="flex items-center gap-2 font-bold text-slate-900"><Plus size={18} aria-hidden="true" className="text-emerald-600" />{editing ? "编辑模型" : "添加模型"}</h3><p className="mt-1 text-xs text-slate-500">配置供知识库和对话使用的模型</p></div><button type="button" aria-label="关闭" onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><X size={18} aria-hidden="true" /></button></header>
      <div className="flex-1 space-y-5 p-5"><FieldTitle label="模型类型" /><div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{(Object.keys(KIND_META) as ModelKind[]).filter(kind => providerOptions.find(item => item.id === provider)?.kinds.includes(kind) ?? false).map(kind => { const item = KIND_META[kind]; const Icon = item.icon; return <button key={kind} type="button" disabled={Boolean(editing)} onClick={() => update({ kind, dimension: kind === "embedding" ? (draft.dimension || 1024) : null, input_format: "text", thinking_format: "none", region: "", secret_key: "", rerank_limits: kind === "reranker" ? defaultRerankLimits() : null, asr_options: kind === "asr" ? defaultAsrOptions() : null })} className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${draft.kind === kind ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-500 hover:border-slate-300"}`}><Icon size={15} aria-hidden="true" />{item.label}</button>; })}</div>
      <ModelProtocolFields draft={draft} update={update}/>
      {draft.kind === "chat" && draft.context_window && <ModelContextWindowEditor provider={draft.provider}
        modelName={draft.model_name} baseUrl={draft.base_url} profileId={editing?.id}
        value={draft.context_window} onChange={context_window => update({ context_window })} />}
      <div className="space-y-4">
        <FieldTitle label="接入配置" />
        <label className="block text-sm font-semibold text-slate-700">服务商
          <AppSelect aria-label="服务商" className="mt-1.5 w-full" triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-normal outline-none focus-visible:border-emerald-400 focus-visible:ring-4 focus-visible:ring-emerald-100" value={provider} onChange={changeProvider} options={providerOptions.map(item => ({ value: item.id, label: item.name }))} />
        </label>
        <label className="block text-sm font-semibold text-slate-700">Base URL
          <input type="url" name="model_base_url" autoComplete="off" spellCheck={false} value={draft.base_url} onChange={event => update({ base_url: event.target.value })} maxLength={2000} placeholder="https://api.example.com/v1" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 font-normal outline-none focus:border-emerald-400 focus-visible:ring-4 focus-visible:ring-emerald-100" />
        </label>
        <div className="block text-sm font-semibold text-slate-700">API Key
          <div className="relative mt-1.5">
            <input name="model_api_key" aria-label="API Key" spellCheck={false} type={showKey ? "text" : "password"} autoComplete="new-password" value={draft.api_key} onChange={event => update({ api_key: event.target.value })} placeholder={editing ? "粘贴新密钥以测试/更新；留空则沿用已保存密钥" : "输入模型服务密钥"} className="h-10 w-full rounded-lg border border-slate-200 px-3 pr-10 font-normal outline-none focus:border-emerald-400 focus-visible:ring-4 focus-visible:ring-emerald-100" />
            <button type="button" aria-label={showKey ? "隐藏 API Key" : "显示 API Key"} onClick={() => setShowKey(value => !value)} className="absolute inset-y-0 right-2 flex items-center text-slate-400 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">{showKey ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button>
          </div>
        </div>
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => void discover()}
            disabled={!canDiscover || discovering || busy}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50"
          >
            {discovering ? <Loader2 size={15} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}
            {discovering ? "正在获取…" : "获取远程模型列表"}
          </button>
          {!canDiscover && (
            <p className="text-xs text-amber-600">请先填写 Base URL，并输入 API Key（编辑已有模型时可留空沿用已保存密钥）。</p>
          )}
          {discoverNote && (
            <p role="status" aria-live="polite" className={`text-xs ${candidates.length ? "text-emerald-600" : "text-slate-500"}`}>{discoverNote}</p>
          )}
          {candidates.length > 0 && (
            <AppSelect
              aria-label="选择远程模型"
              className="w-full"
              triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              value={draft.model_name}
              onChange={selectModel}
              placeholder="从远程模型列表选择"
              options={[{ value: "", label: "从远程模型列表选择" }, ...candidates.map(item => ({ value: item.id, label: item.name }))]}
            />
          )}
        </div>
        <label className="block text-sm font-semibold text-slate-700">模型名称
          <input name="model_name" autoComplete="off" spellCheck={false} value={draft.model_name} onChange={event => update({ model_name: event.target.value, name: draft.name || event.target.value })} maxLength={200} placeholder="例如：gpt-4o、deepseek-chat…" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 font-normal outline-none focus:border-emerald-400 focus-visible:ring-4 focus-visible:ring-emerald-100" />
        </label>
        <label className="block text-sm font-semibold text-slate-700">显示名称（可选）
          <input name="model_display_name" autoComplete="off" value={draft.name} onChange={event => update({ name: event.target.value })} maxLength={100} placeholder="用于界面展示，留空则使用模型名称" className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 font-normal outline-none focus:border-emerald-400 focus-visible:ring-4 focus-visible:ring-emerald-100" />
        </label>
        {draft.kind === "embedding" && (
          <label className="block text-sm font-semibold text-slate-700">向量维度
            <input name="model_dimension" autoComplete="off" type="number" min={1} max={65535} value={draft.dimension ?? ""} onChange={event => update({ dimension: Number(event.target.value) || null })} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 px-3 font-normal tabular-nums outline-none focus:border-emerald-400 focus-visible:ring-4 focus-visible:ring-emerald-100" />
          </label>
        )}
        <p className="text-xs leading-relaxed text-slate-400">密钥保存后不会回显。编辑时粘贴新 Key 后可直接点「测试连接」，不必先保存；测试通过后再保存即可。</p>
      </div>
    </div><footer className="flex items-center gap-2 border-t border-slate-200 p-5"><button type="button" onClick={onTest} disabled={busy || !validContextWindow(draft.context_window) || testState === "testing" || !draft.base_url.trim()} className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50">{testState === "testing" ? <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <PlayCircle size={16} aria-hidden="true" />}测试连接</button>{testState !== "idle" && <span role="status" aria-live="polite" className={`min-w-0 truncate text-xs font-medium ${testState === "success" ? "text-emerald-600" : testState === "failure" ? "text-red-600" : "text-slate-500"}`}>{testState === "testing" ? "测试中…" : testState === "success" ? "测试连接成功" : "测试连接失败"}</span>}<div className="ml-auto flex shrink-0 items-center gap-2"><button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">取消</button><button type="button" onClick={onSave} disabled={busy || !validContextWindow(draft.context_window) || !draft.name.trim() || !draft.model_name.trim() || !draft.base_url.trim() || (draft.kind === "embedding" && !draft.dimension)} className="flex h-10 min-w-28 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 disabled:opacity-50">{busy ? <Loader2 size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}{busy ? "保存中…" : "保存并关闭"}</button></div></footer>
  </aside></div>;
}

function FieldTitle({ label }: { label: string }) { return <h4 className="border-l-2 border-emerald-500 pl-2 text-sm font-bold text-slate-800">{label}</h4>; }
