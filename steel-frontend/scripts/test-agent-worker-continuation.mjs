// Exercise the real shell -> page -> composer wiring and the Worker detail action.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require = process.env.COMPOSER_TEST_NODE_MODULES
  ? createRequire(join(process.env.COMPOSER_TEST_NODE_MODULES, '_resolve.cjs'))
  : createRequire(import.meta.url);
const { chromium } = require('playwright');
const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React, {useRef, useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {useStore} from 'zustand';
    import Shell from './src/components/layout/RagAppShell';
    import TaskDetail from './src/components/agent/canvas/TaskDetail';
    import {createCanvasStore} from './src/components/agent/canvas/store';
    import {useAgentRuntime} from './src/hooks/useAgentRuntime';
    import GeneralSettingsPanel from './src/components/profile/GeneralSettingsPanel';
    import {AuthProvider} from './src/context/AuthContext';
    import {AppSettingsProvider,useAppSettings} from './src/context/AppSettingsContext';
    import {conversationChatMode} from './src/utils/agentConversationTurns';
    const noop = () => {};
    const event = (seq, task_id, phase, status, payload_summary = {}, actor_id = 'worker') => ({
      event_id:'event-'+seq, run_id:'source-run', seq, task_id, phase, status,
      actor_type:'agent', actor_id, actor_name:actor_id==='supervisor'?'主管':'原核算员',
      title:phase, timestamp:'2026-10-31T00:00:00Z', payload_summary,
    });
    const store = createCanvasStore('source-run');
    store.getState().ingest([
      event(1,'parent','agent_started','running',{task_protocol:1},'supervisor'),
      event(2,'worker','task_planned','pending',{task_protocol:1,parent_task_id:'parent',role:'原核算员',objective:'核算采购成本'}),
      event(3,'worker','agent_started','running',{task_protocol:1,parent_task_id:'parent'}),
      event(4,'worker','task_finished','completed',{task_protocol:1,parent_task_id:'parent',result:{status:'completed',summary:'成本已核算'}}),
      event(5,'parent','task_finished','completed',{task_protocol:1,result:{status:'completed'}},'supervisor'),
      event(6,null,'run_completed','completed',{},'supervisor'),
    ]);
    store.getState().select('worker');
    function Harness() {
      const {setTheme}=useAppSettings();
      window.setFixtureTheme=setTheme;
      const [settingsOpen,setSettingsOpen] = useState(false);
      const [agentChatMode,setAgentChatMode] = useState('agent');
      const [selectedMemberId,setSelectedMemberId] = useState('');
      const [query,setQuery] = useState('保留原有草稿');
      const [agentSessionId,setAgentSessionId] = useState('session');
      const [agentMessages,setAgentMessages] = useState([{role:'user',content:'旧采购任务'},
        {role:'assistant',content:'旧核算结果',runId:'source-run',runEndedAt:1}]);
      const [agentResponse,setAgentResponse] = useState(null);
      const [agentLoading,setAgentLoading] = useState(false);
      const [agentStreaming,setAgentStreaming] = useState(false);
      const [agentError,setAgentError] = useState('');
      const [agentProgress,setAgentProgress] = useState({active:false,completed:[],current:'analysis'});
      const activeSessionIdRef = useRef('session'), agentSessionRuntimeRef = useRef(new Map());
      const abortControllerRef = useRef(null), agentMessagesRef = useRef(null), agentMessagesEndRef = useRef(null);
      const selected = useStore(store,state=>state.selectedId);
      const runtime = useAgentRuntime({query,setQuery,agentSessionId,setAgentSessionId,selectedMemberId,
        agentChatMode,selectAgentChatMode:setAgentChatMode,
        agentMessages,setAgentMessages,agentResponse,setAgentResponse,agentLoading,setAgentLoading,
        agentStreaming,setAgentStreaming,activeSessionIdRef,agentSessionRuntimeRef,abortControllerRef,
        agentError,setAgentError,agentProgress,setAgentProgress,setAgentScrollToBottomKey:noop,
        setAgentModelMenuOpen:noop,setCopiedAgentMessageIndex:noop,cancelEditAgentMessage:noop,
        persistAgentConversation:noop,removeConversationBySessionId:noop,optimizerComposition:{},data:null,
        profileInfo:{llm:{api_key_configured:true}},currentChatModelHasApiKey:true,
        currentChatProvider:'custom',currentChatModelName:'test',currentChatBaseUrl:'https://model.invalid/v1'});
      window.modeSnapshot=()=>({messages:agentMessages,response:agentResponse});
      window.startQueueFixture=()=>{store.getState().select('');setSelectedMemberId('');setAgentChatMode('agent');setAgentResponse(null);
        setAgentLoading(true);setAgentStreaming(false);setQuery('');
        setAgentMessages([{role:'user',content:'当前主任务'},{role:'assistant',content:'正在处理主任务',runId:'queue-main',executionStatus:'running'}]);};
      window.restoreModeSnapshot=saved=>{setAgentMessages(saved.messages);setAgentResponse(saved.response);setAgentChatMode(conversationChatMode(saved.messages,saved.response));};
      return <>
        <Shell {...runtime} isAgentMode isCoilMatchMode={false} query={query} setQuery={setQuery}
          agentMessages={agentMessages} agentResponse={agentResponse} agentSessionId={agentSessionId}
          agentLoading={agentLoading} agentStreaming={agentStreaming} agentError={agentError} agentProgress={agentProgress}
          agentMessagesRef={agentMessagesRef} agentMessagesEndRef={agentMessagesEndRef}
          agentIsFollowingLatest followAgentMessagesToLatest={noop}
          agentSidebarCollapsed availableChatModels={[]} currentChatModelName="test" activeModelDisplayName="测试模型"
          agentModelMenuOpen={false} setAgentModelMenuOpen={noop} setEditingAgentMessageText={noop}
          editingAgentMessageIndex={null} cancelEditAgentMessage={noop} submitEditedAgentMessage={noop}
          copyAgentMessage={noop} beginEditAgentMessage={noop} forkAgentConversation={noop}
          handleAgentFeedback={noop} confirmAgentAction={noop} switchAgentModel={noop} handleOpenOptimizer={noop}
          profileUsername="tester" setAgentSidebarCollapsed={noop} setAgentRecentChatsOpen={noop}
          agentChatMode={agentChatMode} selectAgentChatMode={setAgentChatMode}
          memberState={{members:[{id:'production',name:'生产数据',origin:'builtin',status:'enabled',model_policy:'follow_session'}]}}
          selectedMemberId={selectedMemberId} selectMember={setSelectedMemberId} />
        <button id="open-worker" onClick={()=>store.getState().select('worker')}>打开原 Worker 记录</button>
        <button className="fixed right-3 top-3 z-20" onClick={()=>setSettingsOpen(true)}>打开常规设置</button>
        {settingsOpen && <div role="dialog" aria-label="常规设置" className="fixed inset-0 z-50 flex justify-center bg-[var(--app-surface)] p-4">
          <div className="w-full overflow-auto" style={{maxWidth:846}}><GeneralSettingsPanel />
            <button onClick={()=>setSettingsOpen(false)}>关闭常规设置</button></div>
        </div>}
        {selected && <TaskDetail store={store}/>}</>;
    }
    createRoot(document.getElementById('root')).render(<React.StrictMode><AuthProvider><AppSettingsProvider><Harness/></AppSettingsProvider></AuthProvider></React.StrictMode>);
  ` },
  bundle: true, write: false, format: 'esm', jsx: 'automatic', loader: {'.css':'empty'},
  define: {'process.env.NODE_ENV':'"development"','import.meta.env':'{}'},
  plugins: [{name:'unrelated-shell-surfaces',setup(build) {
    build.onResolve({filter:/.*/}, args => {
      if (args.path.endsWith('/RawDocumentViewer')) return {path:args.path,namespace:'shell-fixture'};
      if (args.importer.replaceAll('\\','/').endsWith('/RagMainContent.tsx') && args.path.endsWith('/SearchPage')) {
        return {path:args.path,namespace:'shell-fixture'};
      }
      if (!args.importer.replaceAll('\\','/').endsWith('/RagAppShell.tsx') || !args.path.startsWith('.')) return;
      if (args.path==='./RagMainContent') return;
      return {path:args.path,namespace:'shell-fixture'};
    });
    build.onLoad({filter:/.*/,namespace:'shell-fixture'}, args => ({loader:'js',contents:
      args.path.includes('agentViewport') ? 'export const isNarrowAgentViewport=()=>false;'
      : args.path.includes('useKnowledgeLocation') ? 'export default ()=>[{open:false},()=>{}]; export const readKnowledgeLocation=()=>({open:false});'
      : args.path.endsWith('/user') ? 'export const readCachedAvatarVersion=()=>undefined, resolveAvatarVersion=()=>undefined, userAvatarUrl=()=>undefined;'
      : args.path.includes('searchRender') ? 'export const proxyImg=x=>x, renderHighlighted=x=>x;'
      : 'export default ()=>null;'
    }));
    build.onResolve({filter:/^\.\/agentTurnNavigator$/},()=>({path:resolve('src/components/agent/agentTurnNavigator.ts')}));
  }}],
});
const css = (await postcss([tailwind(config)]).process(fs.readFileSync('src/index.css','utf8'),{from:undefined})).css
  + fs.readFileSync('src/components/agent/canvas/canvas.css','utf8');
const server = createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);}
  else if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(css);}
  else res.end('<!doctype html><link rel="stylesheet" href="/style.css"><style>html,body,#root{height:100%;margin:0}:root{--app-bg:#fff;--app-surface:#fff;--app-text:#222;--app-text-muted:#666;--app-border:#ddd;--app-accent:#444}#open-worker{position:fixed;top:10px;left:10px;z-index:20}</style><div id="root"></div><script type="module" src="/bundle.js"></script>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({headless:true,channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL||undefined});
  const page = await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[],requests=[],queuedRequests=[],queueActions=[],sideRequests=[];
  let releaseModeResponse,releaseQueueResponse;
  let queuedTurns=[],queueFixture=false,sideConversation=null,sideRows=[];
  page.on('pageerror',error=>errors.push(error.message));
  const worker={run_id:'source-run',task_id:'worker',session_id:'session',revision:3,can_continue:true,
    partial:false,message_count:4,next_cursor:null,spec:{role:'原核算员',continuation_index:0},transcript:[]};
  await page.route('**/api/**',async route=>{
    const request=route.request(),url=request.url();
    if(url.includes('/runs/queue-main/events'))return route.fulfill({json:{events:[],execution:{is_active:true},is_active:true}});
    if(url.endsWith('/runs/queue-main'))return route.fulfill({json:{run_id:'queue-main',session_id:'session',status:'running',execution:{is_active:true,response_ready:false}}});
    if(url.endsWith('/sessions/side-session/queue'))return route.fulfill({json:sideRows});
    if(url.endsWith('/conversations/side-session'))return route.fulfill({json:sideConversation});
    if(queueFixture&&/\/queue\/[^/]+(?:\/(?:steer|side-chat))?$/.test(url)&&request.method()!=='GET'){
      const body=request.postDataJSON();queueActions.push({url,body});
      if(request.method()==='PATCH'){
        queuedTurns=queuedTurns.map(item=>({...item,message:body.message,revision:item.revision+'-edit'}));
        return route.fulfill({json:queuedTurns[0]});
      }
      if(url.endsWith('/steer')){
        queuedTurns=queuedTurns.map(item=>({...item,status:'steered'}));
        return route.fulfill({json:{run_id:'queue-main',message_id:'guide-message',instruction_seq:1,instruction_timestamp:new Date().toISOString()}});
      }
      if(url.endsWith('/side-chat')){
        queuedTurns=queuedTurns.map(item=>({...item,status:'side_chat'}));
        const response={run_id:'side-run',session_id:'side-session',status:'needs_input',execution_status:'needs_input',answer:'预算是多少？',
          input_action_id:'side-question',follow_up_questions:['预算是多少？'],pending_confirmations:[]};
        sideRows=[{queue_id:'side-q1',run_id:'side-run',status:'completed',position:1,message:queuedTurns[0].message}];
        sideConversation={session_id:'side-session',title:'侧边聊天',response,messages:[{role:'user',content:'主任务上下文'},
          {role:'assistant',content:'已生成片段'},{role:'user',content:queuedTurns[0].message},{role:'assistant',content:response.answer,runId:'side-run',response}]};
        return route.fulfill({json:{session_id:'side-session',context_message_count:2}});
      }
    }
    if(url.endsWith('/api/agent/chat')&&request.postDataJSON().session_id==='side-session'){
      const body=request.postDataJSON();sideRequests.push(body);
      const response={run_id:'side-answer',session_id:'side-session',status:'completed',execution_status:'completed',answer:'侧边核算完成：140元',follow_up_questions:[],pending_confirmations:[]};
      sideConversation={...sideConversation,response,messages:[...sideConversation.messages,{role:'user',content:body.message},{role:'assistant',content:response.answer,runId:response.run_id,response}]};
      return route.fulfill({json:response});
    }
    if(url.endsWith('/runs/queue-main/messages')){queueActions.push({url,body:request.postDataJSON()});return route.fulfill({json:{accepted:true,run_id:'queue-main',message_id:'direct-message-'+queueActions.length}});}
    if(url.endsWith('/sessions/session/queue'))return route.fulfill({json:queuedTurns});
    if(url.endsWith('/api/agent/queue')){
      const body=request.postDataJSON(); queuedRequests.push(body);
      if(!queueFixture)await new Promise(resolve=>{releaseQueueResponse=resolve;});
      const item={queue_id:'queue-test',request_id:body.client_request_id,session_id:'session',message:body.message,
        status:'queued',run_id:'queued-run',position:1,error:'',revision:'revision-1',can_steer:body.chat_mode==='agent'};
      queuedTurns=[item];
      return route.fulfill({json:item});
    }
    if(url.endsWith('/queue/queue-test/cancel')){
      queuedTurns=queuedTurns.map(item=>({...item,status:'cancelled'}));
      return route.fulfill({json:{status:'cancelled'}});
    }
    if(url.includes('/tasks/worker/worker'))return route.fulfill({json:worker});
    if(url.endsWith('/stream')){
      const body=request.postDataJSON();
      requests.push(body);
      if(body.message==='等待模式测试') await new Promise(resolve=>{releaseModeResponse=resolve;});
      const payloads=[{type:'started',run_id:'continued-run',session_id:'session'},
        {type:'final',response:{run_id:'continued-run',session_id:'session',chat_mode:body.chat_mode||'agent',status:'completed',answer:body.chat_mode==='quick'?'快速问答结果':'预算余量已更新',follow_up_questions:[]}}];
      return route.fulfill({contentType:'text/event-stream',body:payloads.map(p=>'data: '+JSON.stringify(p)+'\n\n').join('')});
    }
    if(url.includes('/attachments'))return route.fulfill({json:{attachments:[]}});
    if(url.includes('recommended-questions'))return route.fulfill({json:{questions:[]}});
    return route.fulfill({json:{enabled:false}});
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  const select=async()=>{
    await page.getByRole('button',{name:'让原 Worker 继续',exact:true}).click();
    await page.getByRole('status').filter({hasText:'继续原 Worker：原核算员'}).waitFor({timeout:5000});
    await page.locator('.canvas-detail').waitFor({state:'detached',timeout:5000});
    await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA');
    assert.equal(await page.locator('textarea').inputValue(),'保留原有草稿');
    assert.equal(requests.length,0,'selecting a Worker must not start a new run');
  };
  await select();
  await page.getByRole('button',{name:'取消继续原 Worker',exact:true}).click();
  assert.equal(await page.getByText('继续原 Worker：原核算员',{exact:false}).count(),0);
  assert.equal(await page.locator('textarea').inputValue(),'保留原有草稿');
  await page.getByRole('button',{name:'打开原 Worker 记录',exact:true}).click();
  await select();
  await page.locator('textarea').fill('沿用原记录，预算改为1200元，更新预算余量。');
  await page.getByRole('button',{name:'发送',exact:true}).click();
  await page.getByText('预算余量已更新',{exact:true}).first().waitFor();
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0].continue_worker,{run_id:'source-run',task_id:'worker',revision:3});
  assert.equal(requests[0].session_id,'session');
  assert.equal(requests[0].message,'沿用原记录，预算改为1200元，更新预算余量。');
  assert.equal(await page.getByText('旧核算结果',{exact:true}).count(),1,'continuation keeps the existing chat history');
  assert.equal(await page.getByRole('button',{name:'取消继续原 Worker',exact:true}).count(),0);
  const modes=page.getByRole('button',{name:'问答模式',exact:true});
  await modes.click();
  assert.deepEqual(await page.getByRole('listbox',{name:'问答模式'}).getByRole('option').allTextContents(),['快速问答','智能推理']);
  await page.getByRole('option',{name:'智能推理',exact:true}).click();
  await page.getByRole('button',{name:'选择智能体',exact:true}).click();
  await page.getByRole('option',{name:'生产数据',exact:true}).click();
  await modes.click();
  await page.getByRole('option',{name:'快速问答',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'选择智能体',exact:true}).count(),0,'the member picker belongs only to Agent mode');
  assert.equal(await page.getByRole('button',{name:'智能搜索',exact:true}).count(),0,'quick RAG uses its fixed knowledge retrieval path');
  await page.locator('textarea').fill('等待模式测试');
  await page.getByRole('button',{name:'发送',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('button[aria-label="问答模式"]')?.disabled);
  assert.equal(await modes.isDisabled(),true,'an active task keeps its original mode');
  assert.equal(requests.length,2);
  assert.equal(requests[1].chat_mode,'quick');
  assert.equal(requests[1].member_id,null,'a hidden member selection cannot affect quick RAG');
  assert.equal(requests[1].context.web_search,false);
  await page.locator('textarea').fill('这一条作为下一轮问题');
  await page.getByRole('button',{name:'发送',exact:true}).click();
  await page.getByText('发送中…',{exact:true}).waitFor();
  assert.equal(requests.length,2,'queueing must not start another model stream or send a steering instruction');
  assert.equal(queuedRequests.length,1);
  assert.equal(queuedRequests[0].chat_mode,'quick');
  assert.equal(queuedRequests[0].message,'这一条作为下一轮问题');
  releaseQueueResponse();
  await page.getByRole('button',{name:'删除排队消息',exact:true}).waitFor();
  await page.setViewportSize({width:390,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'the queue controls fit a narrow screen');
  await page.getByRole('button',{name:'删除排队消息',exact:true}).click();
  await page.getByText('这一条作为下一轮问题',{exact:true}).waitFor({state:'detached'});
  await page.setViewportSize({width:1280,height:900});
  releaseModeResponse();
  await page.getByText('快速问答结果',{exact:true}).waitFor();
  assert.equal(await modes.isEnabled(),true);
  const saved=await page.evaluate(()=>window.modeSnapshot());
  assert.equal(saved.messages.filter(m=>m.role==='user').at(-1).chatMode,'quick');
  assert.equal(saved.response.chat_mode,'quick');
  await modes.click();
  await page.getByRole('option',{name:'智能推理',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'选择智能体',exact:true}).count(),1);
  await page.evaluate(saved=>window.restoreModeSnapshot(saved),saved);
  assert.match(await modes.textContent(),/快速问答/,'history restores the selected mode');
  for(const width of [1280,390]){
    await page.evaluate(theme=>window.setFixtureTheme(theme),width===390?'charcoal':'warm-white');
    await page.setViewportSize({width,height:900});
    await modes.click();
    const menu=page.getByRole('listbox',{name:'问答模式'});
    await menu.waitFor();
    const bounds=await menu.boundingBox();
    assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width+1,'the two-mode menu fits the viewport');
    if(process.env.AGENT_CHAT_MODE_SCREENSHOT) await page.screenshot({path:process.env.AGENT_CHAT_MODE_SCREENSHOT+'-'+width+'.png'});
    await page.getByRole('option',{name:'快速问答',exact:true}).click();
    await modes.click();
    await page.getByRole('option',{name:'智能推理',exact:true}).click();
    assert.match(await page.getByRole('button',{name:'选择智能体',exact:true}).textContent(),/生产数据/,'the selected Agent member remains visible');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'the mode and member controls fit a narrow screen');
    await modes.click();
    if(process.env.AGENT_CHAT_MODE_SCREENSHOT){
      const modeBox=await modes.boundingBox(),menuBox=await page.getByRole('listbox',{name:'问答模式'}).boundingBox();
      await page.screenshot({path:process.env.AGENT_CHAT_MODE_SCREENSHOT+'-toolbar-'+width+'.png',clip:{
        x:Math.max(0,Math.min(modeBox.x,menuBox.x)-12),y:Math.max(0,menuBox.y-12),
        width:Math.min(width-Math.max(0,Math.min(modeBox.x,menuBox.x)-12),380),height:Math.min(240,900-menuBox.y+12)}});
    }
    await page.getByRole('option',{name:'快速问答',exact:true}).click();
  }
  queueFixture=true;
  await page.setViewportSize({width:1280,height:900});
  await page.evaluate(()=>window.startQueueFixture());
  const input=page.locator('textarea').first();
  await input.fill('请稍后处理的消息');
  await page.getByRole('button',{name:'发送',exact:true}).click();
  const strip=page.getByLabel('待发送的问题');
  await strip.getByText('请稍后处理的消息',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'排到下一轮',exact:true}).count(),0);
  assert.equal(await input.inputValue(),'');
  assert.ok((await strip.boundingBox()).y<(await input.boundingBox()).y,'pending messages sit above the composer');
  await strip.getByRole('button',{name:'消息操作',exact:true}).click();
  assert.equal(await page.getByRole('menuitem',{name:/开启排队|关闭排队/}).count(),0);
  await page.getByRole('menuitem',{name:'编辑消息',exact:true}).click();
  await page.getByRole('textbox',{name:'编辑排队消息',exact:true}).fill('编辑后的待发消息');
  await page.getByRole('button',{name:'保存消息',exact:true}).click();
  await page.getByRole('textbox',{name:'编辑排队消息',exact:true}).waitFor({state:'detached'});
  await strip.getByText('编辑后的待发消息',{exact:true}).waitFor();
  assert.equal(queueActions.at(-1).body.revision,'revision-1');
  for(const theme of ['warm-white','warm-orange','charcoal','ink-blue']){
    await page.evaluate(theme=>window.setFixtureTheme(theme),theme);
    await page.waitForTimeout(350);
    await strip.getByRole('button',{name:'消息操作',exact:true}).click();
    await page.getByRole('menuitem',{name:'编辑消息',exact:true}).waitFor();
    const appearance=await strip.evaluate(element=>({text:getComputedStyle(element).color,
      background:getComputedStyle(element.firstElementChild).backgroundColor,menu:getComputedStyle(element.querySelector('[role=menu]')).backgroundColor}));
    assert.notEqual(appearance.text,appearance.background,theme+' queue text stays visible');
    assert(!appearance.menu.endsWith(', 0)'),theme+' action menu is opaque');
    if(process.env.AGENT_QUEUE_SCREENSHOT)await page.screenshot({path:process.env.AGENT_QUEUE_SCREENSHOT+'-'+theme+'.png'});
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize({width:390,height:900});
  await strip.getByRole('button',{name:'消息操作',exact:true}).click();
  const actionMenu=page.getByRole('menu').filter({has:page.getByRole('menuitem',{name:'编辑消息',exact:true})});
  const menuBox=await actionMenu.boundingBox();
  assert(menuBox.x>=0&&menuBox.x+menuBox.width<=391,'queue actions fit a narrow screen');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1280,height:900});
  await page.reload();
  await strip.getByText('编辑后的待发消息',{exact:true}).waitFor();
  await page.evaluate(()=>window.startQueueFixture());
  await strip.getByRole('button',{name:'引导',exact:true}).click();
  await strip.waitFor({state:'detached'});
  assert.equal(queueActions.at(-1).body.run_id,'queue-main');
  assert.equal(queueActions.at(-1).body.revision,'revision-1-edit');
  assert.equal(await page.getByRole('button',{name:'发送选项',exact:true}).count(),0);
  const openSettings=page.getByRole('button',{name:'打开常规设置',exact:true});
  const closeSettings=page.getByRole('button',{name:'关闭常规设置',exact:true});
  const behavior=page.getByRole('group',{name:'后续消息处理方式',exact:true});
  const queueOption=behavior.getByRole('button',{name:'排队',exact:true});
  const steerOption=behavior.getByRole('button',{name:'引导',exact:true});
  const description=page.getByText(/^运行中发送的消息可排队到下一轮/);
  const descriptionLines=()=>description.evaluate(element=>element.offsetHeight/parseFloat(getComputedStyle(element).lineHeight));
  await openSettings.click();
  assert.equal(await queueOption.getAttribute('aria-pressed'),'true');
  assert.equal(await descriptionLines(),1,'the description can use the desktop row width');
  await page.setViewportSize({width:390,height:900});
  assert.ok(await descriptionLines()>1,'the description wraps naturally on a narrow screen');
  assert.equal(await steerOption.isVisible(),true);
  await page.setViewportSize({width:1280,height:900});
  await closeSettings.click();
  const steer = async (text, key) => {
    await input.fill(text);
    await Promise.all([page.waitForResponse(response=>response.url().endsWith('/runs/queue-main/messages')),input.press(key)]);
    assert.equal(queueActions.at(-1).body.message,text);
  };
  await steer('这一条临时引导','Control+Enter');
  assert.equal(await page.evaluate(()=>localStorage.getItem('agent.followUpQueue')),'true');

  await openSettings.click();
  await steerOption.click();
  assert.equal(await steerOption.getAttribute('aria-pressed'),'true');
  await closeSettings.click();
  await input.fill('这一条临时排队');
  await input.press('Control+Enter');
  await strip.getByText('这一条临时排队',{exact:true}).waitFor();
  assert.equal(queuedRequests.at(-1).message,'这一条临时排队');
  assert.equal(await page.evaluate(()=>localStorage.getItem('agent.followUpQueue')),'false');
  await strip.getByRole('button',{name:'删除排队消息',exact:true}).click();
  await strip.waitFor({state:'detached'});
  await steer('直接补充本轮','Enter');
  await page.reload();
  await openSettings.waitFor();
  await page.evaluate(()=>window.startQueueFixture());
  await openSettings.click();
  assert.equal(await steerOption.getAttribute('aria-pressed'),'true','the selected behavior survives reload');
  await queueOption.click();
  await closeSettings.click();
  await input.fill('放到侧边聊天处理');
  await page.getByRole('button',{name:'发送',exact:true}).click();
  await strip.getByRole('button',{name:'消息操作',exact:true}).click();
  await page.getByRole('menuitem',{name:'在侧边聊天中打开',exact:true}).click();
  const side=page.getByRole('complementary',{name:'侧边聊天',exact:true});
  await side.getByRole('textbox',{name:'预算是多少？'}).fill('1100');
  await side.getByRole('button',{name:'提交并继续',exact:true}).click();
  await side.getByText('侧边核算完成：140元',{exact:true}).waitFor();
  assert.equal(sideRequests[0].session_id,'side-session');
  assert.equal(sideRequests[0].reply_to_action_id,'side-question');
  assert.equal(await strip.count(),0,'moving a message to a side chat removes its original queue item');
  assert((await page.evaluate(()=>window.modeSnapshot())).messages.some(message=>message.runId==='queue-main'),'side chat does not replace the main conversation');
  await page.reload();
  await side.getByText('侧边核算完成：140元',{exact:true}).waitFor();
  assert.equal(requests.length,2,'reload and queue actions never restart the main model turn');
  await page.getByRole('button',{name:'关闭侧边聊天',exact:true}).click();
  assert.equal(await side.count(),0);
  assert.deepEqual(errors,[]);
  console.log('worker continuation, two-mode routing and queue UI checks passed — send, edit, guide, delete, follow-up settings and shortcut, four themes, mobile, reload and independent side-chat interaction');
} finally {
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
