import { useState } from "react";
import { desktopJson, isSteelDesktop } from "../../desktop/api";
import { desktopKnowledgeRoot } from "../../desktop/knowledge";

export type KnowledgeGraphSettingsValue = {
  enabled: boolean; custom_instructions: string;
  entity_types: { name: string; attributes: string[] }[];
  relation_types: { name: string; source_type?: string; target_type?: string }[];
  sample_text: string; sample_entities: Record<string, unknown>[]; sample_relations: Record<string, unknown>[];
};
const empty: KnowledgeGraphSettingsValue = { enabled: false, custom_instructions: "", entity_types: [], relation_types: [], sample_text: "", sample_entities: [], sample_relations: [] };

export default function KnowledgeGraphSettings({ kbId, value, summaryModelId, summaryProvider, onChange }: { kbId: string; summaryModelId?: string | null; summaryProvider?: string | null; value?: Partial<KnowledgeGraphSettingsValue>; onChange: (value: KnowledgeGraphSettingsValue) => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ entities: Record<string, unknown>[]; relations: Record<string, unknown>[]; source_length: number } | null>(null);
  const current = { ...empty, ...value, entity_types: value?.entity_types || [], relation_types: value?.relation_types || [] };
  const update = (patch: Partial<KnowledgeGraphSettingsValue>) => onChange({ ...current, ...patch });
  const post = async <T,>(action: "sample" | "preview", data: unknown): Promise<T> => {
    const body = JSON.stringify(data);
    if (isSteelDesktop()) return desktopJson<T>(`${desktopKnowledgeRoot}/graph/${action}`, { method: "POST", body });
    const response = await fetch(`/api/knowledge-enrichment${kbId ? `/${encodeURIComponent(kbId)}` : ""}/graph/${action}`, {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body,
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || "图谱请求失败");
    return payload;
  };
  const generate = async () => { setBusy(true); setError(""); try { const payload = await post<{ text: string }>("sample", { tags: current.relation_types.map(item => item.name).filter(Boolean) }); update({ sample_text: payload.text }); } catch (e) { setError(e instanceof Error ? e.message : "样例生成失败"); } finally { setBusy(false); } };
  const runPreview = async () => { if (!current.sample_text) return; setBusy(true); setError(""); try { setPreview(await post<typeof preview>("preview", { text: current.sample_text, entity_types: current.entity_types, relation_types: current.relation_types, custom_instructions: current.custom_instructions, summary_model_id: summaryModelId ?? null, summary_provider: summaryProvider ?? null })); } catch (e) { setError(e instanceof Error ? e.message : "图谱抽取失败"); } finally { setBusy(false); } };
  const inputClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";
  const buttonClass = "rounded-md border border-slate-200 bg-white px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50";
  return <section className="space-y-4" data-settings-section="graph">
    <header><h3 className="text-xl font-semibold">知识图谱</h3><p className="mt-1 text-sm text-slate-500">配置实体、关系和抽取样例，生成结构化知识图谱。</p></header>
    <label className="flex items-start justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span><span className="block font-medium">启用实体关系提取</span><span className="mt-1 block text-xs text-slate-500">启用后才显示图谱抽取配置和样例操作。</span></span><input className="mt-1" type="checkbox" checked={current.enabled} onChange={event => update(event.target.checked ? { enabled: true } : { enabled: false, entity_types: [], relation_types: [], sample_text: "", sample_entities: [], sample_relations: [] })}/></label>
    {current.enabled && <>
      <label className="block text-sm">抽取要求<textarea className={`${inputClass} mt-2`} rows={3} maxLength={4000} value={current.custom_instructions} onChange={event => update({ custom_instructions: event.target.value })}/></label>
      <div className="space-y-2"><div className="flex items-center justify-between"><span className="text-sm font-medium">实体类型与属性</span><button type="button" className={buttonClass} onClick={() => update({ entity_types: [...current.entity_types, { name: "", attributes: [] }] })}>添加实体</button></div>{current.entity_types.map((item, index) => <div className="flex gap-2" key={index}><input className={inputClass} placeholder="实体类型" value={item.name} onChange={event => { const list = [...current.entity_types]; list[index] = { ...item, name: event.target.value }; update({ entity_types: list }); }}/><input className={inputClass} placeholder="属性，逗号分隔" value={item.attributes.join(", ")} onChange={event => { const list = [...current.entity_types]; list[index] = { ...item, attributes: event.target.value.split(",").map(item => item.trim()).filter(Boolean) }; update({ entity_types: list }); }}/><button type="button" aria-label={`移除实体类型 ${item.name || index + 1}`} className={buttonClass} onClick={() => update({ entity_types: current.entity_types.filter((_, row) => row !== index) })}>移除</button></div>)}</div>
      <div className="space-y-2"><div className="flex items-center justify-between"><span className="text-sm font-medium">关系类型</span><button type="button" className={buttonClass} onClick={() => update({ relation_types: [...current.relation_types, { name: "", source_type: "", target_type: "" }] })}>添加关系</button></div>{current.relation_types.map((item, index) => <div className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]" key={index}><input className={inputClass} placeholder="关系名称" value={item.name} onChange={event => { const list = [...current.relation_types]; list[index] = { ...item, name: event.target.value }; update({ relation_types: list }); }}/><input className={inputClass} placeholder="源类型" value={item.source_type || ""} onChange={event => { const list = [...current.relation_types]; list[index] = { ...item, source_type: event.target.value }; update({ relation_types: list }); }}/><input className={inputClass} placeholder="目标类型" value={item.target_type || ""} onChange={event => { const list = [...current.relation_types]; list[index] = { ...item, target_type: event.target.value }; update({ relation_types: list }); }}/><button type="button" aria-label={`移除关系类型 ${item.name || index + 1}`} className={buttonClass} onClick={() => update({ relation_types: current.relation_types.filter((_, row) => row !== index) })}>移除</button></div>)}</div>
      <label className="block text-sm">样本文本<textarea className={`${inputClass} mt-2`} rows={6} maxLength={12000} value={current.sample_text} onChange={event => update({ sample_text: event.target.value })}/></label>
      <div className="flex flex-wrap gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={generate}>生成样例</button><button type="button" className={buttonClass} disabled={busy || !current.sample_text} onClick={runPreview}>抽取预览</button><button type="button" className={buttonClass} disabled={busy} onClick={() => update({ sample_text: "", sample_entities: [], sample_relations: [] })}>清空样例</button></div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}{preview && <div className="rounded-lg border bg-slate-50 p-3 text-sm"><p className="font-medium">预览结果：{preview.entities.length} 个实体，{preview.relations.length} 条关系</p><pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap text-xs">{JSON.stringify(preview, null, 2)}</pre></div>}
    </>}
  </section>;
}
