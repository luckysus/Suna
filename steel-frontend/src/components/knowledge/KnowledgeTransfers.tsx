import { useCallback, useEffect, useState, type ReactNode } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";

type Transfer = {
  id: string; source_id: string; target_id: string; mode: "copy" | "move" | "faq_index" | "faq_import" | "wiki_generate" | "knowledge_compile" | "wiki_finalize";
  status: "running" | "completed" | "failed" | "cancelled";
  cancel_requested?: boolean; completed: number; total: number; created_at: string;
  items: { id: string; title: string; status: string; error?: string; stage?: string; progress_current?: number; progress_total?: number }[];
};
const stageText: Record<string, string> = {"postprocess.queued": "等待本知识库空闲批次", "postprocess.review": "审阅跨文档条目与整理目录", "postprocess.finalize": "整理链接与索引", retry_wait: "暂时失败，等待自动重试","postprocess.extract": "抽取文档知识", "postprocess.wiki": "整理Wiki页面", "postprocess.generate": "生成页面", "postprocess.publish": "保存页面", "postprocess.auto_tag": "生成标签", "postprocess.question": "生成问题"};
const statusText = { running: "执行中", completed: "已完成", failed: "部分或全部失败", cancelled: "已取消" };

export default function KnowledgeTransfers({ kb, documentIds, disabled, onUpdated, panel = false, jobsOnly = false, openOnMount = false, onClosed }: {
  kb: KnowledgeBase; documentIds?: string[]; disabled?: boolean; onUpdated: () => Promise<void>; panel?: boolean; jobsOnly?: boolean;
  openOnMount?: boolean; onClosed?: () => void;
}) {
  const [open, setOpen] = useState(openOnMount);
  const [bases, setBases] = useState<KnowledgeBase[]>([]), [jobs, setJobs] = useState<Transfer[]>([]);
  const [target, setTarget] = useState(""), [mode, setMode] = useState<"copy" | "move">("copy");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const active = panel || open;
  const load = useCallback(async () => {
    const result = await knowledgeRequest<{ jobs: Transfer[] }>(`${kbPath(kb.id)}/transfers`);
    setJobs(result.jobs);
  }, [kb.id]);
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const result = await knowledgeRequest<{ jobs: Transfer[] }>(`${kbPath(kb.id)}/transfers`);
        if (!stopped) setJobs(result.jobs);
      } catch(e) {if (!stopped) setError(e instanceof Error ? e.message : String(e));}
      finally {if (!stopped) timer = setTimeout(refresh, 3000);}
    };
    void refresh();
    void knowledgeRequest<{knowledge_bases: KnowledgeBase[]}>("").then(result => {
      if (!stopped) setBases(result.knowledge_bases.filter(base => base.id !== kb.id && base.kind === kb.kind && base.can_write));
    }).catch(e => {if (!stopped) setError(e.message);});
    return () => {stopped = true; clearTimeout(timer);};
  }, [active, kb.id, kb.kind]);
  const act = async (operation: () => Promise<unknown>) => {
    setBusy(true); setError("");
    try {await operation(); await load(); await onUpdated();}
    catch(e) {setError(e instanceof Error ? e.message : String(e));}
    finally {setBusy(false);}
  };
  const content = <div className="space-y-5">
    {kb.can_write && !jobsOnly && <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      void act(() => knowledgeRequest(`${kbPath(kb.id)}/transfers`, "POST", { mode, target_id: target || null, document_ids: documentIds || null }));
    }}>
      <p className="text-sm text-slate-600">{documentIds ? `已选择 ${documentIds.length} 项` : "操作整个知识库"}。复制到现有知识库即合并内容；已有同一文档会报告冲突，不覆盖。</p>
      <label className="block text-sm">操作
        <AppSelect className="w-full" triggerClassName={inputClass} value={mode} disabled={busy} onChange={v => setMode(v as typeof mode)} options={[{ value: "copy", label: "复制" }, { value: "move", label: "移动" }]} />
      </label>
      <label className="block text-sm">目标知识库
        <AppSelect className="w-full" triggerClassName={inputClass} value={target} disabled={busy} onChange={v => setTarget(v)} options={[{ value: "", label: mode === "copy" ? "创建副本知识库" : "请选择目标知识库" }, ...bases.map(base => ({ value: base.id, label: base.name }))]} />
      </label>
      {mode === "move" && <p className="text-sm text-amber-700">成功的项目将从当前知识库移出，失败的项目留在原处。文档权限随目标知识库继承；独立设定的权限保持不变。</p>}
      <button className={primaryClass} disabled={busy || (documentIds !== undefined && !documentIds.length) || (mode === "move" && !target)}>{busy ? "提交中…" : "确认并开始"}</button>
    </form>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="flex items-center justify-between"><h3 className="font-medium">后台任务记录</h3><button className={buttonClass} disabled={busy} onClick={() => void act(load)}>刷新</button></div>
    <p className="text-xs text-slate-500">关闭页面后任务仍可执行。Wiki任务会在服务恢复后自动继续；其他任务可点击继续恢复。已完成项不会重复执行。</p>
    {!jobs.length && <p className="py-6 text-sm text-slate-500">暂无后台任务</p>}
    {jobs.map(job => <article key={job.id} className="space-y-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{{copy: "复制", move: "移动", faq_import: "问答导入", faq_index: "问答入库", wiki_generate: "Wiki生成", knowledge_compile: "知识编译", wiki_finalize: "Wiki整理"}[job.mode]} · {job.cancel_requested && job.status === "running" ? "正在取消，当前模型调用结束后停止" : statusText[job.status]}</span><span>{job.completed} / {job.total}</span></div>
      <progress aria-label="迁移进度" className="w-full accent-emerald-600" max={Math.max(job.total, 1)} value={job.completed}/>
      <p className="text-xs text-slate-500">{new Date(job.created_at).toLocaleString()}</p>
      <details className="text-sm"><summary className="cursor-pointer">查看各项结果</summary><ul className="mt-2 space-y-1">{job.items.map(item => <li key={item.id} className={item.status === "failed" ? "text-red-600" : "text-slate-600"}>{item.title}：{item.status === "completed" ? "完成" : item.status === "failed" ? item.error : item.stage ? `${stageText[item.stage] || "处理中"}${item.progress_total ? `（${item.progress_current || 0}/${item.progress_total}）` : ""}` : "待执行"}</li>)}</ul></details>
      {job.status !== "completed" && <div className="flex gap-2">
        <button disabled={busy} className={buttonClass} onClick={() => void act(() => knowledgeRequest(`/transfers/${encodeURIComponent(job.id)}/resume`, "POST"))}>{job.status === "failed" ? "重试失败项" : "继续任务"}</button>
        {job.status === "running" && <button disabled={busy} className={buttonClass} onClick={() => void act(() => knowledgeRequest(`/transfers/${encodeURIComponent(job.id)}/cancel`, "POST"))}>取消未完成项</button>}
      </div>}
    </article>)}
  </div>;
  if (panel) return content;
  return <><button className={buttonClass} disabled={disabled || !kb.can_write} onClick={() => setOpen(true)}>复制 / 移动</button>
    {open && <KnowledgeDialog title="跨知识库复制与移动" onClose={() => {
      if (busy) return;
      setOpen(false); onClosed?.(); void onUpdated().catch(e => setError(e.message));
    }}>{content}</KnowledgeDialog>}
  </>;
}
