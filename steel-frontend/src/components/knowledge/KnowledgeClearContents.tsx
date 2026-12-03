import { useEffect, useState } from "react";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass, inputClass } from "./KnowledgeSettingsForm";
import { pageVisible } from "../../utils/polling";

type ClearJob = {id: string; status: string; completed: number; total: number; items: {id: string; title: string; status: string; error?: string}[]};
export default function KnowledgeClearContents({kb, onUpdated}: {kb: KnowledgeBase; onUpdated: () => Promise<void>}) {
  const [open, setOpen] = useState(false), [confirmation, setConfirmation] = useState("");
  const [jobs, setJobs] = useState<ClearJob[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const result = await knowledgeRequest<{jobs: ClearJob[]}>(`${kbPath(kb.id)}/clear-contents`);
        if (!stopped) setJobs(result.jobs);
      } catch (e) {if (!stopped) setError(e instanceof Error ? e.message : String(e));}
    };
    void refresh();
    const timer = setInterval(() => { if (!stopped && pageVisible()) void refresh(); }, 2000);
    return () => {stopped = true; clearInterval(timer);};
  }, [open, kb.id]);
  if (!kb.is_mine) return null;
  const submit = async (job?: ClearJob) => {
    setBusy(true); setError("");
    try {
      const result = await knowledgeRequest<{job: ClearJob}>(`${kbPath(kb.id)}/clear-contents${job ? `/${encodeURIComponent(job.id)}/resume` : ""}`, "POST", {confirmation});
      setJobs(previous => [result.job, ...previous.filter(item => item.id !== result.job.id)]);
      setConfirmation("");
      await onUpdated();
    } catch (e) {setError(e instanceof Error ? e.message : String(e));}
    finally {setBusy(false);}
  };
  const blocked = busy || confirmation !== kb.name;
  return <>
    <button className={`${buttonClass} text-red-700`} onClick={() => {setOpen(true); setConfirmation("");}}>清空知识库内容</button>
    {open && <KnowledgeDialog title="清空知识库内容" onClose={() => {if (!busy) {setOpen(false); void onUpdated();}}}>
      <div className="space-y-4">
        <p className="rounded bg-red-50 p-3 text-sm text-red-800">此操作不可撤销。将删除文档、分块、FAQ、Wiki及历史版本、标签和目录，保留知识库配置与成员权限。清空期间暂停内容写入；旧处理和迁移任务不能恢复内容。</p>
        <label className="block text-sm">请输入知识库名称“{kb.name}”确认
          <input className={inputClass} value={confirmation} onChange={event => setConfirmation(event.target.value)} autoComplete="off" />
        </label>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <button className={`${buttonClass} bg-red-700 text-white disabled:opacity-50`} disabled={blocked || jobs.some(job => job.status === "running" || job.status === "failed")} onClick={() => void submit()}>确认永久清空</button>
        <div aria-live="polite" className="space-y-3">{jobs.map(job => <section key={job.id} className="rounded border p-3">
          <p>{job.status === "completed" ? "清空完成" : job.status === "failed" ? "清空未完成，请重试" : "后台清空中"} · {job.completed}/{job.total}</p>
          <progress className="w-full" aria-label="清空进度" value={job.completed} max={job.total || 1}/>
          {job.items.filter(item => item.error).map(item => <p key={item.id} className="text-sm text-red-700">{item.title}：{item.error}</p>)}
          {job.status !== "completed" && <button className={buttonClass} disabled={blocked} onClick={() => void submit(job)}>重新确认并继续</button>}
        </section>)}</div>
      </div>
    </KnowledgeDialog>}
  </>;
}
