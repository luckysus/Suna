// Isolated browser regression: real dialog/request hook, no backend or user data.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from './knowledge-test-build.mjs';

const require = process.env.KNOWLEDGE_TEST_NODE_MODULES ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs')) : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { contents: `import React from 'react';import {createRoot} from 'react-dom/client';
    import Dialog from './src/components/knowledge/KnowledgeReparseDialog';
    import useDocuments from './src/components/knowledge/useKnowledgeDocuments';
    import {emptySettings} from './src/services/knowledgeWorkspace';
    const kb={...emptySettings(),id:'kb',name:'默认知识库',storage_folder:'folder',can_write:true,is_mine:true};
    const doc={id:'doc',source_file:'paper.pdf',paper_name:'paper',status:'completed'};
    window.originalDefaults=JSON.stringify(kb);
    function Fixture(){const state=useDocuments(kb);return <Dialog kb={kb} document={doc} busy={state.busy} onClose={()=>{}}
      onSubmit={async(model,processing)=>{await state.process(doc,model,processing);window.defaultsAfter=JSON.stringify(kb);}}/>;}
    createRoot(document.getElementById('root')).render(<Fixture/>);`, resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"development"' },
});
const browser = await chromium.launch({headless: true, ...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath: process.env.KNOWLEDGE_TEST_CHROME} : {})});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [], writes = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http://reparse.test/**', async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    if (path === '/') return route.fulfill({contentType: 'text/html', body: '<div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if (path === '/bundle.js') return route.fulfill({contentType: 'text/javascript', body: bundle.outputFiles[0].text});
    if (path === '/api/knowledge-parsers/status') return route.fulfill({json: {engines: {builtin: {status: 'available'}, mineru: {status: 'available'}}, file_types: {'.xlsx': {engine: 'builtin', status: 'available'}}, xlsx_builtin: {status: 'available', message: '内置'}, remote_checked: false}});
    if (path.endsWith('/image-pipelines/schema')) return route.fulfill({json: {pipelines: []}});
    if (path.endsWith('/image-pipelines/validate')) return route.fulfill({json: {valid: true}});
    if (request.method() !== 'GET') {
      writes.push({path, method: request.method(), body: request.postDataJSON()});
      assert.equal(path, '/api/literature/process', 'single-shot UI must never update KB defaults');
      return route.fulfill({json: {job_id: 'fixture'}});
    }
    if (path.endsWith('/model-profiles')) return route.fulfill({json: {models: [
      {id:'vision',name:'视觉',kind:'vision',model_name:'vision'}, {id:'asr',name:'语音',kind:'asr',model_name:'asr'},
    ]}});
    if (path.endsWith('/processing-config')) return route.fulfill({json: {config: null, revision: 0}});
    if (path.endsWith('/documents')) return route.fulfill({json: {documents: []}});
    if (path === '/api/knowledge-parsers/status') return route.fulfill({json: {engines:{},file_types:{},xlsx_builtin:{status:'available',message:'内置'},remote_checked:false}});
    throw new Error(`Unexpected request ${path}`);
  });
  await page.goto('http://reparse.test/');
  const dialog = page.getByRole('dialog', {name:'重新解析：paper.pdf'});
  await dialog.waitFor();
  const pick = async (name, option) => {
    await dialog.getByRole('button', {name,exact:true}).click();
    await dialog.getByRole('listbox', {name,exact:true}).getByRole('option', {name:option}).click();
  };
  await dialog.getByLabel('PDF 强制扫描识别', {exact:true}).check();
  await dialog.getByLabel('页码范围', {exact:true}).fill('2-5');
  await dialog.getByText('本次解析规则', {exact:true}).click();
  await pick('Excel解析引擎', /^内置解析/);
  await dialog.getByLabel('电子表格第一行作为表头', {exact:true}).uncheck();
  await dialog.getByText('本次问题生成与标签', {exact:true}).click();
  await dialog.getByRole('checkbox', {name:/^AI 问题生成/}).check();
  await dialog.locator('[data-settings-section="advanced"] input[type="number"]').fill('2');
  await dialog.getByLabel(/^问题生成要求/).fill('只问材料性能');
  await dialog.getByLabel(/^表格元数据生成要求/).fill('保留单位');
  await dialog.getByText('本次图谱抽取', {exact:true}).click();
  await dialog.getByRole('checkbox', {name:/^启用实体关系提取/}).check();
  await dialog.getByLabel('抽取要求', {exact:true}).fill('只提取钢种和工艺');
  await dialog.getByText('本次图片理解与语音识别', {exact:true}).click();
  await dialog.getByRole('checkbox', {name:/^多模态功能/}).check();
  await pick('知识库图片理解模型', '视觉 · vision');
  await pick('图片描述语言', '中文');
  await dialog.getByLabel('图片解析要求', {exact:true}).fill('描述组织');
  await dialog.getByRole('checkbox', {name:/^启用音频语音识别/}).check();
  await pick('知识库语音识别模型', '语音 · asr');
  await dialog.getByLabel('本次语音语言', {exact:true}).fill('zh');
  await dialog.getByRole('button', {name:'开始重新解析',exact:true}).click();
  await page.waitForFunction(() => window.defaultsAfter !== undefined);
  assert.equal(writes.length, 1);
  const body = writes[0].body, config = body.process_config;
  assert.equal(body.knowledge_base_id, 'kb'); assert.equal(body.document_id, 'doc');
  assert.deepEqual(body.filenames, ['paper.pdf']); assert.equal(body.page_ranges, '2-5');
  assert.equal(config.parser_rules.find(rule => rule.file_types.includes('xlsx')).xlsx_first_row_as_header, false);
  assert.equal(config.parser_engine_overrides.pdf_force_scanned, 'true');
  assert.deepEqual(config.enrichment.question_generation, {enabled:true,question_count:2,instructions:'只问材料性能'});
  assert.equal(config.enrichment.graph.enabled, true); assert.equal(config.enrichment.graph.custom_instructions, '只提取钢种和工艺');
  assert.equal(config.image_model_id, 'vision'); assert.equal(config.image_description_language, 'zh');
  assert.equal(config.image_instructions, '描述组织'); assert.equal(config.audio_model_id, 'asr'); assert.equal(config.asr_language, 'zh');
  assert.ok(await page.evaluate(() => window.originalDefaults === window.defaultsAfter));
  // Explicit false survives the same UI/request path, instead of falling back to defaults.
  await dialog.getByRole('checkbox', {name:/^AI 问题生成/}).uncheck();
  await dialog.getByRole('checkbox', {name:/^启用实体关系提取/}).uncheck();
  await dialog.getByLabel('PDF 强制扫描识别', {exact:true}).uncheck();
  const response = page.waitForResponse(response => response.url().endsWith('/api/literature/process'));
  await dialog.getByRole('button', {name:'开始重新解析',exact:true}).click(); await response;
  assert.equal(writes[1].body.process_config.enrichment.question_generation.enabled, false);
  assert.equal(writes[1].body.process_config.enrichment.graph.enabled, false);
  assert.equal(writes[1].body.process_config.parser_engine_overrides.pdf_force_scanned, 'false');
  assert.deepEqual(errors, []);
  console.log('Reparse single-shot parser, OCR, graph, questions, multimodal overrides and unchanged defaults passed.');
} finally { await browser.close(); }
