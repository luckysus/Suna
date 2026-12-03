import type { ElkNode } from "elkjs";
import ELK, { type ELK as ElkEngine } from "elkjs/lib/elk-api.js";
import workerUrl from "elkjs/lib/elk-worker.min.js?url";
import { layoutOptions, normalizePositions, NODE_WIDTH, NODE_HEIGHT, type CanvasLayout, type CanvasScene } from "./scene";
export { NODE_WIDTH, NODE_HEIGHT } from "./scene";
export type LayoutResult = { positions: Record<string, { x: number; y: number }>; width: number; height: number; edgeRoutes: Record<string, { x: number; y: number }[]> };
const cache = new Map<string, Promise<LayoutResult>>();
let elk: ElkEngine | null = null;
function request(graph: ElkNode): Promise<ElkNode> {
  // Use ELK's published classic worker as a Vite asset. Importing the bundled
  // CommonJS engine inside an ESM worker breaks its internal worker shim.
  elk ||= new ELK({ workerUrl });
  const current = elk;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { current.terminateWorker(); if (elk === current) elk = null; reject(new Error("布局超时，请重试")); }, 15000);
    current.layout(graph).then(result => { clearTimeout(timer); resolve(result); }, () => { clearTimeout(timer); reject(new Error("自动布局失败，请重试")); });
  });
}
export function layoutCanvas(scene: CanvasScene, direction: CanvasLayout, fitMode: "width" | "view" = "width"): Promise<LayoutResult> {
  const key = `${direction}:${fitMode}:${scene.key}`;
  const existing = cache.get(key); if (existing) return existing;
  const promise = request({ id: "root", layoutOptions: layoutOptions(direction, fitMode),
    children: scene.nodes.map(node => ({ id: node.id, width: NODE_WIDTH, height: NODE_HEIGHT,
      ...(node.kind !== "member" ? { layoutOptions: { "elk.layered.layering.layerConstraint": node.kind === "input" ? "FIRST_SEPARATE" : "LAST_SEPARATE" } } : {}) })),
    edges: scene.edges.map(e => ({ id: e.id, sources: [e.source], targets: [e.target] })) }).then(result => {
      const normalized = normalizePositions(
        Object.fromEntries((result.children || []).map(n => [n.id, { x: n.x || 0, y: n.y || 0 }])), scene, direction,
      );
      const edgeRoutes: Record<string, { x: number; y: number }[]> = {};
      for (const edge of (result.edges || []) as any[]) {
        const points = (edge.sections || []).flatMap((section: any) => [
          section.startPoint, ...(section.bendPoints || []), section.endPoint,
        ]).filter(Boolean);
        if (points.length > 1) edgeRoutes[edge.id] = points.map((point: any) => ({
          x: point.x + normalized.offsetX, y: point.y + normalized.offsetY,
        }));
      }
      return { positions: normalized.positions, width: normalized.width, height: normalized.height, edgeRoutes };
    }).catch(error => { cache.delete(key); throw error; });
  cache.set(key, promise);
  // Positions contain no task contents; bounded cache only retains recent topologies.
  if (cache.size > 48) cache.delete(cache.keys().next().value!);
  return promise;
}
