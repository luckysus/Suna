import type { WikiGraphEdge } from "../services/knowledgeGraphApi";
import { type GraphNodeData, type PositionedNode } from "./wikiGraphModel";
import { graphGroups } from './wikiGraphRegions';
import { stepGraphLayout, type ForceLink, type ForcePlacement } from "./wikiGraphForce";

/** Layout iterations yield so the browser can keep handling input between batches. */
export const VIEW_WIDTH = 1000;
export const VIEW_HEIGHT = 650;

/** Canvas size in CSS pixels; the SVG viewBox is set to the measured size so the
 * graph fills the panel exactly, as WeKnora does, instead of letterboxing. */
export type ViewportSize = {width: number; height: number};
export const DEFAULT_VIEWPORT_SIZE: ViewportSize = {width: VIEW_WIDTH, height: VIEW_HEIGHT};

export type ViewTransform = {x: number; y: number; scale: number};

export const identityTransform = (): ViewTransform => ({x: 0, y: 0, scale: 1});

/** 规模越大迭代越少，保证同步布局的阻塞时间可控。 */
export const ticksFor = (count: number) => (count > 320 ? 60 : count > 160 ? 100 : 160);

type LinkDatum = {source: string | PositionedNode; target: string | PositionedNode};

const stripFixed = ({fx: _fx, fy: _fy, ...node}: PositionedNode): PositionedNode => node;

/** 布局过程中每隔多少 tick 向外抛一帧中间坐标（越大越省，动画越跳）。 */
export const layoutPaintEvery = (count: number) => (count > 320 ? 4 : count > 160 ? 3 : count > 80 ? 2 : 1);

/**
 * 计算节点坐标。preserve 为真时沿用 previous 中的坐标并临时固定，
 * 使展开/增量加载邻居不会把已有节点甩飞。
 * 每次 yield 抛出当前可见节点快照，供画布边算边画；最终 return 为定稿坐标。
 */
export function* layoutNodes(
  nodes: GraphNodeData[],
  edges: WikiGraphEdge[],
  previous: Map<string, PositionedNode>,
  preserve: boolean,
  size: ViewportSize = DEFAULT_VIEWPORT_SIZE,
): Generator<PositionedNode[], PositionedNode[]> {
  const pages = new Map(nodes.map(node => [node.slug, node]));
  const result: PositionedNode[] = [], packed: {left: number; right: number; top: number; bottom: number}[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  let shelfTop = size.height / 2;
  for (const group of graphGroups(nodes, edges)) {
    const columns = Math.max(1, Math.ceil(Math.sqrt(group.slugs.length) * 1.5));
    const points: PositionedNode[] = group.slugs.map((slug, index) => {
      const node = pages.get(slug)!, old = preserve ? previous.get(slug) : undefined;
      const radius = 40 * Math.sqrt(index);
      return {...node, x: Math.cos(index * goldenAngle) * radius, y: Math.sin(index * goldenAngle) * radius,
        ...(group.kind !== 'linked' ? {x: (index % columns) * 90, y: shelfTop + Math.floor(index / columns) * 80} : {}),
        ...(old ? {x: old.x, y: old.y, fx: old.x, fy: old.y} : {})};
    });
    if (group.kind !== 'linked') {
      shelfTop = Math.max(shelfTop, ...points.map(node => (node.y ?? 0) + 150));
      result.push(...points.map(stripFixed));
      yield [...result];
      continue;
    }
    const present = new Set(group.slugs);
    const pairs = new Map<string, LinkDatum>();
    for (const edge of edges) {
      if (!present.has(edge.source) || !present.has(edge.target) || edge.source === edge.target) continue;
      const [source, target] = [edge.source, edge.target].sort();
      pairs.set(source + '\u0000' + target, {source, target});
    }
    const links = [...pairs].sort(([a], [b]) => a.localeCompare(b)).map(([, link]) => link);
    const adjacency = new Map(group.slugs.map(slug => [slug, new Set<string>()]));
    for (const link of links) {adjacency.get(String(link.source))!.add(String(link.target)); adjacency.get(String(link.target))!.add(String(link.source));}
    const root = [...group.slugs].sort((a, b) => adjacency.get(b)!.size - adjacency.get(a)!.size || a.localeCompare(b))[0];
    const seeded = new Map([[root, {x: 0, y: 0, heading: 0}]]), queue = [root];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const parent = seeded.get(queue[cursor])!;
      const children = [...adjacency.get(queue[cursor])!].filter(slug => !seeded.has(slug)).sort();
      children.forEach((slug, index) => {
        const heading = parent.heading + (cursor ? ((index + 0.5) / children.length - 0.5) * Math.PI * 0.8 : index * goldenAngle);
        // Match WeKnora seed spacing so chains/trees are born open, not as a disk.
        const distance = 150 + (children.length > 6 ? Math.sqrt(index) * 30 : index % 3 * 12);
        seeded.set(slug, {x: parent.x + Math.cos(heading) * distance, y: parent.y + Math.sin(heading) * distance, heading}); queue.push(slug);
      });
    }
    const retained = points.filter(node => node.fx !== undefined);
    let centerX = retained.length ? retained.reduce((sum, node) => sum + (node.x ?? 0), 0) / retained.length : 0;
    let centerY = retained.length ? retained.reduce((sum, node) => sum + (node.y ?? 0), 0) / retained.length : 0;
    for (const point of points) {
      if (point.fx !== undefined) continue;
      const seed = seeded.get(point.slug)!;
      point.x = centerX + seed.x; point.y = centerY + seed.y;
    }
    // 先按种子坐标装箱，再在最终坐标系里跑力导向，中间帧才不会算完后整体跳位。
    if (!retained.length) {
      const extent = {
        left: Math.min(...points.map(node => node.x ?? 0)) - 120,
        right: Math.max(...points.map(node => node.x ?? 0)) + 120,
        top: Math.min(...points.map(node => node.y ?? 0)) - 130,
        bottom: Math.max(...points.map(node => node.y ?? 0)) + 120,
      };
      let attempt = 0, x = 0, y = 0;
      let bounds: {left: number; right: number; top: number; bottom: number};
      do {
        const distance = Math.sqrt(attempt) * 70;
        x = size.width / 2 + Math.cos(attempt * goldenAngle) * distance;
        y = size.height / 2 + Math.sin(attempt++ * goldenAngle) * distance;
        bounds = {left: extent.left + x, right: extent.right + x, top: extent.top + y, bottom: extent.bottom + y};
      } while (packed.some(old => bounds.left < old.right && bounds.right > old.left && bounds.top < old.bottom && bounds.bottom > old.top));
      packed.push(bounds);
      points.forEach(node => {node.x = (node.x ?? 0) + x; node.y = (node.y ?? 0) + y;});
      centerX += x;
      centerY += y;
    }
    // WeKnora stepGraphLayout: strong repulsion + spring≈140, component drift only.
    const forceLinks: ForceLink[] = links.map(link => ({
      source: typeof link.source === "string" ? link.source : link.source.slug,
      target: typeof link.target === "string" ? link.target : link.target.slug,
    }));
    const placements = new Map<string, ForcePlacement>(points.map(point => [point.slug, {
      center: {x: centerX, y: centerY},
      degree: adjacency.get(point.slug)?.size ?? 0,
    }]));
    for (const point of points) {
      (point as PositionedNode & {vx?: number; vy?: number}).vx = 0;
      (point as PositionedNode & {vx?: number; vy?: number}).vy = 0;
    }
    // Cold pass: light polish so BFS seed topology (chains/trees) survives.
    // Full WeKnora force runs in the live sim after paint.
    const totalTicks = Math.max(24, Math.floor(ticksFor(points.length) / 4));
    const paintEvery = layoutPaintEvery(points.length);
    const live = () => [...result, ...points.map(stripFixed)];
    yield live();
    for (let tick = 0; tick < totalTicks; tick++) {
      const alpha = Math.max(0.04, 0.28 * (1 - tick / Math.max(1, totalTicks - 1)));
      stepGraphLayout(points, forceLinks, placements, alpha);
      if (tick % paintEvery === 0 || tick === totalTicks - 1) yield live();
    }
    shelfTop = Math.max(shelfTop, ...points.map(node => (node.y ?? 0) + 150));
    result.push(...points.map(stripFixed));
    yield [...result];
  }
  return result;
}

/** 计算把全部节点纳入视口的平移与缩放。 */
export function fitTransform(nodes: PositionedNode[], reservedRight = 220, size: ViewportSize = DEFAULT_VIEWPORT_SIZE): ViewTransform {
  if (!nodes.length) return identityTransform();
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const node of nodes) {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  minX -= 75;
  maxX += 75;
  minY -= 80;
  maxY += 45;
  const width = Math.max(1, size.width - reservedRight);
  const scale = Math.max(0.005, Math.min(2, width / Math.max(1, maxX - minX), size.height / Math.max(1, maxY - minY)));
  return {
    x: width / 2 - ((minX + maxX) / 2) * scale,
    y: size.height / 2 - ((minY + maxY) / 2) * scale,
    scale,
  };
}

export function initialTransform(nodes: PositionedNode[], size: ViewportSize = DEFAULT_VIEWPORT_SIZE): ViewTransform {
  const fit = fitTransform(nodes, 220, size);
  // WeKnora also clamps large graphs to a readable ~0.85. For smaller graphs
  // (where a true fit would zoom in), allow more scale so a 50-node map is not
  // a tiny island in empty canvas — the previous tight packing made that worse.
  const maxScale = nodes.length <= 120 ? Math.min(1.55, Math.max(0.85, fit.scale)) : 0.85;
  const scale = Math.max(0.4, Math.min(maxScale, fit.scale));
  const centerX = (size.width - 220) / 2, centerY = size.height / 2;
  const focus = [...nodes].sort((a, b) => b.link_count - a.link_count || a.slug.localeCompare(b.slug))[0];
  if (fit.scale < 0.4 && focus) return {scale, x: centerX - (focus.x ?? 0) * scale, y: centerY - (focus.y ?? 0) * scale};
  const ratio = scale / fit.scale;
  return {scale, x: centerX - (centerX - fit.x) * ratio, y: centerY - (centerY - fit.y) * ratio};
}

export const clampScale = (scale: number) => Math.max(0.005, Math.min(8, scale));

/** 以视口中心为锚点缩放。 */
export function zoomTransform(current: ViewTransform, factor: number, size: ViewportSize = DEFAULT_VIEWPORT_SIZE): ViewTransform {
  const scale = clampScale(current.scale * factor);
  const ratio = scale / current.scale;
  return {
    scale,
    x: size.width / 2 - (size.width / 2 - current.x) * ratio,
    y: size.height / 2 - (size.height / 2 - current.y) * ratio,
  };
}

/** 以 SVG 用户坐标点为锚点缩放（滚轮跟手）。 */
export function zoomToward(current: ViewTransform, factor: number, anchorX: number, anchorY: number): ViewTransform {
  const scale = clampScale(current.scale * factor);
  const graphX = (anchorX - current.x) / current.scale;
  const graphY = (anchorY - current.y) / current.scale;
  return {scale, x: anchorX - graphX * scale, y: anchorY - graphY * scale};
}
