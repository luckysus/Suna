import type { LiteratureProcessingOptions } from "../../services/literatureTypes";
import AppSelect from "../ui/AppSelect";

const inputClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";

type Props = {
  value: LiteratureProcessingOptions;
  onChange: (value: LiteratureProcessingOptions) => void;
};

export default function KnowledgeParseOptions({ value, onChange }: Props) {
  const set = <K extends keyof LiteratureProcessingOptions>(key: K, next: LiteratureProcessingOptions[K]) => onChange({ ...value, [key]: next });
  return <section className="space-y-4 border-t border-slate-200 pt-5" aria-label="解析选项">
    <header>
      <h3 className="text-sm font-medium text-slate-800">解析选项</h3>
      <p className="mt-1 text-xs leading-5 text-slate-500">这些选项会作为知识库默认配置，上传时也可以针对单次任务调整。</p>
    </header>
    <label className="block text-sm">解析模式
      <AppSelect aria-label="默认解析模式" className="mt-2 w-full" triggerClassName={`${inputClass} py-2`} value={value.parse_mode || "precise"} onChange={v => set("parse_mode", v)} options={[{ value: "precise", label: "精确解析" }, { value: "fast", label: "快速解析" }]} />
    </label>
    <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm">
      {([['extract_ocr', '图片文字识别'], ['extract_tables', '提取表格'], ['enable_formula', '识别公式']] as const).map(([field, label]) =>
        <label key={field} className="flex items-center gap-2"><input type="checkbox" checked={!!value[field]} onChange={event => set(field, event.target.checked)} />{label}</label>
      )}
    </div>
    <label className="block text-sm">页码范围
      <input aria-label="默认页码范围" className={`${inputClass} mt-2`} value={value.page_ranges || ""} maxLength={256} placeholder="例如 1-5,8，留空表示全部页面" onChange={event => set("page_ranges", event.target.value)} />
    </label>
    <label className="block text-sm">过滤词
      <input aria-label="默认过滤词" className={`${inputClass} mt-2`} value={value.filter_text || ""} maxLength={4000} placeholder="多个词用逗号、分号或换行分隔" onChange={event => set("filter_text", event.target.value)} />
      <span className="mt-1 block text-xs text-slate-500">匹配到的整行文本不会进入索引。</span>
    </label>
  </section>;
}
