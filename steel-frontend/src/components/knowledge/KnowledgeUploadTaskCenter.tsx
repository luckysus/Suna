import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, Upload, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { cancelUploadTask, clearFinishedUploads, getUploadTasks, isUploadActive, retryUploadTask, setUploadScope, subscribeUploadTasks } from "../../services/literatureUploadTasks";
import { readKnowledgeLocation, writeKnowledgeLocation } from "./useKnowledgeLocation";

const labels = {queued: "排队中", hashing: "校验文件", uploading: "上传中", saving: "保存文件", finalizing: "提交处理", processing: "解析中", completed: "处理完成", failed: "失败", cancelled: "已取消"};
const bytes = (size: number) => size >= 1024 ** 2 ? `${(size / 1024 ** 2).toFixed(1)} MiB` : `${(size / 1024).toFixed(1)} KiB`;
export default function KnowledgeUploadTaskCenter() {
  const {isAuthenticated, authUser} = useAuth();
  const scope = isAuthenticated ? authUser?.username || "" : "";
  useLayoutEffect(() => {setUploadScope(scope);return () => setUploadScope("");}, [scope]);
  const tasks = useSyncExternalStore(subscribeUploadTasks, getUploadTasks);
  const [expanded, setExpanded] = useState(true);
  if (!scope || !tasks.length) return null;
  const active = tasks.filter(isUploadActive).length;
  return <aside aria-label="全局上传任务中心" className="fixed bottom-4 right-4 z-[60] w-[min(420px,calc(100vw-2rem))] rounded-xl border bg-white text-slate-800 shadow-xl">
    <header className="flex items-center gap-2 border-b px-4 py-3"><Upload size={16}/><button className="flex-1 text-left text-sm font-medium" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>上传任务 · {active ? `${active} 个进行中` : `${tasks.length} 个任务`}</button><button className="rounded p-1 text-xs hover:bg-slate-100" onClick={clearFinishedUploads}>清除已结束</button><button aria-label={expanded ? "收起上传任务" : "展开上传任务"} className="rounded p-1" onClick={() => setExpanded(value => !value)}><ChevronDown size={16} className={expanded ? "" : "rotate-180"}/></button></header>
    {expanded && <ul className="max-h-[min(60vh,480px)] divide-y overflow-auto">{tasks.map(task => <li key={task.id} className="space-y-2 p-4">
      <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><p className="truncate text-sm" title={task.name}>{task.name}</p><p className="truncate text-xs text-slate-400">{task.kbName} · {bytes(task.size)}</p></div>{isUploadActive(task) && task.status !== "finalizing" && (task.status !== "processing" || task.processingJobId) ? <button aria-label={`${task.status === "processing" ? "停止解析" : "取消上传"} ${task.name}`} title={task.status === "processing" ? "停止解析" : "取消上传"} className="rounded p-1 hover:bg-slate-100" onClick={() => cancelUploadTask(task.id)}><X size={15}/></button> : ["failed", "cancelled"].includes(task.status) ? <button aria-label={`重试上传 ${task.name}`} className="text-xs text-emerald-700" onClick={() => retryUploadTask(task.id)}>重试</button> : null}</div>
      <div className="h-1.5 overflow-hidden rounded bg-slate-100" role="progressbar" aria-label={`${task.name} 上传进度`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={task.size ? Math.round(task.loaded / task.size * 100) : 0}><div className={`h-full transition-[width] ${task.status === "failed" ? "bg-red-500" : "bg-emerald-500"}`} style={{width: `${task.size ? task.loaded / task.size * 100 : 0}%`}}/></div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500"><span>{task.status === "completed" && !task.processingLabel ? "上传完成" : labels[task.status]}{task.status === "uploading" ? ` · ${Math.round(task.loaded / Math.max(1, task.size) * 100)}% · ${bytes(task.speed)}/s${task.eta !== null ? ` · 剩余 ${Math.ceil(task.eta)} 秒` : ""}` : ""}</span>{task.documentId && <button className="text-emerald-700" onClick={() => writeKnowledgeLocation({...readKnowledgeLocation(), open: true, kbId: task.kbId, tab: "content", documentId: task.documentId, pageId: null, graph: null})}>查看文档</button>}</div>
      {task.processingLabel && <div className="space-y-1 text-xs text-slate-500"><span>{task.processingLabel}</span><progress aria-label={`${task.name} 解析进度`} className="h-1.5 w-full accent-emerald-600" max={100} value={task.processingProgress}/></div>}
      {task.error && <p role="alert" className="break-words text-xs text-red-600">{task.error}</p>}
    </li>)}</ul>}
  </aside>;
}
