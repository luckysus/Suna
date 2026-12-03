/**
 * WeKnora-style custom force step (ported from WikiBrowser wikiGraphLayout.ts).
 * Strong local repulsion, spring rest length ~140, component drift only —
 * no shared-center yank that collapses the graph into a ball.
 */
import { nodeRadius, type PositionedNode } from "./wikiGraphModel";

export type ForceLink = {source: string; target: string};
export type ForcePlacement = {
  center: {x: number; y: number};
  degree?: number;
  stationary?: boolean;
};

type ForceNode = PositionedNode & {vx: number; vy: number};

const asForce = (node: PositionedNode): ForceNode => {
  const next = node as ForceNode;
  if (!Number.isFinite(next.vx)) next.vx = 0;
  if (!Number.isFinite(next.vy)) next.vy = 0;
  return next;
};

/** Build component placements from the current positions (one center per connected component). */
export function placementsFromGraph(
  nodes: PositionedNode[],
  edges: ForceLink[],
  stationary = new Set<string>(),
): Map<string, ForcePlacement> {
  const adjacency = new Map(nodes.map(node => [node.slug, new Set<string>()]));
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    adjacency.get(edge.source)?.add(edge.target);
    adjacency.get(edge.target)?.add(edge.source);
  }
  const placements = new Map<string, ForcePlacement>();
  const visited = new Set<string>();
  for (const node of nodes) {
    if (visited.has(node.slug)) continue;
    const component: PositionedNode[] = [];
    const queue = [node.slug];
    visited.add(node.slug);
    for (let i = 0; i < queue.length; i++) {
      const slug = queue[i]!;
      const member = nodes.find(item => item.slug === slug);
      if (member) component.push(member);
      for (const neighbor of adjacency.get(slug) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        queue.push(neighbor);
      }
    }
    const center = {
      x: component.reduce((sum, item) => sum + (item.x ?? 0), 0) / Math.max(1, component.length),
      y: component.reduce((sum, item) => sum + (item.y ?? 0), 0) / Math.max(1, component.length),
    };
    for (const member of component) {
      placements.set(member.slug, {
        center,
        degree: adjacency.get(member.slug)?.size ?? 0,
        stationary: stationary.has(member.slug),
      });
    }
  }
  return placements;
}

export function stepGraphLayout(
  nodes: PositionedNode[],
  edges: ForceLink[],
  placements: ReadonlyMap<string, ForcePlacement>,
  alpha: number,
  pinned: ReadonlySet<string> = new Set(),
) {
  const forceNodes = nodes.map(asForce);
  const fixed = (n: ForceNode) => pinned.has(n.slug) || n.fx != null || !!placements.get(n.slug)?.stationary;
  if (forceNodes.every(fixed)) return;
  const reach = 300;
  const buckets = new Map<string, ForceNode[]>();
  const nodeMap = new Map(forceNodes.map(n => [n.slug, n]));
  for (const n of forceNodes) {
    const cx = Math.floor((n.x ?? 0) / reach), cy = Math.floor((n.y ?? 0) / reach);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
      for (const other of buckets.get(`${gx},${gy}`) ?? []) {
        let dx = (n.x ?? 0) - (other.x ?? 0), dy = (n.y ?? 0) - (other.y ?? 0);
        let distance = Math.hypot(dx, dy);
        if (distance > reach) continue;
        if (distance < 0.001) { dx = 1; dy = 0; distance = 1; }
        const force = 12000 * alpha / Math.max(distance * distance, 100);
        const fx = dx / distance * force, fy = dy / distance * force;
        if (!fixed(n)) { n.vx += fx; n.vy += fy; }
        if (!fixed(other)) { other.vx -= fx; other.vy -= fy; }
      }
    }
    const key = `${cx},${cy}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(n); buckets.set(key, bucket);
  }
  const pairs = new Set<string>();
  for (const edge of edges) {
    const s = nodeMap.get(edge.source), t = nodeMap.get(edge.target);
    if (!s || !t || s === t) continue;
    const key = [s.slug, t.slug].sort().join("\u0000");
    if (pairs.has(key)) continue;
    pairs.add(key);
    const dx = (t.x ?? 0) - (s.x ?? 0), dy = (t.y ?? 0) - (s.y ?? 0), distance = Math.hypot(dx, dy) || 1;
    const degree = Math.min(placements.get(s.slug)?.degree ?? 1, placements.get(t.slug)?.degree ?? 1);
    const force = (distance - 140) * 0.003 * alpha / Math.sqrt(Math.max(1, degree));
    if (!fixed(s)) { s.vx += dx / distance * force; s.vy += dy / distance * force; }
    if (!fixed(t)) { t.vx -= dx / distance * force; t.vy -= dy / distance * force; }
  }
  for (const n of forceNodes) {
    if (fixed(n)) continue;
    n.vx *= 0.6;
    n.vy *= 0.6;
    const speed = Math.hypot(n.vx, n.vy);
    if (speed > 20) { n.vx *= 20 / speed; n.vy *= 20 / speed; }
    n.x = (n.x ?? 0) + n.vx;
    n.y = (n.y ?? 0) + n.vy;
  }
  for (let pass = 0; pass < 3; pass++) {
    const sorted = [...forceNodes].sort((a, b) => (a.x ?? 0) - (b.x ?? 0));
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]!;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j]!;
        if ((b.x ?? 0) - (a.x ?? 0) > 64) break;
        let dx = (b.x ?? 0) - (a.x ?? 0), dy = (b.y ?? 0) - (a.y ?? 0);
        let distance = Math.hypot(dx, dy);
        const minimum = nodeRadius(a) + nodeRadius(b) + 16;
        if (distance >= minimum || (fixed(a) && fixed(b))) continue;
        if (distance < 0.001) { dx = 1; dy = 0; distance = 1; }
        const shift = (minimum - distance) / (fixed(a) || fixed(b) ? 1 : 2);
        if (!fixed(a)) { a.x = (a.x ?? 0) - dx / distance * shift; a.y = (a.y ?? 0) - dy / distance * shift; }
        if (!fixed(b)) { b.x = (b.x ?? 0) + dx / distance * shift; b.y = (b.y ?? 0) + dy / distance * shift; }
      }
    }
  }
  const groups = new Map<{x: number; y: number}, ForceNode[]>();
  for (const node of forceNodes) {
    const center = placements.get(node.slug)?.center;
    if (!center) continue;
    const group = groups.get(center) ?? [];
    group.push(node); groups.set(center, group);
  }
  for (const [center, group] of groups) {
    if (group.some(fixed)) continue;
    const dx = (center.x - group.reduce((sum, n) => sum + (n.x ?? 0), 0) / group.length) * 0.03 * alpha;
    const dy = (center.y - group.reduce((sum, n) => sum + (n.y ?? 0), 0) / group.length) * 0.03 * alpha;
    for (const n of group) { n.x = (n.x ?? 0) + dx; n.y = (n.y ?? 0) + dy; }
  }
}
