// Isolated component browser tests; all API traffic uses in-memory fixtures.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';
const require = createRequire(process.env.KNOWLEDGE_TEST_NODE_MODULES ? join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs') : import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({stdin: {contents: `import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
  import {AuthProvider} from './src/context/AuthContext';import {AppSettingsProvider} from './src/context/AppSettingsContext';
  import Wiki from './src/components/knowledge/KnowledgeWiki';import Trace from './src/components/knowledge/KnowledgeProcessingTrace';
  import UploadCenter from './src/components/knowledge/KnowledgeUploadTaskCenter';import * as uploads from './src/services/literatureUploadTasks';
  import Pipeline from './src/components/knowledge/KnowledgeImagePipelineSettings';import {emptySettings} from './src/services/knowledgeWorkspace';
  import Sources from './src/components/knowledge/KnowledgeWikiSources';
  import Host from './src/components/knowledge/KnowledgeAssistantHost';
  import {emitKnowledgeChanges} from './src/services/knowledgeChanges';window.emitChanges=emitKnowledgeChanges;
  const kb={id:'kb',name:'测试库',kind:'document',can_write:true,can_manage:true,enrichment:{graph:{entity_types:[]}}};
  function Harness(){const [screen,setScreen]=useState('wiki'),[settings,setSettings]=useState(emptySettings),[sourceIDs,setSourceIDs]=useState(['doc75','unavailable']);window.screenForTest=setScreen;window.uploads=uploads;window.imageSettings=settings;window.sourceIDs=sourceIDs;
    window.queueProcessed=()=>uploads.enqueueLiteratureUpload({kbId:'kb',kbName:'测试库',file:new File(['source'],'article.md'),trackProcessing:true,finalize:async()=>{}}).id;
    return <>{screen==='wiki'?<Wiki kb={kb}/>:screen==='sources'?<Sources kbId='kb' value={sourceIDs} onChange={setSourceIDs} initial={[{document_id:'unavailable',title:'Unavailable'}]} onAvailabilityChange={(ready,unavailable)=>{window.sourceAvailability={ready,unavailable};}}/>:screen==='images'?<Pipeline value={settings} onChange={setSettings}/>:<Trace kbId='kb' documentId='doc'/>}<UploadCenter/><Host context={{knowledge_base_id:'kb'}} title='测试库'/></>;}
  createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><Harness/></AppSettingsProvider></AuthProvider>);`, resolveDir: process.cwd(), loader: 'tsx'},
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css':'empty'}, define: {'process.env.NODE_ENV':'"development"'},
  plugins:[{name:'workers',setup(build){build.onResolve({filter:/\?worker&url$/},args=>({path:args.path,namespace:'worker'}));build.onLoad({filter:/.*/,namespace:'worker'},()=>({contents:'export default "/worker.js"'}));}}]});
const css=(await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from:undefined})).css;
const browser=await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME?{executablePath:process.env.KNOWLEDGE_TEST_CHROME}:{})});
const errors=[], requests=[];
let page, renameFailed=false, processedState='running', session, retried=0, schemaAttempts=0;
const pages=Array.from({length:1200},(_,i)=>({id:`p${i}`,slug:`topic-${i}`,title:`主题 ${i}`,summary:`概述 ${i}`,content:'正文',revision:1,page_type:'concept',status:'published',sources:[],aliases:[],folder:''}));
const folderPage={...pages[0],id:'folder-page',title:'目录内知识',folder:'目录0'};
const summaryPage={...pages[0],id:'summary-page',title:'文献摘要',page_type:'summary'};
const sourceDocs=Array.from({length:105},(_,i)=>({id:`doc${i}`,paper_name:`Source ${i}`,status:'completed'}));
const folders=Array.from({length:28},(_,i)=>({id:`f${i}`,name:`目录${i}`,path:`目录${i}`,parent_id:'',has_children:i===0,page_count:i===0?1:0}));
const child={id:'nested',name:'子目录',path:'目录0/子目录',parent_id:'f0',has_children:false,page_count:0};
const spans=Array.from({length:410},(_,i)=>({span_id:`s${i}`,parent_span_id:i===0?null:'s0',document_id:'doc',knowledge_base_id:'kb',job_id:'job',name:i===0?'postprocess':i===3?'postprocess.wiki.page[failed]':`multimodal.caption[${i}]`,kind:i===0?'postprocess':'generation',status:i===3?'failed':'completed',attempt:1,started_at:new Date(Date.UTC(2026,9,16,0,0,i)).toISOString(),finished_at:new Date(Date.UTC(2026,9,16,0,0,i+1)).toISOString(),duration_ms:1000,downstream_finished_at:new Date(Date.UTC(2026,9,16,0,0,i===0?410:i+1)).toISOString(),error_code:i===3?'ROW_LOSS':'',error_message:i===3?'表格行保护拒绝保存':''}));
try {
  page=await browser.newPage({viewport:{width:1400,height:1000}});page.on('pageerror',error=>errors.push(error.message));
  page.on('dialog',dialog=>{errors.push('Unexpected native dialog: '+dialog.type());void dialog.dismiss();});
  await page.route('http://localhost/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const data=req.headers()['content-type']?.includes('application/json')&&req.postData()?JSON.parse(req.postData()):{};
    requests.push({path,method,query:url.search,data});
    const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    if(path==='/style.css')return route.fulfill({contentType:'text/css',body:css});
    if(path==='/api/auth/me')return json({authenticated:true,username:'tester',role:'user'});
    if(path==='/api/agent/conversations/knowledge-summaries')return json({items:[],has_more:false,next_offset:0});
    if(path==='/api/agent/conversations')return json([]);
    if(path.endsWith('/model-profiles'))return json({models:[]});
    if(path==='/api/knowledge-workspace/kb')return json({knowledge_base:{id:'kb',name:'测试库',assistant_max_mode:'auto_write'}});
    if(path.endsWith('/image-pipelines/schema')){
      if(!schemaAttempts++)return json({detail:'方案服务暂时不可用'},503);
      return json({pipelines:[{id:'manual',label:'手动处理',defaults:{mode:'manual',caption:true,ocr:true,caption_thinking:false,ocr_thinking:false},fields:[{name:'caption',label:'生成图片描述'},{name:'ocr',label:'识别图片文字（OCR）'}]},
        {id:'smartocr',label:'观察属性后智能识别',defaults:{mode:'smartocr',caption_thinking:false,ocr_thinking:false},fields:[{name:'caption_thinking',label:'图片描述启用思考'}]}]});
    }
    if(path.endsWith('/image-pipelines/validate'))return json({valid:true});
    if(path.endsWith('/wiki/folders/f0')&&method==='PUT'){
      if(!renameFailed){renameFailed=true;return json({detail:'目录名称重复'},409);}
      folders[0].name=data.name;folders[0].path=data.name;child.path=data.name+'/子目录';folderPage.folder=data.name;return json({});
    }
    if(path.endsWith('/wiki/folders')&&method==='POST'){folders.push({id:'new',name:data.name,path:data.name,parent_id:'',has_children:false,page_count:0});return json({});}
    if(path.endsWith('/wiki/folders'))return json({folders:url.searchParams.get('parent_id')==='f0'?[child]:folders,total:1200,unclassified:1200});
    if(path.endsWith('/wiki')||path.endsWith('/wiki-search')){
      const offset=Number(url.searchParams.get('offset')||0),types=url.searchParams.getAll('types'),folder=url.searchParams.get('folder');
      const rows=[...pages,folderPage,summaryPage].filter(item=>(!types.length||types.includes(item.page_type))&&(folder===null||item.folder===folder));
      return json({pages:rows.slice(offset,offset+50),total:rows.length,next_offset:offset+50<rows.length?offset+50:null});
    }
    if(path.endsWith('/wiki/p0'))return json(pages[0]);
    if(path.endsWith('/wiki-index'))return json({groups:[],total:0,next_offset:null});
    if(path.endsWith('/documents')){
      assert.equal(url.searchParams.get('include_facets'),'false');assert.equal(url.searchParams.get('page_size'),'50');
      const rows=sourceDocs.filter(doc=>doc.paper_name.includes(url.searchParams.get('keyword')||'')),offset=(Number(url.searchParams.get('page'))-1)*50;
      return json({documents:rows.slice(offset,offset+50),total:rows.length});
    }
    const document=path.match(/\/documents\/(doc\d+|unavailable)$/);
    if(document)return document[1]==='unavailable'?json({detail:'Forbidden'},403):json({document:sourceDocs.find(doc=>doc.id===document[1])});
    const selected=path.match(/\/processing-trace\/(s\d+)$/);
    if(selected){const span=spans.find(item=>item.span_id===selected[1]);return json({...span,input_payload:{image:'images/3.png',thinking:false},output_payload:{description:'组织图像'},metadata:{provider:'test-vision'}});}
    if(path.endsWith('/processing-trace')){const offset=Number(url.searchParams.get('offset')||0),delta=url.searchParams.has('updated_since');return json({document_id:'doc',document_status:'completed',attempt_status:'failed',selected_attempt:1,finished_at:spans.at(-1).finished_at,spans:delta?[]:spans.slice(offset,offset+200),total:410,next_offset:!delta&&offset+200<410?offset+200:null,watermark:'2026-10-16T01:00:00Z',started_at:spans[0].started_at,current_attempt:1,main_stages_completed:5,stages:['docreader','chunking','embedding','multimodal','postprocess'].map(name=>({name,status:'completed'})),counts:{completed:409,failed:1}});}
    if(path.endsWith('/stages'))return json({status:processedState,error:processedState==='failed'?'解析服务失败':'',tasks:[{kind:'parse',job_id:'parse',status:processedState,stage:processedState==='completed'?'解析完成':'解析文档',progress_current:40,progress_total:100,error:''}]});
    if(path.endsWith('/retry-processing')){retried++;processedState='running';return json({job_id:'parse',status:'pending'});}
    if(path.endsWith('/cancel-parse')){processedState='cancelled';return json({});}
    if(path.endsWith('/uploads/sessions')){session={...data,session_id:'upload',status:'uploading',part_size:1024,total_parts:1,received_parts:[]};return json({session});}
    if(path.endsWith('/parts/0'))return json({ok:true});
    if(path.endsWith('/uploads/sessions/upload/complete'))return json({session:{...session,status:'completed'},document_id:'doc',source_file:'article.md',status:'uploaded'});
    return json({});
  });
  await page.goto('http://localhost/');
  const list=page.getByRole('region',{name:'Wiki页面列表',exact:true});
  await list.getByRole('button',{name:'主题 0',exact:true}).waitFor();
  await list.getByRole('button',{name:'主题 0',exact:true}).click();
  await page.getByRole('heading',{name:'主题 0',exact:true}).waitFor();
  await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();
  await page.getByLabel('询问当前页面',{exact:true}).fill('保留的助手提问草稿');
  pages[0].content='助手更新后的Wiki正文';pages[0].revision=2;
  await page.evaluate(()=>window.emitChanges('wiki-update',[{knowledge_base_id:'kb',resource:'wiki',resource_id:'p0',action:'updated'}]));
  await page.getByText('助手更新后的Wiki正文',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('询问当前页面',{exact:true}).inputValue(),'保留的助手提问草稿','Wiki refresh preserves the mounted assistant');
  await page.getByRole('dialog',{name:'随页助手',exact:true}).getByRole('button',{name:'关闭',exact:true}).click();
  await page.getByRole('button',{name:'关闭页面',exact:true}).click();
  const sidebar=page.getByRole('navigation',{name:'Wiki目录',exact:true});
  const windowLimit=await sidebar.evaluate(element=>Math.max(20,Math.ceil(element.clientHeight/56)+8));
  assert.ok(await list.getByRole('listitem').count()<=windowLimit,'a large catalog renders only a viewport window');
  await sidebar.evaluate(element=>element.scrollTop=element.scrollHeight);
  await page.waitForFunction(()=>document.querySelector('[aria-label="Wiki页面列表"]').textContent.includes('100 / 1200'));
  await page.getByRole('button',{name:'页面列表',exact:true}).click();
  assert.equal(await page.getByRole('navigation',{name:'Wiki目录树',exact:true}).isVisible(),false);
  await page.getByRole('button',{name:'目录树',exact:true}).click();
  await page.getByRole('button',{name:'展开目录目录0',exact:true}).click();
  await page.getByRole('button',{name:'打开目录目录0/子目录',exact:true}).waitFor();
  const tree=page.getByRole('navigation',{name:'Wiki目录树',exact:true});
  await sidebar.evaluate(element=>element.scrollTop=250);
  await page.getByRole('button',{name:'刷新Wiki',exact:true}).click();
  await page.getByRole('button',{name:'打开目录目录0/子目录',exact:true}).waitFor();
  assert.equal(await sidebar.evaluate(element=>element.scrollTop),250,'catalog refresh preserves shared scroll and expansion');
  await sidebar.evaluate(element=>element.scrollTop=0);
  await page.getByRole('button',{name:'打开目录目录0',exact:true}).hover();
  await page.getByRole('button',{name:'重命名目录0',exact:true}).click({force:true});
  const editor=page.getByRole('dialog',{name:'重命名Wiki目录',exact:true});
  await editor.getByLabel('目录名称',{exact:true}).fill('新目录');await editor.getByRole('button',{name:'保存目录',exact:true}).click();
  await editor.getByRole('alert').filter({hasText:'目录名称重复'}).waitFor();
  assert.equal(await editor.getByLabel('目录名称',{exact:true}).inputValue(),'新目录','a failed save preserves the draft');
  await editor.getByRole('button',{name:'保存目录',exact:true}).click();await editor.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'打开目录新目录/子目录',exact:true}).waitFor();
  await sidebar.getByRole('button',{name:'摘要',exact:true}).click();
  await sidebar.getByRole('button',{name:'文献摘要',exact:true}).waitFor();
  assert.equal(await sidebar.getByRole('button',{name:'主题 0',exact:true}).count(),0,'summary and knowledge groups use separate type filters');
  await page.getByRole('button',{name:'知识',exact:true}).click();
  await sidebar.getByRole('button',{name:'主题 0',exact:true}).waitFor();
  await page.getByRole('button',{name:'页面列表',exact:true}).click();
  await page.reload();
  await page.getByRole('button',{name:'页面列表',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'页面列表',exact:true}).getAttribute('aria-pressed'),'true','browse mode survives reload');
  assert.equal(await page.getByRole('navigation',{name:'Wiki目录树',exact:true}).count(),0);
  await page.getByRole('button',{name:'目录树',exact:true}).click();
  await page.getByRole('button',{name:'展开目录新目录',exact:true}).click();
  await sidebar.getByRole('button',{name:'目录内知识',exact:true}).waitFor();
  await page.evaluate(()=>window.screenForTest('sources'));
  await page.getByRole('checkbox',{name:'Source 0',exact:true}).waitFor();
  await page.getByRole('button',{name:'移除来源：Source 75',exact:true}).waitFor();
  await page.getByRole('button',{name:'移除来源：Unavailable（不可用）',exact:true}).waitFor();
  await page.waitForFunction(()=>window.sourceAvailability?.ready&&window.sourceAvailability.unavailable.includes('unavailable'));
  await page.getByRole('checkbox',{name:'Source 0',exact:true}).check();
  await page.getByRole('button',{name:'下一页',exact:true}).click();
  await page.getByRole('checkbox',{name:'Source 50',exact:true}).check();
  assert.equal(await page.getByRole('checkbox',{name:'Source 75',exact:true}).isChecked(),true);
  assert.deepEqual(await page.evaluate(()=>window.sourceIDs),['doc75','unavailable','doc0','doc50']);
  await page.getByRole('textbox',{name:'搜索来源文档',exact:true}).fill('Source 104');
  await page.getByRole('checkbox',{name:'Source 104',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'移除来源：Source 0',exact:true}).count(),1,'server-side search preserves off-page selections');
  await page.getByRole('button',{name:'移除来源：Unavailable（不可用）',exact:true}).click();
  await page.waitForFunction(()=>window.sourceAvailability?.ready&&!window.sourceAvailability.unavailable.length);
  assert.ok(requests.filter(req=>req.path.endsWith('/documents')).every(req=>new URLSearchParams(req.query).get('page_size')==='50'));
  await page.evaluate(()=>window.screenForTest('trace'));
  await page.getByText('本次处理失败',{exact:true}).waitFor();
  const waterfall=page.getByRole('region',{name:'处理瀑布时间轴',exact:true});
  assert.ok(await waterfall.getByRole('button',{name:/查看任务/}).count()<=32,'waterfall rows are virtualized');
  assert.ok(await waterfall.getByLabel('下游任务耗时',{exact:true}).count()>0);
  await page.getByLabel('流水线任务筛选',{exact:true}).selectOption('failed');
  await page.getByRole('button',{name:'postprocess.wiki.page[failed]',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'表格行保护拒绝保存'}).waitFor();
  await page.getByRole('button',{name:'输入',exact:true}).click();await page.getByText(/images\/3.png/).waitFor();
  await page.getByRole('button',{name:'输出',exact:true}).click();await page.getByText(/组织图像/).waitFor();
  await page.getByRole('button',{name:'元数据',exact:true}).click();await page.getByText(/test-vision/).waitFor();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copied=value;}}}));
  await page.getByRole('button',{name:'复制当前内容',exact:true}).click();await page.getByText('已复制',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(()=>JSON.parse(window.copied)),{provider:'test-vision'});
  await page.getByRole('button',{name:'原始 JSON',exact:true}).click();await page.getByText(/ROW_LOSS/).waitFor();
  await page.waitForFunction(()=>!!window.uploads);
  await page.evaluate(()=>{window.taskId=window.queueProcessed();});
  await page.waitForFunction(()=>window.uploads.getUploadTasks()[0]?.status==='processing');
  assert.equal(await page.getByText('上传完成',{exact:true}).count(),0,'upload acceptance is not parsing success');
  await page.getByRole('button',{name:'停止解析 article.md',exact:true}).waitFor();
  processedState='failed';
  await page.getByRole('button',{name:'重试上传 article.md',exact:true}).waitFor();
  await page.getByRole('alert').filter({hasText:'解析服务失败'}).waitFor();
  await page.getByRole('button',{name:'重试上传 article.md',exact:true}).click();
  await page.waitForFunction(()=>window.uploads.getUploadTasks()[0]?.status==='processing');
  assert.equal(retried,1);assert.equal(requests.filter(req=>req.path.endsWith('/uploads/sessions')).length,1,'parse retry does not re-upload');
  processedState='completed';await page.getByText('处理完成',{exact:true}).waitFor();
  assert.ok(requests.some(req=>req.path.endsWith('/processing-trace')&&new URLSearchParams(req.query).has('updated_since')),'polls request incremental summaries');
  await page.evaluate(()=>window.screenForTest('images'));
  await page.getByRole('button',{name:'重新加载方案',exact:true}).waitFor();
  await page.waitForTimeout(400);
  await page.getByRole('alert').filter({hasText:'方案服务暂时不可用'}).waitFor();
  await page.getByRole('button',{name:'重新加载方案',exact:true}).click();
  await page.getByLabel('生成图片描述',{exact:true}).waitFor();
  await page.getByLabel('图片处理方案',{exact:true}).selectOption('smartocr');
  await page.getByLabel('未观察到属性时执行OCR',{exact:true}).uncheck();
  await page.getByLabel('图片描述启用思考',{exact:true}).check();
  assert.equal(await page.evaluate(()=>window.imageSettings.image_pipeline.caption),undefined,'changing modes replaces the discriminated contract');
  assert.equal(await page.evaluate(()=>window.imageSettings.image_actions.ocr.on_unobserved),false);
  assert.equal(await page.evaluate(()=>window.imageSettings.image_pipeline.caption_thinking),true);
  assert.deepEqual(errors,[]);
  console.log('knowledge completion passed: Wiki grouping/inline pages/mode persistence/virtualization, paginated source selection/permissions, directory drafts/scroll, trace paging/details/partial failure, upload parsing lifecycle, image pipeline contract/retry');
} catch(error){console.error(JSON.stringify({errors,requests:requests.slice(-12),text:page?await page.locator('body').innerText():''}));throw error;}
finally{await browser.close();}
