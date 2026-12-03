import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "zustand";
import { FileText } from "lucide-react";
import type { CanvasStore } from "./store";
import type { SceneNode } from "./scene";
import { taskToolCount } from "./scene";
import { activeTaskStatuses, statusLabels, taskDisplayStatus, taskElapsed } from "./projection";
import { taskConclusion, taskProcessRows, taskResources } from "./detail";

export type PeekTarget = { node: SceneNode; rect: DOMRect };
export default function CanvasPeek({ store, target }: { store: CanvasStore; target: PeekTarget }) {
  const task = useStore(store, state => state.document.tasks[target.node.taskId]);
  const answer = useStore(store, state => state.answer);
  const resources = useMemo(() => task ? taskResources(task) : [], [task]);
  const latest = useMemo(() => { const rows = task ? taskProcessRows(task) : []; return rows[rows.length - 1]?.text; }, [task]);
  const element = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(200);
  const [, tick] = useState(0);
  useEffect(() => { if (!task || !activeTaskStatuses.has(task.status)) return; const timer = setInterval(() => tick(value => value + 1), 1000); return () => clearInterval(timer); }, [task?.status]);
  useLayoutEffect(() => { if (element.current) setHeight(element.current.offsetHeight); }, [task, target, answer]);
  if (!task) return null;
  const input = target.node.kind === "input", captain = target.node.kind === "captain";
  const title = input ? "用户输入" : captain ? "主智能体汇总" : task.name;
  const conclusion = taskConclusion(task), text = typeof conclusion === "string" ? conclusion : "已生成结构化结果，可查看详情";
  const result = input ? String(task.input.user_query || "此历史记录未保存完整提问") : captain ? answer || text : text || latest || task.action;
  const left = Math.max(8, Math.min(window.innerWidth - 328, target.rect.right + 12));
  const top = Math.max(8, Math.min(window.innerHeight - height - 8, target.rect.top));
  return createPortal(<div ref={element} role="tooltip" className="canvas-peek" style={{ left, top }}>
    <header><strong>{title}</strong><span>{input ? "任务发起" : statusLabels[taskDisplayStatus(task)]}</span></header>
    {!input && task.objective && <section><span>任务</span><p>{task.objective}</p></section>}
    {result && <section><span>{input ? "完整提问" : task.result.answer || captain && answer ? "结果" : "最新活动"}</span><p>{result}</p></section>}
    {!input && resources.length > 0 && <section><span>来源与产物 · {resources.length}</span><div className="canvas-peek-resources">{resources.slice(0, 3).map(item => <span key={item.href || item.value}><FileText size={11} />{item.value}</span>)}{resources.length > 3 && <span>+{resources.length - 3}</span>}</div></section>}
    {!input && <footer>{task.model.model_name ? <span>模型 {String(task.model.model_name)}</span> : null}{task.startedAt && <span>{taskElapsed(task)}</span>}<span>工具 {taskToolCount(task)}</span></footer>}
  </div>, document.body);
}
