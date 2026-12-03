import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import { ArrowLeft, GitBranch, RefreshCw } from "lucide-react";
import type { CanvasStore } from "./store";
import type { CanvasVideoExportStore } from "./videoExportStore";
import CanvasGraph from "./CanvasGraph";
import CanvasVideoButton from "./CanvasVideoButton";
import TaskDetail from "./TaskDetail";
import { resumeCanvasRun } from "./transport";
import { useCanvasReplay } from "./useCanvasReplay";
import { CONTINUE_WORKER_EVENT } from "../../../services/agentTeam";

export default function CanvasWorkspace({ store, videoExport, onClose, onSession }: {
  store: CanvasStore;
  videoExport: CanvasVideoExportStore;
  onClose: () => void;
  onSession: (id: string) => void;
}) {
  const doc = useStore(store, state => state.document), selected = useStore(store, state => state.selectedId);
  const { error, setError, loaded, execution, reconnect } = useCanvasReplay(store, true, onSession);
  const [resuming, setResuming] = useState(false);
  const root = useRef<HTMLDivElement>(null), back = useRef<HTMLButtonElement>(null);
  useEffect(() => { const close = () => onClose(); window.addEventListener(CONTINUE_WORKER_EVENT, close); return () => window.removeEventListener(CONTINUE_WORKER_EVENT, close); }, [onClose]);
  useEffect(() => {
    const app = document.getElementById("root"), before = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    if (app) app.inert = true; document.body.style.overflow = "hidden"; back.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || (event.target as HTMLElement)?.closest(".canvas-context-menu")) return;
      if (event.key === "Escape" && !store.getState().selectedId) { event.preventDefault(); onClose(); }
      if (event.key !== "Tab" || !root.current) return;
      const nodes = [...root.current.querySelectorAll<HTMLElement>('button:not(:disabled),[tabindex="0"],select,a[href],textarea:not(:disabled),input:not(:disabled),summary')].filter(e => e.getClientRects().length);
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", handler);
    return () => { if (app) app.inert = false; document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", handler); if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, [store, onClose]);
  const resume = async (retryUncertain = false) => {
    setResuming(true); setError("");
    try { await resumeCanvasRun(doc.runId, retryUncertain); reconnect(); }
    catch (e) { setError(e instanceof Error ? e.message : "无法恢复运行"); }
    finally { setResuming(false); }
  };
  const children = doc.order.map(id => doc.tasks[id]).filter(t => t.parentId);
  const exportReady = loaded && Boolean(doc.endedAt && doc.order.length) && !error && !execution?.is_active
    && execution?.response_ready !== false && !["needs_confirmation", "needs_input", "needs_clarification"].includes(doc.runStatus);
  return createPortal(<div ref={root} className="canvas-workspace" role="dialog" aria-modal="true" aria-label="多智能体画布">
    <header className="canvas-workspace-header">
      <button type="button" ref={back} onClick={onClose} className="canvas-back" aria-label="返回对话"><ArrowLeft size={17} /><span>返回对话</span></button>
      <div className="canvas-workspace-title"><GitBranch size={18} /><strong>多智能体画布</strong><span>{children.filter(t => t.status === "completed").length}/{children.length} 任务完成</span></div>
      <CanvasVideoButton store={store} videoExport={videoExport} ready={exportReady} />
    </header>
    {error && <div className="canvas-recovery-error" role="alert">{error}<button type="button" onClick={reconnect}><RefreshCw size={14} />重新连接</button></div>}
    {execution?.recovering && <div className="canvas-recovery-notice" role="status">执行服务正在恢复本轮任务，已完成的结果会保留。</div>}
    {execution?.status === "interrupted" && <div className="canvas-recovery-notice" role="status">
      {execution.reason === "external_action_outcome_unknown" ? <><p>外部操作可能已提交，请先核对实际结果。</p>{execution.recoverable && <details><summary>核对后重新执行</summary><p>只有确认需要再次提交时才继续；这可能重复产生外部操作。</p><button type="button" disabled={resuming} onClick={() => void resume(true)}>我已核对，重新执行未完成操作</button></details>}</>
        : <><span>{execution.reason === "persistent_checkpoint_unavailable" ? "本轮未使用持久检查点，执行记录已保留。" : execution.reason === "model_configuration_changed" ? "本轮使用的模型配置已改变，请恢复原模型配置后继续。" : "本轮已中断，请检查账号、模型及资源授权后继续。"}</span>{execution.recoverable && <button type="button" disabled={resuming} onClick={() => void resume()}>继续恢复</button>}</>}
    </div>}
    {Boolean(execution?.recovery_count) && execution?.status !== "interrupted" && !execution?.recovering && <div className="canvas-recovery-notice">本轮曾中断，已恢复 {execution?.recovery_count} 次。</div>}
    <div className="canvas-workspace-body"><div className="canvas-workspace-stage">{doc.order.length ? <CanvasGraph store={store} interactive /> : <div className="canvas-loading">{loaded ? "此运行没有可展示的多智能体任务" : "正在恢复执行记录…"}</div>}</div>{selected && <TaskDetail store={store} docked />}</div>
  </div>, document.body);
}
