import { SlidersHorizontal } from "lucide-react";
import KnowledgePopover from "./KnowledgePopover";
import { buttonClass } from "./KnowledgeSettingsForm";
import type { GalleryConfig, GalleryFacet, GalleryRules } from "./useKnowledgeGallery";

type Props = {
  config: GalleryConfig; facets: GalleryFacet[]; rules: GalleryRules;
  selections: Record<string, string[]>; saving: boolean;
  onRules: (rules: GalleryRules) => void;
  onSelections: (selections: Record<string, string[]>) => void;
  onSearchIn: (fields: string[] | null) => Promise<boolean>;
};

const verdicts = [{value: "default", label: "默认"}, {value: "off", label: "隐藏"}, {value: "on", label: "强制显示"}] as const;

export default function KnowledgeGalleryFilters({config, facets, rules, selections, saving, onRules, onSelections, onSearchIn}: Props) {
  const searchAttributes = config.attributes.filter(item => item.usage.in_searchfield);
  const searchIds = config.search_in ?? searchAttributes.map(item => item.id);
  const filterAttributes = config.attributes.filter(item => item.usage.in_filter);
  const count = Object.values(rules).reduce((total, values) => total + Object.keys(values).length, 0)
    + Object.values(selections).reduce((sum, values) => sum + values.length, 0) + (config.search_in === null ? 0 : 1);
  const toggleSearch = (id: string, checked: boolean) => {
    const selected = searchAttributes.map(item => item.id).filter(field => field === id ? checked : searchIds.includes(field));
    if (selected.length) void onSearchIn(selected.length === searchAttributes.length ? null : selected);
  };
  const setVerdict = (id: string, value: string, verdict: "default" | "off" | "on") => {
    const next = {...rules}, values = {...next[id]};
    if (verdict === "default") delete values[value];
    else values[value] = verdict;
    if (Object.keys(values).length) next[id] = values;
    else delete next[id];
    onRules(next);
  };
  const clear = () => {
    onRules({}); onSelections({});
    if (config.search_in !== null) void onSearchIn(null);
  };

  return <KnowledgePopover>
    <summary className={`${buttonClass} cursor-pointer list-none`} aria-label="图库高级筛选"><SlidersHorizontal size={14}/>筛选{count ? `（${count}）` : ""}</summary>
    <div className="absolute right-0 top-full z-20 mt-2 max-h-[min(75vh,42rem)] w-[min(27rem,calc(100vw-2rem))] space-y-4 overflow-y-auto rounded-lg border border-slate-200 bg-white p-4 text-sm shadow-lg" aria-label="图库筛选面板">
      <header className="flex items-center justify-between"><strong>筛选</strong><button type="button" className="text-emerald-700 disabled:text-slate-400" disabled={!count || saving} onClick={clear}>清空筛选</button></header>
      <fieldset><legend className="font-medium text-slate-800">搜索字段</legend>
        <p className="mt-1 text-xs text-slate-500">关键词在所选字段中搜索，至少保留一项。</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">{searchAttributes.map(item => <label key={item.id} className="flex items-center gap-2 text-slate-600" title={item.description}>
          <input type="checkbox" className="accent-emerald-600" checked={searchIds.includes(item.id)} disabled={saving || searchIds.length === 1 && searchIds[0] === item.id} onChange={event => toggleSearch(item.id, event.target.checked)}/>{item.label}
        </label>)}</div>
        {saving && <p role="status" className="mt-2 text-xs text-slate-500">正在保存搜索范围…</p>}
      </fieldset>
      <div className="border-t border-slate-100 pt-3"><h3 className="font-medium text-slate-800">图片属性</h3><p className="mt-1 text-xs leading-5 text-slate-500">默认保留原状态；同时命中隐藏和强制显示时，强制显示优先。规则仅作用于当前搜索、来源及属性选择范围。</p></div>
      {filterAttributes.map(item => {
        const values = [...new Set([...(item.values || []).map(value => value.value), ...(facets.find(facet => facet.id === item.id)?.values || []), ...Object.keys(rules[item.id] || {}), ...(selections[item.id] || [])])];
        return <fieldset key={item.id} className="space-y-2 border-t border-slate-100 pt-3"><legend className="px-1 font-medium text-slate-700" title={item.description}>{item.label}</legend>
          <p className="text-xs text-slate-500">可多选；同一属性满足任一选中值，不同属性同时满足。</p>
          {values.map(value => {
            const option = item.values?.find(entry => entry.value === value);
            return <div key={value} className="flex items-center justify-between gap-2"><label className="flex min-w-0 items-center gap-2 break-words text-slate-600" title={option?.description}><input type="checkbox" aria-label={`筛选${item.label}：${option?.label || value}`} checked={selections[item.id]?.includes(value) || false} onChange={event => onSelections({...selections, [item.id]: event.target.checked ? [...(selections[item.id] || []), value] : (selections[item.id] || []).filter(entry => entry !== value)})}/>{option?.label || value}</label>
              <div role="radiogroup" aria-label={`${item.label}：${option?.label || value}`} className="flex shrink-0 overflow-hidden rounded-md border border-slate-200">
                {verdicts.map(verdict => {
                  const active = (rules[item.id]?.[value] || "default") === verdict.value;
                  return <label key={verdict.value} className="relative cursor-pointer">
                    <input type="radio" className="peer sr-only" name={`gallery-rule:${item.id}:${value}`} value={verdict.value} checked={active} onChange={() => setVerdict(item.id, value, verdict.value)}/>
                    <span className={`block px-2 py-1 text-xs peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-emerald-600 ${active ? verdict.value === "off" ? "bg-red-50 text-red-700" : verdict.value === "on" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-800" : "text-slate-500 hover:bg-slate-50"}`}>{verdict.label}</span>
                  </label>;
                })}
              </div>
            </div>;
          })}
          {!values.length && <p className="text-xs text-slate-400">当前范围暂无属性值</p>}
        </fieldset>;
      })}
    </div>
  </KnowledgePopover>;
}
