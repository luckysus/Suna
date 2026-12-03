// Real settings components and providers; all HTTP and accounts are isolated fixtures.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';

const require = createRequire(import.meta.url);
const { chromium } = process.env.COMPOSER_TEST_NODE_MODULES
  ? createRequire(join(process.env.COMPOSER_TEST_NODE_MODULES, '_resolve.cjs'))('playwright') : require('playwright');
const bundle = await build({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';
import {AuthProvider,useAuth} from './src/context/AuthContext';
import MemorySettingsPanel from './src/components/profile/MemorySettingsPanel';
import ProfileModelManager from './src/components/profile/ProfileModelManager';
import MemberMemorySwitch from './src/components/agent/MemberMemorySwitch';
import AgentMemoryDetails from './src/components/agent/AgentMemoryDetails';
import {ProfileTabs} from './src/components/profile/ProfileTabs';
function Harness(){
 const [tab,setTab]=useState('memory'),[member,setMember]=useState(false); const auth=useAuth();
 window.signIn=username=>auth.markLoggedIn({username});
 if(!auth.isAuthenticated) return null;
 return <div className='mx-auto max-w-4xl space-y-5 p-5'>
  <ProfileTabs profileTab={tab} setProfileTab={setTab} isSecurityAdmin={false} isComputeAdmin={false}/>
  <button onClick={()=>setMember(value=>!value)}>成员设置</button>
  {member ? <MemberMemorySwitch memberId='production_data_agent'/> : <>
    {tab==='memory' && <MemorySettingsPanel/>}
    {tab==='model' && <ProfileModelManager/>}
  </>}
  <div className='flex'><AgentMemoryDetails events={[{phase:'memory_recalled',payload_summary:{memories:[{id:'used',content:'先给结论',kind:'preference',origin:'explicit'}]}}]}/></div>
 </div>;
}
createRoot(document.getElementById('root')).render(<AuthProvider><Harness/></AuthProvider>);
` }, bundle: true, write: false, format: 'esm', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' } });
const css = (await postcss([tailwindcss()]).process(await readFile('src/index.css', 'utf8'), { from: 'src/index.css' })).css;
const browser = await chromium.launch({ headless: true, channel: process.env.COMPOSER_TEST_BROWSER_CHANNEL || undefined });
const errors = [], requests = [], records = new Map(), history = new Map();
const defaults = { enabled: false, write_mode: 'explicit_only', max_items: 200, vector_recall: true, embedding_model_id: '',
  extract_model_id: '', extract_delay_seconds: 90, extract_min_interval_seconds: 300, extraction_instructions: '',
  interest_threshold: 3, retrieval_conditioning: true, revision: 0 };
const config = new Map([['personal:alice', { ...defaults }], ['team', { ...defaults, enabled: true }]]);
const modelProfiles = [
  { id: 'memory-chat', name: '测试提取模型', kind: 'chat' },
  { id: 'memory-vector', name: '测试向量模型', kind: 'embedding', dimension: 2 },
].map(item => ({ ...item, model_name: item.id, base_url: 'https://model.test/v1', revision: 1 }));
const generations = new Map(), topics = new Map(), documents = new Map();
let owner = 'alice', selection = 'personal:alice', userEnabled = true, agentEnabled = true, failSpaces = true, failSave = false;
const page = await browser.newPage({ viewport: { width: 1100, height: 950 } });
page.on('pageerror', error => errors.push(error.message));
await page.route('http://memory.test/**', async route => {
  const request = route.request(), url = new URL(request.url()), path = url.pathname;
  const send = (json, status = 200) => route.fulfill({ json, status });
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<meta charset="utf-8"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>' });
  if (path === '/bundle.js') return route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text });
  if (path === '/style.css') return route.fulfill({ contentType: 'text/css', body: css });
  if (path === '/api/auth/me') return send({ authenticated: true, username: owner });
  if (path === '/api/knowledge-workspace/model-profiles') return send({ models: modelProfiles });
  if (path === '/api/knowledge-workspace/model-providers') return send({ providers: [{ id: 'custom', name: '自定义' }] });
  if (request.method() === 'DELETE' && path.startsWith('/api/knowledge-workspace/model-profiles/')) {
    const id = path.split('/').at(-1);
    const index = modelProfiles.findIndex(row => row.id === id);
    if (index < 0) return send({ detail: '模型配置不存在' }, 404);
    if ([...config.values()].some(row => [row.extract_model_id, row.embedding_model_id].includes(id))) {
      return send({ detail: '模型仍被长期记忆绑定，请先更换或解除绑定' }, 409);
    }
    modelProfiles.splice(index, 1);
    return send({ message: '删除成功' });
  }
  const space = url.searchParams.get('space_id') || selection;
  const key = `${owner}:${space}`, method = request.method();
  requests.push({ path, space, method });
  if (!config.has(space)) config.set(space, { ...config.get('team'), enabled: false });
  if (!records.has(key)) records.set(key, []);
  if (path === '/api/memory/spaces') {
    if (failSpaces) { failSpaces = false; return send({ detail: '读取失败' }, 503); }
    return send({ spaces: [{ id: `personal:${owner}`, name: '个人空间', role: 'admin' }, { id: 'team', name: '团队空间', role: 'viewer' }], selected_space_id: selection });
  }
  if (path === '/api/memory/selection') { selection = request.postDataJSON().space_id; return send({ selected_space_id: selection }); }
  const settings = () => ({ config: config.get(space), space_id: space, workspace_enabled: config.get(space).enabled,
    user_enabled: userEnabled, effective: config.get(space).enabled && userEnabled && agentEnabled, can_manage: space !== 'team',
    generation: generations.get(key) ?? 1, item_count: records.get(key).length });
  if (path === '/api/memory/settings') {
    if (method === 'PUT') userEnabled = request.postDataJSON().enabled;
    return send(settings());
  }
  if (path === '/api/memory/workspace-config') { config.set(space, { ...request.postDataJSON(), revision: config.get(space).revision + 1 }); return send(settings()); }
  if (path === '/api/memory/agents') {
    if (method === 'PUT') agentEnabled = request.postDataJSON().enabled;
    return send({ agents: [{ id: 'production_data_agent', name: '生产数据', enabled: agentEnabled }] });
  }
  if (path === '/api/memory/topics') return send({ items: topics.get(key) || [] });
  if (path === '/api/memory/documents') return send({ items: documents.get(key) || [] });
  if (path.startsWith('/api/memory/topics/')) {
    const item = (topics.get(key) || []).find(row => row.id === path.split('/').at(-1));
    const input = request.postDataJSON();
    if (item?.revision !== input.revision) return send({ detail: '关注项已变更' }, 409);
    Object.assign(item, { status: input.action === 'promote' ? 'promoted' : 'stopped', revision: item.revision + 1 });
    return send({ updated: true });
  }
  if (path.startsWith('/api/memory/documents/')) {
    documents.set(key, (documents.get(key) || []).filter(row => row.id !== path.split('/').at(-1)));
    return send({ updated: true });
  }
  if (path === '/api/memory/consolidate') return send({ archived: 1, merged: 2, semantic_checked: true });
  if (path === '/api/memory/export') return send({ version: 1, items: records.get(key), topics: topics.get(key) });
  if (path === '/api/memory/clear') {
    const generation = generations.get(key) ?? 1;
    if (request.postDataJSON().generation !== generation) return send({ detail: '记忆已变更' }, 409);
    records.set(key, []); topics.set(key, []); documents.set(key, []); generations.set(key, generation + 1);
    return send({ cleared: true, generation: generation + 1 });
  }
  if (path.endsWith('/decision')) {
    const item = records.get(key).find(row => row.id === path.split('/').at(-2));
    const input = request.postDataJSON();
    if (failSave) { failSave = false; return send({ detail: '原记忆已变更，请刷新并核对最新内容' }, 409); }
    if (item?.revision !== input.revision) return send({ detail: '记忆已变更' }, 409);
    item.revision += 1; item.status = input.decision === 'accept' ? 'active' : 'rejected';
    item.review.decision = input.decision === 'accept' ? 'accepted' : 'rejected';
    return send(item);
  }
  if (path.endsWith('/history')) return send({ versions: history.get(path.split('/').at(-2)) || [] });
  if (path.startsWith('/api/memory/items')) {
    if (method === 'GET') {
      const filtered = records.get(key).filter(item => !url.searchParams.get('status') || item.status === url.searchParams.get('status'));
      return send({ items: filtered.slice(Number(url.searchParams.get('offset') || 0), Number(url.searchParams.get('offset') || 0) + 20), total: filtered.length });
    }
    if (failSave) { failSave = false; return send({ detail: '这条记忆已更新，请刷新后重试' }, 409); }
    const id = path === '/api/memory/items' ? 'item-' + requests.length : path.split('/').at(-1);
    const before = records.get(key).find(item => item.id === id);
    if (method === 'DELETE') { records.set(key, records.get(key).filter(item => item.id !== id)); return send({ deleted: true }); }
    const item = { id, space_id: space, ...request.postDataJSON(), status: 'active', origin: before?.origin || 'manual',
      revision: (before?.revision || 0) + 1, source_session_id: '', source_message_id: '', expires_at: null,
      created_at: before?.created_at || new Date().toISOString(), updated_at: new Date().toISOString() };
    history.set(id, [...(history.get(id) || []), { item: structuredClone(item), recorded_at: item.updated_at }]);
    records.set(key, [...records.get(key).filter(row => row.id !== id), item]); return send(item);
  }
  throw new Error('Unexpected fixture request: ' + method + ' ' + path);
});
const pressed = (label, value) => page.waitForFunction(({ label, value }) => {
  const button = document.querySelector(`button[aria-label="${label}"]`);
  return button && !button.disabled && button.getAttribute('aria-pressed') === String(value);
}, { label, value });
try {
  await page.goto('http://memory.test/');
  await page.getByRole('alert').filter({ hasText: '读取失败' }).waitFor();
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await pressed('启用空间长期记忆', false);
  assert.equal(await page.getByRole('button', { name: '新增记忆', exact: true }).isDisabled(), true);
  assert.equal(await page.getByLabel('记忆智能体', { exact: true }).count(), 0, 'per-agent controls do not belong on the personal memory page');
  await page.getByRole('button', { name: '启用空间长期记忆', exact: true }).click(); await pressed('启用空间长期记忆', true);
  await page.getByRole('button', { name: '新增记忆', exact: true }).click();
  await page.getByRole('textbox', { name: '记忆内容', exact: true }).fill('先给结论');
  await page.getByRole('button', { name: '保存记忆', exact: true }).click();
  await page.locator('article').getByText('先给结论', { exact: true }).waitFor();
  await page.getByRole('button', { name: '编辑这条记忆', exact: true }).click();
  await page.getByRole('textbox', { name: '记忆内容', exact: true }).fill('先给表格');
  failSave = true;
  await page.getByRole('button', { name: '保存记忆', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '这条记忆已更新' }).waitFor();
  assert.equal(records.get('alice:personal:alice')[0].content, '先给结论');
  await page.getByRole('button', { name: '保存记忆', exact: true }).click();
  await page.locator('article').getByText('先给表格', { exact: true }).waitFor();
  await page.getByRole('button', { name: '查看变更记录', exact: true }).click();
  await page.locator('article ol').getByText('先给结论', { exact: true }).waitFor();
  await page.reload(); await page.locator('article').getByText('先给表格', { exact: true }).waitFor();
  await page.getByRole('button', { name: '使用我的记忆', exact: true }).click(); await pressed('使用我的记忆', false);
  assert.equal(await page.getByRole('button', { name: '新增记忆', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: '使用我的记忆', exact: true }).click(); await pressed('使用我的记忆', true);
  for (const theme of ['warm-white', 'charcoal', 'warm-orange', 'ink-blue']) {
    for (const width of [1100, 390]) {
      await page.setViewportSize({ width, height: 950 });
      await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
        document.documentElement.dataset.scheme = ['charcoal', 'ink-blue'].includes(theme) ? 'dark' : 'light';
      }, theme);
      await page.waitForFunction(() => {
        const button = document.querySelector('button[aria-label="记忆空间"]');
        const color = document.createElement('div').style;
        color.backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--app-surface').trim();
        return button && getComputedStyle(button).backgroundColor === color.backgroundColor;
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${theme} overflow at ${width}`);
      const colors = await page.locator('section[aria-label="长期记忆"]').evaluate(node => ({ text: getComputedStyle(node).color, background: getComputedStyle(document.body).backgroundColor }));
      assert.notEqual(colors.text, colors.background);
      const selectColors = await page.getByRole('button', { name: '记忆空间', exact: true }).evaluate(node => ({
        color: getComputedStyle(node).color, bg: getComputedStyle(node).backgroundColor,
        expectedBg: getComputedStyle(document.documentElement).getPropertyValue('--app-surface').trim(),
      }));
      assert.notEqual(selectColors.color, selectColors.bg, `${theme} select contrast`);
      if (process.env.MEMORY_TEST_SCREENSHOT) await page.screenshot({ path: `${process.env.MEMORY_TEST_SCREENSHOT}-${theme}-${width}.png` });
    }
  }
  await page.getByLabel('查看本轮记忆').click(); await page.getByText('本轮带入的记忆', { exact: true }).waitFor();
  const popup = await page.getByRole('dialog', { name: '本轮带入的记忆', exact: true }).boundingBox();
  assert.ok(popup.x >= 12 && popup.x + popup.width <= 390 - 12, 'memory details stay inside the narrow viewport');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog', { name: '本轮带入的记忆', exact: true }).count(), 0);
  await page.getByLabel('查看本轮记忆').click();
  await page.getByRole('button', { name: '成员设置', exact: true }).click();
  await pressed('此智能体使用长期记忆', true);
  await page.getByRole('button', { name: '此智能体使用长期记忆', exact: true }).click(); await pressed('此智能体使用长期记忆', false);
  await page.getByRole('button', { name: '成员设置', exact: true }).click();
  await page.locator('article').getByText('先给表格', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '新增记忆', exact: true }).isDisabled(), false, 'agent opt-out does not block memory management');
  await page.getByRole('button', { name: '记忆空间', exact: true }).click();
  await page.getByRole('option', { name: '团队空间', exact: true }).click();
  await page.getByText('暂无记忆', { exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: '启用空间长期记忆', exact: true }).isDisabled(), true);
  await page.getByRole('button', { name: '记忆空间', exact: true }).click();
  await page.getByRole('option', { name: '个人空间', exact: true }).click();
  await page.locator('article').getByText('先给表格', { exact: true }).waitFor();
  await page.getByRole('button', { name: '删除这条记忆', exact: true }).click();
  await page.getByText('暂无记忆', { exact: true }).waitFor();

  const identity = 'alice:personal:alice';
  const makePending = (id, content, action) => ({ id, content, action, space_id: selection, kind: 'preference',
    status: 'pending', origin: 'auto', revision: 1, updated_at: new Date().toISOString(),
    review: { action, decision: 'pending', quote: '用户的原话', target_content: action === 'update' ? '原偏好' : '' } });
  records.set(identity, [makePending('proposed-1', '新的展示方式', 'update'), makePending('proposed-2', '另一个建议', 'add')]);
  topics.set(identity, [{ id: 'topic', title: '耐磨钢热处理', status: 'observed', session_count: 2, revision: 1 }]);
  documents.set(identity, [{ id: 'doc', title: '常用文档', status: 'observed', session_count: 2, revision: 1 }]);
  await page.getByRole('button', { name: '记忆写入方式', exact: true }).click();
  await page.getByRole('option', { name: '自动提取', exact: true }).click();
  await page.getByRole('button', { name: '确认替换', exact: true }).waitFor();
  await page.locator('summary').getByText('提取与管理设置').click();
  await page.getByRole('spinbutton', { name: '提取等待（秒）', exact: true }).fill('5');
  await page.getByRole('button', { name: '保存设置', exact: true }).click();
  await page.getByRole('button', { name: '确认替换', exact: true }).waitFor();
  assert.equal(config.get('personal:alice').extract_delay_seconds, 5);
  failSave = true;
  await page.getByRole('button', { name: '确认替换', exact: true }).click();
  await page.getByRole('alert').getByText('原记忆已变更', { exact: false }).waitFor();
  const replace = page.locator('article').filter({ hasText: '新的展示方式' });
  await replace.getByRole('button', { name: '拒绝', exact: true }).click();
  await replace.getByText('已拒绝', { exact: true }).waitFor();
  await page.getByRole('button', { name: '确认记住', exact: true }).click();
  await page.locator('article').filter({ hasText: '另一个建议' }).getByText('使用中', { exact: true }).waitFor();
  await page.getByRole('button', { name: '关注主题', exact: true }).click();
  await page.getByRole('button', { name: '加入长期关注', exact: true }).click();
  await page.getByText('2 个会话 · 长期关注', { exact: true }).waitFor();
  await page.getByRole('button', { name: '停止跟踪', exact: true }).click();
  await page.getByText('2 个会话 · 已停止', { exact: true }).waitFor();
  await page.getByRole('button', { name: '文档偏好', exact: true }).click();
  await page.getByRole('button', { name: '移除偏好', exact: true }).click();
  await page.getByText('暂无文档偏好', { exact: true }).waitFor();
  await page.getByRole('button', { name: '整理', exact: true }).click();
  await page.getByRole('status').getByText('已归档 1 条，合并 2 条').waitFor();
  const downloadStarted = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出', exact: true }).click();
  const download = await downloadStarted;
  assert.equal(download.suggestedFilename(), 'personal-memory.json');
  assert.equal(JSON.parse(await readFile(await download.path(), 'utf8')).items.length, 2);
  await page.getByRole('button', { name: '清空', exact: true }).click();
  await page.getByRole('group', { name: '清空记忆' }).getByRole('button', { name: '取消', exact: true }).click();
  assert.equal(records.get(identity).length, 2);
  await page.getByRole('button', { name: '清空', exact: true }).click();
  await page.getByRole('button', { name: '确认清空', exact: true }).click();
  await page.getByRole('button', { name: '记忆条目', exact: true }).click();
  await page.getByText('暂无记忆', { exact: true }).waitFor();
  assert.equal(generations.get(identity), 2);

  const vectorModel = page.getByRole('button', { name: '记忆召回向量模型', exact: true });
  const extractModel = page.getByRole('button', { name: '提取模型', exact: true });
  const mode = page.getByRole('button', { name: '记忆写入方式', exact: true });
  const learningOptions = page.getByText('提取与管理设置', { exact: true });
  await vectorModel.click();
  await page.getByRole('option', { name: '测试向量模型', exact: true }).click();
  await vectorModel.getByText('测试向量模型').waitFor();
  await learningOptions.click();
  await extractModel.click();
  await page.getByRole('option', { name: '测试提取模型', exact: true }).click();
  await extractModel.waitFor({ state: 'hidden' });
  assert.equal(config.get('personal:alice').extract_model_id, 'memory-chat');

  await page.getByRole('button', { name: '模型配置', exact: true }).click();
  await page.getByRole('button', { name: '删除测试提取模型', exact: true }).click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await page.getByRole('alert').getByText('模型仍被长期记忆绑定', { exact: false }).waitFor();
  await page.getByRole('button', { name: '取消', exact: true }).click();

  await page.getByRole('button', { name: '长期记忆', exact: true }).click();
  await mode.click();
  await page.getByRole('option', { name: '仅明确记住', exact: true }).click();
  await mode.getByText('仅明确记住').waitFor();
  await learningOptions.click();
  await extractModel.getByText('测试提取模型').waitFor();
  await extractModel.click();
  await page.getByRole('option', { name: '跟随对话模型', exact: true }).click();
  await extractModel.waitFor({ state: 'hidden' });
  assert.equal(config.get('personal:alice').extract_model_id, '');
  assert.equal(config.get('personal:alice').embedding_model_id, 'memory-vector');

  await page.getByRole('button', { name: '模型配置', exact: true }).click();
  await page.getByRole('button', { name: '删除测试提取模型', exact: true }).click();
  await page.getByRole('button', { name: '确认删除', exact: true }).click();
  await page.getByRole('button', { name: '删除测试提取模型', exact: true }).waitFor({ state: 'detached' });
  await page.getByRole('button', { name: '长期记忆', exact: true }).click();

  owner = 'bob'; selection = 'personal:bob';
  await page.evaluate(() => window.signIn('bob')); await page.getByText('暂无记忆', { exact: true }).waitFor();
  assert.equal(records.get('alice:personal:alice').length, 0);
  assert.deepEqual(errors, []);
  console.log('Personal memory: model binding and deletion, CRUD, switches, review, topics, document preferences, consolidation, export, clear, and four themes passed.');
} finally { await browser.close(); }
