import { useEffect, useState } from "react";
import { ArrowDownUp, Filter, LayoutGrid, List, RotateCcw } from "lucide-react";
import type useKnowledgeDocuments from "./useKnowledgeDocuments";
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";
import KnowledgePopover from "./KnowledgePopover";
import { listKnowledgeTags, type KnowledgeTag } from "../../services/knowledgeWorkspace";

export default function KnowledgeDocumentFilters({ state, kbId }: { state: ReturnType<typeof useKnowledgeDocuments>; kbId: string }) {
  const [tagQuery, setTagQuery] = useState("");
  const [tags, setTags] = useState<KnowledgeTag[]>([]), [tagError, setTagError] = useState("");
  const [tagRevision, setTagRevision] = useState(0);
  const tagScope = state.allTags.join("\u0000");
  useEffect(() => {
    let active = true;
    setTags([]); setTagError("");
    if (tagScope) void (async () => {
      const pending = new Set(tagScope.split("\u0000")), found: KnowledgeTag[] = [];
      for (let page = 1; active && pending.size; page++) {
        const {data} = await listKnowledgeTags(kbId, {page, page_size: 1000});
        if (!active) return;
        for (const tag of data.data) if (pending.delete(tag.id)) found.push(tag);
        setTags([...found]);
        if (!data.data.length || page * data.page_size >= data.total) break;
      }
    })().catch(error => {if (active) setTagError(error instanceof Error ? error.message : String(error));});
    return () => {active = false;};
  }, [kbId, tagScope, tagRevision]);
  const activeCount = [state.fileType, state.status, state.source, state.dateFrom, state.dateTo, state.tag.length ? "tag" : ""].filter(Boolean).length;
  const matchingTags = tags.filter(tag => state.allTags.includes(tag.id) && tag.name.toLowerCase().includes(tagQuery.toLowerCase()));
  return <>
    <KnowledgePopover onOpenChange={open => {if (open) setTagRevision(value => value + 1);}}>
      <summary className={`${buttonClass} cursor-pointer list-none px-3 py-2 ${activeCount ? "border-emerald-300 bg-emerald-50 text-emerald-800" : ""}`} aria-label="打开文档筛选" title="筛选文档">
        <Filter size={16} />筛选{activeCount ? <span className="rounded-full bg-emerald-600 px-1.5 text-xs font-semibold text-white">{activeCount}</span> : null}
      </summary>
      <section className="absolute right-0 z-30 mt-2 w-[min(24rem,calc(100vw-3rem))] rounded-lg border border-slate-200 bg-white p-4 shadow-xl" aria-label="文档筛选条件">
        <header className="mb-3 flex items-center justify-between"><strong className="text-base">筛选文档</strong><button type="button" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-emerald-700" onClick={state.resetFilters}><RotateCcw size={14} />清除</button></header>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-slate-500">解析状态<AppSelect aria-label="筛选解析状态" className="mt-1 w-full" triggerClassName="rounded-lg py-2.5 text-base" value={state.status} onChange={value => state.setStatus(value)} options={[{ value: "", label: "全部状态" }, { value: "uploaded", label: "待解析" }, { value: "parsing", label: "解析中" }, { value: "parsed", label: "待入库" }, { value: "indexing", label: "入库中" }, { value: "completed", label: "已完成" }, { value: "failed", label: "失败" }, { value: "cancelled", label: "已取消" }]}/></label>
          <label className="text-sm text-slate-500">文件类型<AppSelect aria-label="筛选文件类型" className="mt-1 w-full" triggerClassName="rounded-lg py-2.5 text-base" value={state.fileType} onChange={value => state.setFileType(value)} options={[{ value: "", label: "全部类型" }, ...state.fileTypes.map(type => ({ value: type, label: type === "unknown" ? "其他" : type.toUpperCase() }))]}/></label>
          <label className="text-sm text-slate-500">文档来源<AppSelect aria-label="筛选文档来源" className="mt-1 w-full" triggerClassName="rounded-lg py-2.5 text-base" value={state.source} onChange={value => state.setSource(value)} options={[{ value: "", label: "全部来源" }, { value: "file", label: "文件上传" }, { value: "manual", label: "手动文档" }, { value: "url", label: "网页导入" }]}/></label>
          <label className="text-sm text-slate-500">更新日期从<input type="date" aria-label="更新开始日期" className={`${inputClass} mt-1`} max={state.dateTo || undefined} value={state.dateFrom} onChange={event => state.setDateFrom(event.target.value)} /></label>
          <label className="text-sm text-slate-500">更新日期至<input type="date" aria-label="更新结束日期" className={`${inputClass} mt-1`} min={state.dateFrom || undefined} value={state.dateTo} onChange={event => state.setDateTo(event.target.value)} /></label>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-3">
          <label className="text-sm text-slate-500">标签</label>
          <input aria-label="搜索筛选标签" className={`${inputClass} mt-1`} value={tagQuery} onChange={event => setTagQuery(event.target.value)} placeholder="搜索标签" />
          <div className="mt-2 max-h-28 space-y-1 overflow-auto">{matchingTags.map(tag => <label key={tag.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50"><input type="checkbox" checked={state.tag.includes(tag.id)} onChange={event => state.setTag(event.target.checked ? [...state.tag, tag.id] : state.tag.filter(item => item !== tag.id))} />{tag.name}</label>)}{!matchingTags.length && !tagError && <p className="px-2 py-1 text-xs text-slate-400">暂无标签</p>}</div>
          {tagError && <p role="alert" className="mt-2 text-xs text-red-600">标签加载失败：{tagError}<button type="button" className="ml-2 underline" onClick={() => setTagRevision(value => value + 1)}>重试</button></p>}
        </div>
      </section>
    </KnowledgePopover>
    <span className="relative inline-flex items-center"><ArrowDownUp size={14} className="pointer-events-none absolute left-2 z-10 text-slate-400" /><AppSelect aria-label="文档排序" triggerClassName="h-10 rounded-lg pl-7 pr-2 text-base font-medium" value={state.sort} onChange={value => state.setSort(value)} options={[{ value: "created-desc", label: "最新创建" }, { value: "created-asc", label: "最早创建" }, { value: "updated-desc", label: "最近更新" }, { value: "updated-asc", label: "最早更新" }, { value: "name-asc", label: "名称升序" }, { value: "name-desc", label: "名称降序" }, { value: "size-desc", label: "文件大小" }]}/></span>
    <div role="group" aria-label="文档展示方式" className="inline-flex gap-0.5 rounded-lg border border-slate-200 bg-slate-50 p-0.5">
      <button type="button" className={`rounded-md p-2 ${state.view === "list" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-400 hover:text-slate-700"}`} aria-label="列表视图" aria-pressed={state.view === "list"} title="列表视图" onClick={() => state.setView("list")}><List size={16} /></button>
      <button type="button" className={`rounded-md p-2 ${state.view === "grid" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-400 hover:text-slate-700"}`} aria-label="卡片视图" aria-pressed={state.view === "grid"} title="卡片视图" onClick={() => state.setView("grid")}><LayoutGrid size={16} /></button>
    </div>
  </>;
}
