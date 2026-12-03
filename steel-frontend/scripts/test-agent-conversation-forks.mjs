// Real conversation controller and message actions; HTTP data is fixture-only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';
import {build} from 'esbuild';

const require = createRequire(import.meta.url);
const {chromium} = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright') : require('playwright');
const [replayCss, canvasCss, flowCss, layoutWorker] = await Promise.all([
  'src/components/agent/replay/replay.css', 'src/components/agent/canvas/canvas.css',
  'node_modules/@xyflow/react/dist/style.css', 'node_modules/elkjs/lib/elk-worker.min.js',
].map(file=>readFile(file,'utf8')));
const bundle = await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AuthProvider} from './src/context/AuthContext';
import {AppSettingsProvider} from './src/context/AppSettingsContext';
import {useAgentConversations} from './src/hooks/useAgentConversations';
import Panel from './src/components/agent/AgentChatPanel';
import {AgentCanvasProvider} from './src/components/agent/canvas/CanvasModule';
const noop=()=>{};
function App(){
 const [owner,setOwner]=useState('one'),[loading,setLoading]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState('');
 const active=useRef(''),runtimes=useRef(new Map()),abort=useRef(null);
 const messagesRef=useRef(null),messagesEndRef=useRef(null);
 const state=useAgentConversations({authChecked:true,isAuthenticated:true,authUserKey:owner,agentLoading:loading,
  setAgentLoading:setLoading,setAgentStreaming:noop,activeSessionIdRef:active,agentSessionRuntimeRef:runtimes,
  abortControllerRef:abort,setAgentProgress:noop,setAgentError:setError,setQuery,setAgentScrollToBottomKey:noop});
 return <div data-session={state.agentSessionId} data-owner={owner}>
  <button onClick={()=>setOwner(owner==='one'?'two':'one')}>切换账户</button>
  <button onClick={()=>setLoading(v=>!v)}>切换运行状态</button>
  {state.agentConversations.map(c=><button key={c.sessionId} onClick={()=>state.selectAgentConversation(c)}>{c.title}</button>)}
  <output role='alert'>{error}</output>
  <Panel messagesRef={messagesRef} messagesEndRef={messagesEndRef} isFollowingLatest onFollowLatest={noop}
    messages={state.agentMessages} response={state.agentResponse} sessionId={state.agentSessionId} loading={loading}
    streaming={false} error='' progress={{}} query={query} setQuery={setQuery}
    attachmentController={{drafts:[],canSend:()=>true,upload:noop,remove:noop,retry:noop}}
    editingMessageIndex={state.editingAgentMessageIndex} editingMessageText={state.editingAgentMessageText}
    copiedMessageIndex={state.copiedAgentMessageIndex} setEditingMessageText={state.setEditingAgentMessageText}
    onCancelEdit={state.cancelEditAgentMessage} onSubmitEditedMessage={noop} onCopyMessage={noop}
    onBeginEditMessage={state.beginEditAgentMessage} onForkMessage={state.forkAgentConversation}
    modelMenuOpen={false} availableChatModels={[]} currentChatModelName='' currentChatModelId='' activeModelDisplayName=''
    webSearchEnabled={false} onToggleWebSearch={noop} setModelMenuOpen={noop} onSwitchModel={noop}
    onOpenOptimizer={noop} onFeedback={async()=>true} onConfirmAction={noop} onSubmit={noop} onStop={noop}
    renderAnswer={message=>message.content}/>
 </div>;
}
createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><AgentCanvasProvider><App/></AgentCanvasProvider></AppSettingsProvider></AuthProvider>);
`},bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},
 define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},
 plugins:[{name:'isolated-conversation-fixture',setup(build){
  build.onResolve({filter:/^\.\/agentTurnNavigator$/},()=>({path:resolve('src/components/agent/agentTurnNavigator.ts')}));
  build.onResolve({filter:/elk-worker\.min\.js\?url$/},()=>({path:'layout-worker',namespace:'fixture'}));
  build.onLoad({filter:/^layout-worker$/,namespace:'fixture'},()=>({contents:'export default "/layout-worker.js";'}));
  build.onResolve({filter:/RawDocumentViewer$/},()=>({path:'unused-raw-viewer',namespace:'fixture'}));
  build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>null;'}));
 }}]});

const initial=[{session_id:'source',title:'源会话',updated_at:'2026-10-14T01:00:00Z',pinned:false,response:null,
 messages:[{role:'user',content:'分析附件',context:{files:[{id:'file-1',name:'steel.md',mime:'text/markdown'}]}},
           {role:'assistant',content:'附件回答',runId:'source-run',executionStatus:'completed'}]},
 {session_id:'other',title:'另一会话',updated_at:'2026-10-14T00:00:00Z',response:null,pinned:false,
  messages:[{role:'user',content:'第一轮问题'},
            {role:'assistant',content:'第一轮回答',runId:'replay-first',executionStatus:'completed'},
            {role:'user',content:'第二轮问题'},
            {role:'assistant',content:'第二轮回答',runId:'replay-second',executionStatus:'completed'}]}];
const rows=structuredClone(initial),requests=[],videoRequests=[];
const firstRunEvents=[
 {phase:'agent_started',task_id:'root',actor_id:'supervisor',status:'running',payload_summary:{input:{user_query:'第一轮问题'}}},
 {phase:'dag_planned',task_id:'root',status:'completed',payload_summary:{tasks:[{task_id:'review',receiver_agent_id:'reviewer',member_name:'复核员'}]}},
 {phase:'agent_started',task_id:'review',actor_name:'复核员',status:'running'},
 {phase:'task_finished',task_id:'review',status:'completed'},
 {phase:'run_completed',status:'completed'},
].map((event,index)=>({run_id:'replay-first',event_id:'first-'+index,seq:index+1,actor_type:'agent',title:event.phase,
 timestamp:new Date(Date.UTC(2026,9,14,1,0,index)).toISOString(),...event}));
let exportJob=null;
let delayed=false,release=null,received=null,fail=false;
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture.test').pathname;
 const json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
 if(path==='/bundle.js'){res.setHeader('Content-Type','text/javascript');return res.end(bundle.outputFiles[0].text);}
 if(path==='/layout-worker.js'){res.setHeader('Content-Type','text/javascript');return res.end(layoutWorker);}
 if(!path.startsWith('/api/')){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><meta charset="UTF-8"><style>*,*::before,*::after{box-sizing:border-box}'+flowCss+canvasCss+replayCss+'</style><div id="root"></div><script type="module" src="/bundle.js"></script>');}
 const parts=[];for await(const part of req)parts.push(part);
 if(path==='/api/auth/me')return json({authenticated:true,username:'one'});
 if(path==='/api/user/settings')return json({});
 if(path==='/api/agent/runs/replay-first/events')return json({session_id:'other',events:firstRunEvents});
 if(path==='/api/agent/video-exports'){
   if(req.method==='POST'){
     const payload=JSON.parse(Buffer.concat(parts));
     videoRequests.push(payload);
     exportJob={id:payload.mode+'-export',status:'running',progress:25,error:''};
     res.statusCode=202;
   }
   return json(exportJob);
 }
 if(path==='/api/agent/conversation-summaries')return json(rows.map(({messages,response,...summary})=>summary));
 if(path.endsWith('/attachments'))return json({attachments:[]});
 if(/^\/api\/agent\/conversations\/[^/]+$/.test(path)&&req.method==='GET'){
   const row=rows.find(item=>item.session_id===path.split('/').at(-1));
   if(row)return json(row);
   res.statusCode=404;return json({});
 }
 if(path.endsWith('/fork')){
  const body=JSON.parse(Buffer.concat(parts));requests.push(body);
  const reply=()=>{
   if(fail){fail=false;res.statusCode=409;return json({detail:'源会话已更新，请刷新后重新创建分支'});}
   const source=rows.find(row=>row.session_id===path.split('/')[4]);
   const branch={...structuredClone(source),session_id:'branch-'+requests.length,title:'分支 '+requests.length,
    messages:source.messages.slice(0,body.message_index+(body.message_role==='assistant'?1:0))
      .map(message=>message.role==='assistant'?{...message,runId:'branch-run-'+requests.length}:message)};
   rows.push(branch);json(branch);
  };
  if(delayed){release=reply;received?.();received=null;return;}
  return reply();
 }
 if(path.endsWith('/content'))return json({content:'Steel evidence: 850 MPa.',truncated:false});
 return json({});
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL||undefined});
try{
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(origin);
 await page.getByRole('button',{name:'另一会话',exact:true}).click();
 const firstTurn=page.locator('[data-agent-task-turn="0"]');
 const more=firstTurn.getByRole('button',{name:'更多操作',exact:true});
 const replayAction=page.getByRole('menuitem',{name:'对话回放',exact:true});
 await more.waitFor();
 assert.equal(await firstTurn.locator('button').last().getAttribute('aria-label'),'更多操作');
 assert.equal(await firstTurn.getByRole('button',{name:'回放这条回复',exact:true}).count(),0);
 assert.equal(await replayAction.count(),0);
 await more.press('Enter');
 await replayAction.waitFor();
 assert.equal(await replayAction.evaluate(button=>document.activeElement===button),true);
 await page.keyboard.press('Escape');
 await replayAction.waitFor({state:'hidden'});
 assert.equal(await more.evaluate(button=>document.activeElement===button),true);
 await more.click();
 await replayAction.click();
 const replay=page.getByRole('dialog',{name:'对话回放',exact:true});
 const firstAnswer=replay.locator('[data-agent-answer]').getByText('第一轮回答',{exact:true});
 await firstAnswer.waitFor();
 assert.equal(await replay.getByText('第二轮问题',{exact:true}).count(),0);
 const speedOptions=name=>replay.getByRole('listbox',{name,exact:true});
 const assertFixedSpeeds=async (trigger,name,expected=1)=>{
   await trigger.click();
   const list=speedOptions(name);
   const parseSpeed=label=>Number(label.match(/\d+(?=×)/)?.[0]);
   assert.deepEqual((await list.getByRole('option').allTextContents()).map(parseSpeed),
     [1,2,3,5,8,10,15,20,25,30,35,40]);
   assert.equal(parseSpeed(await list.getByRole('option',{selected:true}).innerText()),expected);
   await trigger.press('Escape');
   await list.waitFor({state:'hidden'});
 };
 const previewSpeed=replay.getByRole('button',{name:'预览速度',exact:true});
 await assertFixedSpeeds(previewSpeed,'预览速度');
 const mode=replay.getByRole('button',{name:'回放模式',exact:true});
 const modes=replay.getByRole('listbox',{name:'回放模式',exact:true});
 await mode.click();
 assert.equal(await modes.getByRole('option',{selected:true}).innerText(),'正常');
 assert.deepEqual(await modes.getByRole('option').allTextContents(),['正常','演示']);
 await mode.press('Escape');
 const exportButton=replay.getByRole('button',{name:'导出视频',exact:true});
 await exportButton.click();
 await assertFixedSpeeds(replay.getByRole('button',{name:'回放速度',exact:true}),'回放速度');
 const exportOptions=replay.getByRole('group',{name:'视频导出设置',exact:true});
 await exportOptions.getByRole('button',{name:/1080p/}).click();
 await replay.getByRole('status').filter({hasText:'生成中 25%'}).waitFor();
 exportJob={...exportJob,status:'cancelled'};
 await exportButton.waitFor();

 await mode.click();
 await modes.getByRole('option',{name:'演示',exact:true}).click();
 const stage=replay.locator('.agent-demo-preview-recording');
 const draft=stage.locator('[data-demo-send="draft"]');
 await draft.waitFor();
 const bounds=await stage.boundingBox();
 assert.ok(bounds.width>0 && Math.abs(bounds.width/bounds.height-16/9)<.01,'demo preview uses the video aspect ratio');
 assert.equal(await firstAnswer.count(),0);
 await stage.locator('[data-demo-step="canvas"] [data-node-kind="member"][data-status="running"]').waitFor();
 assert.equal(await firstAnswer.count(),0);
 await firstAnswer.waitFor();
 assert.equal(videoRequests.length,1,'previewing never sends an export request');
 const seek=replay.getByRole('slider',{name:'回放进度'});
 await seek.press('Home');
 await draft.waitFor();
 await seek.press('End');
 await firstAnswer.waitFor();
 await previewSpeed.click();
 await speedOptions('预览速度').getByRole('option',{name:'40×',exact:true}).click();
 await exportButton.click();
 await assertFixedSpeeds(exportOptions.getByRole('button',{name:'画布速度',exact:true}),'画布速度',40);
 await exportOptions.getByRole('button',{name:/1080p/}).click();
 await replay.getByRole('status').filter({hasText:'生成中 25%'}).waitFor();
 assert.deepEqual(videoRequests.map(({mode,session_id,message_index,selected_run_id,scope,preset,playback,fps}) =>
   ({mode,session_id,message_index,selected_run_id,scope,preset,playback,fps})),
   [{mode:'replay',session_id:'other',message_index:1,selected_run_id:'replay-first',scope:'turn',preset:'1080p',playback:1,fps:30},
    {mode:'demo',session_id:'other',message_index:1,selected_run_id:'replay-first',scope:'turn',preset:'1080p',playback:40,fps:30}]);
 await replay.getByRole('button',{name:'关闭回放',exact:true}).click();
 exportJob={...exportJob,progress:61};
 await page.reload();
 const exportStatus=page.getByRole('complementary',{name:'视频导出',exact:true});
 await exportStatus.getByRole('status').filter({hasText:'视频生成中 61%'}).waitFor();
 exportJob={...exportJob,status:'completed',progress:100};
 const download=exportStatus.getByRole('link',{name:'下载视频',exact:true});
 await download.waitFor();
 assert.equal(await download.getAttribute('href'),'/api/agent/video-exports/demo-export/file');
 await exportStatus.getByRole('button',{name:'关闭提示',exact:true}).click();
 const canvasPage=await browser.newPage();
 try {
   await canvasPage.goto(origin+'/?canvas_run=replay-first');
   const canvas=canvasPage.getByRole('dialog',{name:'多智能体画布',exact:true});
   await canvas.getByRole('button',{name:'导出视频',exact:true}).waitFor();
   assert.equal(await canvas.getByRole('button',{name:'回放模式',exact:true}).count(),0);
 } finally { await canvasPage.close(); }
 await page.getByRole('button',{name:'源会话',exact:true}).click();
 await page.getByRole('button',{name:'从此消息创建分支',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-session]')?.dataset.session==='branch-1');
 assert.equal(await page.locator('textarea').inputValue(),'分析附件');
 assert.equal(await page.locator('.agent-user-edit-textarea').count(),0);
 assert.equal(rows[2].messages.length,0);
 assert.deepEqual(requests[0],{message_index:0,message_role:'user',message_content:'分析附件'});
 assert.equal(rows[0].messages.length,2);
 await page.getByRole('button',{name:'源会话',exact:true}).click();
 const thumbsUp=page.getByRole('button',{name:'有用',exact:true});
 const thumbsDown=page.getByRole('button',{name:'无用',exact:true});
 await thumbsUp.click();
 await page.waitForFunction(()=>document.querySelector('button[aria-label="有用"]')?.getAttribute('aria-pressed')==='true');
 await page.getByRole('button',{name:'从此回答创建分支',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-session]')?.dataset.session==='branch-2');
 await page.getByText('附件回答',{exact:true}).waitFor();
 assert.equal(await page.locator('textarea').inputValue(),'');
 assert.equal(await thumbsUp.count(),1,'fork must replace the original thumbs-up button');
 assert.equal(await thumbsDown.count(),1,'fork must replace the original thumbs-down button');
 assert.equal(await thumbsUp.getAttribute('aria-pressed'),'false','the source rating does not carry over');
 const requestInfo=page.getByRole('button',{name:'查看请求信息',exact:true});
 await requestInfo.click();
 await page.getByText('branch-run-2',{exact:true}).waitFor();
 await requestInfo.click();
 await page.getByTitle('预览附件',{exact:true}).click();
 await page.getByText('Steel evidence: 850 MPa.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'关闭预览',exact:true}).click();
 assert.deepEqual(requests[1],{message_index:1,message_role:'assistant',message_content:'附件回答'});
 await page.getByRole('button',{name:'源会话',exact:true}).click();
 await page.getByRole('button',{name:'切换运行状态',exact:true}).click();
 await page.getByRole('button',{name:'从此消息创建分支',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'请等待当前回答结束后再创建分支'}).waitFor();
 assert.equal(requests.length,2);
 await page.getByRole('button',{name:'切换运行状态',exact:true}).click();
 fail=true;await page.getByRole('button',{name:'从此回答创建分支',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'源会话已更新'}).waitFor();
 assert.equal(await page.locator('[data-session]').getAttribute('data-session'),'source');
 delayed=true;const sessionRequest=new Promise(resolve=>{received=resolve;});
 await page.getByRole('button',{name:'从此回答创建分支',exact:true}).dblclick();await sessionRequest;
 await page.waitForFunction(()=>document.querySelector('[data-session]')?.dataset.session==='source');
 await page.getByRole('button',{name:'另一会话',exact:true}).click();
 const sessionResponse=page.waitForResponse(response=>response.url().endsWith('/fork'));
 release();delayed=false;await sessionResponse;
 await page.getByRole('button',{name:'分支 4',exact:true}).waitFor();
 assert.equal(requests.length,4); // A double click starts one request.
 assert.equal(await page.locator('[data-session]').getAttribute('data-session'),'other');
 await page.getByRole('button',{name:'源会话',exact:true}).click();
 delayed=true;const accountRequest=new Promise(resolve=>{received=resolve;});
 await page.getByRole('button',{name:'从此回答创建分支',exact:true}).click();await accountRequest;
 await page.getByRole('button',{name:'切换账户',exact:true}).click();
 const accountResponse=page.waitForResponse(response=>response.url().endsWith('/fork'));
 release();await accountResponse;
 assert.equal(await page.locator('[data-session]').getAttribute('data-session'),'');
 assert.deepEqual(errors,[]);
 console.log('Conversation actions Chromium regression passed: reply replay menu and scope, user/answer branches, one feedback toolbar, attachment preview, source preservation, conflicts, running guard, duplicate click, session/account isolation.');
}finally{
 await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
