import type { WikiGraphEdge } from '../services/knowledgeGraphApi';
import { nodeRadius, type GraphNodeData, type PositionedNode } from './wikiGraphModel';
import { graphAnchors, landmarkTitle } from './wikiGraphAnchors';

export type GraphRegion = {
  key: string; kind: 'linked' | 'offscreen' | 'unlinked'; title: string; slugs: string[]; anchors: string[];
  left: number; right: number; top: number; bottom: number;
};

/** Visible connectivity and total link count distinguish unloaded neighbors from orphan pages. */
export function graphGroups(nodes: GraphNodeData[], edges: WikiGraphEdge[]) {
  const pages = new Map(nodes.map(node => [node.slug, node]));
  const adjacency = new Map(nodes.map(node => [node.slug, new Set<string>()]));
  for (const edge of edges) {
    if (edge.source === edge.target || !pages.has(edge.source) || !pages.has(edge.target)) continue;
    adjacency.get(edge.source)!.add(edge.target);
    adjacency.get(edge.target)!.add(edge.source);
  }
  const visited = new Set<string>(), linked: string[][] = [], offscreen: string[] = [], unlinked: string[] = [];
  for (const slug of [...pages.keys()].sort()) {
    if (visited.has(slug)) continue;
    visited.add(slug);
    if (!adjacency.get(slug)!.size) {
      (pages.get(slug)!.link_count > 0 ? offscreen : unlinked).push(slug);
      continue;
    }
    const members = [slug];
    for (let index = 0; index < members.length; index++) {
      for (const neighbor of [...adjacency.get(members[index])!].sort()) {
        if (!visited.has(neighbor)) {visited.add(neighbor); members.push(neighbor);}
      }
    }
    linked.push(members.sort());
  }
  linked.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]));
  const groups: Omit<GraphRegion, 'left' | 'right' | 'top' | 'bottom'>[] = linked.map(slugs => {
    const anchors = graphAnchors(slugs, adjacency, pages);
    return {key: `linked:${slugs[0]}`, kind: 'linked', title: landmarkTitle(pages.get(anchors[0])!.title), slugs, anchors};
  });
  if (offscreen.length) groups.push({key: 'shelf:offscreen', kind: 'offscreen', title: '关联页面未加载', slugs: offscreen, anchors: []});
  if (unlinked.length) groups.push({key: 'shelf:unlinked', kind: 'unlinked', title: '无链接页面', slugs: unlinked, anchors: []});
  return groups;
}

export function graphRegions(nodes: PositionedNode[], edges: WikiGraphEdge[], groups = graphGroups(nodes, edges)): GraphRegion[] {
  const points = new Map(nodes.map(node => [node.slug, node]));
  return groups.map(group => {
    const members = group.slugs.map(slug => points.get(slug)!);
    return {...group, left: Math.min(...members.map(node => node.x ?? 0)) - 45,
      right: Math.max(...members.map(node => node.x ?? 0)) + 45,
      top: Math.min(...members.map(node => node.y ?? 0)) - 70,
      bottom: Math.max(...members.map(node => node.y ?? 0)) + 55};
  });
}

/** Greedy screen-space label placement; selected pages win over less connected pages. */
export function visibleLabels(nodes: PositionedNode[], scale: number, selected: string | null, neighbors: Set<string>) {
  type Box = {left: number; right: number; top: number; bottom: number};
  const grid = new Map<string, Box[]>(), visible = new Set<string>();
  const priority = (node: PositionedNode) => node.slug === selected ? 2 : neighbors.has(node.slug) ? 1 : 0;
  for (const node of [...nodes].sort((a, b) => priority(b) - priority(a) || b.link_count - a.link_count || a.slug.localeCompare(b.slug))) {
    if (scale < 0.3 && node.slug !== selected && !neighbors.has(node.slug) && node.link_count < 6) continue;
    const fontSize = Math.min(18, Math.max(11, 11 / scale));
    const width = Math.min(18, node.title.length) * fontSize * scale, x = (node.x ?? 0) * scale, y = ((node.y ?? 0) + nodeRadius(node) + 14) * scale;
    const box = {left: x - width / 2 - 3, right: x + width / 2 + 3, top: y - fontSize * scale, bottom: y + 3};
    const cells: string[] = [];
    for (let x = Math.floor(box.left / 64); x <= Math.floor(box.right / 64); x++) {
      for (let y = Math.floor(box.top / 64); y <= Math.floor(box.bottom / 64); y++) cells.push(`${x}:${y}`);
    }
    if (cells.some(key => grid.get(key)?.some(old => box.left < old.right && box.right > old.left && box.top < old.bottom && box.bottom > old.top))) continue;
    for (const key of cells) {const entries = grid.get(key) ?? []; entries.push(box); grid.set(key, entries);}
    visible.add(node.slug);
  }
  return visible;
}

/** Smooth envelope of the node disks with a stable screen-space gutter.
 * Mirrors WeKnora's cluster contour: sample every disk, take the hull, then
 * trace it with a closed cubic spline whose tangents are capped by the
 * adjacent segment, so the curve bows outwards without loops or cusps. */
export function regionOutline(nodes: PositionedNode[], scale: number): string {
  if (!nodes.length) return '';
  const zoom = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const padding = Math.min(22 / zoom, 60);
  const samples = 24;
  const expanded = nodes.flatMap(node => {
    const radius = nodeRadius(node) + padding;
    return Array.from({ length: samples }, (_, index) => {
      const angle = index * 2 * Math.PI / samples;
      return { x: (node.x ?? 0) + Math.cos(angle) * radius, y: (node.y ?? 0) + Math.sin(angle) * radius };
    });
  }).sort((a, b) => a.x - b.x || a.y - b.y);
  const unique = expanded.filter((point, index) => !index || point.x !== expanded[index - 1].x || point.y !== expanded[index - 1].y);
  if (unique.length < 3) return '';
  const cross = (o: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list: { x: number; y: number }[]) => {
    const hull: { x: number; y: number }[] = [];
    for (const point of list) {
      while (hull.length > 1 && cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) hull.pop();
      hull.push(point);
    }
    hull.pop();
    return hull;
  };
  const hull = [...half(unique), ...half([...unique].reverse())];
  if (hull.length < 3) return '';
  const at = (index: number) => hull[(index + hull.length) % hull.length];
  const fmt = (point: { x: number; y: number }) => `${Math.round(point.x * 10) / 10},${Math.round(point.y * 10) / 10}`;
  const tangent = (from: { x: number; y: number }, to: { x: number; y: number }, length: number) => {
    const dx = to.x - from.x, dy = to.y - from.y, norm = Math.hypot(dx, dy) || 1;
    return { x: dx / norm * length, y: dy / norm * length };
  };
  const path = [`M${fmt(hull[0])}`];
  hull.forEach((point, index) => {
    const next = at(index + 1);
    const reach = Math.hypot(next.x - point.x, next.y - point.y) * 0.36;
    const out = tangent(at(index - 1), next, reach);
    const into = tangent(point, at(index + 2), reach);
    path.push(`C${fmt({ x: point.x + out.x, y: point.y + out.y })} ${fmt({ x: next.x - into.x, y: next.y - into.y })} ${fmt(next)}`);
  });
  return path.join(' ') + ' Z';
}
