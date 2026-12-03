// Isolated browser regression: exercises the panel's real request serialization.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from './knowledge-test-build.mjs';

const require = createRequire(import.meta.url);
const { chromium } = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright')
  : require('playwright');
const bundle = await build({
  stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import Panel from './src/components/profile/KnowledgeInfrastructurePanel'; createRoot(document.getElementById('root')).render(<Panel/>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"development"' },
});
const storageConfig = { endpoint: 'https://storage.test', bucket_name: 'original', path_prefix: 'docs/', access_key_id: '***', secret_access_key: '***', region: 'cn-test', use_ssl: false, force_path_style: true, temporary_bucket_name: 'scratch', temporary_region: 'cn-other' };
const vectorConfig = { host: 'vector.test', username: 'reader', password: '***', api_key: '***', token: '***', port: 6333, tls: false, extra: { timeout: 42 } };
const items = {
  storage: [{ id: 's1', name: 'Storage one', provider: 's3', config: storageConfig, status: 'active', revision: 3 }, { id: 's2', name: 'Storage two', provider: 'local', config: { root: 'second' }, status: 'active', revision: 7 }],
  vectors: [{ id: 'v1', name: 'Vector one', engine_type: 'qdrant', connection_config: vectorConfig, index_config: { dimension: 1024, index_name: 'original', shard_number: 2, replication_factor: 1 }, status: 'active', revision: 4 }, { id: 'v2', name: 'Vector two', engine_type: 'doris', connection_config: { addr: 'doris.test', database: 'db', http_port: 8040 }, index_config: { dimension: 1024 }, status: 'active', revision: 8 }],
};
const requests = [];
let failSave = false;
const server = createServer(async (req, res) => {
  if (req.url === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (req.url.startsWith('/api/knowledge-')) {
    if (req.url.endsWith('/gallery-policy')) {res.setHeader('Content-Type', 'application/json');res.end(JSON.stringify({policy: {}, attributes: []}));return;}
    if (req.url.endsWith('/knowledge-storage/types')) {res.setHeader('Content-Type', 'application/json');res.end(JSON.stringify({types: [{type: 'local', display_name: 'Local'}, {type: 's3', display_name: 'S3'}]}));return;}
    let raw = ''; for await (const part of req) raw += part;
    const body = raw ? JSON.parse(raw) : undefined;
    const kind = req.url.split('/')[2].slice('knowledge-'.length);
    requests.push({ path: req.url, method: req.method, body });
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') { res.end(JSON.stringify({ [kind === 'storage' ? 'storage_backends' : 'vector_stores']: items[kind] })); return; }
    if (failSave && req.method === 'PUT') { res.statusCode = 409; res.end(JSON.stringify({ detail: '配置已变化' })); return; }
    res.end('{}'); return;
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
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  for (const kind of ['storage', 'vectors']) {
    const storage = kind === 'storage';
    await page.getByRole('button', { name: storage ? '原文存储' : '向量存储', exact: true }).click();
    const name = page.getByLabel('名称', { exact: true });
    const secret = page.getByLabel(storage ? 'Secret Access Key' : 'API Key', { exact: true });
    const field = page.getByLabel(storage ? '路径前缀' : '用户名', { exact: true });
    const save = page.getByRole('button', { name: '保存修改', exact: true });
    const edit = page.getByRole('button', { name: '编辑', exact: true });
    const cancel = page.getByRole('button', { name: '取消', exact: true });
    const original = structuredClone(storage ? storageConfig : vectorConfig);
    const configKey = storage ? 'config' : 'connection_config';
    const id = items[kind][0].id;
    const lastPut = () => requests.filter(r => r.method === 'PUT').at(-1);
    if (storage) await page.getByLabel('类型', { exact: true }).selectOption('s3');
    await name.fill('Create draft');
    await secret.fill('create-secret');
    await edit.first().click();
    assert.equal(await name.first().inputValue(), 'Create draft');
    assert.equal(await secret.nth(1).inputValue(), '');
    assert.equal(await secret.nth(1).getAttribute('placeholder'), '留空则保留当前密钥');
    await name.nth(1).fill('Renamed');
    await save.click(); await save.waitFor({ state: 'hidden' });
    assert.deepEqual(lastPut().body, { name: 'Renamed', [configKey]: original, expected_revision: items[kind][0].revision });
    assert.equal(await name.inputValue(), 'Create draft');

    await edit.first().click();
    await field.nth(1).fill(''); // Ordinary optional fields can be cleared.
    await secret.nth(1).fill('replacement');
    await save.click(); await save.waitFor({ state: 'hidden' });
    assert.deepEqual(lastPut().body[configKey], { ...original, [storage ? 'path_prefix' : 'username']: '', [storage ? 'secret_access_key' : 'api_key']: 'replacement' });

    await edit.first().click();
    await secret.nth(1).fill('discard-me'); await secret.nth(1).fill('');
    await page.getByLabel(storage ? 'Bucket' : '地址', { exact: true }).nth(1).fill('changed');
    failSave = true;
    await save.click(); await page.getByRole('alert').getByText('配置已变化', { exact: true }).waitFor();
    assert.equal(await name.nth(1).inputValue(), items[kind][0].name);
    assert.equal(lastPut().path, `/api/knowledge-${kind}/${id}`);
    assert.deepEqual(lastPut().body[configKey], { ...original, [storage ? 'bucket_name' : 'host']: 'changed' });
    failSave = false;
    await cancel.click();
    assert.equal(await name.inputValue(), 'Create draft');

    await edit.first().click(); await name.nth(1).fill('Unsaved edit');
    await edit.nth(1).click();
    assert.equal(await name.nth(1).inputValue(), items[kind][1].name);
    if (storage) await page.getByLabel('临时对象根目录', { exact: true }).waitFor();
    else assert.equal(await secret.nth(1).inputValue(), '');
    await page.getByRole('button', { name: storage ? '创建存储实例' : '创建向量实例', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('input').value === '');
    const created = requests.filter(r => r.method === 'POST').at(-1).body;
    assert.equal(created.name, 'Create draft');
    assert.equal(created[configKey][storage ? 'secret_access_key' : 'api_key'], 'create-secret');
    assert.equal(await name.nth(1).inputValue(), items[kind][1].name, 'creating must not reset the edit draft');
    await cancel.click();

    // Refreshing must not silently grant a stale draft the newest revision.
    await edit.first().click();
    const revision = items[kind][0].revision;
    items[kind][0].revision++;
    await page.getByRole('button', { name: '刷新', exact: true }).click();
    await save.click(); await save.waitFor({ state: 'hidden' });
    assert.equal(lastPut().body.expected_revision, revision);
    assert.equal('index_config' in lastPut().body, false);
  }
  assert.deepEqual(errors, []);
  console.log('Knowledge infrastructure regression passed: isolated drafts, formal config/secret preservation, failed saves, and revision snapshots.');
} finally { await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
