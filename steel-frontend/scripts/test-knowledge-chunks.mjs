// Isolated UI lifecycle checks; all chunk APIs are served by in-memory fixtures.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from './knowledge-test-build.mjs';

const require = createRequire(import.meta.url);
const { chromium } = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright') : require('playwright');
const bundle = await build({
  stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import Chunks from './src/components/knowledge/KnowledgeChunks'; createRoot(document.getElementById('root')).render(<Chunks kb={{id:'kb',can_write:!location.search.includes('readonly')}} document={{id:'doc'}}/>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [{name: 'vite-worker-test', setup(build) {build.onResolve({filter: /\?worker&url$/}, args => ({path: args.path, namespace: 'worker'}));build.onLoad({filter: /.*/, namespace: 'worker'}, () => ({contents: 'export default "/worker.js"'}));}}],
});
const chunk = { id: 1, content: 'Chunk evidence', header_path: 'Heading', revision: 0, content_revision: 0, is_enabled: true, generated_questions: [] };
const requests = [];
let failGeneration = false;
let deleted = false, failDeletion = false;
const server = createServer(async (req, res) => {
  if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (req.url.startsWith('/api/')) {
    let raw = ''; for await (const part of req) raw += part;
    const body = raw ? JSON.parse(raw) : {};
    const url = new URL(req.url, 'http://fixture');
    requests.push({ method: req.method, path: url.pathname, body });
    res.setHeader('Content-Type', 'application/json');
    const json = value => res.end(JSON.stringify(value));
    if (req.method === 'GET') return json({ chunks: deleted ? [] : [chunk], total: deleted ? 0 : 1, snapshot: 'a'.repeat(64) });
    if (req.method === 'DELETE' && !url.pathname.includes('/questions/')) {
      if (failDeletion) { res.statusCode = 502; return json({ detail: '向量索引删除失败，分块正文未删除' }); }
      deleted = true; return json({ deleted: 1 });
    }
    if ((body.expected_revision ?? Number(url.searchParams.get('expected_revision'))) !== chunk.revision) { res.statusCode = 409; return json({ detail: '分块已被修改，请刷新后重试' }); }
    if (url.pathname.endsWith('/regenerate')) {
      if (failGeneration) { res.statusCode = 502; return json({ detail: '生成失败，原有问题未修改' }); }
      chunk.generated_questions = [{ id: 'generated', question: 'Generated from evidence?', content_revision: chunk.content_revision }];
    } else if (url.pathname.endsWith('/questions')) {
      chunk.generated_questions.push({ id: 'manual', question: body.question, content_revision: chunk.content_revision });
    } else if (url.pathname.includes('/questions/')) {
      if (req.method === 'DELETE') chunk.generated_questions = [];
      else chunk.generated_questions[0] = { ...chunk.generated_questions[0], question: body.question, content_revision: chunk.content_revision };
    } else {
      if (body.content !== undefined) { chunk.content = body.content; chunk.content_revision++; }
      if (body.is_enabled !== undefined) chunk.is_enabled = body.is_enabled;
    }
    chunk.revision++;
    return json({ ok: true, chunk });
  }
  res.setHeader('Content-Type', 'text/html');
  res.end('<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="/bundle.js"></script>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? { executablePath: process.env.KNOWLEDGE_TEST_CHROME } : {}) });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => dialog.accept());
  const url = `http://127.0.0.1:${server.address().port}`;
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto(url);
  await button('停用分块').click(); await button('启用分块').waitFor();
  assert.equal(chunk.is_enabled, false);
  await button('添加问题').click(); await page.getByLabel('分块问题', { exact: true }).fill('Manual question?');
  await button('保存问题').click(); await page.getByText('Manual question?', { exact: true }).waitFor();
  await button('编辑问题').click(); await page.getByLabel('分块问题', { exact: true }).fill('Edited question?');
  await button('保存问题').click(); await page.getByText('Edited question?', { exact: true }).waitFor();
  await button('编辑').click(); await page.getByLabel('分块正文', { exact: true }).fill('Updated evidence');
  await button('保存').click(); await page.getByText('正文已更新，请检查或重新生成', { exact: true }).waitFor();
  assert.equal(chunk.is_enabled, false, 'content editing preserves disabled state');
  failGeneration = true;
  await button('重新生成问题').click();
  await page.getByRole('dialog', {name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();
  await page.getByRole('alert').getByText('生成失败，原有问题未修改', { exact: true }).waitFor();
  assert.equal(chunk.generated_questions[0].question, 'Edited question?');
  failGeneration = false;
  await button('重新生成问题').click();
  await page.getByRole('dialog', {name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();
  await page.getByText('Generated from evidence?', { exact: true }).waitFor();
  assert.equal(await page.getByText('正文已更新，请检查或重新生成', { exact: true }).count(), 0);
  await button('删除问题').click();
  await page.getByRole('dialog', {name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();
  await page.getByText('暂无分块问题', { exact: true }).waitFor();
  assert.equal(chunk.generated_questions.length, 0);
  await button('启用分块').click(); await button('停用分块').waitFor();
  await button('添加问题').click(); await page.getByLabel('分块问题', { exact: true }).fill('Keep on conflict?');
  chunk.revision++;
  await button('保存问题').click(); await page.getByRole('alert').getByText('分块已被修改，请刷新后重试', { exact: true }).waitFor();
  assert.equal(await page.getByLabel('分块问题', { exact: true }).inputValue(), 'Keep on conflict?');
  await page.goto(url + '/?readonly');
  await page.getByText('Updated evidence', { exact: true }).waitFor();
  for (const name of ['停用分块', '启用分块', '添加问题', '编辑问题', '删除问题', '重新生成问题', '编辑', '删除分块', '清空文档分块']) assert.equal(await button(name).count(), 0);
  await page.goto(url);
  await button('删除分块').click();
  const confirm = page.getByRole('dialog', { name: '确认删除分块', exact: true });
  await confirm.getByRole('button', { name: '取消', exact: true }).click();
  assert.equal(deleted, false, 'opening and cancelling confirmation must not delete');
  failDeletion = true;
  await button('删除分块').click();
  await confirm.getByRole('button', { name: '确认删除', exact: true }).click();
  await confirm.getByRole('alert').waitFor();
  assert.equal(deleted, false);
  failDeletion = false;
  await confirm.getByRole('button', { name: '确认删除', exact: true }).click();
  await page.getByText('暂无匹配分块', { exact: true }).waitFor();
  assert.equal(deleted, true);
  deleted = false;
  await page.reload();
  await button('清空文档分块').click();
  await page.getByRole('dialog', { name: '确认清空文档分块', exact: true }).getByRole('button', { name: '确认删除', exact: true }).click();
  await page.getByText('暂无匹配分块', { exact: true }).waitFor();
  assert.ok(requests.some(request => request.method === 'DELETE' && request.path.endsWith('/chunks')));
  assert.ok(requests.some(request => request.method === 'PUT' && request.body.is_enabled === false && request.body.expected_revision === 0));
  assert.deepEqual(errors, []);
  console.log('Chunk browser lifecycle passed: enablement, questions, stale markers, deletion confirmation/cancel/failure/retry, clear, read-only controls.');
} finally { await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
