import AppSelect from "../ui/AppSelect";

export type KnowledgeAdvancedSettingsValue = {
  question_generation: { enabled: boolean; question_count: number; instructions: string };
  auto_tag: { enabled: boolean; model_id?: string | null; max_tags: number; skip_if_tagged: boolean };
  table_metadata_instructions: string;
};

const empty: KnowledgeAdvancedSettingsValue = {
  question_generation: { enabled: false, question_count: 3, instructions: "" },
  auto_tag: { enabled: false, model_id: null, max_tags: 3, skip_if_tagged: true },
  table_metadata_instructions: "",
};

export default function KnowledgeAdvancedSettings({ value, onChange, models = [], ragEnabled = true }: {
  value?: Partial<KnowledgeAdvancedSettingsValue>;
  onChange: (value: KnowledgeAdvancedSettingsValue) => void;
  models?: { id: string; name: string; model_name?: string }[];
  ragEnabled?: boolean;
}) {
  const current = {
    ...empty,
    ...value,
    question_generation: { ...empty.question_generation, ...value?.question_generation },
    auto_tag: { ...empty.auto_tag, ...value?.auto_tag },
  };
  const update = (patch: Partial<KnowledgeAdvancedSettingsValue>) => onChange({ ...current, ...patch });
  return <section className="space-y-4" data-settings-section="advanced">
    <header><h3 className="text-xl font-semibold">高级设置</h3><p className="mt-1 text-sm text-slate-500">配置问题生成、标签和表格元数据指令。</p></header>
    {ragEnabled && <>
      <label className="flex items-start justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span className="min-w-0 flex-1"><span className="block">AI 问题生成</span><span className="mt-1 block text-xs leading-5 text-slate-500">解析文档时调用大模型为每个分块生成相关问题，提高检索召回率。</span></span><input className="mt-1" type="checkbox" checked={current.question_generation.enabled} onChange={e => update({ question_generation: { ...current.question_generation, enabled: e.target.checked } })} /></label>
      {current.question_generation.enabled && <div className="space-y-4 rounded-md bg-slate-50 p-4"><label className="block space-y-2 text-sm"><span>生成问题数量</span><span className="block text-xs text-slate-500">每个文档分块生成的问题数量（1-10）。</span><input type="number" min={1} max={10} className="w-32 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" value={current.question_generation.question_count} onChange={e => update({ question_generation: { ...current.question_generation, question_count: Number(e.target.value) } })} /></label><label className="block space-y-2 text-sm"><span>问题生成要求</span><textarea className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" rows={3} maxLength={4000} placeholder="例如：生成客服用户常问的自然语言问题，避免考试题式表达…" value={current.question_generation.instructions} onChange={e => update({ question_generation: { ...current.question_generation, instructions: e.target.value } })} /></label></div>}
    </>}
    <label className="flex items-start justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span className="min-w-0 flex-1"><span className="block">自动关联标签</span><span className="mt-1 block text-xs leading-5 text-slate-500">文档解析完成后，从当前知识库已有标签中选择合适标签自动关联。</span></span><input className="mt-1" type="checkbox" checked={current.auto_tag.enabled} onChange={e => update({ auto_tag: { ...current.auto_tag, enabled: e.target.checked } })} /></label>
    {current.auto_tag.enabled && <div className="space-y-4 rounded-md bg-slate-50 p-4"><label className="block space-y-2 text-sm"><span>分类模型</span><AppSelect className="w-full" triggerClassName="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" value={current.auto_tag.model_id || ""} onChange={v => update({ auto_tag: { ...current.auto_tag, model_id: v || null } })} options={[{ value: "", label: "跟随知识库生成模型" }, ...models.map(model => ({ value: model.id, label: `${model.name} · ${model.model_name || model.id}` }))]} /></label><label className="block space-y-2 text-sm"><span>单篇文档最多标签数</span><input type="number" min={1} max={10} className="w-32 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" value={current.auto_tag.max_tags} onChange={e => update({ auto_tag: { ...current.auto_tag, max_tags: Number(e.target.value) } })} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={current.auto_tag.skip_if_tagged} onChange={e => update({ auto_tag: { ...current.auto_tag, skip_if_tagged: e.target.checked } })} />跳过已有标签的文档</label></div>}
    <label className="block space-y-2 border-t border-slate-200 pt-4 text-sm"><span>表格元数据生成要求</span><span className="block text-xs text-slate-500">为 CSV/Excel 摘要补充业务背景和字段语义，帮助后续检索理解表格内容。</span><textarea className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" rows={3} maxLength={4000} value={current.table_metadata_instructions} placeholder="例如：这是销售订单表，金额单位为元，status 字段使用公司内部状态码…" onChange={e => update({ table_metadata_instructions: e.target.value })} /></label>
  </section>;
}
