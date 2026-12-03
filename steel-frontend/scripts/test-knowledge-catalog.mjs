// Exercise sorting, grouping and live space filtering on the real workspace.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
    import Workspace from './src/components/knowledge/KnowledgeWorkspace';
    import {AuthProvider} from './src/context/AuthContext';
    createRoot(document.getElementById('root')).render(<AuthProvider><Workspace onOpenSidebar={()=>{}}/></AuthProvider>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [{ name: 'worker-test', setup(build) {
    build.onResolve({ filter: /\?worker&url$/ }, args => ({ path: args.path, namespace: 'worker' }));
    build.onLoad({ filter: /.*/, namespace: 'worker' }, () => ({ contents: 'export default "/worker.js"' }));
  } }],
});
const base = { kind: 'document', access_mode: 'private', storage_folder: 'source', description: '',
  document_count: 0, image_count: 0, chunk_count: 0, faq_count: 0, can_write: true, can_manage: true,
  is_mine: true, access_source: 'owner', shared_spaces: [], updated_at: '2026-10-01', processing: {} };
const grant = { id: 'space', name: '材料研发', permission: 'viewer' };
let bases = [
  {...base, id: 'z', name: 'Z资料', document_count: 2, updated_at: '2026-10-09', last_visited: '2026-10-08'},
  {...base, id: 'a', name: 'A资料', document_count: 9, updated_at: '2026-10-01', last_visited: '2026-10-07', shared_spaces: [grant]},
  {...base, id: 'p', name: '置顶资料', pinned: true},
  {...base, id: 's', name: '空间资料', is_mine: false, can_write: false, can_manage: false, access_source: 'space', shared_spaces: [grant], creator_name: '研究员'},
  {...base, id: 'e', name: '可编辑资料', is_mine: false, can_manage: false, access_source: 'member'},
  {...base, id: 'r', name: '只读资料', is_mine: false, can_write: false, can_manage: false, access_source: 'member'},
  {...base, id: 'public', name: '公开资料', is_mine: false, can_write: false, can_manage: false, access_source: 'public', access_mode: 'public'},
];
const browser = await chromium.launch({ headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? { executablePath: process.env.KNOWLEDGE_TEST_CHROME } : {}) });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://catalog.test/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/bundle.js"></script>' });
    if (path === '/bundle.js') return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text });
    if (path === '/api/knowledge-workspace') return route.fulfill({ json: { knowledge_bases: bases } });
    if (path === '/api/auth/me') return route.fulfill({json: {authenticated:true,username:'tester',role:'user'}});
    if (path.endsWith('/storage-usage')) return route.fulfill({json: {scope_type: 'account', scope_id: '1', used_bytes: 0, quota_bytes: 10737418240, reserved_bytes: 0, available_bytes: 10737418240, revision: 1, can_manage: false, measurement: 'active_originals_and_source_history'}});
    if (path === '/api/knowledge-spaces') return route.fulfill({ json: { spaces: [{id: 'space', name: '材料研发', owner_user_id: 1, role: 'viewer'}] } });
    if (path.endsWith('/preference') && request.method() === 'PATCH') {
      const id = path.split('/')[3];
      bases = bases.map(kb => kb.id === id ? {...kb, ...request.postDataJSON()} : kb);
      return route.fulfill({ json: {ok: true} });
    }
    throw new Error(`Unexpected request: ${request.method()} ${path}`);
  });
  await page.goto('http://catalog.test/');
  await page.getByRole('heading', {name: 'Z资料', exact: true}).waitFor();
  const ownSection = page.locator('details').filter({has: page.locator('summary', {hasText: /^我创建的/})});
  const ownNames = () => ownSection.getByRole('heading').allTextContents();
  assert.deepEqual(await ownNames(), ['Z资料', 'A资料']);
  await page.getByLabel('知识库排序', {exact: true}).selectOption('name');
  assert.deepEqual(await ownNames(), ['A资料', 'Z资料']);
  await page.getByLabel('知识库排序', {exact: true}).selectOption('count');
  assert.deepEqual(await ownNames(), ['A资料', 'Z资料']);
  await page.getByLabel('知识库排序', {exact: true}).selectOption('updated');
  assert.deepEqual(await ownNames(), ['Z资料', 'A资料']);
  await page.getByRole('button', {name: /^最近/}).click();
  assert.deepEqual(await ownNames(), ['Z资料', 'A资料']);
  await page.getByLabel('知识库排序', {exact: true}).selectOption('name');
  assert.deepEqual(await ownNames(), ['A资料', 'Z资料'], 'name sorting must also work in recent view');
  await page.getByRole('button', {name: /^全部/}).click();
  await page.getByLabel('知识库排序', {exact: true}).selectOption('updated');
  assert.equal(await page.getByText('公开知识库', {exact: true}).count(), 1);
  await page.locator('summary').filter({hasText: /^空间 · 其他成员/}).waitFor();

  await page.getByLabel('知识库空间筛选', {exact: true}).selectOption('space');
  await page.getByRole('heading', {name: 'Z资料', exact: true}).waitFor({state: 'hidden'});
  assert.deepEqual(await page.locator('article h2').allTextContents(), ['A资料', '空间资料']);
  await page.locator('summary').filter({hasText: /^我共享的/}).waitFor();
  await page.locator('summary').filter({hasText: /^材料研发 · 其他成员/}).waitFor();
  await page.getByLabel('搜索知识库', {exact: true}).fill('空间');
  assert.deepEqual(await page.locator('article h2').allTextContents(), ['空间资料']);
  await page.getByLabel('搜索知识库', {exact: true}).fill('');
  await page.getByLabel('知识库空间筛选', {exact: true}).selectOption('');
  await page.getByRole('heading', {name: 'Z资料', exact: true}).waitFor();
  await ownSection.locator('summary').first().click();
  assert.equal(await ownSection.getAttribute('open'), null);
  await page.getByRole('button', {name: '收藏只读资料', exact: true}).click();
  await page.getByRole('button', {name: '取消收藏只读资料', exact: true}).waitFor();
  assert.equal(await ownSection.getAttribute('open'), null, 'refresh must retain section collapse');
  assert.deepEqual(errors, []);
  console.log('Knowledge catalog browser checks passed.');
} finally { await browser.close(); }
