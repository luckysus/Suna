import type { CanvasDocument, CanvasTask } from "./projection";

export const canEditDependencies = (doc: CanvasDocument, task: CanvasTask | undefined) => Boolean(task?.modern && !task.sourceRunId && task.graphId && !doc.endedAt && ["queued", "waiting"].includes(task.status));

export function canConnectDependency(doc: CanvasDocument, source: string, target: string) {
  const from = doc.tasks[source], to = doc.tasks[target];
  if (!from || !canEditDependencies(doc, to) || source === target || from.parentId !== to.parentId) return false;
  const seen = new Set<string>(), queue = [source];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === target) return false;
    if (seen.has(id)) continue;
    seen.add(id); queue.push(...(doc.tasks[id]?.dependsOn || []));
  }
  return true;
}
