import { useState } from "react";
import { useStore } from "zustand";
import type { CanvasStore } from "./store";
import { canConnectDependency, canEditDependencies } from "./dependencies";
import { objectValue } from "./projection";
import { updateTaskDependencies } from "./transport";

export default function TaskDependencies({ store, taskId }: { store: CanvasStore; taskId: string }) {
  const doc = useStore(store, state => state.document), task = doc.tasks[taskId];
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  if (!task?.parentId || !task.graphId) return null;
  const editable = canEditDependencies(doc, task);
  const siblings = doc.order.map(id => doc.tasks[id]).filter(other => other.id !== taskId && other.parentId === task.parentId);
  if (!siblings.length) return null;
  const missing = task.input.missing_optional_dependencies;
  const missingIds = new Set(Array.isArray(missing) ? missing.map(item => objectValue(item).task_id) : []);
  const change = async (id: string, selected: boolean) => {
    setSaving(true); setError("");
    try { await updateTaskDependencies(store, task, selected ? [...task.dependsOn, id] : task.dependsOn.filter(value => value !== id)); }
    catch (e) { setError(e instanceof Error ? e.message : "依赖修改失败"); }
    finally { setSaving(false); }
  };
  return <section className="canvas-dependencies"><h3>任务依赖</h3>
    <p className="canvas-muted">{editable ? "勾选上游任务，保存后按新的依赖执行。全屏画布也可拖动连接点修改。" : "任务开始后依赖固定。"}</p>
    <fieldset disabled={!editable || saving} aria-label="修改上游任务">{siblings.map(other => {
      const checked = task.dependsOn.includes(other.id);
      const label = task.optionalDependsOn.includes(other.id) ? (missingIds.has(other.id) ? " · 可选，未取得" : " · 可选") : "";
      return <label key={other.id}><input type="checkbox" checked={checked} disabled={!checked && !canConnectDependency(doc, other.id, taskId)} onChange={event => void change(other.id, event.target.checked)} /><span>{other.name}{label}<small>{other.objective}</small></span></label>;
    })}</fieldset>
    {saving && <p role="status">正在保存依赖…</p>}{error && <p className="canvas-error" role="alert">{error}</p>}
  </section>;
}
