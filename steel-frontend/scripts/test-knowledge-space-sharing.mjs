// Real components + isolated API fixtures; no application server or user database.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { contents: `import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';
    import Sharing from './src/components/knowledge/KnowledgeSharing';
    function Fixture() {
      const [kb,setKb]=useState({id:'kb',name:'耐磨钢',access_mode:'private',can_manage:true,is_mine:true});
      return <Sharing kb={kb} onUpdated={async()=>{const r=await fetch('/fixture/kb');setKb(await r.json());}}
        onOpenKnowledgeBase={id=>{window.openedKnowledgeBase=id;}}/>;
    }
    createRoot(document.getElementById('root')).render(<Fixture/>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"development"' },
});
const browser = await chromium.launch({ headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? { executablePath: process.env.KNOWLEDGE_TEST_CHROME } : {}) });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], mutations = [];
  page.on('pageerror', error => errors.push(error.message));
  const kb = { id: 'kb', name: '耐磨钢', access_mode: 'private', can_manage: true, is_mine: true };
  const space = { id: 'space', name: '研究空间', owner_user_id: 1, role: 'admin' };
  let permission = null;
  let members = [{ user_id: 1, username: 'owner', role: 'admin' }, { user_id: 2, username: 'researcher', role: 'viewer' }];
  let failRemoval = true;
  let releaseRemoval;
  const pendingRemoval = new Promise(resolve => { releaseRemoval = resolve; });
  await page.route('http://sharing.test/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname, method = request.method();
    const json = value => route.fulfill({ json: value });
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/bundle.js"></script>' });
    if (path === '/bundle.js') return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text });
    if (path === '/fixture/kb') return json(kb);
    const data = request.postData() ? request.postDataJSON() : null;
    if (method !== 'GET') mutations.push({ path, method, data });
    if (path === '/api/knowledge-spaces' && method === 'GET') return json({ spaces: [space] });
    if (path === '/api/knowledge-spaces/space/members') {
      if (method === 'PUT') { members.find(m => m.username === data.username).role = data.role; return json({ ok: true }); }
      return json({ members });
    }
    if (path === '/api/knowledge-spaces/space/members/2' && method === 'DELETE') {
      if (failRemoval) { failRemoval = false; return route.fulfill({ status: 503, json: { detail: '移除失败，请重试' } }); }
      await pendingRemoval;
      members = members.filter(m => m.user_id !== 2);
      return json({ ok: true });
    }
    if (path === '/api/knowledge-spaces/space/knowledge-bases') return json({ knowledge_bases: permission ? [{ id: 'kb', name: kb.name, permission }] : [] });
    if (path === '/api/knowledge-workspace/kb/space-shares') return json({ shares: permission ? [{ space_id: 'space', space_name: space.name, permission }] : [] });
    if (path === '/api/knowledge-workspace/kb/space-shares/space') {
      if (method === 'PUT') permission = data.permission;
      else if (method === 'DELETE') permission = null;
      else throw new Error(`Unexpected share method: ${method}`);
      return json({ ok: true });
    }
    if (path === '/api/literature/knowledge-bases/kb/sharing' && method === 'PATCH') { kb.access_mode = data.access_mode; return json({ ok: true }); }
    throw new Error(`Unexpected request: ${method} ${path}`);
  });
  await page.goto('http://sharing.test/');
  // Public/private sharing remains present and uses its existing confirmation.
  await page.getByRole('button', { name: '设为公开', exact: true }).click();
  const visibility = page.getByRole('dialog', { name: '确认更改共享范围' });
  await visibility.getByRole('button', { name: '确认更改', exact: true }).click();
  await visibility.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '设为私有', exact: true }).waitFor();
  assert.equal(kb.access_mode, 'public');
  const target = page.getByRole('combobox', { name: '共享目标空间', exact: true });
  await target.selectOption('space');
  await page.getByText('researcher · viewer', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: '知识库共享权限', exact: true }).selectOption('editor');
  await page.getByRole('button', { name: '共享到空间 / 更新权限', exact: true }).click();
  await page.getByText('研究空间 · editor', { exact: true }).waitFor();
  assert.deepEqual(mutations.at(-1), { path: '/api/knowledge-workspace/kb/space-shares/space', method: 'PUT', data: { permission: 'editor' } });
  await page.getByRole('button', { name: '打开', exact: true }).click();
  assert.equal(await page.evaluate(() => window.openedKnowledgeBase), 'kb');
  await page.getByRole('combobox', { name: '耐磨钢共享权限', exact: true }).selectOption('viewer');
  await page.getByText('研究空间 · viewer', { exact: true }).waitFor();
  assert.equal(permission, 'viewer');
  assert.equal(await page.getByRole('dialog').count(), 0);

  // Opening/canceling a destructive dialog must not send a request.
  for (const [button, title] of [['撤销共享', '确认撤销共享'], ['移出空间', '确认移出空间']]) {
    const before = mutations.length;
    await page.getByRole('button', { name: button, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: title, exact: true });
    await dialog.waitFor();
    assert.match(await dialog.textContent(), /耐磨钢.*研究空间/);
    assert.equal(mutations.length, before);
    await dialog.getByRole('button', { name: '取消', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(mutations.length, before);
    await page.getByRole('button', { name: button, exact: true }).click();
    await dialog.getByRole('button', { name: '确认', exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByText('暂无共享知识库', { exact: true }).waitFor();
    assert.equal(mutations.length, before + 1);
    assert.deepEqual(mutations.at(-1), { path: '/api/knowledge-workspace/kb/space-shares/space', method: 'DELETE', data: null });
    await page.getByRole('button', { name: '共享到空间 / 更新权限', exact: true }).click();
    await page.getByRole('button', { name: '移出空间', exact: true }).waitFor();
  }

  await page.getByRole('textbox', { name: '成员用户名', exact: true }).fill('researcher');
  await page.getByRole('combobox', { name: '空间成员角色', exact: true }).selectOption('editor');
  await page.getByRole('button', { name: '添加 / 更新成员', exact: true }).click();
  await page.getByText('researcher · editor', { exact: true }).waitFor();
  assert.equal(await page.getByRole('dialog').count(), 0);
  const before = mutations.length;
  const remove = page.getByRole('button', { name: '移除成员', exact: true });
  await remove.click();
  const dialog = page.getByRole('dialog', { name: '确认移除成员', exact: true });
  await dialog.waitFor();
  assert.match(await dialog.textContent(), /researcher.*研究空间/);
  assert.equal(mutations.length, before);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(mutations.length, before);
  await remove.click();
  await dialog.getByRole('button', { name: '确认', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: '移除失败，请重试' }).waitFor();
  assert.equal(members.length, 2);
  // Retry stays in the dialog; pending requests disable confirmation and dismissal.
  await dialog.getByRole('button', { name: '确认', exact: true }).click();
  await dialog.getByRole('button', { name: '处理中…', exact: true }).waitFor();
  assert.ok(await dialog.getByRole('button', { name: '处理中…', exact: true }).isDisabled());
  await page.keyboard.press('Escape');
  assert.ok(await dialog.isVisible());
  releaseRemoval();
  await dialog.waitFor({ state: 'hidden' });
  await remove.waitFor({ state: 'hidden' });
  assert.deepEqual(members.map(m => m.username), ['owner']);
  assert.equal(mutations.length, before + 2);
  assert.deepEqual(mutations.at(-1), { path: '/api/knowledge-spaces/space/members/2', method: 'DELETE', data: null });
  assert.deepEqual(errors, []);
  console.log('Space sharing passed: integration, roles, navigation, revoke/remove confirmation, cancel, failure/retry and pending-request protection.');
} finally {
  await browser.close();
}
