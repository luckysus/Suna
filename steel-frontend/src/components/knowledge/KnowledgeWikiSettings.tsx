import { defaultEnrichment, type KnowledgeEnrichment } from "../../services/knowledgeWorkspace";
import { inputClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";

export default function KnowledgeWikiSettings({value, onChange}: {value?: KnowledgeEnrichment["wiki"]; onChange: (value: KnowledgeEnrichment["wiki"]) => void}) {
  const options = {...defaultEnrichment().wiki, ...value};
  return <section className="space-y-5" data-settings-section="wiki">
    <header><h3 className="text-xl font-semibold">自动处理</h3><p className="mt-2 text-sm text-slate-500">文档入库后使用知识库生成模型编译知识。已有文档可在 Wiki 页面发起增量编译，任务进度和失败原因保留在生成任务中。</p></header>
    <label className="flex items-start gap-3 rounded-lg border p-3 text-sm"><input type="checkbox" className="mt-1" checked={options.enabled} onChange={e => onChange({...options, enabled: e.target.checked})}/><span>自动编译 Wiki<span className="mt-1 block text-xs text-slate-500">生成摘要、实体、概念和综合页，保留来源与版本。</span></span></label>
    <p className="text-sm text-slate-500">实体关系提取请在图谱设置中配置；自动标签和问题生成请在高级设置中配置。</p>
    {options.enabled && <div className="space-y-3">
      <label className="block text-sm">Wiki 抽取粒度<AppSelect className="w-full" value={options.extraction_granularity} onChange={v => onChange({...options, extraction_granularity: v as KnowledgeEnrichment["wiki"]["extraction_granularity"]})} options={[{ value: "focused", label: "聚焦：核心实体与概念" }, { value: "standard", label: "标准：主要知识与关系" }, { value: "exhaustive", label: "详尽：尽可能完整提取" }]} triggerClassName={inputClass} /></label>
      <label className="block text-sm">单次编译最大 Wiki 页面数<input className={inputClass} type="number" min={0} max={1000} step={1} value={options.max_pages_per_ingest} onChange={event => onChange({...options, max_pages_per_ingest: Math.min(1000, Math.max(0, Number(event.target.value) || 0))})}/><span className="mt-1 block text-xs text-slate-500">限制一次文档编译创建或更新的页面数量；填写 0 表示不限制。</span></label>
      <fieldset className="grid gap-3 sm:grid-cols-2"><legend className="mb-2 text-sm font-medium">批量吞吐控制</legend>
        {([["batch_size", "每批文档数", 50], ["extraction_concurrency", "每批抽取并发", 32], ["merge_concurrency", "每批合并并发", 32], ["max_concurrent_batches", "本库同时运行批次", 16]] as const).map(([key, label, max]) => <label key={key} className="text-sm">{label}<input className={inputClass} type="number" min={1} max={max} step={1} value={options[key]} onChange={event => onChange({...options, [key]: Math.min(max, Math.max(1, Math.trunc(Number(event.target.value) || 1)))})}/></label>)}
      </fieldset>
      <p className="text-xs text-slate-500">超过批次数的任务会排队，服务重启后继续执行。并发按每批计算，提高参数会增加模型请求量。</p>
      <label className="block text-sm">Wiki 内容要求<textarea className={inputClass} rows={3} maxLength={4000} value={options.content_instructions} onChange={event => onChange({...options, content_instructions: event.target.value})} placeholder="指定页面语言、结构与表达风格"/></label>
      <label className="block text-sm">Wiki 抽取要求<textarea className={inputClass} rows={3} maxLength={4000} value={options.extraction_instructions} onChange={event => onChange({...options, extraction_instructions: event.target.value})} placeholder="指定需要关注或排除的实体、概念和关系"/></label>
    </div>}
    <label className="block text-sm">生成要求<textarea rows={3} maxLength={4000} className={inputClass} value={options.instructions} placeholder="例如：重点提取材料成分、热处理条件和性能数据" onChange={e => onChange({...options, instructions: e.target.value})}/></label>
  </section>;
}
