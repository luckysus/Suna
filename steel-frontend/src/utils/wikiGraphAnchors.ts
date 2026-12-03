import type { GraphNodeData } from './wikiGraphModel';

export const landmarkTitle = (value: string) => value.replace(/\s*-\s*Summary$/i, '')
  .replace(/\.(pdf|docx?|pptx?|xlsx?|csv|md|txt|html?|json|ya?ml|xml|png|jpe?g)$/i, '')
  .replace(/\s*[(（]\d+[)）]$/, '').trim() || value;

/** Louvain communities keep a single connected region's distinct themes visible. */
export function graphCommunities(neighbors: readonly (readonly number[])[]): number[] {
  let membership = neighbors.map((_, index) => index);
  let weights = neighbors.map(list => new Map(list.map(index => [index, 1])));
  let inner = neighbors.map(() => 0);
  for (;;) {
    const size = weights.length;
    const degree = weights.map((row, index) => [...row.values()].reduce((sum, value) => sum + value, 0) + 2 * inner[index]);
    const total = degree.reduce((sum, value) => sum + value, 0);
    if (!total) break;
    const community = weights.map((_, index) => index), totals = [...degree];
    let changed = false;
    for (let pass = 0; pass < 32; pass++) {
      let moved = false;
      weights.forEach((row, index) => {
        const own = community[index], links = new Map<number, number>();
        for (const [neighbor, weight] of row) links.set(community[neighbor], (links.get(community[neighbor]) ?? 0) + weight);
        totals[own] -= degree[index];
        let best = own, gain = (links.get(own) ?? 0) - totals[own] * degree[index] / total;
        for (const candidate of [...links.keys()].sort((a, b) => a - b)) {
          const next = links.get(candidate)! - totals[candidate] * degree[index] / total;
          if (next > gain + 1e-9) {best = candidate; gain = next;}
        }
        totals[best] += degree[index];
        if (best !== own) {community[index] = best; moved = true; changed = true;}
      });
      if (!moved) break;
    }
    if (!changed) break;
    const numbers = new Map<number, number>();
    for (const value of community) if (!numbers.has(value)) numbers.set(value, numbers.size);
    const next = Array.from({length: numbers.size}, () => new Map<number, number>()), nextInner = Array<number>(numbers.size).fill(0);
    weights.forEach((row, index) => {
      const own = numbers.get(community[index])!;
      nextInner[own] += inner[index];
      for (const [neighbor, weight] of row) {
        const other = numbers.get(community[neighbor])!;
        if (own === other) nextInner[own] += weight / 2;
        else next[own].set(other, (next[own].get(other) ?? 0) + weight);
      }
    });
    membership = membership.map(value => numbers.get(community[value])!);
    weights = next; inner = nextInner;
    if (numbers.size === size) break;
  }
  return membership;
}

export function graphAnchors(slugs: string[], adjacency: Map<string, Set<string>>, pages: Map<string, GraphNodeData>) {
  const order = [...slugs].sort(), index = new Map(order.map((slug, i) => [slug, i]));
  const neighbors = order.map(slug => [...adjacency.get(slug)!].filter(item => index.has(item)).map(item => index.get(item)!).sort((a, b) => a - b));
  const membership = graphCommunities(neighbors), themes = new Map<number, number[]>();
  membership.forEach((value, i) => {const group = themes.get(value) ?? []; group.push(i); themes.set(value, group);});
  const typeQuality: Record<string, number> = {entity: 1.15, concept: 1, summary: 0.9, synthesis: 0.8, comparison: 0.8, index: 0.2};
  const quality = (i: number) => {
    const page = pages.get(order[i])!, title = landmarkTitle(page.title);
    return (typeQuality[page.page_type] ?? 1) * (/[\u4e00-\u9fff]{2}|[a-z]{3}/i.test(title) ? 1 : 0.3) * (title.length > 18 ? 0.6 : 1);
  };
  const rank = (i: number) => (neighbors[i].length + 1) * quality(i);
  const best = [...order.keys()].sort((a, b) => rank(b) - rank(a) || a - b)[0];
  const chosen = [best], budget = order.length < 16 ? 1 : order.length < 50 ? 2 : order.length < 100 ? 3 : order.length < 200 ? 4 : 5;
  const redundant = (i: number) => chosen.some(old => {
    const normalize = (j: number) => landmarkTitle(pages.get(order[j])!.title).toLowerCase().replace(/[\s《》“”"'‘’（）()·・]/g, '');
    const a = normalize(i), b = normalize(old), first = new Set([i, ...neighbors[i]]), second = new Set([old, ...neighbors[old]]);
    const intersection = [...first].filter(value => second.has(value)).length;
    return (a && b && (a.includes(b) || b.includes(a))) || intersection / (first.size + second.size - intersection) >= 0.5;
  });
  const groups = [...themes.values()].sort((a, b) => b.length - a.length || a[0] - b[0]);
  for (const group of groups) {
    if (chosen.length >= budget) break;
    if (group.includes(best) || group.length < Math.max(3, groups[0].length * 0.3)) continue;
    const inside = new Set(group);
    const score = (i: number) => (neighbors[i].filter(value => inside.has(value)).length + 0.5 * neighbors[i].filter(value => !inside.has(value)).length + 1) * quality(i);
    const candidate = [...group].sort((a, b) => score(b) - score(a) || a - b).find(i => !redundant(i));
    if (candidate !== undefined) chosen.push(candidate);
  }
  return chosen.map(i => order[i]);
}
