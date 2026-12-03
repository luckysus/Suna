import { useEffect, useState } from "react";
import type { KnowledgeRetrievalSettings as RetrievalSettings } from "../../services/knowledgeWorkspace";
import { inputClass } from "./KnowledgeSettingsForm";

type NumericSetting = Exclude<keyof RetrievalSettings, "query_expansion_enabled">;
type NumberRow = { field: NumericSetting; label: string; description: string; min: number; max?: number; step: number };
const groups: { title: string; rows: NumberRow[] }[] = [
  { title: "召回", rows: [
    { field: "embedding_top_k", label: "向量候选数", description: "每路召回后参与筛选的候选数，范围 1–200。", min: 1, max: 200, step: 1 },
    { field: "graph_top_k", label: "图谱候选数", description: "实体图召回的候选上限，范围 1–100。没有实体证据时自动跳过。", min: 1, max: 100, step: 1 },
    { field: "embedding_score_threshold", label: "向量最低得分", description: "范围 0–1。未达标的向量不参与融合，仍可由关键词命中。", min: 0, max: 1, step: 0.01 },
    { field: "keyword_score_threshold", label: "关键词最低得分", description: "范围 0–1。按关键词匹配得分筛选，完整问题的精确匹配也计入得分。", min: 0, max: 1, step: 0.01 },
    { field: "graph_score_threshold", label: "图谱最低得分", description: "范围 0–1。低于该值的实体图证据不参与融合。", min: 0, max: 1, step: 0.01 },
  ] },
  { title: "RRF 混合融合", rows: [
    { field: "rrf_k", label: "RRF 平滑参数", description: "默认 60；数值越大，各路前后名次的分数差距越小。0 表示不平滑。", min: 0, max: Number.MAX_SAFE_INTEGER, step: 1 },
    { field: "rrf_vector_weight", label: "RRF 向量权重", description: "默认 0.7。混合检索中设为 0 时，向量路不参与融合。", min: 0, step: 0.1 },
    { field: "rrf_keyword_weight", label: "RRF 关键词权重", description: "默认 0.3。混合检索中设为 0 时，关键词路不参与融合。两路权重不能同时为 0。", min: 0, step: 0.1 },
    { field: "rrf_graph_weight", label: "RRF 图谱权重", description: "默认 0.2。设为 0 时关闭实体图召回；没有图数据时自动跳过。", min: 0, step: 0.1 },
  ] },
  { title: "重排", rows: [
    { field: "rerank_top_k", label: "重排结果上限", description: "重排后最多返回的候选数，范围 1–50。", min: 1, max: 50, step: 1 },
    { field: "rerank_score_threshold", label: "重排最低得分", description: "范围 −10～10，按模型返回的原始分数筛选；实体字面命中仍保留。", min: -10, max: 10, step: 0.01 },
  ] },
];

function NumberSetting({ row, value, onChange, invalidWeights }: {
  row: NumberRow; value: number; onChange: (value: number) => void; invalidWeights: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => {
    setDraft(current => Number(current) === value ? current : String(value));
  }, [value]);
  return <label className="flex items-center justify-between gap-8 border-b border-slate-200 py-4 text-sm">
    <span className="min-w-0 flex-1"><span className="block">{row.label}</span><span className="mt-1 block text-xs text-slate-500">{row.description}</span></span>
    <input aria-label={row.label} className={`${inputClass} w-[55%] max-w-[400px] shrink-0`} type="number" required min={row.min} max={row.max} step={row.step} value={draft}
      ref={node => node?.setCustomValidity(invalidWeights && row.field === "rrf_keyword_weight" ? "两路 RRF 权重不能同时为 0" : "")}
      onChange={event => {
        setDraft(event.target.value);
        const next = event.target.valueAsNumber;
        if (Number.isFinite(next)) onChange(next);
      }}/>
  </label>;
}

export default function KnowledgeRetrievalSettings({ value, onChange }: { value: RetrievalSettings; onChange: (value: RetrievalSettings) => void }) {
  const invalidWeights = value.rrf_vector_weight === 0 && value.rrf_keyword_weight === 0;
  return <>
    <header><h3 className="text-xl font-semibold">检索设置</h3><p className="mt-2 text-sm text-slate-500">应用于该知识库的问答检索和检索测试。各路先按阈值筛选，再融合、重排。</p></header>
    {groups.map(group => <fieldset key={group.title} className="min-w-0">
      <legend className="pt-4 text-sm font-semibold">{group.title}</legend>
      {group.rows.map(row => <NumberSetting key={row.field} row={row} value={value[row.field]} invalidWeights={invalidWeights} onChange={next => onChange({ ...value, [row.field]: next })}/>)}
    </fieldset>)}
    {invalidWeights && <p role="alert" className="text-sm text-red-600">两路 RRF 权重不能同时为 0。</p>}
    <label className="flex items-start gap-3 py-3 text-sm"><input aria-label="查询扩展" className="mt-0.5" type="checkbox" checked={value.query_expansion_enabled} onChange={event => onChange({ ...value, query_expansion_enabled: event.target.checked })}/><span><span className="block font-medium">使用查询扩展</span><span className="mt-1 block text-xs text-slate-500">关闭后仅用当前问题检索，不使用同义查询和假设文档。</span></span></label>
  </>;
}
