import type { CanvasDocument, CanvasTask } from "./projection";

export const NODE_WIDTH = 210;
export const NODE_HEIGHT = 110;
export const FRAME_PADDING = 24;
export const EMBED_MIN_HEIGHT = 180;
export const EMBED_MAX_HEIGHT = 520;
export type CanvasLayout = "horizontal" | "tree";
export type SceneNode = { id: string; kind: "input" | "member" | "captain"; taskId: string };
export type SceneEdge = { id: string; source: string; target: string; kind: "dependency" | "delegation" | "input" | "summary" };
export type CanvasScene = { nodes: SceneNode[]; edges: SceneEdge[]; inputId: string; captainId: string; key: string };
export type CanvasPositions = Record<string, { x: number; y: number }>;

export function failedBranchTaskIds(doc: CanvasDocument): Set<string> {
  const hidden = new Set<string>();
  for (const id of doc.order) {
    if (!doc.tasks[id].parentId || !["failed", "blocked", "cancelled", "interrupted"].includes(doc.tasks[id].status)) continue;
    const branch = new Set([id]);
    for (const parent of branch) for (const child of doc.order) if (doc.tasks[child].parentId === parent) branch.add(child);
    if ([...branch].some(key => !["completed", "failed", "blocked", "cancelled", "interrupted"].includes(doc.tasks[key].status))) continue;
    if (doc.links.some(edge => edge.kind === "dependency" && branch.has(edge.source) && !branch.has(edge.target))) continue;
    for (const key of branch) hidden.add(key);
  }
  return hidden;
}

/** Bookends represent the actual question and supervisor's answer, not extra agents. */
export function canvasScene(doc: CanvasDocument, hiddenTaskIds: ReadonlySet<string> = new Set(), showSummary = true): CanvasScene {
  const rootId = doc.order.find(id => !doc.tasks[id].parentId) || "";
  const captainId = showSummary ? rootId : "";
  const workers = doc.order.filter(id => id !== rootId && !hiddenTaskIds.has(id));
  const inputId = rootId ? `input:${doc.runId}` : "";
  const nodes: SceneNode[] = [
    ...(inputId ? [{ id: inputId, kind: "input" as const, taskId: rootId }] : []),
    ...workers.map(id => ({ id, kind: "member" as const, taskId: id })),
    ...(captainId ? [{ id: captainId, kind: "captain" as const, taskId: captainId }] : []),
  ];
  const known = new Set(workers);
  const edges: SceneEdge[] = doc.links.filter(edge => known.has(edge.source) && known.has(edge.target)).map(edge => ({ ...edge }));
  const incoming = new Set(edges.map(edge => edge.target));
  const outgoing = new Set(edges.map(edge => edge.source));
  for (const id of workers) {
    if (inputId && !incoming.has(id)) edges.push({ id: `input:${id}`, source: inputId, target: id, kind: "input" });
    if (captainId && !outgoing.has(id)) edges.push({ id: `summary:${id}`, source: id, target: captainId, kind: "summary" });
  }
  return { nodes, edges, inputId, captainId, key: JSON.stringify([nodes.map(node => [node.id, node.kind]), edges.map(edge => [edge.source, edge.target, edge.kind])]) };
}

/** Only structural width/height and reading-column width determine the embed. */
export function fitInlineCanvas(width: number, height: number, columnWidth: number) {
  const zoom = Math.min(1, Math.max(1, columnWidth) / Math.max(1, width), EMBED_MAX_HEIGHT / Math.max(1, height));
  const renderedHeight = height * zoom;
  const hostHeight = Math.max(EMBED_MIN_HEIGHT, Math.min(EMBED_MAX_HEIGHT, renderedHeight));
  return { zoom, height: hostHeight, x: Math.max(0, (columnWidth - width * zoom) / 2), y: Math.max(0, (hostHeight - renderedHeight) / 2) };
}

export function estimateCanvasBounds(scene: CanvasScene, direction: CanvasLayout) {
  const levels = new Map(scene.nodes.map(node => [node.id, 0]));
  const indegrees = new Map(scene.nodes.map(node => [node.id, scene.edges.filter(edge => edge.target === node.id).length]));
  const queue = scene.nodes.filter(node => !indegrees.get(node.id)).map(node => node.id);
  for (let i = 0; i < queue.length; i++) for (const edge of scene.edges.filter(item => item.source === queue[i])) {
    levels.set(edge.target, Math.max(levels.get(edge.target) || 0, (levels.get(edge.source) || 0) + 1));
    indegrees.set(edge.target, (indegrees.get(edge.target) || 1) - 1);
    if (!indegrees.get(edge.target)) queue.push(edge.target);
  }
  const layers = [...levels.values()], depth = Math.max(...layers, 0) + 1;
  const breadth = Math.max(...layers.map(level => layers.filter(value => value === level).length), 1);
  const horizontal = direction === "horizontal";
  return { width: 48 + (horizontal ? depth * NODE_WIDTH + (depth - 1) * 80 : breadth * NODE_WIDTH + (breadth - 1) * 56),
    height: 48 + (horizontal ? breadth * NODE_HEIGHT + (breadth - 1) * 56 : depth * NODE_HEIGHT + (depth - 1) * 64) };
}

export function layoutOptions(direction: CanvasLayout, fitMode: "width" | "view") {
  return {
    "elk.algorithm": "layered", "elk.direction": direction === "horizontal" ? "RIGHT" : "DOWN",
    "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
    "elk.layered.spacing.nodeNodeBetweenLayers": direction === "horizontal" ? "80" : "64",
    "elk.spacing.nodeNode": fitMode === "width" ? "56" : "64",
    "elk.padding": "[top=24,left=24,bottom=24,right=24]",
    "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
  };
}

/** Center lone fan-in/out endpoints, then trim any phantom whitespace from ELK. */
export function normalizePositions(raw: CanvasPositions, scene: CanvasScene, direction: CanvasLayout) {
  const positions = Object.fromEntries(Object.entries(raw).map(([id, point]) => [id, { ...point }]));
  const horizontal = direction === "horizontal";
  const cross = horizontal ? "y" : "x", main = horizontal ? "x" : "y";
  for (const id of [scene.inputId, scene.captainId]) {
    if (!positions[id]) continue;
    const peersInLayer = Object.keys(positions).filter(other => Math.abs(positions[other][main] - positions[id][main]) < 1);
    if (peersInLayer.length !== 1) continue;
    const neighbors = scene.edges.filter(edge => id === scene.inputId ? edge.source === id : edge.target === id)
      .map(edge => positions[id === scene.inputId ? edge.target : edge.source]).filter(Boolean);
    if (neighbors.length > 1) positions[id][cross] = (Math.min(...neighbors.map(p => p[cross])) + Math.max(...neighbors.map(p => p[cross]))) / 2;
  }
  const points = Object.values(positions);
  // Use actual node extents rather than the engine's potentially oversized root box.
  const actualMinX = points.length ? Math.min(...points.map(p => p.x)) : FRAME_PADDING;
  const actualMinY = points.length ? Math.min(...points.map(p => p.y)) : FRAME_PADDING;
  const offsetX = FRAME_PADDING - actualMinX, offsetY = FRAME_PADDING - actualMinY;
  for (const point of points) { point.x += offsetX; point.y += offsetY; }
  return { positions, width: Math.max(...points.map(p => p.x + NODE_WIDTH), 0) + FRAME_PADDING,
    height: Math.max(...points.map(p => p.y + NODE_HEIGHT), 0) + FRAME_PADDING, offsetX, offsetY };
}

export function graphNeighborhood(scene: CanvasScene, id: string): Set<string> {
  const related = new Set([id]);
  // Traverse upstream and downstream independently; siblings on another branch stay dim.
  for (const backwards of [true, false]) {
    const visited = new Set([id]), queue = [id];
    while (queue.length) {
      const current = queue.shift()!;
      for (const edge of scene.edges) {
        const next = backwards ? (edge.target === current ? edge.source : "") : (edge.source === current ? edge.target : "");
        if (next && !visited.has(next)) { visited.add(next); related.add(next); queue.push(next); }
      }
    }
  }
  return related;
}

export function taskToolCount(task: CanvasTask): number {
  const calls = new Set<string>();
  for (const event of task.events) {
    if (!event.tool_name || !["tool_call_requested", "tool_started", "tool_call_started"].includes(event.phase)) continue;
    const payload = event.payload_summary || {};
    calls.add(`${event.tool_name}:${payload.provider_call_id || payload.call_id || event.turn_id || event.event_id}`);
  }
  return calls.size;
}
