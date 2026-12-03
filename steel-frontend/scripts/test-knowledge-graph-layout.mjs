// Exercise actual layout geometry, dense data and incremental expansion without HTTP.
import assert from 'node:assert/strict';
import {build} from './knowledge-test-build.mjs';
const bundle = await build({stdin: {contents: `export * from './src/utils/wikiGraphLayout';
  export * from './src/utils/wikiGraphRegions'; export * from './src/utils/wikiGraphAnchors';
  export {nodeRadius, limitGraph} from './src/utils/wikiGraphModel';`, resolveDir: process.cwd()},
  bundle: true, write: false, platform: 'node', format: 'esm'});
const {layoutNodes, graphGroups, graphRegions, fitTransform, initialTransform, visibleLabels, regionOutline, nodeRadius, limitGraph} =
  await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);
const node = (slug, link_count = 1, title = slug) => ({id: slug, slug, link_count, title, page_type: 'concept'});
function layout(nodes, edges, previous = new Map(), preserve = false) {
  const iterator = layoutNodes(nodes, edges, previous, preserve);
  let next = iterator.next(), yields = 0;
  while (!next.done) {yields++; next = iterator.next();}
  assert.ok(yields > 0 || !nodes.length);
  return next.value;
}
const nodes = [node('a', 1, 'Steel processing.pdf - Summary'), node('b'), node('c'), node('d'), node('orphan', 0), node('offscreen', 7)];
const edges = [{source: 'a', target: 'b'}, {source: 'c', target: 'd'}, {source: 'offscreen', target: 'missing'}];
const points = layout(nodes, edges), reversed = layout([...nodes].reverse(), [...edges].reverse().map(({source, target}) => ({source: target, target: source})));
for (const point of points) {
  const other = reversed.find(node => node.slug === point.slug);
  assert.deepEqual([point.x, point.y], [other.x, other.y], 'API order must not alter layout');
}
const regions = graphRegions(points, edges);
assert.deepEqual(regions.map(region => region.kind), ['linked', 'linked', 'offscreen', 'unlinked']);
for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) {
  const a = regions[i], b = regions[j];
  assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'Disconnected regions must not overlap');
}
const previous = new Map(points.map(point => [point.slug, point]));
const expanded = layout([...nodes, node('new')], [...edges, {source: 'a', target: 'new'}], previous, true);
for (const point of points) assert.deepEqual([expanded.find(node => node.slug === point.slug).x, expanded.find(node => node.slug === point.slug).y], [point.x, point.y]);
const labels = [node('high', 15, 'Connected concept'), node('low', 1, 'Another concept')].map(node => ({...node, x: 20, y: 20}));
assert.ok(visibleLabels(labels, 1, null, new Set()).has('high'));
assert.ok(visibleLabels(labels, 1, 'low', new Set()).has('low'), 'Selected page label must remain readable');
assert.ok(regionOutline(points.slice(0, 2), 0.5).endsWith(' Z'));
assert.ok(/[QC]/.test(regionOutline(points.slice(0, 2), 0.5)), 'Group boundaries must be smooth curves');
const specialGroups = graphGroups([node('__unlinked__'), node('other'), node('orphan', 0)], [{source: '__unlinked__', target: 'other'}]);
assert.equal(new Set(specialGroups.map(group => group.key)).size, specialGroups.length, 'Page slugs cannot collide with shelf identities');
const themeNodes = Array.from({length: 40}, (_, i) => node('theme' + i, 5, (i < 20 ? 'Steel microstructure ' : 'Heat treatment ') + i));
const themeEdges = themeNodes.flatMap((node, i) => [1, 2, 3].map(offset => ({source: node.slug, target: 'theme' + (Math.floor(i / 20) * 20 + (i + offset) % 20)})));
themeEdges.push({source: 'theme0', target: 'theme20'});
const group = graphGroups(themeNodes, themeEdges)[0];
assert.equal(group.anchors.length, 2, 'A connected region must retain both distinct themes');
assert.ok(group.anchors.some(slug => Number(slug.slice(5)) < 20) && group.anchors.some(slug => Number(slug.slice(5)) >= 20));
for (const count of [500, 1500]) {
  const input = Array.from({length: count}, (_, i) => node('page' + i, i % 50 ? 1 : 49));
  const links = input.flatMap((node, i) => i % 50 ? [{source: 'page' + (i - i % 50), target: node.slug}] : []);
  const start = performance.now(), laid = layout(input, links);
  assert.equal(limitGraph(input, links).dropped, 0);
  for (const point of laid) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
  const overlaps = [];
  for (let i = 0; i < laid.length; i++) for (let j = i + 1; j < laid.length; j++) {
    if (Math.hypot(laid[i].x - laid[j].x, laid[i].y - laid[j].y) < nodeRadius(laid[i]) + nodeRadius(laid[j]) + 8) overlaps.push([laid[i].slug, laid[j].slug]);
  }
  assert.deepEqual(overlaps, [], 'Dense graph must keep node clearance');
  const fit = fitTransform(laid), initial = initialTransform(laid);
  assert.ok(fit.scale > 0 && initial.scale >= 0.4 && initial.scale <= 0.85,
    'Large graphs keep a readable initial scale (≤0.85)');
  console.log(`${count} nodes: ${Math.round(performance.now() - start)} ms, finite positions and no overlaps`);
}
const chainNodes = Array.from({length: 30}, (_, i) => node('chain' + String(i).padStart(2, '0'), 2));
const chainLinks = chainNodes.slice(1).map((node, i) => ({source: chainNodes[i].slug, target: node.slug}));
const chain = layout(chainNodes, chainLinks);
const meanX = chain.reduce((sum, point) => sum + point.x / chain.length, 0), meanY = chain.reduce((sum, point) => sum + point.y / chain.length, 0);
const xx = chain.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0), yy = chain.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0);
const xy = chain.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0);
const spread = Math.hypot(xx - yy, 2 * xy);
assert.ok((xx + yy + spread) / Math.max(1, xx + yy - spread) > 8, 'Chains must retain their elongated topology regardless of orientation');
console.log('Graph grouping, theme anchors, readable initial view, shelves and preserved expansion passed.');
