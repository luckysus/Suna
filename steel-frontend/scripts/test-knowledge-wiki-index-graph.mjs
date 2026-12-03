// Browser fixtures only: never connects to user databases or model providers.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';
const require = process.env.KNOWLEDGE_TEST_NODE_MODULES ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({stdin: {contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
  import Index from './src/components/knowledge/KnowledgeWikiIndex'; import Graph from './src/components/knowledge/KnowledgeGraph';
  import {AppSettingsProvider} from './src/context/AppSettingsContext';
  import {AuthProvider} from './src/context/AuthContext';
  const root=createRoot(document.getElementById('root')); window.graph=()=>root.render(<AuthProvider><AppSettingsProvider><Graph kb={{id:'kb'}}/></AppSettingsProvider></AuthProvider>);
  root.render(<AuthProvider><AppSettingsProvider><Index kbId="kb" onOpen={id=>window.opened=id}/></AppSettingsProvider></AuthProvider>);`, resolveDir: process.cwd(), loader: 'tsx'},
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css': 'empty'}, define: {'process.env.NODE_ENV': '"development"'},
  plugins: [{name: 'vite-worker-test', setup(build) {build.onResolve({filter: /\?worker&url$/}, args => ({path: args.path, namespace: 'worker'}));build.onLoad({filter: /.*/, namespace: 'worker'}, () => ({contents: 'export default "/worker.js"'}));}}]});
const browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
let page;
const errors = [], requests = [];
try {
  page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  const node = (slug, title) => ({id: slug, slug, title, page_type: 'concept', link_count: 1});
  const a = node('a', '已有页面'), b = node('b', '远端命中'), c = node('c', '新增邻居');
  const overview = [a, node('d', '本地关联'), node('e', '热处理'), node('f', '淬火'),
    {...node('orphan', '无链接样例'), link_count: 0}, {...node('offscreen', '未加载关联样例'), link_count: 9}];
  const overviewEdges = [{source: 'a', target: 'd'}, {source: 'd', target: 'a'}, {source: 'e', target: 'f'}];
  let fail = false, large = false;
  await page.route('http://wiki.test/**', async route => {
    const url = new URL(route.request().url());requests.push(url.pathname + url.search);
    const json = value => route.fulfill({json: value});
    if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if (url.pathname === '/bundle.js') return route.fulfill({contentType: 'text/javascript', body: bundle.outputFiles[0].text});
    if (url.pathname === '/api/auth/me') return json({authenticated: false});
    if (url.pathname.endsWith('/wiki-index')) {
      const last = url.searchParams.get('offset') === '20';
      return json({groups: [{type: 'concept', total: 21, items: [{...(last ? b : a), summary: '摘要'}], next_offset: last ? null : 20}]});
    }
    if (url.pathname.endsWith('/wiki-graph-search')) return json({pages: [b], total: 1, next_offset: null});
    const selected = [a, b, c].find(node => url.pathname.endsWith('/wiki/' + node.id));
    if (selected) return json({...selected, revision: 1, summary: '', content: '', sources: [], backlinks: []});
    if (url.pathname.endsWith('/wiki-graph')) {
      if (fail) return route.fulfill({status: 500, json: {detail: '展开失败'}});
      if (large) {
        const nodes = Array.from({length: 1500}, (_, index) => node('large' + index, '大图页面 ' + index));
        const edges = nodes.slice(1).map((page, index) => ({source: nodes[index].slug, target: page.slug}));
        return json({nodes, edges, meta: {mode: 'overview', total: nodes.length, returned: nodes.length, truncated: false}});
      }
      const expansion = url.searchParams.has('center');
      return json({nodes: expansion ? [b, c] : overview, edges: expansion ? [{source: 'b', target: 'c'}] : overviewEdges, meta: {mode: expansion ? 'ego' : 'overview', center: url.searchParams.get('center'), total: expansion ? 2 : 600, returned: expansion ? 2 : overview.length, truncated: !expansion}});
    }
    throw new Error(`Unexpected request ${url}`);
  });
  await page.goto('http://wiki.test/');
  await page.getByRole('button', {name: '从索引打开 已有页面'}).waitFor();
  const category = page.getByRole('region', {name: '概念分类', exact: true});
  const more = category.getByRole('button', {name: '加载更多', exact: true});
  if (await more.count()) await more.scrollIntoViewIfNeeded();
  await page.getByRole('button', {name: '从索引打开 远端命中'}).click();
  assert.equal(await page.evaluate(() => window.opened), 'b');
  assert.ok(requests.some(url => url.includes('wiki-index') && url.includes('types=concept') && url.includes('offset=20')));
  assert.equal(await page.getByRole('button', {name: '从索引打开 已有页面'}).count(), 1, 'scroll pagination appends instead of replacing prior pages');
  await page.evaluate(() => window.graph());
  const original = page.getByRole('button', {name: '聚焦 已有页面', exact: true});
  await original.waitFor();
  await page.getByRole('combobox', {name: '搜索Wiki图谱'}).fill('远端');
  await page.getByRole('option', {name: '远端命中', exact: true}).click();
  await page.getByRole('button', {name: '聚焦 新增邻居', exact: true}).waitFor();
  assert.equal(await original.count(), 0, 'search pivots from overview to a replaced ego graph');
  await page.getByRole('button', {name: '返回全库概览', exact: true}).waitFor();
  await page.getByRole('button', {name: '聚焦 新增邻居', exact: true}).locator('circle[fill]:not([fill="none"])').first().click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('heading', {name: '新增邻居', exact: true}).last().waitFor();
  await Promise.all([
    page.waitForResponse(response => {const url = new URL(response.url());return url.pathname.endsWith('/wiki-graph') && url.searchParams.get('center') === 'c';}),
    drawer.getByRole('button', {name: '切换为中心', exact: true}).click(),
  ]);
  assert.equal(await page.locator('svg g[role="button"]').count(), 2, 'pivot replaces the previous ego graph');
  assert.equal(await page.locator('svg line').count(), 1);

  await drawer.getByRole('button', {name: '关闭', exact: true}).click();
  await Promise.all([
    page.waitForResponse(response => {const url = new URL(response.url());return url.pathname.endsWith('/wiki-graph') && url.searchParams.get('center') === 'c' && url.searchParams.get('depth') === '2';}),
    page.getByRole('group', {name: '展开跳数'}).getByRole('button', {name: '2', exact: true}).click(),
  ]);
  fail = true;
  await page.getByRole('button', {name: '聚焦 远端命中', exact: true}).locator('circle[fill]:not([fill="none"])').first().click();
  await drawer.getByRole('button', {name: '切换为中心', exact: true}).click();
  await page.getByRole('alert').filter({hasText: '展开失败'}).waitFor();
  assert.equal(await page.locator('svg g[role="button"]').count(), 2, 'a failed pivot keeps the last graph visible');

  fail = false;
  await page.getByRole('button', {name: '返回全库概览', exact: true}).click();
  await original.waitFor();
  const graph = page.locator('svg[aria-label="Wiki节点与关系"]');
  const transform = () => graph.locator(':scope > g').getAttribute('transform');
  const settle = async () => {
    await page.evaluate(() => {window.settledTransform = undefined;});
    await page.waitForFunction(() => {
      const value = document.querySelector('svg[aria-label="Wiki节点与关系"] > g')?.getAttribute('transform');
      if (window.settledTransform !== value) {window.settledTransform = value; window.transformChangedAt = performance.now(); return false;}
      return performance.now() - window.transformChangedAt > 150;
    });
  };
  await original.press(' ');
  await drawer.getByRole('heading', {name: '已有页面', exact: true}).last().waitFor();
  await settle();
  const beforeFocus = await transform();
  await page.getByRole('button', {name: '聚焦分组 已有页面', exact: true}).press('Enter');
  const groups = page.getByRole('combobox', {name: '切换图谱分组'});
  await groups.waitFor();
  assert.equal(await drawer.count(), 0, 'group focus closes the reader and clears selection');
  assert.equal(await original.getAttribute('aria-pressed'), 'false');
  await settle();
  assert.notEqual(await transform(), beforeFocus);
  await groups.selectOption('linked:e');
  await settle();
  assert.equal(await groups.inputValue(), 'linked:e');
  await page.keyboard.press('Escape');
  await groups.waitFor({state: 'detached'});
  await settle();
  assert.equal(await transform(), beforeFocus, 'switching groups and Esc restore the exact original viewport');
  assert.equal(await graph.locator('line').count(), 2, 'opposite directions render one line');
  assert.equal(await graph.locator('line[marker-start][marker-end]').count(), 1);

  await page.getByRole('button', {name: '隐藏无链接页面（1）', exact: true}).click();
  await page.getByRole('button', {name: '聚焦 无链接样例', exact: true}).waitFor({state: 'detached'});
  await page.getByRole('button', {name: '聚焦 未加载关联样例', exact: true}).waitFor();
  await page.getByRole('button', {name: '显示无链接页面（1）', exact: true}).click();
  await page.getByRole('button', {name: '聚焦 无链接样例', exact: true}).waitFor();
  for (const title of ['摘要', '实体', '概念', '索引', '综合', '对比']) await page.getByRole('checkbox', {name: title, exact: true}).uncheck();
  await page.getByText('请选择至少一种页面类型', {exact: true}).waitFor();
  await page.getByRole('checkbox', {name: '概念', exact: true}).check();
  await original.waitFor();
  await settle();
  const mainCircle = original.locator('circle[fill]:not([fill="none"])').first();
  await mainCircle.scrollIntoViewIfNeeded();
  const beforeDrag = await mainCircle.getAttribute('cx'), box = await mainCircle.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 25, {steps: 6});
  await page.mouse.up();
  assert.notEqual(await mainCircle.getAttribute('cx'), beforeDrag, 'dragging updates coordinates');
  assert.equal(await drawer.count(), 0, 'dragging a node must not open its reader');

  large = true;
  await page.evaluate(() => {
    window.inputPulses = 0;
    window.pulseTimer = setInterval(() => {window.inputPulses++;}, 10);
  });
  await page.getByRole('button', {name: '刷新图谱', exact: true}).click();
  await page.waitForFunction(() => document.querySelectorAll('svg g[aria-label^="聚焦 "]').length === 1500);
  assert.ok(await page.evaluate(() => window.inputPulses) > 5, 'dense layout must yield to the event loop');
  await page.evaluate(() => clearInterval(window.pulseTimer));
  assert.deepEqual(errors, []);
  console.log('Wiki index/search/ego, group switch/Esc, bidirectional edges, filtering, node dragging and responsive 1500-node layout passed.');
} catch (error) {
  console.error(JSON.stringify({errors, requests, text: await page?.locator('body').innerText()}));
  throw error;
} finally {await browser.close();}
