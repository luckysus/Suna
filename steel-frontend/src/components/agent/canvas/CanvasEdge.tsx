import { useContext } from "react";
import { BaseEdge, getBezierPath, getSmoothStepPath, type Edge, type EdgeProps } from "@xyflow/react";
import { useStore } from "zustand";
import type { CanvasStore } from "./store";
import { CanvasPaint } from "./paint";
import { NODE_HEIGHT, NODE_WIDTH, type SceneEdge } from "./scene";

export type TaskEdge = Edge<{ store: CanvasStore; kind: SceneEdge["kind"]; vertical: boolean; sourcePort: number; sources: number; targetPort: number; targets: number; route?: { x: number; y: number }[] }, "taskEdge">;
const port = (index: number, count: number, size: number) => count > 1 ? size * 0.6 * (index / (count - 1) - 0.5) : 0;
export default function CanvasEdge(props: EdgeProps<TaskEdge>) {
  const data = props.data!;
  const { related, showDataFlow, focusedId } = useContext(CanvasPaint);
  const running = useStore(data.store, state => {
    const task = state.document.tasks[props.target];
    if (!task || task.sourceRunId || task.waitingForSlot || task.status !== "running") return false;
    return data.kind !== "summary" || !state.document.order.some(id => state.document.tasks[id].parentId && ["running", "queued", "waiting", "awaiting_confirmation"].includes(state.document.tasks[id].status));
  });
  const injected = useStore(data.store, state => {
    const upstream = state.document.tasks[props.target]?.input.upstream_results;
    return Boolean(upstream && typeof upstream === "object" && props.source in upstream);
  });
  const fanSize = data.vertical ? NODE_WIDTH : NODE_HEIGHT;
  const start = props.selected ? 0 : port(data.sourcePort, data.sources, fanSize), end = props.selected ? 0 : port(data.targetPort, data.targets, fanSize);
  const pathArgs = { sourceX: props.sourceX + (data.vertical ? start : 0), sourceY: props.sourceY + (data.vertical ? 0 : start),
    targetX: props.targetX + (data.vertical ? end : 0), targetY: props.targetY + (data.vertical ? 0 : end), sourcePosition: props.sourcePosition, targetPosition: props.targetPosition };
  const [fallback] = data.vertical ? getBezierPath(pathArgs) : getSmoothStepPath({ ...pathArgs, borderRadius: 10 });
  const path = data.route && data.route.length > 1
    ? data.route.map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`).join(" ")
    : fallback;
  const hoverRelated = related?.has(props.source) && related.has(props.target);
  const highlighted = injected && (showDataFlow || focusedId === props.target);
  const color = running || highlighted || hoverRelated ? "var(--app-accent)" : "var(--app-text-muted)";
  const opacity = related ? hoverRelated ? 1 : 0.1 : running || highlighted ? 1 : 0.4;
  return <>
    <BaseEdge id={props.id} path={path} markerEnd={props.markerEnd} interactionWidth={20} style={{ stroke: props.selected ? "var(--app-accent)" : color, strokeWidth: props.selected ? 3 : highlighted ? 2.5 : running || hoverRelated ? 2 : 1.5, opacity: props.selected ? 1 : opacity, strokeDasharray: data.kind === "delegation" ? "5 4" : undefined }} />
    {running && <g className="canvas-flow-particles" fill={color} opacity={opacity} aria-hidden="true">{[0, .5, 1].map(delay => <circle key={delay} r="2.4"><animateMotion path={path} dur="1.5s" begin={`${delay - 1.5}s`} repeatCount="indefinite" /></circle>)}</g>}
  </>;
}
