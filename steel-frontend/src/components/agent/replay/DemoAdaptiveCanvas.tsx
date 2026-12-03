import { memo, useLayoutEffect, useMemo } from "react";
import { CheckCircle2 } from "lucide-react";
import { createCanvasStore } from "../canvas/store";
import { projectCanvas } from "../canvas/projection";
import CanvasGraph from "../canvas/CanvasGraph";
import { AgentReplayTime } from "./ReplayTime";
import type { ReplayEntry } from "./replayTimeline";
import { formatAgentRunDurationParts } from "../../../utils/agentRunDuration";

export type DemoAdaptiveCanvasProps = {
  entry: ReplayEntry;
  eventCount: number;
  seconds: number;
  sessionId: string;
  collapsed?: boolean;
};

export const DemoAdaptiveCanvas = memo(function DemoAdaptiveCanvas({
  entry,
  eventCount,
  seconds,
  collapsed = false,
}: DemoAdaptiveCanvasProps) {
  const runId = entry.source.runId || entry.events[0]?.run_id || "demo-run";
  const store = useMemo(() => createCanvasStore(runId), [runId]);
  const rawEvents = useMemo(() => entry.events.slice(0, eventCount), [entry.events, eventCount]);

  const showSummary = useMemo(() => {
    const projected = projectCanvas(rawEvents);
    const rootId = projected.order.find(id => !projected.tasks[id].parentId);
    return Boolean(projected.endedAt) || rawEvents.some(
      event =>
        event.phase === "answer_started" ||
        Boolean(
          event.task_id &&
          event.task_id === rootId &&
          event.status === "completed" &&
          ["task_finished", "agent_synthesis"].includes(event.phase)
        )
    );
  }, [rawEvents]);

  useLayoutEffect(() => {
    if (collapsed) return;
    const projected = projectCanvas(rawEvents);
    const rootId = projected.order.find(id => !projected.tasks[id].parentId);

    // Incremental reveal: Supervisor task is visible; child tasks appear as they start or complete
    const visibleOrder = projected.order.filter(id => {
      if (id === rootId) return true;
      const task = projected.tasks[id];
      if (!task) return false;
      return Boolean(task.startedAt) || (task.status !== "queued" && task.status !== "waiting");
    });

    if (rootId && !visibleOrder.includes(rootId)) {
      visibleOrder.unshift(rootId);
    }

    const finalOrder = visibleOrder.length > 0 ? visibleOrder : projected.order;
    const visibleSet = new Set(finalOrder);
    const visibleTasks = Object.fromEntries(
      finalOrder.map(id => [id, projected.tasks[id]])
    );
    const visibleLinks = projected.links.filter(
      edge => visibleSet.has(edge.source) && visibleSet.has(edge.target)
    );
    const visibleTopology = JSON.stringify([
      finalOrder,
      visibleLinks.map(e => [e.source, e.target, e.kind]),
    ]);

    store.setState({
      document: {
        ...projected,
        order: finalOrder,
        tasks: visibleTasks,
        links: visibleLinks,
        topology: visibleTopology,
      },
    });
  }, [store, rawEvents, collapsed]);

  // Statistics for collapsed capsule badge
  const summary = useMemo(() => {
    const fullDoc = projectCanvas(entry.events);
    const childTasks = fullDoc.order.map(id => fullDoc.tasks[id]).filter(task => task && task.parentId);
    const completedCount = childTasks.filter(task => task.status === "completed").length;
    const totalCount = childTasks.length || fullDoc.order.length;
    const durationMs = Math.max(1000, entry.end - entry.at);
    const durationParts = formatAgentRunDurationParts(durationMs);
    return {
      completedCount,
      totalCount,
      durationLabel: durationParts.label || `${Math.round(durationMs / 1000)}s`,
    };
  }, [entry]);

  if (collapsed) {
    return (
      <div className="agent-demo-capsule-bar" role="status" aria-label="多智能体协作状态">
        <div className="agent-demo-capsule">
          <span className="agent-demo-capsule-badge">
            <CheckCircle2 size={15} className="agent-demo-capsule-check" />
            <span>多智能体协同已就绪</span>
          </span>
          <span className="agent-demo-capsule-dot">·</span>
          <span className="agent-demo-capsule-stat">{summary.completedCount}/{summary.totalCount} 个任务已完成</span>
          <span className="agent-demo-capsule-dot">·</span>
          <span className="agent-demo-capsule-time">耗时 {summary.durationLabel}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="agent-demo-borderless-canvas" aria-label="自适应多智能体协作流程">
      <AgentReplayTime.Provider value={entry.clockStart + seconds * 1000}>
        <CanvasGraph store={store} interactive={true} showSummary={showSummary} />
      </AgentReplayTime.Provider>
    </div>
  );
});

export default DemoAdaptiveCanvas;
