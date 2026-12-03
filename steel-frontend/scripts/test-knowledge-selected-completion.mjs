// Real-component regressions for N01–N06; service regressions cover N07–N13.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {readFile} from 'node:fs/promises';
import {build} from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';
const require = createRequire(process.env.KNOWLEDGE_TEST_NODE_MODULES ? join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs') : import.meta.url);
const {chromium} = require('playwright');
const worker = await readFile('node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs');
const pdfs = Object.fromEntries(await Promise.all(['plain', 'jpeg2000'].map(async name => [name, await readFile(`scripts/fixtures/knowledge-${name}.pdf`)])));
const bundle = await build({stdin:{contents:`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {AuthProvider} from './src/context/AuthContext';import {AppSettingsProvider} from './src/context/AppSettingsContext';
import Host from './src/components/knowledge/KnowledgeAssistantHost';import Launcher from './src/components/knowledge/KnowledgePageAssistant';
import Editor from './src/components/knowledge/KnowledgeManualEditor';import Original from './src/components/knowledge/KnowledgeOriginalPreview';
import Raw from './src/components/RawDocumentViewer';import {emptySettings} from './src/services/knowledgeWorkspace';
const kb={...emptySettings(),id:'kb',name:'知识库',owner_user_id:1,can_write:true,can_manage:true};
function App(){const [editor,setEditor]=useState(false),[preview,setPreview]=useState(''),[visible,setVisible]=useState(true),[doc,setDoc]=useState('doc1');
window.preview=setPreview;window.showKnowledge=setVisible;window.changeDoc=setDoc;
return <div className='flex h-screen'>{visible?<main data-agent-page-root className='min-w-0 flex-1 overflow-auto p-3'>
<button onClick={()=>setEditor(true)}>新建手写文档</button><Launcher context={{knowledge_base_id:'kb',document_id:doc}} title={doc}/>
<input key={doc} aria-label='待改写正文' defaultValue='alpha SELECTED omega'/><input type='password' aria-label='密钥' defaultValue='DO_NOT_READ'/>
{editor&&<Editor kb={kb} document={null} onClose={()=>setEditor(false)} onSaved={async()=>{}}/>}
{preview&&<div id='preview' className='h-[700px]'>{['plain','jpeg2000'].includes(preview)?<Raw url={'/api/knowledge-workspace/kb/documents/'+preview+'/raw'} title={preview+'.pdf'}/>:<Original url={'/api/knowledge-workspace/kb/documents/'+preview+'/raw'} title={'probe.'+preview} path={'/kb/documents/'+preview}/>}</div>}
</main>:<main className='flex-1'>其他模块</main>}<Host title='知识库'/></div>}
createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><App/></AppSettingsProvider></AuthProvider>);
`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"development"'}});
const css = (await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from:undefined})).css + await readFile('src/components/PdfCanvasViewer.css', 'utf8');
const sourceHash = 'a'.repeat(64);
const markdown = '# 标题\n\n**粗体**与图片\n\n![图](/__source_resource__/OPS/p.png)';
const sources = {
 md:{kind:'markdown',content:markdown,sections:[]},
 html:{kind:'html',content:'<h1>HTML标题</h1><strong>强调</strong><table><tr><td>单元格</td></tr></table><script>window.HTML_PWNED=true</script>',sections:[]},
 json:{kind:'json',content:'```json\n{"value": 0.12345678901234567890123456789}\n```',sections:[]},
 epub:{kind:'epub',content:'',sections:[{title:'第一章',content:'# 章节一\n\n**钢板**\n\n![图](/__source_resource__/OPS/p.png)'},{title:'第二章',content:'## 章节二\n\n续章'}]},
};
const conversations = new Map(Array.from({length:205},(_,i)=>['history-'+i,{session_id:'history-'+i,title:'历史'+i,updated_at:new Date(2026,9,18,0,i).toISOString(),messages:[{role:'user',content:'历史内容'+i,context:{pageContext:{knowledge_base_id:'kb'}}}]}]));
conversations.set('main',{session_id:'main',title:'普通主聊天',updated_at:new Date().toISOString(),messages:[{role:'user',content:'普通聊天'}]});
const requests=[],errors=[],warnings=[];
let holdStream=false, releaseStream;
const browser=await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME?{executablePath:process.env.KNOWLEDGE_TEST_CHROME}:{})});
try {
 const context=await browser.newContext({viewport:{width:1440,height:1000},permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 page.on('pageerror',error=>errors.push(error.message));page.on('console',msg=>{if(msg.type()==='warning')warnings.push(msg.text());});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname,data=req.postData()&&req.headers()['content-type']?.includes('json')?JSON.parse(req.postData()):null;
  requests.push({path,data,method:req.method(),search:url.search});const json=(value,status=200)=>route.fulfill({json:value,status});
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
  if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
  if(path==='/worker.js')return route.fulfill({contentType:'text/javascript',body:worker});
  if(path==='/style.css')return route.fulfill({contentType:'text/css',body:css});
  if(path==='/api/auth/me')return json({authenticated:true,username:'tester',role:'user'});
  if(path==='/api/user/conversation-settings')return json({});
  if(path==='/api/knowledge-workspace/kb')return json({knowledge_base:{id:'kb',name:'知识库',assistant_max_mode:'auto_write'}});
  if(path.endsWith('/model-profiles'))return json({models:[{id:'chat1',name:'模型一',kind:'chat'}]});
  if(path==='/api/agent/conversations/knowledge-summaries'){
   const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||30);
   const rows=[...conversations.values()].filter(row=>row.messages.some(msg=>msg.context?.pageContext)).reverse();
   return json({items:rows.slice(offset,offset+limit).map(({session_id,title,updated_at})=>({session_id,title,updated_at,summary:'会话摘要'})),has_more:offset+limit<rows.length,next_offset:Math.min(rows.length,offset+limit)});
  }
  if(path.startsWith('/api/agent/conversations/')){
   const id=decodeURIComponent(path.split('/').pop());
   if(req.method()==='PUT'){conversations.set(id,data);return json(data);}
   if(req.method()==='DELETE'){conversations.delete(id);return json({deleted:true});}
   return conversations.has(id)?json(conversations.get(id)):json({detail:'missing'},404);
  }
  if(path==='/api/agent/page-actions')return json({commands:[]});
  if(path==='/api/agent/stream'){
   if(holdStream)await new Promise(resolve=>{releaseStream=resolve;});
   const response={run_id:'run',session_id:data.session_id,answer:'测试完成',actions:[],evidence:[],follow_up_questions:[],pending_confirmations:[],status:'completed'};
   return route.fulfill({contentType:'text/event-stream',body:[{type:'started',run_id:'run'},{type:'final',response}].map(item=>'data: '+JSON.stringify(item)+'\n\n').join('')});
  }
  if(path.endsWith('/manual')&&req.method()==='POST')return json({id:'saved'});
  if(path.endsWith('/source-preview')){
   const kind=path.split('/').at(-2);return json({source_hash:sourceHash,filename:'probe.'+kind,blocks:[{locator:{type:kind==='epub'?'section':'text',source_hash:sourceHash,quote:'原文定位',...(kind==='epub'?{section:1}:{start:0,end:4})}}],reading:sources[kind]});
  }
  if(path.endsWith('/raw')&&pdfs[path.split('/').at(-2)])return route.fulfill({contentType:'application/pdf',body:pdfs[path.split('/').at(-2)]});
  if(path.endsWith('/source-resource'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')});
  return route.fulfill({status:404,body:''});
 });
 await page.goto('http://localhost/');
 await page.getByRole('button',{name:'新建手写文档',exact:true}).click();
 let editor=page.getByRole('dialog',{name:'新建文档',exact:true}),area=editor.getByRole('textbox',{name:'文档正文',exact:true});
 await area.fill('alpha\nbeta');await area.selectText();await area.press('Tab');assert.equal(await area.inputValue(),'  alpha\n  beta');await area.press('Shift+Tab');assert.equal(await area.inputValue(),'alpha\nbeta');
 for(const [name,expected] of [['列表','- alpha\n- beta'],['有序列表','1. alpha\n2. beta'],['任务列表','- [ ] alpha\n- [ ] beta'],['引用','> alpha\n> beta']]){
  await area.fill('alpha\nbeta');await area.selectText();await editor.getByRole('button',{name,exact:true}).click();assert.equal(await area.inputValue(),expected);await editor.getByRole('button',{name,exact:true}).click();assert.equal(await area.inputValue(),'alpha\nbeta');
 }
 await area.fill('  - alpha');await area.press('Home');await area.press('Shift+Tab');assert.equal(await area.inputValue(),'- alpha');
 await area.fill('普通段落');await area.press('Tab');assert.equal(await area.evaluate(element=>document.activeElement===element),false);
 await area.fill('alpha\nbeta');await area.selectText();await editor.getByRole('combobox',{name:'标题级别'}).selectOption('h3');assert.equal(await area.inputValue(),'### alpha\n### beta');
 await area.fill('- 中文');await area.evaluate(element=>{element.setSelectionRange(element.value.length,element.value.length);element.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));});assert.equal(await area.inputValue(),'- 中文');
 await editor.locator('input[required]').fill('草稿');await area.press('Control+s');await editor.waitFor({state:'detached'});assert.equal(requests.filter(row=>row.path.endsWith('/manual')).at(-1).data.publish,false);
 await page.getByRole('button',{name:'新建手写文档',exact:true}).click();editor=page.getByRole('dialog',{name:'新建文档',exact:true});area=editor.getByRole('textbox',{name:'文档正文'});await editor.locator('input[required]').fill('发布');await area.fill('要发布的内容');await area.press('Control+Enter');await editor.waitFor({state:'detached'});assert.equal(requests.filter(row=>row.path.endsWith('/manual')).at(-1).data.publish,true);
 const field=page.getByRole('textbox',{name:'待改写正文'});await field.focus();await field.evaluate(element=>{element.setSelectionRange(6,14);element.dispatchEvent(new Event('select',{bubbles:true}));});
 await page.getByRole('toolbar',{name:'选区写作助手'}).getByRole('button',{name:'润色',exact:true}).click();
 let host=page.getByRole('dialog',{name:'随页助手',exact:true});await host.getByRole('textbox',{name:'询问当前页面'}).fill('请改写选中内容');await host.getByRole('button',{name:'发送给随页助手'}).click();await host.getByRole('button',{name:'复制回答'}).waitFor();
 let sent=requests.filter(row=>row.path==='/api/agent/stream').at(-1).data;assert.equal(sent.page_context.knowledge_base_id,'kb');assert.equal(sent.page_context.snapshot.selected_text,'SELECTED');assert.ok(!JSON.stringify(sent).includes('DO_NOT_READ'));
 await host.getByRole('button',{name:'复制回答'}).click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'测试完成');
 await host.getByRole('button',{name:'移除选区上下文'}).click();await host.getByRole('textbox',{name:'询问当前页面'}).fill('继续');await host.getByRole('button',{name:'发送给随页助手'}).click();await page.waitForFunction(()=>document.querySelectorAll('[aria-label="复制回答"]').length===2);assert.equal(requests.filter(row=>row.path==='/api/agent/stream').at(-1).data.page_context.snapshot.selected_text,'');
 const history=host.getByRole('combobox',{name:'助手历史会话'});await history.focus();assert.equal(await history.locator('option[value="main"]').count(),0);
 for(let count=0;count<8&&await host.getByRole('button',{name:'更早会话'}).count();count++){await host.getByRole('button',{name:'更早会话'}).click();await page.waitForTimeout(40);}
 await history.locator('option[value="history-0"]').waitFor({state:'attached'});await history.selectOption('history-0');
 await host.getByText('历史内容0',{exact:true}).waitFor();
 assert.ok(requests.some(row=>row.path==='/api/agent/conversations/history-0'&&row.method==='GET'));
 assert.ok(!requests.some(row=>row.path==='/api/agent/conversations/history-0'&&row.method==='PUT'),'Browsing history must preserve its timestamp');
 await host.getByRole('button',{name:'删除会话',exact:true}).click();await page.getByRole('dialog',{name:'确认操作',exact:true}).getByRole('button',{name:'确认',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('option[value="history-0"]'));assert.equal(conversations.has('history-0'),false);
 await host.getByRole('checkbox',{name:'允许访问页面'}).uncheck();await host.getByRole('combobox',{name:'助手当前模型'}).selectOption('chat1');await host.getByRole('combobox',{name:'助手操作模式'}).selectOption('read_only');await host.getByRole('button',{name:'停靠',exact:true}).click();
 await page.getByRole('separator',{name:'调整助手停靠宽度'}).focus();await page.keyboard.press('ArrowLeft');const width=await page.getByRole('complementary',{name:'随页助手'}).evaluate(element=>element.getBoundingClientRect().width);assert.ok(width>420);
 await page.reload();await page.getByRole('button',{name:'询问当前页面助手',exact:true}).click();host=page.getByRole('complementary',{name:'随页助手'});await host.getByRole('combobox',{name:'助手当前模型'}).locator('option[value="chat1"]').waitFor({state:'attached'});
 assert.equal(await host.getByRole('checkbox',{name:'允许访问页面'}).isChecked(),false);assert.equal(await host.getByRole('combobox',{name:'助手当前模型'}).inputValue(),'chat1');assert.equal(await host.getByRole('combobox',{name:'助手操作模式'}).inputValue(),'read_only');assert.equal(await host.evaluate(element=>element.getBoundingClientRect().width),width);
 await host.getByRole('checkbox',{name:'允许访问页面'}).check();holdStream=true;await host.getByRole('textbox',{name:'询问当前页面'}).fill('跨模块继续回答');await host.getByRole('button',{name:'发送给随页助手'}).click();await page.waitForFunction(()=>document.querySelector('[aria-label="停止助手回答"]'));
 while(!releaseStream)await new Promise(resolve=>setTimeout(resolve,20));await page.evaluate(()=>window.showKnowledge(false));releaseStream();holdStream=false;await host.getByRole('button',{name:'复制回答'}).waitFor();assert.equal(requests.filter(row=>row.path.endsWith('/cancel')).length,0);
 await page.evaluate(()=>window.showKnowledge(true));await host.getByRole('button',{name:'关闭随页助手'}).click();
 const showPreview=async name=>{await page.evaluate(()=>window.preview(''));await page.locator('#preview').waitFor({state:'detached'});await page.evaluate(value=>window.preview(value),name);};
 for(const kind of ['md','html','json','epub']){
  await showPreview(kind);await page.getByRole('article',{name:'完整原文'}).waitFor();
  if(kind==='md'){assert.equal(await page.locator('#preview h1').innerText(),'标题');assert.equal(await page.locator('#preview strong').innerText(),'粗体');await page.getByRole('button',{name:'定位原文',exact:true}).click();await page.getByText('原文定位',{exact:true}).waitFor();}
  if(kind==='html'){assert.equal(await page.locator('#preview h1').innerText(),'HTML标题');assert.equal(await page.evaluate(()=>window.HTML_PWNED),undefined);await page.getByRole('button',{name:'查看源码',exact:true}).click();assert.ok(await page.locator('#preview .hljs').count());}
  if(kind==='json')assert.ok((await page.locator('#preview code').innerText()).includes('0.12345678901234567890123456789'));
  if(kind==='epub'){await page.getByRole('button',{name:'下一章',exact:true}).click();assert.equal(await page.locator('#preview h2').innerText(),'章节二');await page.getByRole('button',{name:'上一章',exact:true}).click();assert.ok(requests.some(row=>row.path.endsWith('/source-resource')&&row.search.includes('source_hash='+sourceHash)));}
 }
 for(const name of ['plain','jpeg2000']){
  await showPreview(name);await page.waitForFunction(()=>document.querySelector('#preview .textLayer')?.textContent.includes('Selectable Steel Text'));
  const result=await page.locator('#preview').evaluate(root=>{const canvas=root.querySelector('canvas'),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let red=0;for(let i=0;i<pixels.length;i+=4)if(pixels[i]>200&&pixels[i+1]<60&&pixels[i+2]<60)red++;const layer=root.querySelector('.textLayer'),selection=window.getSelection(),range=document.createRange();range.selectNodeContents(layer);selection.removeAllRanges();selection.addRange(range);return {red,text:selection.toString(),height:layer.querySelector('span')?.getBoundingClientRect().height};});
  assert.ok(result.red>10000,JSON.stringify({name,result}));assert.ok(result.text.includes('Selectable Steel Text'));assert.ok(result.height>2);
  const line=await page.locator('#preview .textLayer span').filter({hasText:'Selectable Steel Text'}).first().boundingBox();assert.ok(line);
  await page.mouse.move(line.x+1,line.y+line.height/2);await page.mouse.down();await page.mouse.move(line.x+line.width-1,line.y+line.height/2,{steps:8});await page.mouse.up();
  assert.ok((await page.evaluate(()=>window.getSelection().toString())).includes('Steel'),'PDF text must support mouse selection');
  await page.keyboard.press('Control+c');assert.ok((await page.evaluate(()=>navigator.clipboard.readText())).includes('Steel'));
 }
 await page.evaluate(()=>window.preview(''));await page.getByRole('button',{name:'新建手写文档',exact:true}).click();
 editor=page.getByRole('dialog',{name:'新建文档',exact:true});area=editor.getByRole('textbox',{name:'文档正文'});
 await editor.locator('input[required]').fill('弹层选区');await area.fill('before SELECTED after');await area.evaluate(element=>{element.setSelectionRange(7,15);element.dispatchEvent(new Event('select',{bubbles:true}));});
 await editor.getByRole('toolbar',{name:'选区写作助手'}).getByRole('button',{name:'询问',exact:true}).click();
 host=page.getByRole('dialog',{name:'随页助手',exact:true});await host.getByLabel('已选页面文字').waitFor();assert.ok((await host.getByLabel('已选页面文字').innerText()).includes('SELECTED'));
 await host.getByRole('button',{name:'关闭',exact:true}).click();await area.press('Control+s');await editor.waitFor({state:'detached'});
 assert.deepEqual(errors,[]);assert.ok(!warnings.some(value=>/OpenJPEG|wasmUrl/.test(value)),warnings.join('\n'));
 console.log('N01–N06 real Chromium regressions passed: editing, selection, history, preferences, navigation, reading and PDF decoding/text selection.');
} finally {await browser.close();}
