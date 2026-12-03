// D01–D04 and D07–D09 run against real components and isolated HTTP fixtures.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';
import * as XLSX from 'xlsx';
const require = createRequire(process.env.KNOWLEDGE_TEST_NODE_MODULES ? join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs') : import.meta.url);
const {chromium} = require('playwright');
const pptx = await readFile(new URL('./fixtures/knowledge-preview.pptx', import.meta.url));
const pptxHash = createHash('sha256').update(pptx).digest('hex');
const workbook = XLSX.utils.book_new();XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['名称','值'],['可见表格',42]]), 'Sheet1');
const xls = XLSX.write(workbook, {type: 'buffer', bookType: 'biff8'});
const bundle = await build({stdin: {contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {AuthProvider,useAuth} from './src/context/AuthContext';import {AppSettingsProvider} from './src/context/AppSettingsContext';
import Editor from './src/components/knowledge/KnowledgeManualEditor';import Host from './src/components/knowledge/KnowledgeAssistantHost';
import Launcher from './src/components/knowledge/KnowledgePageAssistant';import Content from './src/components/knowledge/KnowledgeContent';
import Original from './src/components/knowledge/KnowledgeOriginalPreview';import Raw from './src/components/RawDocumentViewer';
import {emptySettings} from './src/services/knowledgeWorkspace';import {validatePptxArchive} from './src/components/pptxArchive';
import Runtime from './src/components/knowledge/KnowledgeRuntimePanel';
window.validateZip=validatePptxArchive;
const kb={...emptySettings(),id:'kb',name:'知识库',owner_user_id:1,can_write:true,can_manage:true};
function App(){const [editor,setEditor]=useState(false),[doc,setDoc]=useState('doc1'),[preview,setPreview]=useState(null),[render,setRender]=useState(''),[runtime,setRuntime]=useState(false);
const auth=useAuth();window.switchAccount=username=>auth.markLoggedIn({username,role:'user'});
window.preview=value=>setPreview(value);window.renderContent=setRender;window.changeDoc=setDoc;window.showRuntime=()=>setRuntime(true);
return <main data-agent-page-root className='flex h-screen'><div className='min-w-0 flex-1 overflow-auto p-4'>
<button onClick={()=>setEditor(true)}>新建手写文档</button><Launcher context={{knowledge_base_id:'kb',document_id:doc}} title={doc}/>
<input aria-label='当前文档字段' key={doc} defaultValue={doc}/>{editor&&<Editor kb={kb} document={null} onClose={()=>setEditor(false)} onSaved={async()=>{window.saved=true}}/>}
{render&&<div id='rendered'><Content content={render}/></div>}
{preview&&<div id='preview' className='h-[700px]'>{preview.locator?<Raw url='/api/knowledge-workspace/kb/documents/file/raw' title={preview.title} locator={preview.locator}/>:<Original url={'/api/knowledge-workspace/kb/documents/'+preview.id+'/raw'} title={preview.title} path={'/kb/documents/'+preview.id}/>}</div>}
</div><Host context={{knowledge_base_id:'kb',document_id:doc}} title={doc}/>{runtime&&<Runtime onClose={()=>setRuntime(false)}/>}</main>}
createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><App/></AppSettingsProvider></AuthProvider>);
`, resolveDir: process.cwd(), loader:'tsx'}, bundle:true, write:false, format:'esm', jsx:'automatic', loader:{'.css':'empty'}, define:{'process.env.NODE_ENV':'"development"'}});
const css = (await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from: undefined})).css;
const requests = [], errors = [], conversations = new Map();
let username = 'tester', failHistory = false, failSave = false, listHistory = true;
let runtimePolicy = {capacities:{parse:2,sync:1,wiki:2,transfer:1,summary:1,profile:1,web:1},model_default:4,model_limits:{},revision:1};
let runtimeCancelled = false;
const browser = await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME ? {executablePath:process.env.KNOWLEDGE_TEST_CHROME} : {})});
let page;
try {
  page = await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(15000);
  page.on('pageerror', error=>errors.push(error.message));
  await page.route('**/*', async route=>{
    const req=route.request(), url=new URL(req.url()), path=url.pathname, data=req.postData()&&req.headers()['content-type']?.includes('json')?JSON.parse(req.postData()):null;
    requests.push({path,method:req.method(),data,search:url.search});
    const json=(value,status=200)=>route.fulfill({json:value,status});
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    if(path==='/style.css')return route.fulfill({contentType:'text/css',body:css});
    if(path==='/x')return route.fulfill({status:404,body:''});
    if(path==='/api/auth/me')return json({authenticated:true,username,role:'user'});
    if(path==='/api/user/conversation-settings')return json({});
    if(path==='/api/knowledge-workspace/kb')return json({knowledge_base:{id:'kb',name:'知识库',assistant_max_mode:'auto_write'}});
    if(path.endsWith('/model-profiles'))return json({models:[{id:'chat1',name:'测试模型',kind:'chat'}]});
    if(path==='/api/agent/conversations/knowledge-summaries')return failHistory?json({detail:'temporary failure'},503):json({items:listHistory?[...conversations.values()].filter(item=>item.owner===username).map(item=>({session_id:item.session_id,title:item.title,updated_at:item.updated_at})):[],has_more:false,next_offset:0});
    if(path==='/api/agent/conversations')return failHistory?json({detail:'temporary failure'},503):json(listHistory?[...conversations.values()].filter(item=>item.owner===username):[]);
    if(path.startsWith('/api/agent/conversations/')){
      const id=path.split('/').at(-1);
      if(req.method()==='PUT'){conversations.set(id,{...data,owner:username});return json(data);}
      return conversations.get(id)?.owner===username?json(conversations.get(id)):json({detail:'missing'},404);
    }
    if(path==='/api/agent/page-actions')return json({commands:[]});
    if(path.endsWith('/client-diagnostics'))return json({});
    if(path==='/api/agent/stream'){
      const response={run_id:'run',session_id:data.session_id,answer:'当前文档回答：'+data.message,actions:[],evidence:[],follow_up_questions:[],pending_confirmations:[],status:'completed'};
      return route.fulfill({contentType:'text/event-stream',body:[{type:'started',run_id:'run'},{type:'final',response}].map(item=>'data: '+JSON.stringify(item)+'\n\n').join('')});
    }
    if(path.endsWith('/manual')&&req.method()==='POST')return failSave?json({detail:'模拟保存失败'},502):json({document_id:'saved'});
    if(path==='/api/knowledge-runtime')return json({policy:runtimePolicy,counts:{parse:{pending:1}},leases:[],jobs:runtimeCancelled?[]:[{id:'queued-job',category:'parse',knowledge_base_id:'kb',document_id:'doc1',user_id:1,state:'queued',status:'pending',can_cancel:true}],truncated:false});
    if(path==='/api/knowledge-runtime/policy'){assert.equal(data.expected_revision,runtimePolicy.revision);runtimePolicy={capacities:data.capacities,model_default:data.model_default,model_limits:data.model_limits,revision:runtimePolicy.revision+1};return json(runtimePolicy);}
    if(path==='/api/knowledge-runtime/parse/queued-job/cancel'){runtimeCancelled=true;return json({status:'cancelling'});}
    if(path.endsWith('/source-preview'))return json({source_hash:'a'.repeat(64),filename:'source.'+path.split('/').at(-2),blocks:[{locator:{type:'section',source_hash:'a'.repeat(64),section:1,quote:'结构化原文内容'}}]});
    if(path.endsWith('/image-preview'))return route.fulfill({contentType:'image/png',headers:{'X-Image-Frame-Count':'2'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9YL/3bEAAAAASUVORK5CYII=','base64')});
    if(path.endsWith('/raw')){
      const id=path.split('/').at(-2);
      return route.fulfill({contentType:'application/octet-stream',body:id==='xls'?xls:id==='csv'?'名称,值\n可见CSV,42':id==='tiff'?Buffer.from('original-tiff'):pptx});
    }
    throw Error('Unexpected request '+req.method()+' '+path);
  });
  await page.goto('http://localhost/');
  await page.getByRole('button',{name:'新建手写文档',exact:true}).click();
  const editor=page.getByRole('dialog',{name:'新建文档',exact:true});
  await editor.getByRole('textbox',{name:'文档标题',exact:true}).fill('草稿标题');
  const area=editor.getByRole('textbox',{name:'文档正文',exact:true});await area.fill('原始正文');
  await editor.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await area.inputValue(),'原始正文');
  await area.focus();await area.press('Control+a');await area.press('Control+b');assert.equal(await area.inputValue(),'**原始正文**');
  await area.fill('- [x] 完成');await area.press('End');await area.press('Enter');
  assert.equal(await area.inputValue(),'- [x] 完成\n- [ ] ');
  await area.fill('写作上下文');await editor.getByLabel('写作助手',{exact:true}).selectOption({label:'润色'});
  const assistant=page.getByRole('dialog',{name:'随页助手',exact:true});await assistant.waitFor();
  assert.equal(await assistant.evaluate(element=>element.matches(':modal')),true,'writing helper is reachable above the editor');
  assert.match(await assistant.getByLabel('询问当前页面',{exact:true}).inputValue(),/写作上下文/);
  await assistant.getByRole('button',{name:'关闭',exact:true}).click();
  assert.equal(await area.inputValue(),'写作上下文');
  await editor.getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();
  assert.ok(!requests.some(item=>/\/images$/.test(item.path)),'an unsaved document never requests image corrections');
  await page.getByRole('button',{name:'新建手写文档',exact:true}).click();
  await editor.getByRole('textbox',{name:'文档标题',exact:true}).fill('保存测试');await area.fill('保存失败后保留正文');
  failSave=true;await area.press('Control+s');await editor.getByRole('alert').getByText('模拟保存失败',{exact:true}).waitFor();
  await area.press('Escape');await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await area.inputValue(),'保存失败后保留正文');
  assert.equal(await page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))),false,'dirty editor guards browser navigation');
  failSave=false;await area.press('Control+s');await editor.waitFor({state:'detached'});
  assert.equal(await page.evaluate(()=>window.saved),true);
  await page.evaluate(()=>window.renderContent('<table><tr><td rowspan="2">合并</td><td>数据</td></tr><tr><td>42</td></tr></table>\n\n\\[a^2+b^2=c^2\\]\n\n```python\nprint(42)\n```\n\n<script>window.injected=true</script><img src=x onerror="window.injected=true">'));
  assert.equal(await page.locator('#rendered td[rowspan="2"]').textContent(),'合并');
  await page.locator('#rendered .katex').first().waitFor();assert.ok(await page.locator('#rendered .hljs-number').count());
  assert.equal(await page.evaluate(()=>Boolean(window.injected)),false);
  await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();
  await assistant.getByLabel('助手当前模型',{exact:true}).selectOption('chat1');
  await assistant.getByLabel('助手操作模式',{exact:true}).selectOption('read_only');
  await assistant.getByLabel('允许访问页面',{exact:true}).uncheck();
  await assistant.getByLabel('询问当前页面',{exact:true}).fill('第一轮');await assistant.getByRole('button',{name:'发送给随页助手',exact:true}).click();
  await assistant.getByText('当前文档回答：第一轮',{exact:true}).waitFor();
  const first=requests.filter(item=>item.path==='/api/agent/stream').at(-1).data;
  assert.deepEqual(first.assistant,{page_access:false,model_id:'chat1',mode:'read_only'});assert.equal(first.page_context.snapshot,undefined);
  await page.evaluate(()=>window.changeDoc('doc2'));await assistant.getByText('当前文档回答：第一轮',{exact:true}).waitFor();
  await assistant.getByLabel('询问当前页面',{exact:true}).fill('第二轮');await assistant.getByRole('button',{name:'发送给随页助手',exact:true}).click();
  await assistant.getByText('当前文档回答：第二轮',{exact:true}).waitFor();
  const second=requests.filter(item=>item.path==='/api/agent/stream').at(-1).data;
  assert.equal(second.session_id,first.session_id);assert.equal(second.page_context.document_id,'doc2');
  await assistant.getByRole('button',{name:'停靠',exact:true}).click();await page.getByRole('complementary',{name:'随页助手',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--knowledge-assistant-dock-width')),'420px');
  await page.getByRole('button',{name:'悬浮',exact:true}).click();
  await page.reload();await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();
  await assistant.getByText('当前文档回答：第一轮',{exact:true}).waitFor();await assistant.getByText('当前文档回答：第二轮',{exact:true}).waitFor();
  await assistant.getByRole('button',{name:'新会话',exact:true}).click();assert.equal(await assistant.getByText('当前文档回答：第一轮',{exact:true}).count(),0);
  await assistant.getByLabel('助手历史会话',{exact:true}).selectOption(first.session_id);await assistant.getByText('当前文档回答：第一轮',{exact:true}).waitFor();
  await assistant.getByRole('button',{name:'关闭',exact:true}).click();
  failHistory=true;await page.reload();await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();
  await assistant.getByRole('button',{name:'重试读取历史',exact:true}).waitFor();
  assert.equal(await assistant.getByRole('button',{name:'发送给随页助手',exact:true}).isDisabled(),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem('knowledge.assistant.session:tester')),first.session_id);
  failHistory=false;listHistory=false;await assistant.getByRole('button',{name:'重试读取历史',exact:true}).click();
  await assistant.getByText('当前文档回答：第一轮',{exact:true}).waitFor();listHistory=true;
  username='other';await page.evaluate(()=>window.switchAccount('other'));await assistant.waitFor({state:'detached'});
  await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();await assistant.getByRole('button',{name:'新会话',exact:true}).waitFor({state:'visible'});
  assert.equal(await assistant.getByText('当前文档回答：第一轮',{exact:true}).count(),0);
  await assistant.getByRole('button',{name:'关闭',exact:true}).click();
  await page.evaluate(()=>window.showRuntime());const runtime=page.getByRole('dialog',{name:'平台任务与模型容量',exact:true});
  await runtime.getByLabel('文档解析容量',{exact:true}).fill('3');await runtime.getByLabel('默认模型后台并发',{exact:true}).fill('2');
  await runtime.getByRole('button',{name:'保存容量配置',exact:true}).click();
  await runtime.getByRole('button',{name:'请求取消',exact:true}).click();await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();
  await runtime.getByText('当前没有等待或执行中的任务',{exact:true}).waitFor();
  assert.equal(runtimePolicy.capacities.parse,3);assert.equal(runtimePolicy.model_default,2);
  await runtime.getByRole('button',{name:'关闭',exact:true}).click();
  for(const ext of ['txt','md','html','json','epub','mp3']){
    await page.evaluate(ext=>window.preview({id:ext,title:'source.'+ext}),ext);
    await page.locator('#preview').getByText('结构化原文内容',{exact:true}).waitFor();
  }
  for(const ext of ['csv','xls']){
    await page.evaluate(ext=>window.preview({id:ext,title:'source.'+ext}),ext);
    await page.locator('#preview td').filter({hasText:ext==='csv'?'可见CSV':'可见表格'}).waitFor();
  }
  await page.evaluate(()=>window.preview({id:'tiff',title:'source.tiff'}));
  await page.locator('#preview').getByRole('navigation',{name:'TIFF页码'}).getByText('1 / 2',{exact:true}).waitFor();
  await page.locator('#preview').getByRole('button',{name:'下一页',exact:true}).click();
  await page.locator('#preview').getByRole('navigation',{name:'TIFF页码'}).getByText('2 / 2',{exact:true}).waitFor();
  assert.ok(requests.some(item=>item.path.endsWith('/image-preview')&&item.search.includes('frame=1')));
  await page.evaluate(hash=>window.preview({id:'file',title:'source.pptx',locator:{type:'slide',slide:2,source_hash:hash,quote:'Second verified slide'}}),pptxHash);
  await page.getByText('已核实并定位第 2 张幻灯片',{exact:true}).waitFor({timeout:30000});
  const slides=page.frameLocator('iframe[title="source.pptx 幻灯片预览"]');await slides.getByText('Second verified slide',{exact:true}).waitFor();
  await page.evaluate(hash=>window.preview({id:'file',title:'source.pptx',locator:{type:'slide',slide:2,source_hash:hash,quote:'Unmatched citation'}}),pptxHash);
  await page.getByText('当前原文无法核实此引用，未执行高亮。',{exact:true}).waitFor({timeout:30000});
  await page.evaluate(hash=>window.preview({id:'file',title:'source.pptx',locator:{type:'slide',slide:2,source_hash:hash,quote:'Second verified slide'}}),pptxHash);
  await page.getByText('已核实并定位第 2 张幻灯片',{exact:true}).waitFor({timeout:30000});
  assert.equal(await page.locator('iframe[title="source.pptx 幻灯片预览"]').getAttribute('sandbox'),'allow-scripts');
  assert.equal(await page.evaluate(()=>{try{window.validateZip(new ArrayBuffer(8));return false;}catch{return true;}}),true);
  await page.screenshot({path:'../.runtime/knowledge-audit-20261017-v4/completion-preview.png',fullPage:true});
  assert.deepEqual(errors,[]);
  console.log('D01/D02/D03/D04/D07/D08/D09/O01: editor, formats, actual PPTX citations, safe content, session continuity, controls and runtime policy/cancel passed');
} catch(error) {
  console.error(JSON.stringify({errors, preview: await page?.locator('#preview').innerText().catch(()=>''), recent: requests.slice(-6)}, null, 2));
  throw error;
} finally {await browser.close();}
