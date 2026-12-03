import { useCallback, useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import { formatBeijingTime } from "../../utils/date";
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";

type Activity = {id: string; knowledge_base_id: string; action: string; username: string | null; user_id: number; detail: string; created_at: string; outcome: "accepted" | "success" | "failed" | "partial" | "canceled" | "denied"; target_type: string; target_id: string | null; details: Record<string, unknown>};
const outcomes: Record<string, string> = {accepted: "已受理", success: "成功", failed: "失败", partial: "部分成功", canceled: "已取消", denied: "已拒绝"};

export default function KnowledgeActivity({kb}: {kb: KnowledgeBase}) {
  const [activity, setActivity] = useState<Activity[]>([]);
  const [actor, setActor] = useState(""), [action, setAction] = useState(""), [outcome, setOutcome] = useState(""), [detail, setDetail] = useState("");
  const [filters, setFilters] = useState({actor: "", action: "", outcome: "", detail: ""});
  const [nextCursor, setNextCursor] = useState<string | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [selected, setSelected] = useState<Activity | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const path = kbPath(kb.id);

  const load = useCallback(async (cursor: string | null = null, append = false) => {
    if (append && requestRef.current) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams({limit: "50"});
      if (cursor) params.set("cursor", cursor);
      Object.entries(filters).forEach(([key, value]) => {if (value) params.set(key, value);});
      const result = await knowledgeRequest<{activity: Activity[]; next_cursor: string | null}>(path + "/activity?" + params, "GET", undefined, {signal: controller.signal});
      if (controller.signal.aborted) return;
      setActivity(current => append ? [...current, ...result.activity] : result.activity);
      setNextCursor(result.next_cursor);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setBusy(false);
      }
    }
  }, [filters, path]);

  useEffect(() => {
    setActivity([]); setNextCursor(null); setSelected(null);
    void load();
    return () => {requestRef.current?.abort();};
  }, [load]);
  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !nextCursor || busy) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void load(nextCursor, true);
    }, {rootMargin: "240px"});
    observer.observe(target);
    return () => observer.disconnect();
  }, [busy, load, nextCursor]);

  const actionLabel = (value: string) => ({"member.removed": "成员移除", "member.role_changed": "成员角色变更", "member.space_share_changed": "空间共享变更", "member.space_share_removed": "空间共享移除", "document.chunks_deleted": "删除分块"} as Record<string, string>)[value] || value;
  return <section className="space-y-5">
    <header><h2 className="font-semibold">活动记录</h2><p className="mt-1 text-sm text-slate-500">按操作人、类型和结果筛选知识库操作。</p></header>
    <form className="flex flex-wrap gap-2" onSubmit={event => {event.preventDefault(); setFilters({actor: actor.trim(), action, outcome, detail: detail.trim()});}}>
      <input aria-label="操作人" className={inputClass + " !w-40"} placeholder="操作人用户名" value={actor} onChange={event => setActor(event.target.value)}/>
      <input aria-label="详情" className={inputClass + " !w-40"} placeholder="详情关键词" value={detail} onChange={event => setDetail(event.target.value)}/>
      <AppSelect aria-label="操作类型" className="w-48" triggerClassName="rounded-lg py-2.5 text-base" value={action} onChange={value => {setAction(value); setFilters(current => ({...current, action: value}));}} options={[{ value: "", label: "全部操作" }, { value: "knowledge_base", label: "知识库操作" }, { value: "member", label: "成员操作" }, { value: "document", label: "文档操作" }, { value: "faq", label: "FAQ操作" }, { value: "wiki", label: "Wiki操作" }, { value: "task", label: "任务操作" }]}/>
      <AppSelect aria-label="结果" className="w-32" triggerClassName="rounded-lg py-2.5 text-base" value={outcome} onChange={value => {setOutcome(value); setFilters(current => ({...current, outcome: value}));}} options={[{ value: "", label: "全部结果" }, ...Object.entries(outcomes).map(([key, label]) => ({ value: key, label }))]}/>
      <button className={buttonClass}>查询</button>
    </form>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="overflow-hidden rounded-lg border text-sm">
      <div className="hidden grid-cols-[1.2fr_1fr_1.2fr_1fr_auto] gap-3 border-b bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500 md:grid"><span>时间</span><span>操作</span><span>目标</span><span>操作者</span><span>结果</span></div>
      {activity.map(item => <button type="button" key={item.id} className="grid w-full gap-2 border-b p-3 text-left last:border-b-0 hover:bg-slate-50 md:grid-cols-[1.2fr_1fr_1.2fr_1fr_auto] md:items-center md:gap-3" onClick={() => setSelected(item)}>
        <time className="text-xs text-slate-500">{formatBeijingTime(item.created_at)}</time>
        <span className="font-medium">{actionLabel(item.action)}</span>
        <span className="truncate text-slate-600" title={`${item.target_type || "知识库对象"}${item.target_id ? ` / ${item.target_id}` : ""}`}>{item.detail || item.target_id || "知识库对象"}</span>
        <span className="text-slate-600">{item.username || ("用户 " + item.user_id)}</span>
        <span className={item.outcome === "failed" || item.outcome === "denied" ? "text-red-600" : item.outcome === "partial" || item.outcome === "canceled" ? "text-amber-600" : "text-emerald-600"}>{outcomes[item.outcome]}</span>
        <span className="text-xs text-slate-400 md:hidden">查看详情</span>
      </button>)}
      {!activity.length && !busy && <p className="p-4 text-slate-500">暂无匹配记录</p>}
      {busy && !activity.length && <p role="status" className="p-4 text-slate-500">正在加载活动记录…</p>}
    </div>
    {nextCursor && <div ref={loadMoreRef} className="py-3 text-center text-xs text-slate-500">{busy ? "正在加载…" : "向下滚动加载更多"}</div>}
    {selected && <KnowledgeDialog title={actionLabel(selected.action)} onClose={() => setSelected(null)}>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-slate-500">时间</dt><dd>{formatBeijingTime(selected.created_at)}</dd></div>
        <div><dt className="text-xs text-slate-500">操作者</dt><dd>{selected.username || ("用户 " + selected.user_id)}</dd></div>
        <div><dt className="text-xs text-slate-500">结果</dt><dd>{outcomes[selected.outcome]}</dd></div>
        <div><dt className="text-xs text-slate-500">目标</dt><dd className="break-all">{selected.target_type || "知识库对象"}{selected.target_id ? ` / ${selected.target_id}` : ""}</dd></div>
      </dl>
      <p className="mt-5 text-sm leading-6 text-slate-700">{selected.detail}</p>
      <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-3 text-xs text-slate-600">{JSON.stringify(selected.details, null, 2)}</pre>
    </KnowledgeDialog>}
  </section>;
}
