// Real React components with isolated API fixtures; no application server or business data.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';
const require=createRequire(process.env.KNOWLEDGE_TEST_NODE_MODULES?join(process.env.KNOWLEDGE_TEST_NODE_MODULES,'_resolve.cjs'):import.meta.url);
const {chromium}=require('playwright');
const bundle=await build({stdin:{contents:`
  import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
  import {AuthProvider} from './src/context/AuthContext';import {AppSettingsProvider} from './src/context/AppSettingsContext';
  import Gallery from './src/components/knowledge/KnowledgeGallery';import Documents from './src/components/knowledge/KnowledgeDocuments';
  import Revisions from './src/components/knowledge/KnowledgeWikiRevisions';import Assistant from './src/components/knowledge/KnowledgePageAssistant';
  import AssistantHost from './src/components/knowledge/KnowledgeAssistantHost';
  import Sources from './src/components/knowledge/KnowledgeDataSources';import Trace from './src/components/knowledge/KnowledgeProcessingTrace';
  const kb={id:'kb',name:'当前库',kind:'document',can_write:true,can_manage:true,enrichment:{graph:{entity_types:[]}}};
  const wiki={id:'page',revision:65,title:'知识页面',slug:'page',content:'正文',sources:[],aliases:[]};
  function Harness(){const [screen,setScreen]=useState('gallery'),[page,setPage]=useState({knowledge_base_id:'kb',document_id:'doc'});
    window.screenForTest=setScreen;window.pageForTest=setPage;
    return <div data-agent-page-root style={{padding:20}}>{screen==='gallery'?<Gallery kb={kb}/>:screen==='documents'?<div style={{height:850,overflow:'auto'}}><Documents kb={kb}/></div>
      :screen==='revisions'?<Revisions kb={kb} page={wiki} onClose={()=>setScreen('none')} onRestored={async()=>{window.restored=true;setScreen('none')}}/>
      :screen==='assistant'?<><article id="reading-position">正在阅读的原文</article><Assistant context={page} title='当前文档'/></>
      :screen==='sources'?<Sources kb={kb} onUpdated={async()=>{window.sourceUpdates=(window.sourceUpdates||0)+1}}/>
      :screen==='trace'?<Trace kbId='kb' documentId='doc'/>:null}<AssistantHost context={page} title='当前文档'/></div>;}
  createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><Harness/></AppSettingsProvider></AuthProvider>);
`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'},
  plugins:[{name:'workers',setup(build){build.onResolve({filter:/\?worker&url$/},args=>({path:args.path,namespace:'worker'}));build.onLoad({filter:/.*/,namespace:'worker'},()=>({contents:'export default "/worker.js"'}));}}]});
const css=(await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;',{from:undefined})).css;
const browser=await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME?{executablePath:process.env.KNOWLEDGE_TEST_CHROME}:{})});
const requests=[],errors=[],saves=[];
let page,sourcePhase=0,agentTurns=0,restoreConflict=true,documentContent='修改前正文',mutationTurns=0;
const revisions=Array.from({length:65},(_,i)=>({revision:65-i,previous_revision:64-i||null,title:'知识页面',edit_source:'manual',created_at:'2026-10-16T08:00:00Z'}));
const docs=Array.from({length:8},(_,i)=>({id:'d'+i,source_file:'文档'+i+'.pdf',paper_name:'文档'+i,status:'completed',source_type:'file',size_bytes:1024,tag_ids:[],updated_at:'2026-10-16T08:00:00Z'}));
const images=Array.from({length:12},(_,i)=>({id:'i'+i,name:'图片'+i,url:'img'+i+'.png',caption:'**显微组织** [查看来源](https://example.com) <script>window.injected=true</script>',ocr_text:'|温度|组织|\n|---|---|\n|900|奥氏体|',attributes:{type:'micro'}}));
const sourceLog=(id,index)=>({id:sourcePhase===2?'scheduled-'+id:'log-'+id,data_source_id:id,status:sourcePhase===1?'completed':'running',
  total:10,created:sourcePhase===1?10:sourcePhase===2?2:index+3,updated:0,skipped:0,failed:0,deleted:0,discovery_complete:true,error_message:'',failure_details:[],
  started_at:'2026-10-16T08:00:00Z',finished_at:sourcePhase===1?'2026-10-16T08:05:00Z':null});
const source=(id,index)=>({id,name:'数据源'+index,connector_type:'web',status:'active',config:{url:'https://example.com'},schedule:'0 3 * * *',
  sync_mode:'incremental',conflict_strategy:'overwrite',revision:1,latest_sync_log:sourceLog(id,index)});
try{
  page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});page.setDefaultTimeout(10000);
  page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>void dialog.accept());
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const data=req.headers()['content-type']?.includes('application/json')&&req.postData()?JSON.parse(req.postData()):{};
    requests.push({path,method,data,query:url.search});
    const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    if(path==='/style.css')return route.fulfill({contentType:'text/css',body:css});
    if(path==='/api/auth/me')return json({authenticated:true,username:'tester',role:'user'});
    if(path==='/api/agent/conversations/knowledge-summaries')return json({items:[],has_more:false,next_offset:0});
    if(path==='/api/agent/conversations')return json([]);
    if(path.endsWith('/model-profiles'))return json({models:[]});
    if(path==='/api/knowledge-workspace/kb')return json({knowledge_base:{id:'kb',name:'当前库',assistant_max_mode:'auto_write'}});
    if(path.endsWith('/files'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000"><rect width="4000" height="3000" fill="#b2dfdb"/></svg>'});
    if(path.endsWith('/gallery-config'))return json({search_in:null,attributes:[{id:'type',label:'图片类型',type:'enum',
      values:[{value:'micro',label:'显微'},{value:'chart',label:'图表'}],usage:{in_filter:true,in_searchfield:true,in_sortfield:false}}]});
    if(path.endsWith('/images/search'))return json({images,attributes:[{id:'type',values:['micro','chart']}],total:12});
    if(path.endsWith('/documents'))return json({documents:docs,total:docs.length,page:1,total_pages:1,folders:[],tag_ids:[],file_types:['pdf']});
    if(path.endsWith('/documents/d0/preview'))return json({content:documentContent,format:'markdown'});
    if(path.endsWith('/documents/d0/images'))return json({images:[]});
    if(path.endsWith('/tags'))return json({tags:[]});
    if(path.endsWith('/revisions')){const start=Number(url.searchParams.get('offset')||0);return json({revisions:revisions.slice(start,start+50),total:revisions.length,next_offset:start===0?50:null});}
    if(path.endsWith('/diff')){
      const previous=Number(url.searchParams.get('previous')),revision=Number(url.searchParams.get('revision'));
      const value=n=>({title:'知识页面',slug:'page',folder:'',summary:'',content:'内容版本 '+n});
      return json({previous,revision,before:value(previous),after:value(revision),changes:[{kind:'replace',before_start:0,before_end:1,after_start:0,after_end:1}]});
    }
    if(/\/revisions\/\d+$/.test(path))return json({content:'**历史内容** '+path.split('/').at(-1)});
    if(path.endsWith('/revert')){if(restoreConflict){restoreConflict=false;revisions.unshift({...revisions[0],revision:66,previous_revision:65});return json({detail:'页面已被其他人更新，请刷新后重试'},409);}return json({page_id:'page'});}
    if(path.endsWith('/data-sources'))return json({data_sources:[source('a',0),source('b',1)]});
    if(path.endsWith('/logs'))return json({logs:[sourceLog(path.split('/').at(-2),0)]});
    if(path.endsWith('/processing-trace')){
      const attempt=Number(url.searchParams.get('attempt')||2),stamp=attempt===1?'2026-10-16T01:00:00Z':'2026-10-16T10:00:00Z';
      return json({document_status:'completed',current_attempt:2,selected_attempt:attempt,attempt_status:attempt===1?'failed':'completed',
        started_at:stamp,finished_at:attempt===1?'2026-10-16T01:00:01Z':'2026-10-16T10:00:05Z',counts:attempt===1?{failed:1}:{completed:1},
        total:1,next_offset:null,watermark:'2026-10-16T11:00:00Z',main_stages_completed:attempt===1?0:5,stages:['docreader','chunking','embedding','multimodal','postprocess'].map(name=>({name,status:attempt===1?'failed':'completed'})),
        spans:url.searchParams.has('updated_since')?[]:[{span_id:'s'+attempt,attempt,name:'parsing',kind:'pipeline',status:attempt===1?'failed':'completed',started_at:stamp,finished_at:stamp,duration_ms:1000}]});
    }
    if(path.includes('/api/agent/conversations/')&&method==='PUT'){saves.push(data);return json({});}
    if(path==='/api/agent/page-actions')return json({commands:[]});
    if(path==='/api/agent/confirm'){
      agentTurns++;
      return json({session_id:data.session_id,run_id:'run-'+agentTurns,answer:'依据当前页面回答 '+agentTurns,follow_up_questions:[],evidence:[],actions:[],pending_confirmations:[],status:'completed'});
    }
    if(path==='/api/agent/stream'){
      if(['更新当前文档','删除当前文档'].includes(data.message)){
        mutationTurns++;
        const deleting=data.message==='删除当前文档',callId='mutation-'+mutationTurns;
        if(deleting)docs.splice(0,1);else{documentContent='助手更新后的正文';docs[0].paper_name='助手更新后的文档';}
        const changes=[{knowledge_base_id:'kb',resource:'document',resource_id:'d0',action:deleting?'deleted':'updated'}];
        const event={type:'agent_event',event:{phase:'tool_result',status:'completed',payload_summary:{knowledge_change_id:callId,knowledge_changes:changes}}};
        const response={session_id:data.session_id,run_id:callId,answer:'操作已完成',follow_up_questions:[],evidence:[],actions:[],status:'completed',
          tool_calls:[{call_id:callId,status:'completed',metadata:{knowledge_changes:changes}}]};
        return route.fulfill({contentType:'text/event-stream',body:[{type:'started',run_id:callId},event,{type:'final',response}].map(item=>'data: '+JSON.stringify(item)+'\n\n').join('')});
      }
      agentTurns++;
      const response={session_id:data.session_id,run_id:'run-'+agentTurns,answer:'依据当前页面回答 '+agentTurns,follow_up_questions:[],evidence:[],actions:[],status:'completed',
        pending_confirmations:agentTurns===1?[{action_id:'manage-1',title:'修改知识库',tool_name:'update_knowledge_base',permission:'confirm',arguments:{},risk_level:'medium'}]:[]};
      return route.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'started',run_id:response.run_id})+'\n\n'+'data: '+JSON.stringify({type:'final',response})+'\n\n'});
    }
    if(path.endsWith('/cancel'))return json({status:'cancelled'});
    return json({});
  });
  await page.goto('http://localhost/');
  await page.getByRole('button',{name:'预览图片0',exact:true}).waitFor();
  await page.getByLabel('图库高级筛选',{exact:true}).click();
  await page.getByLabel('筛选图片类型：显微',{exact:true}).check();await page.getByLabel('筛选图片类型：图表',{exact:true}).check();
  await page.waitForTimeout(250);
  assert.deepEqual(requests.filter(req=>req.path.endsWith('/images/search')).at(-1).data.attribute_filters,{type:['micro','chart']});
  await page.getByLabel('图库高级筛选',{exact:true}).click();await page.getByRole('button',{name:'预览图片0',exact:true}).click();
  let viewer=page.getByRole('dialog');
  assert.equal(await viewer.locator('strong').filter({hasText:'显微组织'}).count(),1);assert.equal(await viewer.locator('table').count(),1);
  assert.equal(await viewer.getByRole('link',{name:'查看来源'}).getAttribute('rel'),'noopener noreferrer');assert.equal(await page.evaluate(()=>window.injected),undefined);
  const original=viewer.locator('img').first();
  await original.evaluate(img=>img.complete&&img.naturalWidth?undefined:new Promise(resolve=>img.addEventListener('load',resolve,{once:true})));
  assert.ok((await original.boundingBox()).width<4000);
  await viewer.getByRole('button',{name:'原始像素 1:1',exact:true}).click();
  await page.waitForFunction(()=>Math.abs(document.querySelector('[role="dialog"] img').getBoundingClientRect().width-4000)<2);
  await viewer.getByRole('button',{name:'适应视窗',exact:true}).filter({hasText:'100%'}).waitFor();
  await page.setViewportSize({width:1100,height:800});
  await page.waitForFunction(()=>Math.abs(document.querySelector('[role="dialog"] img').getBoundingClientRect().width-4000)<2);
  await viewer.getByRole('button',{name:'旋转图片',exact:true}).click();
  await page.waitForFunction(()=>Math.abs(document.querySelector('[role="dialog"] img').getBoundingClientRect().height-4000)<2);
  await viewer.getByRole('button',{name:'适应视窗',exact:true}).click();
  assert.ok((await original.boundingBox()).width<1100);
  await page.setViewportSize({width:1440,height:1000});
  await viewer.getByRole('button',{name:'下一张图片',exact:true}).click();await viewer.getByRole('button',{name:'关闭图片预览',exact:true}).click();
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'预览图片1');
  const restoredCard=await page.locator('[data-gallery-image="i1"]').boundingBox();assert.ok(restoredCard.y>=0&&restoredCard.y<1000);
  console.log('gallery native 1:1 pixels, resize/rotate/fit, multiselect, safe Markdown and return focus passed');

  await page.evaluate(()=>window.screenForTest('documents'));await page.locator('[data-document-id="d0"]').waitFor();
  const drag=async(first,last,{cancel=false,modifier=null}={})=>{
    const start=await first.boundingBox(),end=await last.boundingBox();if(modifier)await page.keyboard.down(modifier);
    await page.mouse.move(start.x+start.width-4,start.y+4);await page.mouse.down();
    await page.mouse.move(end.x+end.width-4,end.y+end.height-4,{steps:8});if(cancel)await page.keyboard.press('Escape');
    await page.mouse.up();if(modifier)await page.keyboard.up(modifier);
  };
  await drag(page.locator('[data-document-id="d0"]'),page.locator('[data-document-id="d1"]'));assert.equal(await page.getByRole('checkbox',{checked:true}).count(),2);
  await drag(page.locator('[data-document-id="d2"]'),page.locator('[data-document-id="d2"]'),{modifier:'Shift'});assert.equal(await page.getByRole('checkbox',{checked:true}).count(),3);
  await drag(page.locator('[data-document-id="d0"]'),page.locator('[data-document-id="d0"]'),{modifier:'Control'});assert.equal(await page.getByRole('checkbox',{checked:true}).count(),2);
  await drag(page.locator('[data-document-id="d3"]'),page.locator('[data-document-id="d4"]'),{cancel:true});assert.equal(await page.getByRole('checkbox',{checked:true}).count(),2);
  await page.getByRole('button',{name:'卡片视图',exact:true}).click();
  await drag(page.locator('[data-document-id="d0"]'),page.locator('[data-document-id="d1"]'));assert.ok(await page.getByRole('checkbox',{checked:true}).count()>=2);
  await page.getByRole('checkbox',{name:'选择文档0.pdf',exact:true}).click();assert.equal(await page.getByRole('dialog').count(),0);
  console.log('list/card marquee, modifiers, Escape and checkbox isolation passed');

  docs[0].source_type='manual';
  await page.evaluate(()=>window.screenForTest('none'));await page.evaluate(()=>window.screenForTest('documents'));
  await page.locator('[data-document-id="d0"]').click({position:{x:120,y:30}});
  await page.getByText('修改前正文',{exact:true}).first().waitFor();
  await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();
  await page.getByLabel('询问当前页面',{exact:true}).fill('更新当前文档');
  const previewReads=requests.filter(req=>req.path.endsWith('/documents/d0/preview')).length;
  await page.getByRole('button',{name:'发送给随页助手',exact:true}).click();
  await page.getByText('助手更新后的正文',{exact:true}).first().waitFor();
  await page.getByText('操作已完成',{exact:true}).waitFor();
  assert.equal(requests.filter(req=>req.path.endsWith('/documents/d0/preview')).length,previewReads+1,'tool event and final result invalidate only once');
  assert.equal(await page.getByLabel('询问当前页面',{exact:true}).count(),1,'refresh keeps the running assistant mounted');
  await page.getByLabel('询问当前页面',{exact:true}).fill('删除当前文档');
  await page.getByRole('button',{name:'发送给随页助手',exact:true}).click();
  await page.getByRole('dialog',{name:'助手更新后的文档',exact:true}).waitFor({state:'detached'});
  await page.locator('[data-document-id="d0"]').waitFor({state:'detached'});
  assert.equal(await page.locator('[data-document-id="d0"]').count(),0);
  await page.getByRole('dialog',{name:'随页助手',exact:true}).getByText('操作已完成',{exact:true}).first().waitFor();
  await page.getByRole('dialog',{name:'随页助手',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();
  console.log('assistant SSE mutations refresh current document once and close deleted document passed');

  await page.evaluate(()=>window.screenForTest('revisions'));const history=page.getByRole('dialog');
  await history.getByRole('button',{name:/版本 65/}).waitFor();assert.equal(await history.getByRole('navigation',{name:'Wiki版本列表'}).locator('strong').count(),50);
  await history.getByRole('button',{name:'加载更多版本',exact:true}).click();await history.getByRole('button',{name:/^版本 1\s+人工编辑/}).waitFor();
  assert.equal(await history.getByRole('navigation',{name:'Wiki版本列表'}).locator('strong').count(),65);
  await history.getByRole('button',{name:/^版本 15\s+人工编辑/}).click();await history.getByText('版本 14 → 15',{exact:true}).waitFor();
  await history.getByRole('button',{name:'累计变更',exact:true}).click();await history.getByText('版本 15 → 当前版本 65',{exact:true}).waitFor();
  await history.getByRole('button',{name:'原始内容',exact:true}).click();await history.locator('strong').filter({hasText:'历史内容'}).waitFor();
  await history.getByRole('checkbox',{name:'查看 Markdown 源码'}).check();await history.getByText('**历史内容** 15',{exact:true}).waitFor();
  await history.getByRole('button',{name:'双栏对比',exact:true}).click();await history.getByLabel('比较新版本',{exact:true}).selectOption('20');
  await history.getByLabel('比较旧版本',{exact:true}).selectOption('10');await history.getByRole('heading',{name:'版本 10',exact:true}).waitFor();
  const row=history.getByRole('navigation',{name:'Wiki版本列表'}).locator('div').filter({has:page.getByRole('button',{name:/^版本 15\s+人工编辑/})}).first();
  await row.getByRole('button',{name:'恢复此版本',exact:true}).click();await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();await history.getByRole('alert').filter({hasText:'页面已被其他人更新'}).waitFor();
  assert.equal(await history.getByRole('button',{name:/^版本 15\s+人工编辑/}).getAttribute('aria-pressed'),'true');
  await history.getByRole('button',{name:'刷新版本',exact:true}).click();await history.getByRole('button',{name:/版本 66/}).waitFor();
  await history.getByRole('button',{name:'加载更多版本',exact:true}).click();await history.getByRole('button',{name:/^版本 15\s+人工编辑/}).click();
  await row.getByRole('button',{name:'恢复此版本',exact:true}).click();await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();await page.waitForFunction(()=>window.restored===true);
  assert.equal(new URLSearchParams(requests.filter(req=>req.path.endsWith('/revert')).at(-1).query).get('expected_revision'),'66');
  console.log('paged Wiki history, four modes and restore conflict passed');

  await page.evaluate(()=>window.screenForTest('assistant'));
  const originalTop=await page.locator('#reading-position').evaluate(node=>node.getBoundingClientRect().top);
  await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();const assistant=page.getByRole('dialog');
  await assistant.getByRole('button',{name:'新会话',exact:true}).click();
  await assistant.getByLabel('询问当前页面',{exact:true}).fill('当前文档的主要结论？');await assistant.getByRole('button',{name:'发送给随页助手',exact:true}).click();
  await assistant.getByText('依据当前页面回答 1',{exact:true}).waitFor();await assistant.getByRole('button',{name:'本会话允许此资源的同类操作',exact:true}).click();
  await assistant.getByText('依据当前页面回答 2',{exact:true}).waitFor();await assistant.getByLabel('询问当前页面',{exact:true}).fill('继续解释');
  await assistant.getByRole('button',{name:'发送给随页助手',exact:true}).click();await assistant.getByText('依据当前页面回答 3',{exact:true}).waitFor();await page.waitForTimeout(100);
  assert.equal(saves.at(-1).messages.length,6,'completed conversation is persisted');
  const turns=requests.filter(req=>req.path==='/api/agent/stream'&&req.data.page_context?.document_id==='doc');assert.ok(turns.every(req=>req.data.session_id===turns[0].data.session_id));
  assert.equal(turns[0].data.page_context.knowledge_base_id,'kb');assert.equal(turns[0].data.page_context.document_id,'doc');assert.ok(turns[0].data.page_context.browser_id&&turns[0].data.page_context.snapshot.id);
  const confirmation=requests.find(req=>req.path==='/api/agent/confirm');assert.equal(confirmation.data.action_id,'manage-1');assert.equal(confirmation.data.approved,true);assert.equal(confirmation.data.allow_in_session,true);
  await assistant.getByRole('button',{name:'撤销本会话操作授权',exact:true}).click();await assistant.getByText('本会话的同类操作授权已撤销',{exact:true}).waitFor();
  assert.ok(requests.some(req=>req.path==='/api/agent/page-actions/session-approvals'&&req.method==='DELETE'));
  assert.ok(saves.at(-1).messages.filter(item=>item.role==='user').every(item=>item.context.pageContext.document_id==='doc'));
  assert.equal(await page.locator('#reading-position').evaluate(node=>node.getBoundingClientRect().top),originalTop);
  await page.evaluate(()=>{
    const previous=window.fetch;window.fetch=async(input,init)=>{const result=await previous(input,init);
      if(String(input).endsWith('/api/agent/stream'))return new Response(new ReadableStream({start(controller){
        controller.enqueue(new TextEncoder().encode('data: {"type":"started","run_id":"held-run"}\n\n'));
        init.signal.addEventListener('abort',()=>controller.error(new DOMException('Aborted','AbortError')),{once:true});
      }}),{headers:{'content-type':'text/event-stream'}});return result;};
  });
  await assistant.getByLabel('询问当前页面',{exact:true}).fill('停止验证');await assistant.getByRole('button',{name:'发送给随页助手',exact:true}).click();
  await assistant.getByRole('button',{name:'停止助手回答',exact:true}).click();await page.waitForTimeout(100);
  assert.ok(requests.some(req=>req.path==='/api/agent/runs/held-run/cancel'),'same-origin cancellation reaches the server');
  await page.evaluate(()=>window.pageForTest({knowledge_base_id:'kb',wiki_page_id:'page'}));
  await assistant.getByText('依据当前页面回答 1',{exact:true}).waitFor();
  assert.equal(await assistant.count(),1,'changing resource preserves the conversation');
  await assistant.getByRole('button',{name:'关闭',exact:true}).click();
  console.log('scoped assistant persistence, multi-turn, confirmation, cancellation and resource switching passed');

  await page.evaluate(()=>window.screenForTest('sources'));await page.getByRole('progressbar',{name:'数据源0同步进度',exact:true}).waitFor();
  assert.equal(await page.getByRole('progressbar',{name:'数据源0同步进度',exact:true}).getAttribute('value'),'3');
  assert.equal(await page.getByRole('progressbar',{name:'数据源1同步进度',exact:true}).count(),1);
  await page.evaluate(()=>window.screenForTest('none'));sourcePhase=1;await page.evaluate(()=>window.screenForTest('sources'));
  await page.getByText('数据源0',{exact:true}).waitFor();sourcePhase=2;
  await page.getByRole('progressbar',{name:'数据源0同步进度',exact:true}).waitFor({timeout:8000});
  assert.ok(requests.some(req=>req.path.endsWith('/data-sources/a/logs')));sourcePhase=1;
  await page.waitForFunction(()=>window.sourceUpdates>0,{},{timeout:8000});
  console.log('multiple source progress, navigation recovery and scheduled sync polling passed');

  await page.evaluate(()=>window.screenForTest('trace'));await page.getByText('耗时 5.0s',{exact:true}).waitFor();
  await page.getByLabel('流水线尝试筛选',{exact:true}).selectOption('1');await page.getByText('耗时 1.0s',{exact:true}).waitFor();
  await page.getByText('尝试 #1',{exact:true}).waitFor();await page.getByText('本次处理失败',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'查看任务parsing',exact:true}).count(),1);assert.deepEqual(errors,[]);
  console.log('attempt clocks, status and counts passed; all knowledge interaction checks passed');
}catch(error){console.error(JSON.stringify({errors,requests:requests.slice(-10),text:page?await page.locator('body').innerText():''}));throw error;}
finally{await browser.close();}
