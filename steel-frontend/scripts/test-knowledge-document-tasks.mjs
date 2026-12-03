// Isolated API fixtures exercise task status and controls without user data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({stdin: {contents: `import React from 'react';import {createRoot} from 'react-dom/client';import Stages from './src/components/knowledge/KnowledgeDocumentStages';
  const root=createRoot(document.getElementById('root'));window.updates=0;window.mount=()=>root.render(<Stages kb={{id:'kb',can_write:true}} document={{id:'doc'}} onUpdated={async()=>{window.updates++}}/>);window.mount();`, resolveDir: process.cwd(), loader: 'tsx'},
  bundle: true, write: false, format: 'esm', jsx: 'automatic', define: {'process.env.NODE_ENV': '"development"'}});
const browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
try {
  const page = await browser.newPage();
  const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  const task = (kind, state, can_retry, can_cancel) => ({kind, job_id: kind, status: 'running', state, stage: 'postprocess.extract', progress_current: 2, progress_total: 5, error: '', can_retry, can_cancel});
  const result = {document_id: 'doc', status: 'completed', stages: [], tasks: [task('parse', 'queued', true, true), task('wiki', 'active', false, true)], stall_state: 'active', last_activity_at: '2000-01-01', can_recover_document: false};
  await page.route('http://stages.test/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if (url.pathname === '/bundle.js') return route.fulfill({contentType: 'text/javascript', body: bundle.outputFiles[0].text});
    if (url.pathname.endsWith('/stages')) return route.fulfill({json: result});
    if (url.pathname.endsWith('/processing-trace')) return route.fulfill({json: {spans: [], total: 0, next_offset: null, lifecycle: null, current_attempt: 1, selected_attempt: 1, attempt_status: 'running', main_stages_completed: 0, counts: {}, watermark: '', started_at: null, finished_at: null, stages: []}});
    requests.push(url.pathname + url.search);
    assert.equal(route.request().method(), 'POST');
    if (url.pathname.endsWith('/retry-processing')) result.tasks[0] = task('parse', 'active', false, true);
    else if (url.pathname.endsWith('/transfers/wiki/cancel')) result.tasks[1] = task('wiki', 'cancelled', true, false);
    else if (url.pathname.endsWith('/cancel-parse')) result.tasks[0] = task('parse', 'cancelling', false, false);
    else throw new Error('Unexpected request ' + url);
    return route.fulfill({json: {ok: true}});
  });
  await page.goto('http://stages.test/');
  const parse = page.getByRole('group', {name: '解析任务', exact: true});
  const wiki = page.getByRole('group', {name: 'Wiki任务', exact: true});
  await page.getByText('排队中', {exact: true}).waitFor();
  assert.equal(await page.getByText(/超过 20 分钟/).count(), 0, 'queue age alone must not show a stall');
  await parse.getByRole('button', {name: '继续处理', exact: true}).click();
  await parse.getByText('执行中', {exact: true}).waitFor();
  await wiki.getByRole('button', {name: '停止Wiki任务', exact: true}).click();
  await wiki.getByText('已停止', {exact: true}).waitFor();
  await parse.getByRole('button', {name: '停止解析', exact: true}).click();
  await parse.getByText('正在停止', {exact: true}).waitFor();
  assert.ok(requests.some(path => path.endsWith('/retry-processing?job_id=parse')));
  assert.ok(requests.some(path => path.endsWith('/transfers/wiki/cancel')));
  assert.ok(requests.some(path => path.endsWith('/cancel-parse?job_id=parse')));
  assert.equal(await page.evaluate(() => window.updates), 3);
  assert.deepEqual(errors, []);
  console.log('Document queue status, retry, Wiki stop and parse stop passed.');
} finally {await browser.close();}
