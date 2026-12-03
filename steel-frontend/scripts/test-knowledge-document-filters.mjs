// Check real filter controls with isolated paginated tag responses.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({
  stdin: {contents: `import React, {useState} from 'react'; import {createRoot} from 'react-dom/client';
    import Filters from './src/components/knowledge/KnowledgeDocumentFilters';
    function App() {
      const [kb, setKb] = useState('first'), [tag, setTag] = useState([]);
      return <><button onClick={()=>{setKb('second');setTag([])}}>切换知识库</button>
        <Filters kbId={kb} state={{allTags: kb === 'first' ? ['opaque-a','opaque-b'] : ['opaque-c'],
          tag, setTag, fileTypes: ['pdf'], fileType: '', status: '', source: '', dateFrom: '', dateTo: '',
          setFileType: ()=>{}, setStatus: ()=>{}, setSource: ()=>{}, setDateFrom: ()=>{}, setDateTo: ()=>{},
          resetFilters: ()=>setTag([]), sort: 'name', setSort: ()=>{}, view: 'list', setView: ()=>{}}}/>
        <output aria-label="已选标签ID">{tag.join(',')}</output></>;
    } createRoot(document.getElementById('root')).render(<App/>);`, resolveDir: process.cwd(), loader: 'tsx'},
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css': 'empty'},
  define: {'process.env.NODE_ENV': '"development"'},
});
const browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], requestedPages = [];
  page.on('pageerror', error => errors.push(error.message));
  let failNext = false, holdFirst = false, releaseHeld;
  const tag = (id, name) => ({id, name, seq_id: 1, color: '', sort_order: 0, count: 1});
  const firstPage = [tag('opaque-a', '热处理'), ...Array.from({length: 999}, (_, index) => tag(`unused-${index}`, `其他标签${index}`))];
  await page.route('http://filters.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<meta charset="utf-8"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if (url.pathname === '/bundle.js') return route.fulfill({contentType: 'text/javascript', body: bundle.outputFiles[0].text});
    if (!url.pathname.endsWith('/tags')) throw new Error(`Unexpected request: ${url.pathname}`);
    const first = url.pathname.includes('/first/'), currentPage = Number(url.searchParams.get('page'));
    requestedPages.push({first, page: currentPage});
    if (first && holdFirst) {
      holdFirst = false;
      await new Promise(resolve => {releaseHeld = resolve;});
    }
    if (failNext) {
      failNext = false;
      return route.fulfill({status: 503, json: {detail: '标签服务暂不可用'}});
    }
    return route.fulfill({json: {success: true, data: {
      total: first ? 1001 : 1, page: currentPage, page_size: 1000,
      data: first ? currentPage === 1 ? firstPage : [tag('opaque-b', '材料')] : [tag('opaque-c', '第二知识库标签')],
    }}});
  });
  await page.goto('http://filters.test/');
  const opener = page.getByLabel('打开文档筛选', {exact: true});
  const panel = page.getByRole('region', {name: '文档筛选条件', exact: true});
  await opener.click();
  await panel.getByRole('checkbox', {name: '材料', exact: true}).waitFor();
  assert.ok(requestedPages.some(item => item.first && item.page === 2), 'a facet beyond the first tag page must be available');
  assert.equal(await panel.getByRole('checkbox').count(), 2);
  assert.equal(await panel.getByText('opaque-a', {exact: true}).count(), 0);
  await panel.getByRole('checkbox', {name: '热处理', exact: true}).check();
  assert.equal(await page.getByLabel('已选标签ID', {exact: true}).innerText(), 'opaque-a');
  await panel.getByLabel('搜索筛选标签', {exact: true}).fill('材料');
  assert.equal(await panel.getByRole('checkbox').count(), 1);
  await panel.getByLabel('搜索筛选标签', {exact: true}).fill('');

  await opener.click();
  failNext = true;
  await opener.click();
  await panel.getByRole('alert').waitFor();
  await panel.getByRole('button', {name: '重试', exact: true}).click();
  await panel.getByRole('checkbox', {name: '材料', exact: true}).waitFor();

  await opener.click();
  holdFirst = true;
  const heldRequest = page.waitForRequest(request => request.url().includes('/first/tags'));
  await opener.click();
  await heldRequest;
  await page.getByRole('button', {name: '切换知识库', exact: true}).click();
  await opener.click();
  await panel.getByRole('checkbox', {name: '第二知识库标签', exact: true}).waitFor();
  const oldResponse = page.waitForResponse(response => response.url().includes('/first/tags'));
  releaseHeld();
  await (await oldResponse).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await panel.getByRole('checkbox', {name: '热处理', exact: true}).count(), 0);
  assert.equal(await panel.getByRole('checkbox', {name: '第二知识库标签', exact: true}).count(), 1);
  assert.deepEqual(errors, []);
  console.log('Document filter label/ID, pagination, retry and stale-response checks passed.');
} finally {await browser.close();}
