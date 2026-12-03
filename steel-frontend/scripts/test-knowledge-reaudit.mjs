// Cross-entry regressions for R03/R04/R06/R07/R08. All HTTP is isolated.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {build} from './knowledge-test-build.mjs';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require = createRequire(process.env.KNOWLEDGE_TEST_NODE_MODULES ? join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs') : import.meta.url);
const {chromium} = require('playwright');
const bundle = await build({stdin: {contents: `
import React,{useEffect,useState} from 'react';import {createRoot} from 'react-dom/client';
import BridgeHook from './src/components/knowledge/useKnowledgePageBridge';
import Models from './src/components/profile/ProfileModelManager';
import Settings from './src/components/knowledge/KnowledgeSettingsForm';
import Auxiliary from './src/components/knowledge/KnowledgeAuxiliaryPanel';
import {auxiliaryLabels,auxiliaryTabs,knowledgeSettingsGroups} from './src/components/knowledge/knowledgeNavigation';
import Infrastructure from './src/components/profile/KnowledgeInfrastructurePanel';
import Gallery from './src/components/knowledge/KnowledgeGallery';
import {emptySettings} from './src/services/knowledgeWorkspace';
const kb={...emptySettings(),id:'kb',name:'测试知识库',owner_user_id:1,can_manage:true,can_write:true,is_mine:true,document_count:0,faq_count:0,summary_provider:'deepseek'};
const panels=kb=>knowledgeSettingsGroups.flatMap(group=>group.tabs.filter(id=>auxiliaryTabs(kb).includes(id)).map(id=>({id,label:auxiliaryLabels[id],group:group.label,content:<Auxiliary kb={kb} tab={id} onUpdated={async()=>{}} onOpenKnowledgeBase={()=>{}}/>})));
function Bridge(){const [value,setValue]=useState({body:'甲乙丙',title:'原始标题',number:2,reject:'保持'});const bridge=BridgeHook({knowledge_base_id:'kb'});
useEffect(()=>{window.bridge=bridge;window.values=value;window.longText=text=>setValue(v=>({...v,body:text}));});useEffect(()=>bridge.connect('s'),[]);
return <div data-agent-page-root><textarea key={value.body.length} aria-label='正文' value={value.body} onChange={e=>setValue({...value,body:e.target.value})}/>
<input aria-label='标题' value={value.title} onChange={e=>setValue({...value,title:e.target.value})}/>
<input aria-label='数量' type='number' min='1' max='3' value={value.number} onChange={e=>setValue({...value,number:Number(e.target.value)})}/>
<input aria-label='受控字段' value={value.reject} onChange={e=>{if(e.target.value!=='拒绝')setValue({...value,reject:e.target.value});}}/>
<input aria-label='密码' type='password' value='private-secret' readOnly/><button ref={bridge.anchor}>助手</button><button onClick={bridge.undo}>撤销</button>{bridge.editError&&<p role='alert'>{bridge.editError}</p>}</div>}
function App(){const [screen,setScreen]=useState('bridge');window.screen=setScreen;return screen==='bridge'?<Bridge/>:screen==='models'?<Models/>:screen==='settings'?<div className='h-screen'><Settings key='edit' initial={kb} panels={panels(kb)} knowledgeBase={kb} knowledgeBaseId='kb' editing onSave={async value=>window.savedSettings=value}/></div>:screen==='viewerSettings'?<div className='h-screen'><Settings key='viewer' initial={kb} panels={panels({...kb,can_manage:false,can_write:false})} knowledgeBase={{...kb,can_manage:false,can_write:false}} knowledgeBaseId='kb' editing initialSection='aux:sharing' onSave={async()=>{throw Error('read-only save');}}/></div>:screen==='gallery'?<Gallery kb={kb}/>:<Infrastructure/>;}
createRoot(document.getElementById('root')).render(<App/>);`, resolveDir: process.cwd(), loader: 'tsx'},
bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css': 'empty'}, define: {'process.env.NODE_ENV': '"development"'},
plugins: [{name: 'workers', setup(build) {build.onResolve({filter: /\?worker&url$/}, args => ({path: args.path, namespace: 'worker'}));build.onLoad({filter: /.*/, namespace: 'worker'}, () => ({contents: 'export default "/worker.js"'}));}}]});
const css = (await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from: undefined})).css;
const defaults = {provider:'custom',model_name:'model',base_url:'https://models.test',dimension:null,context_window:null,region:'',thinking_format:'none',input_format:'text',rerank_limits:null,asr_options:null,api_key_configured:true,secret_key_configured:false,revision:4};
const limits = {max_query_chars:777,max_document_chars:8888,max_total_chars:99999,max_documents:7,concurrency:2};
const asr = {max_file_bytes:2000000,max_encoded_bytes:3000000,formats:['mp3','wav'],timeout_seconds:240,response_format:'text',language_param:'asr_options'};
let models = [
  {...defaults,id:'rank',name:'已存重排',kind:'reranker',input_format:'tencent_lke',region:'ap-shanghai',secret_key_configured:true,rerank_limits:limits},
  {...defaults,id:'vision',name:'已存视觉',kind:'vision',input_format:'anthropic',thinking_format:'thinking'},
  {...defaults,id:'asr',name:'已存语音',kind:'asr',input_format:'chat_audio',asr_options:asr},
];
const textAttribute = {id:'builtin:caption',name:'caption',source:'builtin',label:'图片说明',type:'text',description:'',usage:{in_filter:false,in_searchfield:true,in_sortfield:true}};
const nameAttribute = {...textAttribute,id:'builtin:name',name:'name',label:'图片名称'};
const imageAttribute = {id:'system:contain.text',name:'contain.text',source:'system',label:'文字类型',type:'extent',description:'',values:[{value:'block',label:'大段'}],usage:{in_filter:true,in_searchfield:false,in_sortfield:false}};
let galleryConfig = {attributes:[textAttribute,nameAttribute,imageAttribute],search_in:null};
const requests = [], errors = [], receipts = new Map();
let pending = [], sequence = 0, rejectSearch = false, rejectAll = false, page;
const browser = await chromium.launch({headless:true,...(process.env.KNOWLEDGE_TEST_CHROME?{executablePath:process.env.KNOWLEDGE_TEST_CHROME}:{})});
try {
  page = await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => {errors.push('unexpected native dialog');void dialog.dismiss();});
  await page.route('http://localhost/**', async route => {
    const request=route.request(),url=new URL(request.url()),path=url.pathname,method=request.method(),data=request.postData()?JSON.parse(request.postData()):null;
    requests.push({path,method,data});const json=value=>route.fulfill({json:value});
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>'});
    if(path==='/bundle.js')return route.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text});
    if(path==='/style.css')return route.fulfill({contentType:'text/css',body:css});
    if(path==='/api/agent/page-actions'){const commands=pending;pending=[];return json({commands});}
    if(path.endsWith('/result')){receipts.set(path.split('/').at(-2),data);return json({ok:true});}
    if(path==='/api/knowledge-workspace/model-providers')return json({providers:[{id:'custom',name:'自定义',base_url:'',kinds:['chat','embedding','reranker','vision','asr']}]});
    if(path.endsWith('/model-profiles/test'))return json({ok:true,message:'测试通过'});
    if(path.endsWith('/model-profiles')&&method==='GET')return json({models});
    if(path.includes('/model-profiles/')&&method==='PUT'){models=models.map(item=>item.id===path.split('/').at(-1)?{...item,...data,revision:item.revision+1}:item);return json({model:models.find(item=>item.id===path.split('/').at(-1))});}
    if(path.endsWith('/gallery-config')){if(method==='PUT')galleryConfig={...galleryConfig,search_in:data.search_in};return json(galleryConfig);}
    if(path.endsWith('/images/search')){
      if(rejectAll || rejectSearch&&(Object.keys(data.attribute_filters).length||Object.keys(data.attribute_rules).length||data.sort_by==='builtin:caption'))return route.fulfill({status:422,json:{detail:'图片筛选属性已停用'}});
      return json({images:[],attributes:[],total:0});
    }
    if(path.endsWith('/data-sources'))return json({data_sources:[]});
    if(path.endsWith('/activity'))return json({activity:[],next_cursor:null});
    if(path.endsWith('/models'))return json({models:[{provider:'deepseek',model_name:'chat',display_name:'DeepSeek'}]});
    if(path.endsWith('/profile'))return json({profile:{status:'empty',gist:'',topics:[],typical_questions:[],source_document_ids:[],stats:{document_count:0,profiled_count:0,file_types:[],tags:[],raw_topics:[],doc_types:[],folders:[]}},profile_config:{},job:null});
    if(path==='/api/knowledge-spaces')return json({spaces:[]});
    if(path.endsWith('/space-shares'))return json({shares:[]});
    if(path.endsWith('/gallery-policy'))return json({policy:{},attributes:[]});
    if(path==='/api/knowledge-storage/types')return json({types:[{type:'local',display_name:'本地'}]});
    if(path==='/api/knowledge-storage')return json({storage_backends:[{id:'s1',name:'存储样例',provider:'local',config:{root:'source'},revision:1,status:'active'}]});
    if(path==='/api/knowledge-vectors')return json({vector_stores:[{id:'v1',name:'向量样例',engine_type:'pgvector',connection_config:{},index_config:{dimension:1024},revision:1,status:'active'}]});
    if(method==='DELETE'&&/^\/api\/knowledge-(storage|vectors)\//.test(path))return json({ok:true});
    throw Error(`Unexpected request ${method} ${path}`);
  });
  await page.goto('http://localhost/');await page.getByLabel('正文',{exact:true}).waitFor();
  let context = await page.evaluate(()=>window.bridge.capture());
  const field = label=>context.snapshot.fields.find(item=>item.label===label).ref;
  const command = async(name,payload={},snapshot=context.snapshot)=>{
    const id=String(++sequence);pending.push({id,snapshot_id:snapshot.id,command:{name,payload:name==='page_read'?payload:{snapshot_id:snapshot.id,...payload}}});
    for(let i=0;i<70&&!receipts.has(id);i++)await page.waitForTimeout(60);
    assert.ok(receipts.has(id),'execution returns a receipt');const response=receipts.get(id);
    if(response.snapshot)context={...context,snapshot:response.snapshot};return response;
  };
  assert.ok(!JSON.stringify(context).includes('private-secret'));
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'replace',anchor:'乙',value:'B'},{field_ref:field('标题'),mode:'fill',value:'新标题'}]})).success,true);
  assert.deepEqual(await page.evaluate(()=>[window.values.body,window.values.title]),['甲B丙','新标题'],'controlled object updates are retained together');
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'insert_before',anchor:'B',value:'前'}]})).success,true);
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'insert_after',anchor:'B',value:'后'}]})).success,true);
  assert.equal(await page.getByLabel('正文',{exact:true}).inputValue(),'甲前B后丙');
  await page.getByRole('button',{name:'撤销',exact:true}).click();
  assert.equal(await page.getByLabel('正文',{exact:true}).inputValue(),'甲前B丙');
  context=await page.evaluate(()=>window.bridge.capture());
  const before=await page.evaluate(()=>window.values);
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'fill',value:'不应保留'},{field_ref:field('数量'),mode:'fill',value:'99'}]})).success,false);
  assert.deepEqual(await page.evaluate(()=>window.values),before,'preflight rejects the whole edit');
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'replace',anchor:'未出现的原文',value:'失败'}]})).success,false);
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'fill',value:'会重挂载的正文'},{field_ref:field('受控字段'),mode:'fill',value:'拒绝'}]})).success,false);
  assert.deepEqual(await page.evaluate(()=>window.values),before,'React rejection rolls back all edits even after a control remounts');
  const stale=context.snapshot;
  await page.getByLabel('正文',{exact:true}).fill('用户的新草稿');
  context=await page.evaluate(()=>window.bridge.capture());
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'fill',value:'旧覆盖'}]},stale)).success,false);
  assert.equal(await page.getByLabel('正文',{exact:true}).inputValue(),'用户的新草稿','recapture must not authorize an old command');
  assert.equal((await command('page_fill',{edits:[{field_ref:field('正文'),mode:'fill',value:'可以撤销'}]})).success,true);
  await page.getByLabel('正文',{exact:true}).fill('用户再次改动');await page.getByRole('button',{name:'撤销',exact:true}).click();
  await page.getByRole('alert').getByText('字段已修改，已保留当前草稿',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('正文',{exact:true}).inputValue(),'用户再次改动');
  await page.evaluate(()=>window.longText('x'.repeat(25000)+'\n末行'));
  await page.waitForFunction(()=>window.values.body.length>25000);
  context=await page.evaluate(()=>window.bridge.capture());
  assert.equal(context.snapshot.fields.find(item=>item.label==='正文').has_more,true);
  const bodyRef=field('正文');const tail=await command('page_read',{field_ref:bodyRef,offset:20000,limit:20000});
  assert.equal(tail.snapshot.fields[0].value,'x'.repeat(5000)+'\n末行');assert.equal(tail.snapshot.fields[0].has_more,false);
  const line=await command('page_read',{field_ref:bodyRef,start_line:2,line_count:1});assert.equal(line.snapshot.fields[0].value,'末行');
  assert.equal((await command('page_action',{action:'select_tab',knowledge_base_id:'kb',tab:'wiki'})).success,true);
  await page.waitForFunction(()=>location.search.includes('kbTab=wiki'));
  console.log('Versioned page edits, precise anchors, React atomic rollback, undo, long fields and navigation passed.');

  await page.evaluate(()=>window.screen('models'));await page.getByRole('button',{name:'编辑已存重排',exact:true}).click();
  assert.equal(await page.getByLabel('输入协议',{exact:true}).inputValue(),'tencent_lke');
  assert.equal(await page.getByLabel('每批文档数',{exact:true}).inputValue(),'7');
  assert.equal(await page.getByLabel('签名区域',{exact:true}).inputValue(),'ap-shanghai');
  await page.getByRole('button',{name:'测试连接',exact:true}).click();await page.getByText('测试连接成功',{exact:true}).waitFor();
  const last=method=>requests.filter(item=>item.method===method&&item.path.includes('/model-profiles/')).at(-1);
  assert.equal(last('POST').data.api_key,null);assert.equal(last('POST').data.secret_key,null);assert.equal(last('POST').data.profile_id,'rank');
  await page.getByRole('button',{name:'保存并关闭',exact:true}).click();await page.getByRole('button',{name:'编辑已存重排',exact:true}).waitFor();
  assert.deepEqual(last('PUT').data.rerank_limits,limits);assert.equal(last('PUT').data.region,'ap-shanghai');
  await page.getByRole('button',{name:'编辑已存语音',exact:true}).click();
  assert.equal(await page.getByLabel('输入协议',{exact:true}).inputValue(),'chat_audio');
  await page.getByRole('button',{name:'保存并关闭',exact:true}).click();await page.getByRole('button',{name:'编辑已存语音',exact:true}).waitFor();
  assert.deepEqual(last('PUT').data.asr_options,asr);
  await page.getByRole('button',{name:'编辑已存视觉',exact:true}).click();await page.getByLabel('输入协议',{exact:true}).selectOption('gemini');
  await page.getByRole('button',{name:'测试连接',exact:true}).click();await page.getByText('测试连接成功',{exact:true}).waitFor();
  assert.equal(last('POST').data.input_format,'gemini');
  await page.getByRole('button',{name:'取消',exact:true}).click();
  console.log('Actual model editor preserves limits and signed credentials, supports native vision and saved-key tests.');

  await page.evaluate(()=>window.screen('settings'));const nav=page.getByRole('navigation',{name:'知识库设置分类'});
  await page.getByPlaceholder('请输入知识库名称').fill('尚未保存的库名');
  await nav.getByRole('button',{name:'数据源',exact:true}).click();await page.getByRole('button',{name:'添加数据源',exact:true}).click();
  const wizard=page.getByLabel('数据源配置向导',{exact:true});await wizard.getByLabel('名称',{exact:true}).fill('未完成的数据源');
  await nav.getByRole('button',{name:'活动记录',exact:true}).click();await page.getByLabel('操作人',{exact:true}).fill('研究员');
  await nav.getByRole('button',{name:'共享设置',exact:true}).click();await page.getByRole('heading',{name:'知识库可见范围',exact:true}).waitFor();
  await nav.getByRole('button',{name:'数据源',exact:true}).click();assert.equal(await wizard.getByLabel('名称',{exact:true}).inputValue(),'未完成的数据源');
  await nav.getByRole('button',{name:'基本信息',exact:true}).click();assert.equal(await page.getByPlaceholder('请输入知识库名称').inputValue(),'尚未保存的库名');
  await nav.getByRole('button',{name:'活动记录',exact:true}).click();assert.equal(await page.getByLabel('操作人',{exact:true}).inputValue(),'研究员');
  assert.equal(await page.locator('form form').count(),0);
  await page.evaluate(()=>window.screen('viewerSettings'));await page.getByRole('heading',{name:'知识库可见范围',exact:true}).waitFor();
  assert.equal(await nav.getByRole('button',{name:'基本信息',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'保存设置',exact:true}).count(),0);
  console.log('Unified settings preserve base/data-source/activity drafts and keep viewer permissions.');

  await page.evaluate(()=>window.screen('gallery'));await page.getByLabel('图库高级筛选',{exact:true}).click();
  await page.getByLabel('图片名称',{exact:true}).click();
  await page.waitForFunction(()=>!Array.from(document.querySelectorAll('label')).find(node=>node.textContent.trim()==='图片名称')?.querySelector('input')?.checked);
  await page.getByRole('radiogroup',{name:'文字类型：大段',exact:true}).getByText('隐藏',{exact:true}).click();
  assert.equal(await page.getByRole('radio',{name:'隐藏',exact:true}).isChecked(),true);
  await page.getByLabel('筛选文字类型：大段',{exact:true}).check();
  await page.waitForFunction(()=>!document.querySelector('[role="alert"]'));
  assert.ok(requests.some(item=>item.path.endsWith('/images/search')&&item.data.attribute_filters['system:contain.text']?.includes('block')));
  rejectSearch=true;galleryConfig={attributes:[{...textAttribute,usage:{in_filter:false,in_searchfield:false,in_sortfield:false}},nameAttribute,{...imageAttribute,usage:{...imageAttribute.usage,in_filter:false}}],search_in:null};
  await page.getByLabel('搜索图片',{exact:true}).fill('触发策略更新');
  await page.getByRole('status').filter({hasText:'图库策略已更新'}).waitFor();
  await page.waitForFunction(()=>document.querySelector('input[placeholder="在所选字段中搜索图片"]')?.value==='触发策略更新'&&!document.querySelector('[role="alert"]'));
  const searches=()=>requests.filter(item=>item.path.endsWith('/images/search'));
  for(let i=0;i<30&&Object.keys(searches().at(-1).data.attribute_filters).length;i++)await page.waitForTimeout(100);
  assert.deepEqual(searches().at(-1).data.attribute_filters,{});
  assert.deepEqual(searches().at(-1).data.attribute_rules,{});
  assert.deepEqual(searches().at(-1).data.search_in,['builtin:name']);assert.equal(searches().at(-1).data.sort_by,'builtin:name');
  const recovered=searches().length;await page.waitForTimeout(1000);assert.equal(searches().length,recovered,'policy recovery cannot loop');
  rejectAll=true;await page.getByLabel('搜索图片',{exact:true}).fill('真实校验错误');
  await page.getByRole('alert').filter({hasText:'图片筛选属性已停用'}).waitFor();
  const stable=searches().length;await page.waitForTimeout(1000);assert.equal(searches().length,stable,'unrelated 422 remains visible');
  console.log('Open gallery recovers changed policy, removes invalid filters and does not hide persistent validation errors.');

  await page.evaluate(()=>window.screen('infrastructure'));
  for(const tab of ['原文存储','向量存储']){
    await page.getByRole('button',{name:tab,exact:true}).click();
    await page.getByRole('button',{name:'删除',exact:true}).click();
    const dialog=page.getByRole('dialog');await dialog.waitFor();
    const before=requests.filter(item=>item.method==='DELETE').length;
    await dialog.getByRole('button',{name:'取消',exact:true}).click();assert.equal(requests.filter(item=>item.method==='DELETE').length,before);
    await page.getByRole('button',{name:'删除',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'确认',exact:true}).click();
    for(let i=0;i<20&&requests.filter(item=>item.method==='DELETE').length===before;i++)await page.waitForTimeout(100);
    assert.equal(requests.filter(item=>item.method==='DELETE').length,before+1);
  }
  assert.deepEqual(errors,[]);console.log('Storage/vector deletion uses application dialogs with cancel and confirm.');
} catch(error) {
  console.error(JSON.stringify({errors,requests:requests.slice(-6),text:page?await page.locator('body').innerText():''}));throw error;
} finally {await browser.close();}
