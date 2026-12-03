// Browser interaction regression with isolated API fixtures; no user database is touched.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { build } from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require = createRequire(import.meta.url);
const { chromium } = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright')
  : require('playwright');
const bundle = await build({
  stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {AuthProvider} from './src/context/AuthContext'; import {AppSettingsProvider} from './src/context/AppSettingsContext'; import Workspace from './src/components/knowledge/KnowledgeWorkspace'; import UploadCenter from './src/components/knowledge/KnowledgeUploadTaskCenter'; createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><Workspace onClose={()=>{}} onOpenSidebar={()=>{}}/><UploadCenter/></AppSettingsProvider></AuthProvider>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"development"' },
  plugins: [{ name: 'vite-worker-test', setup(build) { build.onResolve({ filter: /\?worker&url$/ }, args => ({ path: args.path, namespace: 'worker' })); build.onLoad({ filter: /.*/, namespace: 'worker' }, () => ({ contents: 'export default "/worker.js"' })); } }],
});
const css = (await postcss([tailwind(config)]).process('@tailwind base; @tailwind components; @tailwind utilities;', { from: undefined })).css;
const bases = [{ id: 'kb-1', name: '耐磨钢', description: '成分、工艺与性能研究', kind: 'document', storage_folder: 'steel', access_source: 'owner', shared_spaces: [{id: 'space-1', name: '材料研发空间', permission: 'viewer'}], document_count: 48, completed_count: 48, faq_count: 0, can_write: true, is_mine: true, updated_at: '2026-09-14T08:00:00Z', processing: {} }];
const requests = [];
 bases[0].can_manage = true;
 const members = [{user_id: 2, username: 'member-a', role: 'viewer'}, {user_id: 3, username: 'member-b', role: 'editor'}];
const folders = ['试验', '试验/回火'];
const wikiFolders = [];
const tags = [{ id: 'tag-1', seq_id: 1, name: '热处理', color: '#d97706', sort_order: 0, count: 1 }, {id: 'tag-2', seq_id: 2, name: '材料', color: '', sort_order: 1, count: 1}];
const documents = [{ id: 'doc-1', source_file: '耐磨钢试验.png', source_type: 'local_upload', status: 'completed', size_bytes: 1024, tag_ids: ['tag-1'], tags: [tags[0]], folder: '试验', updated_at: '2026-09-14T08:00:00Z' }, ...Array.from({length: 21}, (_, i) => ({id: `extra-${i}`, source_type: 'manual', source_url: 'https://example.com/article', paper_name: `网页资料${i}`, tag_ids: i === 0 ? ['tag-2'] : [], tags: i === 0 ? [tags[1]] : [], status: 'completed', updated_at: '2026-09-13T08:00:00Z'}))];
const knowledgeProfiles = [
  { id: 'model-test', name: '知识库专属模型', kind: 'chat', model_name: 'chosen-model', base_url: 'https://example.test/v1', dimension: null, revision: 1, api_key_configured: true },
  { id: 'embedding-no-key', name: '本地向量模型', kind: 'embedding', model_name: 'bge-m3', base_url: 'http://embedding.test', dimension: 1024, revision: 1, api_key_configured: false },
  { id: 'reranker-no-key', name: '本地重排模型', kind: 'reranker', model_name: 'bge-reranker', base_url: 'http://reranker.test', dimension: null, revision: 1, api_key_configured: false },
];
let archivedWiki = true;
let wikiIssueStatus = 'open';
let failWebImport = true;
let wikiFixed = false, wikiDraftNumber = 0;
let failNextProcessing = true;
const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
  if (path === '/bundle.js') { res.setHeader('Content-Type', 'text/javascript'); res.end(bundle.outputFiles[0].text); return; }
  if (path === '/style.css') { res.setHeader('Content-Type', 'text/css'); res.end(css); return; }
  if (path.startsWith('/api/')) {
    let raw = ''; for await (const part of req) raw += part;
    const data = raw ? JSON.parse(raw) : {};
    requests.push({ path, url: req.url, method: req.method, data });
    if (path === '/api/auth/me') return json({authenticated: true, username: 'tester', role: 'user'});
    if (path === '/api/knowledge-vectors') return json({vector_stores: []});
    if (path.endsWith('/gallery-config')) return json({attributes: [], search_in: null});
    if (path.endsWith('/images/search')) return json({images: [], attributes: [], total: 0});
    if (path.endsWith('/storage-usage')) return json({scope_type: path.includes('/spaces/') ? 'space' : 'account',
      scope_id: path.includes('/spaces/') ? 'space-1' : '1', quota_bytes: 10 * 1024 ** 3, used_bytes: 1024,
      reserved_bytes: 0, available_bytes: 10 * 1024 ** 3 - 1024, revision: 1, can_manage: false,
      measurement: 'active_originals_and_source_history'});
    if (path === '/api/knowledge-spaces') return json({spaces: [{id: 'space-1', name: '材料研发空间', role: 'viewer', owner_user_id: 2}]});
    if (path === '/api/knowledge-spaces/space-1/knowledge-bases') return json({knowledge_bases: [{id: 'kb-1', name: '耐磨钢', description: '共享资料', permission: 'viewer'}]});
    if (path.endsWith('/space-shares')) return json({shares: []});
    if (path.endsWith('/web-preview')) {
      if (data.url.endsWith('/retry') && failWebImport) {failWebImport = false;res.statusCode = 502;return json({detail: '网页读取暂时失败'});}
      return json({title: '批量网页', content: '耐磨钢网页正文', url: data.url});
    }
    if (path === '/api/knowledge-parsers/status') return json({engines: {builtin: {status: 'available', message: '内置解析可用'}, mineru: {status: 'configured', message: 'MinerU配置就绪'}}, file_types: {'.png': {engine: 'mineru', status: 'configured', message: 'MinerU配置就绪'}, '.txt': {engine: 'builtin', status: 'available', message: '内置解析可用'}}, xlsx_builtin: {status: 'available', message: 'Excel内置解析可用'}, remote_checked: false});
    if (path === '/api/literature/process') {
      if (failNextProcessing) {failNextProcessing = false; res.statusCode = 503; return json({detail: '解析暂时不可用'});}
      return json({ok: true});
    }
    if (path === '/api/literature/uploads/sessions' && req.method === 'POST') return json({reused: true, status: 'uploaded', source_file: 'unique-evidence.txt', document_id: 'folder-upload', session: {session_id: 'folder-session', status: 'completed', document_id: 'folder-upload'}});
    if (path.endsWith('/documents/folder-upload') && req.method === 'GET') return json({document: {id: 'folder-upload', source_file: 'unique-evidence.txt', status: 'uploaded'}});
    if (path.endsWith('/documents/folder-upload/stages')) return json({status: 'completed', stages: [], tasks: [], error: '', stall_state: 'completed', can_recover_document: false});
    if (path === '/api/knowledge-workspace/models') return json({models: [{provider: 'deepseek', display_name: 'DeepSeek', model_name: 'selected-model'}]});
    if (path.endsWith('/model-profiles')) return json({models: knowledgeProfiles});
    if (path.endsWith('/wiki-issues/issue-1') && req.method === 'PATCH') {wikiIssueStatus = new URL(req.url, 'http://localhost').searchParams.get('status'); return json({ok: true});}
    if (path.endsWith('/wiki-issues')) return json({issues: [{id: 'issue-1', page_id: 'wiki-a', title: '回火工艺', message: '来源内容已更新，建议重新生成', status: wikiIssueStatus}]});
    if (path.endsWith('/wiki')) {
      const pages = req.url.includes('archived=true') ? (archivedWiki ? [{id: 'wiki-old', slug: 'old', title: '旧资料', page_type: 'summary', revision: 2, sources: []}] : []) : [{id: 'wiki-a', slug: 'heat', title: '回火工艺', page_type: 'concept', revision: 1, sources: []}, {id: 'wiki-b', slug: 'steel', title: '耐磨钢实体', page_type: 'entity', revision: 1, sources: []}];
      const types = new URL(req.url, 'http://localhost').searchParams.getAll('types');
      const filtered = pages.filter(page => !types.length || types.includes(page.page_type));
      return json({pages: filtered, total: filtered.length, next_offset: null});
    }
    if (path.endsWith('/wiki/wiki-old/restore')) {archivedWiki = false; return json({ok: true});}
    if (path.endsWith('/wiki-generate-batch')) return json({job: null, skipped: data.document_ids.length});
    if (path.endsWith('/wiki/folders')) {
      if (req.method === 'POST') {
        const parent = wikiFolders.find(folder => folder.id === data.parent_id);
        const folder = {id: `wiki-folder-${wikiFolders.length + 1}`, parent_id: data.parent_id,
          name: data.name, path: parent ? `${parent.path}/${data.name}` : data.name, page_count: 0, has_children: false};
        wikiFolders.push(folder);
        return json(folder);
      }
      const parentId = new URL(req.url, 'http://localhost').searchParams.get('parent_id') || '';
      return json({folders: wikiFolders.filter(folder => folder.parent_id === parentId), total: 2, unclassified: 2});
    }
    if (path.endsWith('/wiki/wiki-a/fix-draft')) return json({draft_id: `draft-${++wikiDraftNumber}`, revision: 1, truncated: false, sources: [{document_id: 'doc-1', title: '试验来源'}], before: {content: '原始页面', summary: ''}, after: {content: '来源支持的修复正文[1]', summary: '修复摘要[1]'}});
    if (path.endsWith('/wiki/wiki-a/fix-apply')) {wikiFixed = true;return json({page_id: 'wiki-a'});}
    if (path.endsWith('/wiki/wiki-a')) return json({id: 'wiki-a', slug: 'heat', title: '回火工艺', page_type: 'concept', revision: wikiFixed ? 2 : 1, sources: [], summary: wikiFixed ? '修复摘要[1]' : '', content: wikiFixed ? '来源支持的修复正文[1]' : '参考 [[steel|材料详情]]；缺失 [[missing|未知页面]]。\n\n`[[steel|代码示例]]`'});
    if (path.endsWith('/wiki/wiki-b')) return json({id: 'wiki-b', slug: 'steel', title: '耐磨钢实体', page_type: 'entity', revision: 1, sources: [], content: '材料页面正文', backlinks: [{id: 'wiki-a', slug: 'heat', title: '回火工艺'}]});
    if (path.endsWith('/wiki-by-slug/steel')) return json({id: 'wiki-b', slug: 'steel', title: '耐磨钢实体', page_type: 'entity', revision: 1, sources: [], content: '材料页面正文', backlinks: [{id: 'wiki-a', slug: 'heat', title: '回火工艺'}]});
    if (path.endsWith('/wiki/wiki-a/revisions')) return json({revisions: [{revision: 1, previous_revision: null, title: '回火工艺', edit_source: 'manual', created_at: '2026-09-14T08:00:00Z'}], total: 1, next_offset: null});
    if (path.endsWith('/wiki/wiki-a/diff')) return json({previous: 0, revision: 1, before: {title: '', slug: '', folder: '', content: '', summary: ''}, after: {title: '回火工艺', slug: 'heat', folder: '', content: '回火研究正文', summary: ''}, changes: [{kind: 'insert', before_start: 0, before_end: 0, after_start: 0, after_end: 1}]});
    if (path.endsWith('/wiki-index')) return json({groups: []});
    if (path.endsWith('/wiki-graph-search')) {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const types = params.getAll('types'), query = (params.get('q') || '').toLowerCase();
      const pages = [{id: 'wiki-a', slug: 'heat', title: '回火工艺', page_type: 'concept'}, {id: 'wiki-b', slug: 'steel', title: '耐磨钢实体', page_type: 'entity'}]
        .filter(node => (!types.length || types.includes(node.page_type)) && (node.title + ' ' + node.slug).toLowerCase().includes(query));
      return json({pages, total: pages.length, next_offset: null});
    }
    if (path.endsWith('/wiki-graph')) {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const types = params.getAll('types');
      const all = [{id: 'wiki-a', slug: 'heat', title: '回火工艺', page_type: 'concept', link_count: 1}, {id: 'wiki-b', slug: 'steel', title: '耐磨钢实体', page_type: 'entity', link_count: 1}, {id: 'wiki-isolated', slug: 'isolated', title: '独立工艺', page_type: 'concept', link_count: 0}].filter(n => !types.length || types.includes(n.page_type));
      const center = params.get('center');
      const nodes = all.filter(n => !center || (center === 'isolated' ? n.slug === center : n.slug !== 'isolated'));
      return json({nodes, edges: nodes.some(n => n.slug === 'heat') && nodes.some(n => n.slug === 'steel') ? [{source: 'heat', target: 'steel'}] : [], meta: {mode: center ? 'ego' : 'overview', center, total: all.length, returned: nodes.length, truncated: nodes.length < all.length}});
    }
    if (path.endsWith('/members')) {
      if (req.method === 'POST') {
        const index = members.findIndex(m => m.username === data.username);
        if (data.remove) members.splice(index, 1);
        else if (index >= 0) members[index].role = data.role;
        else members.push({user_id: 4, username: data.username, role: data.role});
        return json({ok: true});
      }
      return json({members});
    }
    if (path.endsWith('/activity')) return json({activity: [{id: 'event-1', knowledge_base_id: 'kb-1', action: 'member.removed', username: 'owner', user_id: 1, detail: 'member-b: editor', outcome: 'success', target_type: 'member', target_id: '3', details: {username: 'member-b', role: 'editor'}, created_at: '2026-09-16T00:00:00Z'}], next_cursor: null});
    if (path.endsWith('/documents/tags') && req.method === 'PUT') return json({updated: data.document_ids.length, tag_ids: data.tag_ids});
    if (path.match(/\/tags\/[^/]+$/)) {
      const tag = tags.find(item => item.id === path.split('/').at(-1));
      if (req.method === 'PUT') { Object.assign(tag, data); return json({ success: true, tag }); }
      if (req.method === 'DELETE') { tags.splice(tags.indexOf(tag), 1); return json({ success: true, ok: true, deleted_references: 0 }); }
    }
    if (path.endsWith('/tags')) {
      if (req.method === 'POST') {
        if (data.action === 'create') tags.push({ id: `tag-${tags.length + 1}`, seq_id: tags.length + 1, name: data.name, color: '', sort_order: 0, count: 0 });
        else if (data.action === 'rename') tags.find(tag => tag.name === data.name).name = data.new_name;
        else if (data.action === 'delete') tags.splice(tags.findIndex(tag => tag.name === data.name), 1);
        else { const tag = { id: `tag-${tags.length + 1}`, seq_id: tags.length + 1, name: data.name, color: data.color || '', sort_order: data.sort_order || 0, count: 0 }; tags.push(tag); return json({ success: true, tag }); }
        return json({ ok: true });
      }
      if (new URL(req.url, 'http://localhost').searchParams.has('page')) return json({ success: true, data: {total: tags.length, page: 1, page_size: 1000, data: tags} });
      return json({ tags });
    }
    if (path.endsWith('/sharing')) { Object.assign(bases.find(kb => path.includes(kb.id)), data); return json({ ok: true }); }
    if (path.endsWith('/manual') && req.method === 'POST') return json({ document_id: 'manual-1' });
    if (path === '/api/literature/batches') return json({ batches: [{ batch_id: 'batch-1', knowledge_base_id: 'kb-1', status: 'completed', total_count: 1, completed_count: 1 }] });
    if (path === '/api/literature/batches/batch-1/logs') return json({ logs: req.url.includes('after_id=0') ? [{ id: 1, stage: 'indexing', message: '文档索引完成' }] : [] });
    if (path.endsWith('/folders')) {
      if (req.method === 'POST') {
        if (data.action === 'create') folders.push(data.path);
        if (data.action === 'move') folders.splice(folders.indexOf(data.path), 1, data.destination);
        if (data.action === 'delete') folders.splice(folders.indexOf(data.path), 1);
        return json({ ok: true });
      }
      return json({ folders });
    }
    if (path === '/api/knowledge-workspace' && req.method === 'GET') return json({ knowledge_bases: bases });
    if (path === '/api/knowledge-workspace' && req.method === 'POST') { const base = { ...bases[0], ...data, id: 'kb-2', document_count: 0 }; bases.push(base); return json({ knowledge_base: base }); }
    if (path.endsWith('/preference')) { Object.assign(bases.find(kb => path.includes(kb.id)), data, data.visit ? { last_visited: '2026-09-14T09:00:00Z' } : {}); return json({ ok: true }); }
    if (path.endsWith('/documents')) {
      const params = new URL(req.url, 'http://localhost').searchParams;
      const selectedTags = (params.get('tag_ids') || '').split(',').filter(Boolean);
      const filtered = documents.filter(doc => (!selectedTags.length || doc.tag_ids.some(id => selectedTags.includes(id)))
        && (!params.get('keyword') || (doc.paper_name || doc.source_file || '').includes(params.get('keyword')))
        && (!params.get('parse_status') || doc.status === params.get('parse_status'))
        && (!params.get('file_type') || (doc.source_type === 'manual' ? 'md' : doc.source_file.split('.').at(-1)) === params.get('file_type'))
        && (!params.get('source') || (params.get('source') === 'url' ? !!doc.source_url : params.get('source') === 'manual' ? doc.source_type === 'manual' : doc.source_type === 'local_upload'))
        && (!params.get('start_time') || doc.updated_at.slice(0,10) >= params.get('start_time'))
        && (!params.get('end_time') || doc.updated_at.slice(0,10) <= params.get('end_time')));
      const page = Number(params.get('page') || 1), size = Number(params.get('page_size') || 20);
      return json({documents: filtered.slice((page - 1) * size, page * size), total: filtered.length,
        page, total_pages: Math.max(1, Math.ceil(filtered.length / size)), folders, tag_ids: ['tag-1', 'tag-2'], file_types: ['png', 'md']});
    }
    if (/\/documents\/[^/]+$/.test(path) && req.method === 'GET') {
      const document = documents.find(doc => doc.id === path.split('/').at(-1));
      if (document) return json({document});
      res.statusCode = 404; return json({detail: 'Document not found'});
    }
    if (path.endsWith('/organization')) return json({ ok: true });
    if (path.endsWith('/chunks')) return json({ total: 1, chunks: [{ id: 1, content: '回火温度影响组织与性能。', revision: 0 }] });
    if (path.endsWith('/preview')) return json({ content: '**已解析**\n\n|温度|硬度|\n|---|---|\n|200|50|\n\n二、试验结论' });
    if (path.endsWith('/raw')) { res.setHeader('Content-Type', 'image/png'); res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN3sAAAAASUVORK5CYII=', 'base64')); return; }
    if (path.endsWith('/profile')) return json({profile: {gist:'',topics:[],typical_questions:[],status:'empty',stats:{document_count:0,profiled_count:0}},job:null,profile_config:{enabled:false}});
    if (path.endsWith('/faq')) return json({ entries: [], total: 0, total_count: 0, indexed_count: 0 });
    if (path.endsWith('/search')) return json({ success: true,
      literature_results: [{ paper_name: '测试文献', content: '检索结果', similarity_score: 0.9 }], image_results: [],
      elapsed_ms: 5, requested_mode: data.mode, retrieval_mode: data.mode,
      rerank_requested: data.rerank, reranked: data.rerank, degraded: false, diagnostics: [] });
    res.statusCode = 404; return json({ detail: 'fixture route not found' });
  }
  res.setHeader('Content-Type', 'text/html');
  res.end('<html lang="zh"><meta charset="utf-8"><link rel="stylesheet" href="/style.css"><body><div id="root" style="height:100vh"></div><script type="module" src="/bundle.js"></script></body></html>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
const errors = [];
try {
  browser = await chromium.launch({ headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? { executablePath: process.env.KNOWLEDGE_TEST_CHROME } : {}) });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const setChunkSize = async (scope, value) => {
    const slider = scope.getByRole('slider', {name: '分块大小', exact: true});
    const min = Number(await slider.getAttribute('min'));
    const step = Number(await slider.getAttribute('step'));
    await slider.press('Home');
    for (let size = min; size < value; size += step) await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), String(value));
  };
  const documentFilters = page.getByRole('region', {name: '文档筛选条件', exact: true});
  const openDocumentFilters = async () => {
    if (!await documentFilters.isVisible()) await page.getByLabel('打开文档筛选', {exact: true}).click();
  };
  const setDocumentFilter = async (label, value) => {
    await openDocumentFilters();
    await documentFilters.getByLabel(label, {exact: true}).selectOption(value);
  };
  const clearDocumentFilters = async () => {
    await openDocumentFilters();
    await documentFilters.getByRole('button', {name: '清除', exact: true}).click();
    await page.getByLabel('打开文档筛选', {exact: true}).click();
  };
  const openAuxiliary = async name => {
    const panel = page.getByRole('dialog', {name: '知识库设置', exact: true});
    if (!await panel.isVisible()) {
      await page.getByLabel('知识库设置', {exact: true}).click();
      await page.getByRole('navigation', {name: '知识库设置分组', exact: true}).getByRole('button', {name, exact: true}).click();
    } else await panel.getByRole('button', {name, exact: true}).click();
    await panel.getByRole('region', {name, exact: true}).waitFor();
  };
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.getByRole('heading', { name: '耐磨钢', exact: true }).waitFor();
  await page.getByText('我创建的（1）', { exact: true }).click();
  assert.equal(await page.getByRole('heading', { name: '耐磨钢', exact: true }).isVisible(), false);
  await page.getByText('我创建的（1）', { exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: '耐磨钢', exact: true }).waitFor();
  await page.getByRole('button', { name: '收藏耐磨钢', exact: true }).click();
  await page.getByRole('button', { name: '取消收藏耐磨钢', exact: true }).waitFor();
  await page.getByRole('button', { name: /^收藏\s*\d+$/ }).click();
  await page.getByRole('heading', { name: '耐磨钢', exact: true }).waitFor();
  await page.screenshot({ path: join(tmpdir(), 'steel-knowledge-workspace-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: '新建知识库', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: '返回对话', exact: true }).count(), 0);
  const dialogBounds = await page.getByRole('dialog').boundingBox();
  const viewport = page.viewportSize();
  assert.ok(dialogBounds && Math.abs(dialogBounds.x + dialogBounds.width / 2 - viewport.width / 2) < 2, 'dialog must be horizontally centered');
  assert.ok(Math.abs(dialogBounds.y + dialogBounds.height / 2 - viewport.height / 2) < 2, 'dialog must be vertically centered');
  await page.getByLabel('知识库名称', { exact: true }).fill('材料问答');
  await page.getByRole('button', {name: '模型配置', exact: true}).click();
  await page.getByLabel('知识库摘要模型', {exact: true}).selectOption('profile:model-test');
  assert.equal(await page.getByLabel('知识库摘要模型', {exact: true}).inputValue(), 'profile:model-test');
  await page.getByLabel('知识库Embedding模型', {exact: true}).selectOption('embedding-no-key');
  await page.getByLabel('知识库重排模型', {exact: true}).selectOption('reranker-no-key');
  await page.getByLabel('知识库摘要模型', {exact: true}).selectOption('provider:deepseek');
  await page.getByRole('button', {name: '解析引擎', exact: true}).click();
  await page.getByLabel('Word · .docx解析引擎', {exact: true}).selectOption('mineru');
  await page.getByLabel('PPT · .pptx解析引擎', {exact: true}).selectOption('builtin');
  await page.getByLabel('Excel解析引擎', {exact: true}).selectOption('builtin');
  await page.getByLabel('Excel解析引擎', {exact: true}).locator('..').getByRole('checkbox', {name: '电子表格第一行作为表头', exact: true}).uncheck();
  await page.getByRole('button', {name: '分块设置', exact: true}).click();
  await page.getByLabel('分块模式', {exact: true}).selectOption('custom');
  await setChunkSize(page, 900);
  await page.getByRole('button', {name: '检索设置', exact: true}).click();
  await page.getByLabel('关键词最低得分', {exact: true}).fill('0.45');
  await page.getByLabel('RRF 平滑参数', {exact: true}).fill('0');
  await page.getByLabel('RRF 向量权重', {exact: true}).fill('0');
  await page.getByLabel('RRF 关键词权重', {exact: true}).fill('0');
  await page.getByText('两路 RRF 权重不能同时为 0。', {exact: true}).waitFor();
  await page.getByRole('button', {name: '创建知识库', exact: true}).click();
  assert.equal(bases.length, 1, 'invalid fusion weights must not be submitted');
  await page.getByLabel('RRF 关键词权重', {exact: true}).fill('0.8');
  await page.getByLabel('重排最低得分', {exact: true}).fill('');
  await page.getByLabel('重排最低得分', {exact: true}).pressSequentially('-2.5');
  assert.equal(await page.getByLabel('重排最低得分', {exact: true}).inputValue(), '-2.5');
  await page.getByRole('button', {name: '基本信息', exact: true}).click();
  assert.equal(await page.getByLabel('知识库名称', {exact: true}).inputValue(), '材料问答');
  await page.getByRole('button', { name: '问答', exact: true }).click();
  await page.getByRole('button', { name: '创建知识库', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(bases[1].kind, 'faq');
  assert.equal(bases[1].processing.max_chunk_size, 900);
  assert.equal(bases[1].processing.extract_images, true);
  assert.equal(bases[1].summary_provider, 'deepseek');
  assert.equal(bases[1].embedding_model_id, 'embedding-no-key');
  assert.equal(bases[1].reranker_model_id, 'reranker-no-key');
  assert.equal(bases[1].retrieval.keyword_score_threshold, 0.45);
  assert.equal(bases[1].retrieval.rrf_k, 0);
  assert.equal(bases[1].retrieval.rrf_vector_weight, 0);
  assert.equal(bases[1].retrieval.rrf_keyword_weight, 0.8);
  assert.equal(bases[1].retrieval.rerank_score_threshold, -2.5);
  assert.equal(bases[1].parser_rules.find(rule => rule.file_types.includes('xlsx')).engine, 'builtin');
  assert.equal(bases[1].parser_rules.find(rule => rule.file_types.includes('xlsx')).xlsx_first_row_as_header, false);
  assert.equal(bases[1].parser_rules.find(rule => rule.file_types.includes('docx')).engine, 'mineru');
  assert.equal(bases[1].parser_rules.find(rule => rule.file_types.includes('pptx')).engine, 'builtin');
  await page.getByRole('button', { name: /^全部\s*\d+$/ }).click();
  await page.getByRole('heading', { name: '耐磨钢', exact: true }).click();
  await page.getByRole('tab', {name: '图片库', exact: true}).click();
  await page.getByRole('tab', {name: '图片库', exact: true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('kbTab'), 'gallery');
  assert.equal(await page.getByRole('dialog').count(), 0, 'Gallery is a main view');
  await page.getByRole('tab', {name: '文档', exact: true}).click();
  assert.equal(await page.getByRole('complementary', {name: '文档文件夹', exact: true}).count(), 0);
  await page.getByLabel('打开文档筛选', {exact: true}).click();
  const tagFilter = page.getByRole('region', {name: '文档筛选条件', exact: true});
  await tagFilter.getByRole('checkbox', {name: '热处理', exact: true}).check();
  await page.getByText('1 个文档', {exact: true}).waitFor();
  assert.equal(new URL(requests.filter(request => request.path.endsWith('/documents')).at(-1).url, 'http://localhost').searchParams.get('tag_ids'), 'tag-1');
  await tagFilter.getByRole('checkbox', {name: '材料', exact: true}).check();
  await page.getByText('2 个文档', {exact: true}).waitFor();
  await page.getByLabel('搜索筛选标签', {exact: true}).fill('材料');
  assert.equal(await tagFilter.getByRole('checkbox').count(), 1);
  await tagFilter.getByRole('button', {name: '清除', exact: true}).click();
  await page.getByText('22 个文档', {exact: true}).waitFor();
  await page.getByLabel('打开文档筛选', {exact: true}).click();
  assert.equal(await page.locator('input[webkitdirectory]').count(), 1);
  await page.locator('input[type=file]').first().setInputFiles({name: 'cancel.txt', mimeType: 'text/plain', buffer: Buffer.from('cancel me')});
  const uploadDialog = page.getByRole('dialog', {name: '确认上传', exact: true});
  await uploadDialog.getByRole('button', {name: '新建上传目录', exact: true}).click();
  await uploadDialog.getByLabel('新目录完整路径', {exact: true}).fill('上传新目录');
  await uploadDialog.getByRole('button', {name: '创建并选择', exact: true}).click();
  await uploadDialog.getByLabel('新目录完整路径', {exact: true}).waitFor({state: 'hidden'});
  assert.equal(await uploadDialog.getByLabel('上传目标目录', {exact: true}).inputValue(), '上传新目录');
  assert.ok(folders.includes('上传新目录'));
  await uploadDialog.getByRole('button', {name: '移除上传文件 cancel.txt', exact: true}).click();
  assert.equal(await uploadDialog.getByRole('button', {name: '确认上传并解析', exact: true}).isDisabled(), true);
  await uploadDialog.getByRole('button', {name: '取消', exact: true}).click();
  assert.equal(requests.filter(request => request.path === '/api/literature/uploads/sessions').length, 0);
  await page.locator('input[webkitdirectory]').evaluate(input => {
    const file = new File(['steel folder evidence'], 'evidence.txt', {type: 'text/plain'});
    Object.defineProperty(file, 'webkitRelativePath', {value: '试验材料/回火/evidence.txt'});
    const transfer = new DataTransfer(); transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));
  });
  await page.getByRole('dialog', {name: '确认上传', exact: true}).waitFor();
  assert.equal(requests.filter(request => request.path === '/api/literature/uploads/sessions').length, 0, 'file selection must not upload before confirmation');
  await page.getByRole('button', {name: '确认上传并解析', exact: true}).click();
  await uploadDialog.waitFor({state: 'hidden'});
  const uploads = page.getByRole('complementary', {name: '全局上传任务中心', exact: true});
  await uploads.getByRole('alert').filter({hasText: '解析暂时不可用'}).waitFor();
  await uploads.getByRole('button', {name: /重试上传 .*evidence\.txt$/}).click();
  await page.waitForFunction(() => document.querySelector('[aria-label="全局上传任务中心"]')?.textContent.includes('处理完成'));
  assert.equal(requests.filter(request => request.path === '/api/literature/process').length, 2);
  const resumedProcessing = requests.find(request => request.path === '/api/literature/process');
  assert.equal(resumedProcessing?.data.document_id, 'folder-upload', 'uploaded bytes must still start parsing after session reuse');
  assert.deepEqual(resumedProcessing.data.filenames, ['unique-evidence.txt']);
  assert.ok(requests.some(r => r.path.endsWith('/documents/folder-upload/organization') && r.data.folder === '试验材料/回火' && !('tags' in r.data)));
  const officeFiles = ['evidence.ODT', 'evidence.odp', 'evidence.ods', 'evidence.xlsb'];
  const parsingBeforeOffice = requests.filter(request => request.path === '/api/literature/process').length;
  await page.locator('input[type=file]').first().setInputFiles(officeFiles.map(name => ({
    name, mimeType: 'application/octet-stream', buffer: Buffer.from(`fixture ${name}`),
  })));
  for (const name of officeFiles) await uploadDialog.getByRole('button', {name: `移除上传文件 ${name}`, exact: true}).waitFor();
  await uploadDialog.getByRole('button', {name: '确认上传并解析', exact: true}).click();
  await uploadDialog.waitFor({state: 'hidden'});
  await uploads.getByText('处理完成', {exact: true}).nth(officeFiles.length).waitFor();
  assert.deepEqual(requests.filter(request => request.path === '/api/literature/uploads/sessions'
    && officeFiles.includes(request.data.filename)).map(request => request.data.filename).sort(), [...officeFiles].sort());
  assert.equal(requests.filter(request => request.path === '/api/literature/process').length, parsingBeforeOffice + officeFiles.length,
    'each supported Office format must reach parsing instead of failing frontend validation');
  await uploads.getByRole('button', {name: '清除已结束', exact: true}).click();
  await uploads.waitFor({state: 'hidden'});
  await setDocumentFilter('筛选文件类型', 'png');
  await page.getByRole('checkbox', {name: '全选当前文档', exact: true}).check();
  await page.getByRole('button', {name: '移动到文件夹', exact: true}).click();
  const movedBefore = requests.filter(r => r.path.endsWith('/organization')).length;
  await page.getByRole('dialog').getByLabel('新建文件夹路径', {exact: true}).fill('新目录');
  await page.getByRole('dialog').getByLabel('新建文件夹路径', {exact: true}).press('Enter');
  await page.getByRole('dialog').getByRole('treeitem', {name: /^新目录/}).waitFor();
  assert.equal(requests.filter(r => r.path.endsWith('/organization')).length, movedBefore, 'creating a target folder must not submit the document move');
  await page.getByRole('dialog').getByRole('button', {name: '确认', exact: true}).click();
  await page.getByRole('dialog').waitFor({state: 'hidden'});
  assert.deepEqual(requests.filter(r => r.path.endsWith('/organization')).at(-1).data, {folder: '新目录'});
  await page.getByRole('checkbox', {name: '全选当前文档', exact: true}).check();
  await page.getByRole('button', {name: '设置标签', exact: true}).click();
  await page.getByRole('dialog').getByRole('button', {name: '确认', exact: true}).click();
  await page.getByRole('dialog').waitFor({state: 'hidden'});
  assert.deepEqual(requests.filter(r => r.path.endsWith('/documents/tags')).at(-1).data, {kb_id: 'kb-1', document_ids: ['doc-1'], tag_ids: []});
  await setDocumentFilter('筛选文件类型', 'png');
  assert.equal(await page.getByRole('button', {name: '耐磨钢试验.png', exact: true}).count(), 1);
  assert.equal(await page.getByRole('button', {name: '网页资料0', exact: true}).count(), 0);
  await clearDocumentFilters();
  await setDocumentFilter('筛选文档来源', 'url');
  await page.getByRole('checkbox', {name: '全选当前文档', exact: true}).check();
  await page.getByText('已选 20 项', {exact: true}).waitFor();
  await page.getByRole('button', {name: '下一页', exact: true}).click();
  await page.getByRole('checkbox', {name: '全选当前文档', exact: true}).check();
  await page.getByText('已选 21 项', {exact: true}).waitFor();
  await page.getByRole('checkbox', {name: '全选当前文档', exact: true}).uncheck();
  await page.getByText('已选 20 项', {exact: true}).waitFor();
  await clearDocumentFilters();
  await openDocumentFilters();
  await page.getByLabel('更新开始日期', {exact: true}).fill('2026-09-14');
  await page.getByLabel('更新结束日期', {exact: true}).fill('2026-09-14');
  await page.getByRole('button', {name: '卡片视图', exact: true}).click();
  assert.equal(await page.getByRole('button', {name: '卡片视图', exact: true}).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', {name: /^耐磨钢试验\.png/}).waitFor();
  assert.equal(await page.getByRole('button', {name: /^网页资料0/}).count(), 0);
  await page.getByRole('button', {name: '列表视图', exact: true}).click();
  await clearDocumentFilters();
  await page.getByLabel('添加文档', {exact: true}).click();
  await page.getByRole('button', { name: '新建文档', exact: true }).click();
  await page.getByLabel('文档标题', { exact: true }).fill('手动试验记录');
  await page.getByRole('textbox', { name: '文档正文', exact: true }).fill('**回火记录**\n\n硬度符合要求。');
  await page.getByRole('dialog').locator('strong').filter({ hasText: '回火记录' }).waitFor();
  await page.getByRole('button', { name: '保存并入库', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.ok(requests.some(r => r.path.endsWith('/manual') && r.data.title === '手动试验记录'));
  await page.getByRole('row').filter({has: page.getByRole('button', {name: '耐磨钢试验.png', exact: true})}).getByRole('button', {name: '重新解析', exact: true}).click();
  assert.deepEqual(errors, []);
  await page.getByLabel('解析模式', {exact: true}).selectOption('fast');
  await setChunkSize(page, 1200);
  await page.getByLabel('页码范围', {exact: true}).fill('1-3');
  await page.getByRole('button', {name: '开始重新解析', exact: true}).click();
  await page.getByRole('dialog').waitFor({state: 'hidden'});
  const reparseRequest = requests.filter(request => request.path === '/api/literature/process').at(-1);
  assert.equal(reparseRequest.data.parse_mode, 'fast');
  assert.equal(reparseRequest.data.max_chunk_size, 1200);
  assert.equal(reparseRequest.data.page_ranges, '1-3');
  assert.equal(reparseRequest.data.document_id, 'doc-1');
  assert.equal(bases[0].processing.max_chunk_size, undefined, 'one-run settings must not mutate KB defaults');
  await page.getByLabel('添加文档', {exact: true}).click();
  await page.getByRole('button', {name: '导入网页', exact: true}).click();
  await uploadDialog.getByLabel('网页地址（每行一个）', {exact: true}).fill('https://example.test/one\nhttps://example.test/retry\nhttps://example.test/one');
  await uploadDialog.getByRole('button', {name: '添加网页', exact: true}).click();
  assert.equal(await uploadDialog.getByRole('button', {name: /^移除网页 /}).count(), 2);
  await setChunkSize(uploadDialog, 1100);
  const previewCount = requests.filter(request => request.path.endsWith('/web-preview')).length;
  assert.equal(previewCount, 0, 'adding URL entries must not fetch before confirmation');
  await uploadDialog.getByRole('button', {name: '确认上传并解析', exact: true}).click();
  await uploadDialog.getByRole('alert').filter({hasText: '网页读取暂时失败'}).waitFor();
  assert.equal(await uploadDialog.getByRole('button', {name: /^移除网页 /}).count(), 1);
  await uploadDialog.getByRole('button', {name: '确认上传并解析', exact: true}).click();
  await uploadDialog.waitFor({state: 'hidden'});
  const importedWeb = requests.filter(request => request.path.endsWith('/manual') && request.data.source_url?.startsWith('https://example.test/'));
  assert.equal(importedWeb.length, 2, 'retry must not reimport successful URLs');
  assert.ok(importedWeb.every(request => request.data.processing.max_chunk_size === 1100));
  await page.getByRole('button', { name: '耐磨钢试验.png', exact: true }).click();
  await page.getByRole('dialog').locator('strong').filter({ hasText: '已解析' }).waitFor();
  assert.equal(await page.getByRole('dialog').locator('table').innerText(), '温度\t硬度\n200\t50');
  const sidebar = page.getByRole('dialog', {name: '耐磨钢试验.png', exact: true});
  const beforeResize = await sidebar.boundingBox();
  const grip = await sidebar.getByRole('separator', {name: '调整侧栏宽度', exact: true}).boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 96, grip.y + grip.height / 2, {steps: 6});
  await page.mouse.up();
  const resizedWidth = (await sidebar.boundingBox()).width;
  assert.ok(resizedWidth > beforeResize.width + 90, 'document sidebar can be resized by dragging');
  await sidebar.getByRole('button', {name: '最大化侧栏', exact: true}).click();
  assert.ok(Math.abs((await sidebar.boundingBox()).width - page.viewportSize().width) < 2);
  await sidebar.getByRole('button', {name: '还原侧栏', exact: true}).click();
  assert.ok(Math.abs((await sidebar.boundingBox()).width - resizedWidth) < 2);
  await page.getByRole('button', { name: '分块与版本', exact: true }).click();
  await page.getByText('回火温度影响组织与性能。', { exact: true }).waitFor();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', {name: '耐磨钢试验.png', exact: true}).click();
  await sidebar.waitFor();
  assert.ok(Math.abs((await sidebar.boundingBox()).width - resizedWidth) < 2, 'document sidebar remembers its width after reopening');
  await sidebar.getByRole('button', {name: '关闭', exact: true}).click();
  await openAuxiliary('检索测试');
  await page.getByRole('textbox', { name: '检索问题' }).fill('回火温度');
  await page.getByRole('button', { name: '测试', exact: true }).click();
  await page.getByRole('heading', { name: '测试文献', exact: true }).waitFor();
  assert.ok(requests.some(r => r.path === '/api/knowledge-workspace/kb-1/search' && r.data.query === '回火温度'));
  assert.equal(requests.filter(r => r.path.endsWith('/search')).at(-1).data.score_threshold, -10);
  await page.getByLabel('最低检索得分', {exact: true}).fill('2.5');
  await page.getByRole('button', {name: '测试', exact: true}).click();
  await page.getByRole('heading', {name: '测试文献', exact: true}).waitFor();
  assert.equal(requests.filter(r => r.path.endsWith('/search')).at(-1).data.score_threshold, 2.5);
  await openAuxiliary('共享设置');
  await openAuxiliary('标签管理');
  await page.getByRole('button', { name: '新建标签', exact: true }).click();
  await page.getByLabel('标签名称', { exact: true }).fill('工艺试验');
  await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
  await page.getByRole('dialog', {name: '新建标签', exact: true}).waitFor({ state: 'hidden' });
  assert.ok(tags.some(tag => tag.name === '工艺试验' && tag.count === 0));
  await page.getByRole('button', { name: '重命名标签工艺试验', exact: true }).click();
  await page.getByLabel('标签名称', { exact: true }).fill('回火试验');
  await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
  await page.getByRole('dialog', {name: '重命名标签', exact: true}).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: '删除标签回火试验', exact: true }).click();
  assert.ok(tags.some(tag => tag.name === '回火试验'));
  await page.getByRole('dialog').getByRole('button', { name: '确认', exact: true }).click();
  await page.getByRole('dialog', {name: '删除标签', exact: true}).waitFor({ state: 'hidden' });
  assert.equal(tags.some(tag => tag.name === '回火试验'), false);
  await openAuxiliary('共享设置');
  await page.getByRole('button', { name: '设为公开', exact: true }).click();
  assert.equal(requests.filter(r => r.path.endsWith('/sharing')).length, 0);
  await page.getByRole('button', { name: '确认更改', exact: true }).click();
  await page.getByRole('dialog', {name: '确认更改共享范围', exact: true}).waitFor({ state: 'hidden' });
  assert.equal(bases[0].access_mode, 'public');
  await openAuxiliary('处理记录');
  await page.getByRole('button', { name: /处理批次 · 完成/ }).click();
  await page.getByText('[indexing] 文档索引完成', { exact: true }).waitFor();
  await openAuxiliary('成员管理');
  await page.getByText('member-b · 编辑者', {exact: true}).waitFor();
  await page.getByLabel('成员用户名', {exact: true}).fill('member-a');
  await page.getByRole('button', {name: '移除', exact: true}).nth(1).click();
  assert.equal(members.length, 2, 'removal must wait for confirmation');
  await page.getByRole('button', {name: '确认移除', exact: true}).click();
  await page.getByRole('dialog', {name: '移除成员', exact: true}).waitFor({state: 'hidden'});
  assert.deepEqual(members.map(m => m.username), ['member-a'], 'remove the selected row, not stale input');
  await page.getByRole('dialog', {name: '知识库设置', exact: true}).getByRole('button', {name: '关闭', exact: true}).click();
  await openAuxiliary('活动记录');
  await page.getByRole('button', {name: /成员移除/}).click();
  await page.getByRole('dialog', {name: '成员移除', exact: true}).getByText('member-b: editor', {exact: true}).waitFor();
  await page.getByRole('dialog', {name: '成员移除', exact: true}).getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByRole('dialog', {name: '知识库设置', exact: true}).getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByRole('tab', {name: '图谱', exact: true}).click();
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).waitFor();
  const graphSvg = page.getByLabel('Wiki节点与关系', {exact: true});
  const transformBefore = await graphSvg.locator(':scope > g').getAttribute('transform');
  await page.getByRole('button', {name: '放大图谱', exact: true}).click();
  assert.notEqual(await graphSvg.locator(':scope > g').getAttribute('transform'), transformBefore);
  await page.getByRole('button', {name: '隐藏箭头', exact: true}).click();
  assert.equal(await graphSvg.locator('line[marker-end]').count(), 0);
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).focus();
  const expandedResponse = page.waitForResponse(response => {const url = new URL(response.url());return url.pathname.endsWith('/wiki-graph') && url.searchParams.get('center') === 'heat' && url.searchParams.get('depth') === '1';});
  await page.keyboard.press('Enter');
  await expandedResponse;
  await page.getByRole('button', {name: '返回全库概览', exact: true}).waitFor();
  await page.getByRole('button', {name: '聚焦 独立工艺', exact: true}).waitFor({state: 'hidden'});
  assert.equal(await page.getByRole('button', {name: '聚焦 独立工艺', exact: true}).count(), 0, 'ego view replaces the whole-library overview');
  await page.getByRole('button', {name: '返回全库概览', exact: true}).click();
  await page.getByRole('button', {name: '返回全库概览', exact: true}).waitFor({state: 'hidden'});
  await page.getByRole('button', {name: '聚焦 独立工艺', exact: true}).waitFor();
  assert.equal(await page.getByRole('button', {name: '返回全库概览', exact: true}).count(), 0);
  await page.getByText('加载图谱中…', {exact: true}).waitFor({state: 'hidden'});
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).click();
  const readingDrawer = page.getByRole('dialog').filter({has: page.getByRole('article')});
  await readingDrawer.getByRole('article').getByRole('heading', {name: '回火工艺', exact: true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('kbTab'), 'graph');
  await Promise.all([
    page.waitForResponse(response => {const url = new URL(response.url());return url.pathname.endsWith('/wiki-graph') && url.searchParams.get('center') === 'steel';}),
    readingDrawer.getByRole('button', {name: '材料详情', exact: true}).click(),
  ]);
  await readingDrawer.getByRole('article').getByRole('heading', {name: '耐磨钢实体', exact: true}).waitFor();
  await page.getByRole('button', {name: '返回全库概览', exact: true}).click();
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).waitFor();
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).click();
  await readingDrawer.getByRole('article').getByRole('heading', {name: '回火工艺', exact: true}).waitFor();
  await page.evaluate(() => {window.graphSettle = {value: '', changed: performance.now()};});
  await page.waitForFunction(() => {
    const value = document.querySelector('svg[aria-label="Wiki节点与关系"] > g')?.getAttribute('transform');
    if (window.graphSettle.value !== value) {window.graphSettle = {value, changed: performance.now()}; return false;}
    return performance.now() - window.graphSettle.changed > 150;
  });
  const preservedTransform = await graphSvg.locator(':scope > g').getAttribute('transform');
  await readingDrawer.getByRole('button', {name: '关闭', exact: true}).click();
  assert.equal(await graphSvg.locator(':scope > g').getAttribute('transform'), preservedTransform);
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).click();
  await readingDrawer.getByRole('button', {name: '在Wiki中打开', exact: true}).click();
  await page.getByRole('heading', {name: '回火工艺', exact: true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('kbWiki'), 'wiki-a');
  await page.goBack();
  await page.getByRole('button', {name: '聚焦 回火工艺', exact: true}).waitFor();
  await readingDrawer.getByRole('article').getByRole('heading', {name: '回火工艺', exact: true}).waitFor();
  await readingDrawer.getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByRole('checkbox', {name: '实体', exact: true}).uncheck();
  await page.getByRole('button', {name: '聚焦 耐磨钢实体', exact: true}).waitFor({state: 'hidden'});
  await page.getByLabel('搜索Wiki图谱', {exact: true}).fill('不存在的页面');
  await page.getByText('没有匹配页面', {exact: true}).waitFor();
  assert.ok(requests.some(request => request.path.endsWith('/wiki-graph-search')), 'graph search must query the server');
  await page.screenshot({path: join(tmpdir(), 'steel-knowledge-graph.png'), fullPage: true});
  await page.getByRole('tab', {name: 'Wiki', exact: true}).click();
  await page.getByLabel('Wiki更多操作', {exact: true}).click();
  await page.getByRole('button', {name: '检查来源问题', exact: true}).click();
  await page.getByText('1 项待处理来源问题', {exact: true}).waitFor();
  await page.getByRole('button', {name: '忽略', exact: true}).click();
  await page.getByText('0 项待处理来源问题', {exact: true}).waitFor();
  assert.equal(wikiIssueStatus, 'ignored');
  await page.getByLabel('显示已忽略和已解决的问题', {exact: true}).check();
  await page.getByRole('button', {name: '重新打开', exact: true}).click();
  await page.getByText('1 项待处理来源问题', {exact: true}).waitFor();
  assert.equal(wikiIssueStatus, 'open');
  await page.getByRole('button', {name: '收起', exact: true}).click();
  await page.getByRole('button', {name: '新建根目录', exact: true}).click();
  const folderEditor = page.getByRole('dialog', {name: '新建Wiki目录', exact: true});
  await folderEditor.getByLabel('目录名称', {exact: true}).fill('新目录');
  await folderEditor.getByRole('button', {name: '保存目录', exact: true}).click();
  await folderEditor.waitFor({state: 'hidden'});
  await page.getByRole('button', {name: '打开目录新目录', exact: true}).waitFor();
  await page.getByLabel('Wiki更多操作', {exact: true}).click();
  await page.getByRole('button', {name: '批量生成摘要', exact: true}).click();
  await page.getByLabel('搜索来源文档', {exact: true}).fill('耐磨钢试验');
  await page.getByRole('checkbox', {name: '耐磨钢试验.png', exact: true}).waitFor();
  await page.getByRole('button', {name: '选择本页', exact: true}).click();
  await page.getByRole('button', {name: '开始生成', exact: true}).click();
  await page.getByText('所选 1 篇文档已有摘要或已归档，本次无需生成。', {exact: true}).waitFor();
  assert.ok(requests.some(request => request.path.endsWith('/wiki-generate-batch') && request.data.document_ids.join() === 'doc-1' && request.data.update_existing === false));
  await page.getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByLabel('Wiki更多操作', {exact: true}).click();
  await page.getByRole('button', {name: '已归档页面', exact: true}).click();
  await page.getByRole('button', {name: '恢复页面', exact: true}).click();
  assert.equal(archivedWiki, true, 'restore requires confirmation');
  await page.getByRole('button', {name: '确认恢复', exact: true}).click();
  await page.getByText('暂无已归档页面', {exact: true}).waitFor();
  assert.equal(archivedWiki, false);
  await page.getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByLabel('筛选Wiki类型', {exact: true}).selectOption('entity');
  await page.getByRole('button', {name: '耐磨钢实体', exact: true}).waitFor();
  assert.equal(await page.getByRole('button', {name: '回火工艺', exact: true}).count(), 0);
  await page.getByLabel('筛选Wiki类型', {exact: true}).selectOption('');
  await page.getByRole('button', {name: '回火工艺', exact: true}).click();
  await page.getByRole('button', {name: '版本历史', exact: true}).click();
  const versions = page.getByRole('dialog', {name: 'Wiki版本历史', exact: true});
  await versions.getByRole('navigation', {name: 'Wiki版本列表', exact: true}).getByRole('button', {name: /版本 1/}).click();
  await versions.getByRole('button', {name: '逐次变更', exact: true}).click();
  await page.getByRole('region', {name: 'Wiki版本差异'}).getByText('回火研究正文', {exact: true}).waitFor();
  await page.getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByRole('button', {name: '材料详情', exact: true}).waitFor();
  assert.equal(await page.getByRole('button', {name: '未知页面', exact: true}).count(), 1, 'unresolved links remain navigable and report server errors');
  assert.equal(await page.locator('article code').innerText(), '[[steel|代码示例]]');
  await page.getByRole('button', {name: '材料详情', exact: true}).click();
  await page.getByText('材料页面正文', {exact: true}).waitFor();
  await page.getByRole('region', {name: '反向引用'}).getByRole('button', {name: '回火工艺', exact: true}).click();
  await page.getByRole('heading', {name: '回火工艺', exact: true}).waitFor();
  await openAuxiliary('标签管理');
  assert.equal(new URL(page.url()).searchParams.get('kbTab'), 'tags');
  await page.getByRole('dialog', {name: '知识库设置', exact: true}).getByRole('button', {name: '关闭', exact: true}).click();
  await page.getByRole('heading', {name: '回火工艺', exact: true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('kbWiki'), 'wiki-a', 'closing a utility drawer must preserve the current Wiki page');
  await page.getByRole('button', {name: '修复助手', exact: true}).click();
  const fixAssistant = page.getByRole('dialog', {name: 'Wiki修复助手 · 回火工艺', exact: true});
  assert.equal(await fixAssistant.getByRole('button', {name: '生成修复草稿', exact: true}).isDisabled(), true);
  await fixAssistant.getByRole('checkbox', {name: '耐磨钢试验.png', exact: true}).check();
  await fixAssistant.getByRole('button', {name: '生成修复草稿', exact: true}).click();
  await fixAssistant.getByRole('region', {name: '修复预览', exact: true}).waitFor();
  assert.equal(wikiFixed, false);
  assert.equal(await fixAssistant.getByRole('button', {name: '确认应用修复', exact: true}).isDisabled(), true);
  await fixAssistant.getByRole('button', {name: '继续修复并预览', exact: true}).click();
  await fixAssistant.getByRole('region', {name: '修复预览', exact: true}).waitFor();
  assert.equal(requests.filter(request => request.path.endsWith('/fix-draft')).at(-1).data.previous_draft_id, 'draft-1');
  await fixAssistant.getByRole('checkbox', {name: '我已核对引用及修改，确认用此草稿替换正文、摘要和来源。', exact: true}).check();
  await fixAssistant.getByRole('button', {name: '确认应用修复', exact: true}).click();
  await fixAssistant.waitFor({state: 'hidden'});
  await page.getByText('来源支持的修复正文[1]', {exact: true}).waitFor();
  assert.equal(wikiFixed, true);
  await page.getByLabel('切换知识库', {exact: true}).selectOption('kb-2');
  assert.equal(new URL(page.url()).searchParams.get('kb'), 'kb-2');
  assert.equal(new URL(page.url()).searchParams.get('kbWiki'), null);
  await page.getByLabel('切换知识库', {exact: true}).selectOption('kb-1');
  await page.getByRole('navigation', {name: '知识库路径'}).getByRole('button', {name: '知识库', exact: true}).click();
  await page.getByLabel('知识库空间筛选', {exact: true}).selectOption('space-1');
  await page.getByRole('heading', {name: '耐磨钢', exact: true}).click();
  await page.getByLabel('切换知识库', {exact: true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('kb'), 'kb-1');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('navigation', {name: '知识库路径'}).getByRole('button', {name: '知识库', exact: true}).click();
  await page.getByRole('button', {name: /^全部\s*\d+$/}).click();
  await page.getByRole('heading', {name: '耐磨钢', exact: true}).click();
  await page.getByRole('navigation', {name: '知识库路径'}).getByRole('button', {name: '知识库', exact: true}).click();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: join(tmpdir(), 'steel-knowledge-workspace-mobile.png'), fullPage: true });
  assert.deepEqual(errors, []);
  console.log('Knowledge workspace browser checks passed (isolated API fixtures).');
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    console.error('Workspace failure state:', {errors, requests: requests.slice(-6), dialogs: await page.getByRole('dialog').allTextContents()});
    await page.screenshot({path: join(tmpdir(), 'steel-knowledge-workspace-failure.png'), fullPage: true});
  }
  throw error;
} finally { await browser?.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
