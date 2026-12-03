// Browser-bound contracts for page actions, continuous Wiki indexes and quiet timelines.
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
import React,{useEffect,useState} from 'react';import {createRoot} from 'react-dom/client';
import useBridge from './src/components/knowledge/useKnowledgePageBridge';
import Index from './src/components/knowledge/KnowledgeWikiIndex';import Trace from './src/components/knowledge/KnowledgeProcessingTrace';
import Policy from './src/components/profile/KnowledgeGalleryPolicy';
function Bridge(){const [value,setValue]=useState('原始内容'),[extra,setExtra]=useState(false);const bridge=useBridge({knowledge_base_id:'kb',document_id:'doc'});
useEffect(()=>{window.bridge=bridge;window.showExtra=()=>setExtra(true);window.reactValue=value;});useEffect(()=>bridge.connect('session'),[]);
return <div data-agent-page-root><article>钢铁知识页面</article><textarea aria-label='文档正文' value={value} onChange={event=>setValue(event.target.value)}/><input type='password' aria-label='密码' value='secret' readOnly/>{extra&&<input aria-label='新增字段' defaultValue='新内容'/>}<button ref={bridge.anchor}>助手入口</button></div>;}
function Harness(){const [screen,setScreen]=useState('bridge');window.screenForTest=setScreen;return screen==='bridge'?<Bridge/>:screen==='index'?<Index kbId='kb' onOpen={id=>window.openedPage=id}/>:screen==='policy'?<Policy/>:<Trace kbId='kb' documentId='doc'/>;}
createRoot(document.getElementById('root')).render(<Harness/>);`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}});
const css=(await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;',{from:undefined})).css;
const browser=await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME?{executablePath:process.env.KNOWLEDGE_TEST_CHROME}:{})});
const errors=[], requests=[], receipts=new Map();let pending=[], page, completed=false, traceReads=0, detailReads=0, policy={};
const attributes=[{id:'builtin:caption',source:'builtin',name:'caption',label:'图片说明',usage:{in_filter:false,in_searchfield:true,in_sortfield:true}}];
const stamp='2026-10-17T00:00:00Z';
try{
page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>{errors.push('native dialog');void dialog.dismiss();});
await page.route('http://localhost/**',async route=>{
 const req=route.request(),url=new URL(req.url()),path=url.pathname,data=req.postData()?JSON.parse(req.postData()):{};requests.push({path,method:req.method(),query:url.search,data});
 const json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
 if(path==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
 if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});if(path==='/style.css')return route.fulfill({contentType:'text/css',body:css});
 if(path==='/api/agent/page-actions'){const commands=pending;pending=[];return json({commands});}
 if(path.endsWith('/result')){receipts.set(path.split('/').at(-2),data);return json({ok:true});}
 if(path.endsWith('/wiki-index')){const types=url.searchParams.get('types')?.split(',')||['concept','summary'],offset=Number(url.searchParams.get('offset')||0);return json({groups:types.map(type=>({type,total:45,next_offset:offset+20<45?offset+20:null,items:Array.from({length:Math.min(20,45-offset)},(_,i)=>({id:type+(offset+i),title:type+(offset+i),summary:'说明',page_type:type}))})),total:90});}
 if(path.endsWith('/gallery-policy')){if(req.method()==='PUT')policy=data;return json({policy,attributes});}
 if(path.endsWith('/processing-trace/span')){detailReads++;return json({span_id:'span',name:'parsing',kind:'pipeline',status:completed?'completed':'running',attempt:1,started_at:stamp,finished_at:completed?stamp:null,duration_ms:1000,input_payload:{},output_payload:{text:completed?'最终输出':'当前输出'},metadata:{}});}
 if(path.endsWith('/processing-trace')){traceReads++;return json({spans:[{span_id:'span',name:'parsing',kind:'pipeline',status:completed?'completed':'running',attempt:1,started_at:stamp,finished_at:completed?stamp:null,duration_ms:1000}],lifecycle:{span_id:'root',name:'task.processing',kind:'lifecycle',status:completed?'completed':'running',attempt:1,started_at:stamp,finished_at:completed?stamp:null,duration_ms:2000},document_status:completed?'completed':'parsing',attempt_status:completed?'completed':'running',counts:{},total:1,next_offset:null,watermark:new Date().toISOString(),started_at:stamp,finished_at:completed?stamp:null,current_attempt:1,selected_attempt:1,stages:[],main_stages_completed:0});}
 return json({});
});
await page.goto('http://localhost/');await page.getByLabel('文档正文',{exact:true}).waitFor();
await page.getByLabel('文档正文',{exact:true}).evaluate(node=>{node.focus();node.setSelectionRange(0,2);});
let snapshot=await page.evaluate(()=>window.bridge.capture());assert.equal(snapshot.snapshot.selected_text,'原始');assert.equal(snapshot.snapshot.fields.length,1);
assert.ok(!JSON.stringify(snapshot).includes('secret'));
// Receipts are observed in Node so UI polling stays independent of test implementation.
const dispatch=async(name,payload={},capture=snapshot)=>{const id=String(receipts.size+1);pending.push({id,snapshot_id:capture.snapshot.id,command:{name,payload:name==='page_read'?payload:{snapshot_id:capture.snapshot.id,...payload}}});for(let i=0;i<50&&!receipts.has(id);i++)await page.waitForTimeout(100);assert.ok(receipts.has(id),'browser returned an execution receipt');return receipts.get(id);};
let result=await dispatch('page_fill',{edits:[{field_ref:snapshot.snapshot.fields[0].ref,mode:'replace_selection',value:'更新'}]});assert.equal(result.success,true);
await page.waitForFunction(()=>window.reactValue==='更新内容');
snapshot=await page.evaluate(()=>window.bridge.capture());await page.getByLabel('文档正文',{exact:true}).fill('用户的新草稿');
result=await dispatch('page_fill',{edits:[{field_ref:snapshot.snapshot.fields[0].ref,mode:'fill',value:'覆盖'}]});assert.equal(result.success,false);assert.equal(await page.getByLabel('文档正文',{exact:true}).inputValue(),'用户的新草稿');
await page.evaluate(()=>window.showExtra());await page.getByLabel('新增字段',{exact:true}).waitFor();result=await dispatch('page_read');assert.equal(result.snapshot.fields.length,2);
snapshot={...snapshot,snapshot:result.snapshot};
result=await dispatch('page_action',{action:'open_page',knowledge_base_id:'kb',wiki_page_id:'wiki',tab:'wiki'});assert.equal(result.success,true);await page.waitForFunction(()=>location.search.includes('wiki'));
console.log('page selections, React field filling, stale drafts, secret exclusion, refreshed snapshots and scoped navigation passed');
await page.evaluate(()=>window.screenForTest('index'));const category=page.getByRole('region',{name:'概念分类',exact:true});
await page.getByRole('button',{name:'从索引打开 concept0',exact:true}).waitFor();
for(let i=0;i<4;i++){const more=category.getByRole('button',{name:/加载更多/});if(!await more.count())break;await more.scrollIntoViewIfNeeded();await page.waitForTimeout(350);}
await page.getByRole('button',{name:'从索引打开 concept44',exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'从索引打开 concept0',exact:true}).count(),1);assert.equal(await page.getByRole('button',{name:'从索引打开 summary0',exact:true}).count(),1);
console.log('Wiki category index appends pages while retaining other categories passed');
await page.evaluate(()=>window.screenForTest('policy'));await page.getByRole('heading',{name:'平台图库属性策略',exact:true}).waitFor();
const select=page.getByRole('combobox').first();await select.selectOption('false');await page.getByRole('button',{name:'保存图库策略',exact:true}).click();await page.waitForTimeout(200);assert.equal(policy.attributes['builtin:caption'].in_filter,false);
await page.evaluate(()=>window.screenForTest('trace'));await page.getByRole('button',{name:'查看任务parsing',exact:true}).click();await page.getByRole('button',{name:'输出',exact:true}).click();await page.getByText('当前输出',{exact:false}).waitFor();completed=true;
await page.getByText('最终输出',{exact:false}).waitFor({timeout:8000});assert.ok(detailReads>=2);
await page.waitForTimeout(3500);const settled=traceReads;await page.waitForTimeout(3500);assert.equal(traceReads,settled,'terminal trace stops polling after the quiet interval');
assert.deepEqual(errors,[]);console.log('platform gallery policy, running detail refresh and terminal polling stop passed');
}catch(error){console.error(JSON.stringify({errors,requests:requests.slice(-8),text:page?await page.locator('body').innerText():''}));throw error;}finally{await browser.close();}
