// Real browser rendering with isolated HTTP fixtures; no services or user data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {readFileSync, readdirSync} from 'node:fs';
import {build} from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))
  : createRequire(import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({
  stdin: {contents: `import React from 'react'; import {createRoot} from 'react-dom/client';
    import Gallery from './src/components/knowledge/KnowledgeGallery';
    import Activity from './src/components/knowledge/KnowledgeActivity';
    const root=createRoot(document.getElementById('root'));
    window.gallery=()=>root.render(<Gallery kb={{id:'kb'}} onOpenDocument={id=>window.opened=id}/>);
    window.activity=(id='kb')=>root.render(<Activity kb={{id}}/>);
    window.gallery();`, resolveDir: process.cwd(), loader: 'tsx'},
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css': 'empty'},
  define: {'process.env.NODE_ENV': '"development"'},
});
const css = readFileSync(join('dist/assets', readdirSync('dist/assets').find(name => name.endsWith('.css'))), 'utf8');
const image = (id, name = `图片${id}`) => ({
  id: String(id), url: `images/${id}.png`, name, title: '', caption: `说明${id}`, ocr_text: '',
  source_document_id: id > 24 ? 'doc-2' : 'doc-1', source_document_name: id > 24 ? '文档二' : '文档一',
  attributes: {'contain.text': 'none'}, is_enabled: true,
});
const activity = (id, detail = id) => ({id, knowledge_base_id: 'kb', action: 'document.updated', detail, user_id: 1,
  username: '研究员', outcome: 'success', created_at: '2026-10-13T12:00:00Z', target_type: 'document', target_id: null, details: {}});
const browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
try {
  const page = await browser.newPage({viewport: {width: 1200, height: 800}});
  page.setDefaultTimeout(10000);
  const errors = [], galleryRequests = [], activityRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  let failNextPage = true, pendingImage, pendingActivity;
  await page.route('http://knowledge-ui.test/**', async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<link rel="stylesheet" href="/style.css"><div id="root" style="padding:20px"></div><script type="module" src="/bundle.js"></script>'});
    if (url.pathname === '/bundle.js') return route.fulfill({contentType: 'text/javascript', body: bundle.outputFiles[0].text});
    if (url.pathname === '/style.css') return route.fulfill({contentType: 'text/css', body: css});
    if (url.pathname.endsWith('/gallery-config')) return route.fulfill({json: {attributes: [
      {id: 'builtin:caption', source: 'builtin', name: 'caption', label: '说明', usage: {in_searchfield: true}},
      {id: 'builtin:created_at', source: 'builtin', name: 'created_at', label: '创建时间', usage: {in_sortfield: true}},
    ]}});
    if (url.pathname.endsWith('/files')) return route.fulfill({contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="400"><rect width="320" height="400" fill="#eef2ff"/></svg>'});
    if (url.pathname.endsWith('/images/search')) {
      const body = request.postDataJSON();
      assert.equal(request.method(), 'POST'); galleryRequests.push(body);
      if (body.keyword === 'slow') {pendingImage = route; return;}
      if (body.keyword === 'fast') return route.fulfill({json: {images: [image('fast', '最新图片')], total: 1, attributes: []}});
      if (body.document_ids.includes('doc-2')) return route.fulfill({json: {images: [image(25, '筛选图片')], total: 1, attributes: []}});
      if (body.page === 2 && failNextPage) {
        failNextPage = false;
        return route.fulfill({status: 503, json: {detail: '下一页暂不可用'}});
      }
      const start = (body.page - 1) * 24 + 1;
      const images = Array.from({length: Math.max(0, Math.min(24, 50 - start))}, (_, index) => image(start + index));
      return route.fulfill({json: {images, total: 49, attributes: []}});
    }
    if (url.pathname.endsWith('/documents')) return route.fulfill({json: {documents: [
      {id: 'doc-1', paper_name: '文档一'}, {id: 'doc-2', paper_name: '文档二'},
    ], total: 2}});
    if (url.pathname.endsWith('/activity')) {
      activityRequests.push(url);
      if (url.searchParams.get('actor') === 'slow') {pendingActivity = route; return;}
      if (url.pathname.includes('/newkb/')) return route.fulfill({json: {activity: [activity('newkb', '新库活动')], next_cursor: null}});
      if (url.searchParams.get('actor') === 'fast') return route.fulfill({json: {activity: [activity('fast', '最新活动')], next_cursor: null}});
      if (url.searchParams.get('outcome') === 'failed') return route.fulfill({json: {activity: [activity('failed', '失败活动')], next_cursor: null}});
      if (url.searchParams.has('cursor')) return route.fulfill({json: {activity: [activity('next', '下一页活动')], next_cursor: null}});
      return route.fulfill({json: {activity: Array.from({length: 50}, (_, index) => activity(`initial-${index}`, `活动${index}`)), next_cursor: 'next'}});
    }
    if (url.pathname.endsWith('.woff') || url.pathname.endsWith('.woff2')) return route.fulfill({status: 204});
    throw new Error(`Unexpected request: ${request.method()} ${url.pathname}`);
  });
  await page.goto('http://knowledge-ui.test/');
  await page.getByRole('button', {name: '预览图片1', exact: true}).waitFor();
  assert.equal(await page.locator('article').count(), 24);
  await page.evaluate(() => {window.firstCard = document.querySelector('article');});
  await page.getByRole('button', {name: '预览图片1', exact: true}).click();
  await page.getByRole('button', {name: '第24张图片', exact: true}).click();
  await page.getByRole('button', {name: '下一张图片', exact: true}).click();
  await page.getByText('下一张图片加载失败，请重试', {exact: true}).waitFor();
  assert.equal(await page.locator('article').count(), 24, 'append failure must retain loaded cards');
  await page.getByRole('button', {name: '下一张图片', exact: true}).click();
  await page.getByRole('dialog').getByRole('heading', {name: '图片25', exact: true}).waitFor();
  assert.equal(await page.locator('article').count(), 48);
  assert.equal(await page.evaluate(() => window.firstCard === document.querySelector('article')), true);
  await page.keyboard.press('ArrowLeft');
  await page.getByRole('dialog').getByRole('heading', {name: '图片24', exact: true}).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({state: 'hidden'});

  await page.getByLabel('按来源文档筛选').click();
  await page.getByRole('checkbox', {name: '文档二', exact: true}).check();
  await page.getByRole('button', {name: '预览筛选图片', exact: true}).waitFor();
  assert.deepEqual(galleryRequests.at(-1).document_ids, ['doc-2']);
  await page.getByRole('button', {name: '清空选择', exact: true}).click();
  await page.getByLabel('按来源文档筛选').click();
  await page.getByRole('button', {name: '预览图片1', exact: true}).waitFor();
  const oldImageRequest = page.waitForRequest(request => request.postDataJSON()?.keyword === 'slow');
  await page.getByLabel('搜索图片', {exact: true}).fill('slow');
  await oldImageRequest;
  await page.getByLabel('搜索图片', {exact: true}).fill('fast');
  await page.getByRole('button', {name: '预览最新图片', exact: true}).waitFor();
  await pendingImage.fulfill({json: {images: [image('old', '旧图片')], total: 1, attributes: []}}).catch(() => {});
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByRole('button', {name: '预览旧图片', exact: true}).count(), 0);
  assert.equal(await page.locator('article').count(), 1);

  await page.evaluate(() => window.activity());
  await page.getByRole('heading', {name: '活动记录', exact: true}).waitFor();
  await page.getByLabel('操作人', {exact: true}).fill('draft');
  await page.getByText('向下滚动加载更多', {exact: true}).scrollIntoViewIfNeeded();
  await page.getByText('下一页活动', {exact: true}).waitFor();
  assert.equal(activityRequests.find(url => url.searchParams.has('cursor')).searchParams.has('actor'), false, 'draft filters must not leak into pagination');
  await page.getByLabel('操作类型', {exact: true}).selectOption('wiki');
  await page.getByLabel('结果', {exact: true}).selectOption('failed');
  await page.getByText('失败活动', {exact: true}).waitFor();
  const oldActivityRequest = page.waitForRequest(request => new URL(request.url()).searchParams.get('actor') === 'slow');
  await page.getByLabel('操作人', {exact: true}).fill('slow');
  await page.getByRole('button', {name: '查询', exact: true}).click();
  await oldActivityRequest;
  await page.getByLabel('操作人', {exact: true}).fill('fast');
  await page.getByRole('button', {name: '查询', exact: true}).click();
  await page.getByText('最新活动', {exact: true}).waitFor();
  await pendingActivity.fulfill({json: {activity: [activity('old', '旧活动')], next_cursor: null}}).catch(() => {});
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByText('旧活动', {exact: true}).count(), 0);
  await page.evaluate(() => window.activity('newkb'));
  await page.getByText('新库活动', {exact: true}).waitFor();
  assert.equal(await page.getByText('最新活动', {exact: true}).count(), 0);
  assert.deepEqual(errors, []);
  console.log('Gallery and activity browser checks passed: continuous pages, viewer retry, document filters, stale responses and applied-filter pagination.');
} finally {await browser.close();}
