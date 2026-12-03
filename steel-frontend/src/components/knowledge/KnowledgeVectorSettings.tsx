import { useEffect, useState } from "react";
import AppSelect from "../ui/AppSelect";
import { inputClass } from "./KnowledgeSettingsForm";
import { knowledgeInfrastructureRequest } from "../../services/knowledgeWorkspace";
import { desktopJson, isSteelDesktop, type ChatModel } from "../../desktop/api";
import { desktopKnowledgeRoot, desktopLibraryPath } from "../../desktop/knowledge";

type VectorStore = { id: string; name: string; engine_type: string; status: string; index_config?: { dimension?: number }; revision: number };

type Props = { kbId?: string; value?: string | null; onChange: (id: string | null) => void; editing?: boolean; onOpenSettings?: () => void; vectorEnabled: boolean; onVectorEnabled: (enabled: boolean) => void };

export default function KnowledgeVectorSettings(props: Props) {
  return isSteelDesktop() ? <DesktopVectorSettings {...props} /> : <ServerVectorSettings {...props} />;
}

function ServerVectorSettings({ kbId, value, onChange, editing = false, onOpenSettings }: Props) {
  const [items, setItems] = useState<VectorStore[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    knowledgeInfrastructureRequest<{ vector_stores: VectorStore[] }>("/knowledge-vectors")
      .then(result => { if (active) setItems(result.vector_stores.filter(item => item.status === "active")); })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "无法读取向量存储"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kbId]);
  const selected = items.find(item => item.id === value);
  return <section className="space-y-5" data-settings-section="vector">
    <header><h3 className="text-xl font-semibold">向量存储</h3><p className="mt-2 text-sm text-slate-500">选择此知识库要写入的向量存储。绑定不可更改，如需迁移请创建新知识库并重新索引。</p></header>
    {loading && !editing && <p className="text-xs text-slate-500">正在加载向量存储...</p>}
    {editing ? <div className="flex items-start justify-between gap-8 border-b border-slate-200 py-4"><div className="min-w-0 flex-1"><label className="block text-sm font-medium">已绑定的向量存储</label><p className="mt-1 text-xs leading-5 text-slate-500">向量存储绑定在创建后无法更改。</p></div><div className="w-[55%] max-w-[360px] rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{selected ? `${selected.name} · ${selected.engine_type}` : value ? "当前已绑定存储" : "系统默认"}</div></div> : <div className="flex items-start justify-between gap-8 border-b border-slate-200 py-4"><div className="min-w-0 flex-1"><label className="block text-sm font-medium">向量存储</label><p className="mt-1 text-xs leading-5 text-slate-500">从向量存储配置中选择，或保持系统默认。</p></div><div className="w-[55%] max-w-[360px]"><AppSelect className="w-full" triggerClassName={inputClass} disabled={loading} value={value || ""} onChange={v => onChange(v || null)} options={[{ value: "", label: "系统默认" }, ...(value && !items.some(item => item.id === value) ? [{ value, label: "当前已绑定存储" }] : []), ...items.map(item => ({ value: item.id, label: `${item.name} · ${item.engine_type}` }))]} /><p className="mt-2 text-xs text-slate-500">创建后不可更改。</p></div></div>}
    {onOpenSettings && !editing && <button type="button" className="text-sm text-emerald-700 hover:underline" onClick={onOpenSettings}>前往向量存储设置</button>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </section>;
}

type IndexInfo = { configured: boolean; enabled: boolean; total: number; indexed: number };

function DesktopVectorSettings({ kbId, vectorEnabled, onVectorEnabled }: Props) {
  const modelPath = `${desktopKnowledgeRoot}/embedding-model`;
  const indexPath = kbId ? `${desktopLibraryPath(kbId)}/vector-index` : null;
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [saved, setSaved] = useState<ChatModel | null>(null);
  const [info, setInfo] = useState<IndexInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void desktopJson<ChatModel | null>(modelPath, { signal: controller.signal }).then(config => {
      setSaved(config); setBaseUrl(config?.base_url || ""); setModel(config?.model || "");
    }).catch(reason => {if (!controller.signal.aborted) setError(reason.message);});
    if (indexPath) void desktopJson<IndexInfo>(indexPath, { signal: controller.signal }).then(setInfo)
      .catch(reason => {if (!controller.signal.aborted) setError(reason.message);});
    return () => controller.abort();
  }, [indexPath, modelPath]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true); setMessage(""); setError("");
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  };
  const button = "rounded-lg border px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50";
  return <section className="space-y-5" data-settings-section="vector">
    <header><h3 className="text-xl font-semibold">向量存储</h3><p className="mt-2 text-sm text-slate-500">片段向量保存在本机 SQLite。构建索引和向量检索会向下方配置的 Embedding 服务发送需要编码的文本。</p></header>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={vectorEnabled} onChange={event => onVectorEnabled(event.target.checked)} />为此知识库启用向量检索</label>
    <fieldset disabled={busy} className="space-y-3 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">桌面 Embedding 模型</legend>
      <label className="block text-sm">Embedding 服务地址<input className={`${inputClass} mt-1 w-full`} placeholder="http://127.0.0.1:11434/v1" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} /></label>
      <label className="block text-sm">Embedding 模型名称<input className={`${inputClass} mt-1 w-full`} value={model} onChange={event => setModel(event.target.value)} /></label>
      <label className="block text-sm">Embedding API 密钥<input className={`${inputClass} mt-1 w-full`} type="password" autoComplete="new-password" placeholder={saved?.has_key ? "已保存密钥" : "本机服务可留空"} value={key} onChange={event => setKey(event.target.value)} /></label>
      {saved?.has_key && <label className="flex gap-2 text-sm"><input type="checkbox" checked={clearKey} onChange={event => setClearKey(event.target.checked)} />清除已保存密钥</label>}
      <div className="flex flex-wrap gap-2">
        <button className={button} type="button" disabled={!baseUrl.trim() || !model.trim()} onClick={() => void run(async () => {
          setSaved(await desktopJson<ChatModel>(modelPath, { method: "PUT", body: JSON.stringify({ base_url: baseUrl, model, api_key: key || undefined, clear_key: clearKey }) }));
          setKey(""); setClearKey(false); setMessage("Embedding 模型已保存");
          if (indexPath) setInfo(await desktopJson<IndexInfo>(indexPath));
        })}>保存 Embedding 模型</button>
        <button className={button} type="button" disabled={!saved} onClick={() => void run(async () => {
          const result = await desktopJson<{ dimension: number }>(`${modelPath}/test`, { method: "POST" });
          setMessage(`连接通过，向量维度 ${result.dimension}`);
        })}>测试连接</button>
        {indexPath && <button className={button} type="button" disabled={!saved || !info?.enabled || !vectorEnabled} onClick={() => void run(async () => {
          const status = await desktopJson<IndexInfo>(indexPath, { method: "POST" });
          setInfo(status); setMessage(`已索引 ${status.indexed} 个片段`);
        })}>构建向量索引</button>}
      </div>
    </fieldset>
    {info && <p className="text-sm text-slate-500">已索引 {info.indexed} / {info.total} 个片段。开启向量检索后，第一次检索也会建立缺失的索引。</p>}
    {message && <p role="status" className="text-sm text-emerald-700">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </section>;
}
