// Isolated browser/API fixtures; never connects to a project service or database.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require = createRequire(import.meta.url);
const {chromium} = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright') : require('playwright');
const bundle = await build({
  stdin: {contents: `import React,{useState} from 'react'; import {createRoot} from 'react-dom/client';
    import Wiki from './src/components/knowledge/KnowledgeWikiSettings';
    import Mcp from './src/components/knowledge/KnowledgeMcpPublications';
    import Usage from './src/components/knowledge/KnowledgeStorageUsage';
    import {defaultEnrichment} from './src/services/knowledgeWorkspace';
    import {auxiliaryTabs} from './src/components/knowledge/knowledgeNavigation';
    const kb={id:'kb-1',name:'钢铁知识库',kind:'document',can_manage:true};
    if(!auxiliaryTabs(kb).includes('mcp') || auxiliaryTabs({...kb,can_manage:false}).includes('mcp')) throw Error('MCP management visibility');
    function Test(){const [wiki,setWiki]=useState({...defaultEnrichment().wiki,enabled:true});
      return <main className="mx-auto max-w-4xl space-y-8 p-5"><Wiki value={wiki} onChange={setWiki}/>
      <Usage/><output className="block break-all" aria-label="Wiki配置">{JSON.stringify(wiki)}</output><Mcp kb={kb}/></main>}
    createRoot(document.getElementById('root')).render(<Test/>);`, resolveDir: process.cwd(), loader: 'tsx'},
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css': 'empty'},
  define: {'process.env.NODE_ENV': '"development"'},
});
const css = (await postcss([tailwind(config)]).process('@tailwind base; @tailwind components; @tailwind utilities;', {from: undefined})).css;
const requests = [], items = [], errors = [];
let serial = 0;
const usage = {scope_type:'account',scope_id:'1',used_bytes:1048576,reserved_bytes:2097152,quota_bytes:10737418240,available_bytes:10734272512,revision:1,can_manage:true,measurement:'active_originals_and_source_history'};
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const json = (data, status = 200) => {res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data));};
  if (path === '/bundle.js') {res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return;}
  if (path.startsWith('/api/knowledge-workspace')) {
    let body = ''; for await (const chunk of req) body += chunk;
    const data = body ? JSON.parse(body) : undefined;
    requests.push({path, method: req.method, data});
    if (path.endsWith('/mcp-agents')) {json({agents: [{id: 'supervisor', name: '主智能体'}]});return;}
    if (path.endsWith('/agents')) {json({agents: []});return;}
    if (path.endsWith('/api-keys')) {json({api_keys: []});return;}
    if (path.endsWith('/storage-usage')) {
      if (req.method === 'PUT') {assert.equal(data.expected_revision,usage.revision); usage.quota_bytes=data.quota_bytes; usage.revision++;}
      json(usage); return;
    }
    if (req.method === 'GET') {json(path === '/api/knowledge-workspace/' || path === '/api/knowledge-workspace' ? {knowledge_bases: [{id:'kb-1',name:'钢铁知识库',can_manage:true},{id:'kb-2',name:'工艺知识库',can_manage:true}]} : {publications: items}); return;}
    if (path.endsWith('/rotate-token')) {
      const item = items[0];
      assert.equal(data.expected_revision, item.revision);
      item.revision += 1;
      json({publication: item, token: 'steel_mcp_rotated-test-secret'}); return;
    }
    if (req.method === 'POST') {
      const {expires_in_days, ...settings} = data;
      assert.deepEqual(settings.knowledge_base_ids, ['kb-1', 'kb-2']);
      assert.ok(settings.allowed_tools.includes('add_document'));
      assert.ok(!settings.allowed_tools.includes('delete_document'));
      assert.equal(expires_in_days, 30);
      const item = {...settings, id: `publication-${++serial}`, creator_user_id: 1,
        token_prefix: 'steel_mcp_test', expires_at: '2099-10-01T00:00:00Z', last_used_at: null,
        revision: 1, endpoint_path: `/api/mcp/publication-${serial}`, created_at: '2026-10-16T00:00:00Z', updated_at: '2026-10-16T00:00:00Z'};
      items.push(item); json({publication: item, token: 'steel_mcp_created-test-secret'}, 201); return;
    }
    if (req.method === 'PUT') {
      assert.equal(data.expected_revision, items[0].revision);
      const {expected_revision, ...settings} = data;
      Object.assign(items[0], settings, {revision: expected_revision + 1}); json(items[0]); return;
    }
    json({detail: 'Unexpected request'}, 500); return;
  }
  res.setHeader('Content-Type', 'text/html');
  res.end(`<!doctype html><html><head><style>${css}</style></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
  const origin = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({viewport: {width: 1280, height: 1000}, permissions: ['clipboard-read', 'clipboard-write']});
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(origin);
  await page.getByText('尚未发布 MCP 服务', {exact: true}).waitFor();
  const storage = page.getByRole('region', {name: '存储用量'});
  await storage.getByText(/账户原文存储：1.0 MiB/).waitFor();
  await storage.getByRole('button', {name: '调整配额'}).click();
  let quotaDialog = page.getByRole('dialog', {name: '调整原文存储配额'});
  await quotaDialog.getByLabel('配额（GiB）', {exact: true}).fill('20');
  await quotaDialog.getByRole('button', {name: '保存配额'}).click();
  await quotaDialog.waitFor({state:'hidden'});
  assert.equal(usage.quota_bytes,20*1024**3);
  await storage.getByText(/20.00 GiB/).waitFor();
  await page.getByLabel('每批抽取并发', {exact: true}).fill('2');
  await page.getByLabel('每批合并并发', {exact: true}).fill('3');
  await page.getByLabel('本库同时运行批次', {exact: true}).fill('1');
  const wiki = JSON.parse(await page.getByLabel('Wiki配置').textContent());
  assert.equal(wiki.extraction_concurrency, 2); assert.equal(wiki.merge_concurrency, 3); assert.equal(wiki.max_concurrent_batches, 1);
  await page.getByRole('button', {name: '新建发布', exact: true}).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('发布名称', {exact: true}).fill('Cursor 研发');
  await dialog.getByRole('checkbox', {name: '工艺知识库', exact: true}).check();
  assert.equal(await dialog.getByRole('checkbox', {name: '新增文档', exact: true}).isChecked(), false);
  await dialog.getByRole('checkbox', {name: '新增文档', exact: true}).check();
  await dialog.getByRole('note').getByText(/持有令牌/).waitFor();
  await dialog.getByLabel('令牌有效天数', {exact: true}).fill('30');
  await dialog.getByLabel('每分钟调用上限', {exact: true}).fill('20');
  await dialog.getByRole('checkbox', {name: '阅读问答', exact: true}).uncheck();
  await dialog.getByRole('button', {name: '保存发布', exact: true}).click();
  dialog = page.getByRole('dialog', {name: 'MCP 连接配置'});
  await dialog.getByText(/请保存访问令牌/).waitFor();
  assert.equal(await dialog.getByLabel('访问令牌', {exact: true}).inputValue(), 'steel_mcp_created-test-secret');
  const cursor = JSON.parse(await dialog.getByLabel('MCP 客户端配置').inputValue());
  assert.equal(cursor.mcpServers['steel-publicat'].url, `${origin}/api/mcp/publication-1`);
  assert.equal(cursor.mcpServers['steel-publicat'].headers.Authorization, 'Bearer steel_mcp_created-test-secret');
  await dialog.getByRole('button', {name: '复制配置', exact: true}).click();
  await dialog.getByRole('button', {name: '已复制', exact: true}).waitFor();
  assert.equal(JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).mcpServers['steel-publicat'].headers.Authorization, 'Bearer steel_mcp_created-test-secret');
  await dialog.getByLabel('MCP 客户端类型', {exact: true}).selectOption('claude-code');
  assert.match(await dialog.getByLabel('MCP 客户端配置').inputValue(), /claude mcp add --transport http/);
  await dialog.getByLabel('MCP 客户端类型', {exact: true}).selectOption('claude-desktop');
  assert.ok(JSON.parse(await dialog.getByLabel('MCP 客户端配置').inputValue()).mcpServers['steel-publicat'].args.includes('mcp-remote'));
  await dialog.getByRole('button', {name: '关闭', exact: true}).click();
  const card = page.getByRole('article', {name: 'Cursor 研发'});
  await card.getByRole('button', {name: '停用', exact: true}).click();
  await card.getByText('已停用', {exact: true}).waitFor();
  await card.getByRole('button', {name: '编辑授权', exact: true}).click();
  dialog = page.getByRole('dialog', {name: '编辑 MCP 授权'});
  await dialog.getByRole('checkbox', {name: 'Wiki 图谱', exact: true}).uncheck();
  await dialog.getByRole('button', {name: '保存发布', exact: true}).click();
  await dialog.waitFor({state: 'hidden'});
  assert.ok(!items[0].allowed_tools.includes('wiki_graph'));
  assert.equal(items[0].enabled, false);
  await card.getByRole('button', {name: '连接配置', exact: true}).click();
  dialog = page.getByRole('dialog', {name: 'MCP 连接配置'});
  assert.equal(await dialog.getByLabel('访问令牌', {exact: true}).inputValue(), '');
  assert.ok((await dialog.getByLabel('MCP 客户端配置').inputValue()).includes('<YOUR_MCP_TOKEN>'));
  await dialog.getByRole('button', {name: '轮换令牌', exact: true}).click();
  await page.getByRole('dialog', {name: '确认操作', exact: true}).getByRole('button', {name: '确认', exact: true}).click();
  await page.waitForFunction(() => document.querySelector('input[type=password]')?.value === 'steel_mcp_rotated-test-secret');
  await dialog.getByRole('button', {name: '关闭', exact: true}).click();
  await page.reload();
  await page.getByRole('article', {name: 'Cursor 研发'}).getByRole('button', {name: '连接配置'}).click();
  assert.equal(await page.getByLabel('访问令牌', {exact: true}).inputValue(), '');
  assert.equal(await page.evaluate(() => JSON.stringify(localStorage).includes('steel_mcp_')), false);
  await page.getByRole('dialog').getByRole('button', {name: '关闭', exact: true}).click();
  await page.setViewportSize({width: 390, height: 844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path: join(tmpdir(), 'steel-knowledge-mcp-mobile.png'), fullPage: true});
  assert.deepEqual(errors, []);
  console.log('Knowledge MCP publication and Wiki throughput browser checks passed.');
} finally {await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));}
