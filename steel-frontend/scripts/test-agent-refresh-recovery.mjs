// Full reloads run the actual App entry, including its shell and global state, with isolated API fixtures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require=createRequire(import.meta.url);
const {chromium}=process.env.COMPOSER_TEST_NODE_MODULES
  ? createRequire(join(process.env.COMPOSER_TEST_NODE_MODULES,'_resolve.cjs'))('playwright') : require('playwright');
const bundle=await build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
 import React from 'react';
 import {createRoot} from 'react-dom/client';
 import App from './src/App';
 createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
`},bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.css':'empty'},
  define:{'process.env.NODE_ENV':'"development"','import.meta.env':'{}'},plugins:[{name:'fixture-only-viewers',setup(builder){
    builder.onResolve({filter:/^\.\/agentTurnNavigator$/},()=>({path:resolve('src/components/agent/agentTurnNavigator.ts')}));
    builder.onResolve({filter:/RawDocumentViewer$/},()=>({path:'viewer',namespace:'fixture'}));
    builder.onResolve({filter:/elk-worker.min.js\?url$/},()=>({path:'elk',namespace:'worker-asset'}));
    builder.onLoad({filter:/.*/,namespace:'worker-asset'},()=>({contents:'export default "/elk-worker.js";',loader:'js'}));
    builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ()=>null;',loader:'js'}));
  }}]});
const css=(await postcss([tailwind(config)]).process(fs.readFileSync('src/index.css','utf8'),{from:undefined})).css;
const server=createServer((req,res)=>{
  if(req.url==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles[0].text);}
  else if(req.url==='/elk-worker.js'){res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(require.resolve('elkjs/lib/elk-worker.min.js')));}
  else if(req.url==='/style.css'){res.setHeader('Content-Type','text/css');res.end(css);}
  else res.end('<!doctype html><link rel="stylesheet" href="/style.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex;flex-direction:column}</style><div id="root"></div><script type="module" src="/bundle.js"></script>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
try{
  browser=await chromium.launch({headless:true,channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL||undefined});
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const errors=[],requests=[],diagnostics=[];
  page.on('pageerror',error=>errors.push(error.message));
  let finished=false,slowAuth=false,holdSnapshots=false,releaseSnapshots,releaseHistory;
  let attachmentGate=null, detailGate=null, prefetchGate=null, activeUser='tester';
  let warmRows=[];
  let queuedTurns=[],queuedConversation=null;
  const queuedResponses=new Map();
  let requestInfoGate=null,failRequestInfo=false;
  const historyGate=new Promise(resolve=>{releaseHistory=resolve;});
  const snapshotGate=new Promise(resolve=>{releaseSnapshots=resolve;});
  const startedAt=Date.now()-30000;
  const event=(seq,phase,extra={})=>({event_id:'event-'+seq,run_id:'original-run',seq,
    timestamp:new Date(startedAt+seq*1000).toISOString(),actor_type:'supervisor',actor_id:'supervisor',actor_name:'主管',phase,status:'running',title:phase,...extra});
  const events=[event(1,'reasoning',{detail:'正在核对采购方案',turn_id:'turn-1'}),
    event(2,'dag_planned',{graph_id:'graph',payload_summary:{task_protocol:1}}),
    event(3,'task_planned',{task_id:'worker',graph_id:'graph',payload_summary:{task_protocol:1,parent_task_id:'original-run:supervisor',task:'计算成本',display_name:'成本核算员'}}),
    event(4,'task_started',{task_id:'worker',graph_id:'graph'})];
  const continuedEvent=event(5,'assistant_message',{detail:'恢复后的后续进度',status:'completed'});
  const finalEvent=event(6,'run_completed',{status:'completed'});
  const final={run_id:'original-run',session_id:'session',status:'completed',execution_status:'completed',chat_mode:'agent',
    answer:'采购成本960元，预算余量40元。',follow_up_questions:[],agentEvents:[...events,finalEvent],
    workflow:{nodes:[],events:[],started_at:new Date(startedAt).toISOString(),ended_at:finalEvent.timestamp}};
  const draft={id:'draft-file',session_id:'session',file_name:'恢复的待发附件.md',mime_type:'text/markdown',
    file_size:120,status:'ready',token_count:5,chunk_count:1,error_message:'',expires_at:new Date(Date.now()+60000).toISOString()};
  const savedConversation=()=>queuedConversation??{session_id:'session',title:'刷新恢复测试',updated_at:new Date().toISOString(),
    response:finished?{...final,agentEvents:[]}:null,messages:[{role:'user',content:'请派出成本核算员'},
      {role:'assistant',content:finished?final.answer:'',runId:'original-run',executionStatus:finished?'completed':'running',
        runStartedAt:startedAt,agentEvents:finished?[...events,continuedEvent,finalEvent]:events}]};
  await page.route('**/api/**',async route=>{
    const request=route.request(),url=new URL(request.url());
    requests.push({path:url.pathname,method:request.method(),query:url.search,at:Date.now()});
    let payload={};
    if(url.pathname==='/api/agent/sessions/session/queue')return route.fulfill({json:queuedTurns});
    if(url.pathname==='/api/agent/conversations/session'){
      if(detailGate&&url.searchParams.get('include_events')==='true')await detailGate;
      return route.fulfill({json:savedConversation()}).catch(()=>{});
    }
    const warm=warmRows.find(item=>url.pathname==='/api/agent/conversations/'+item.session_id);
    if(warm){
      if(warm.session_id==='warm-2'&&prefetchGate)await prefetchGate;
      return route.fulfill({json:warm}).catch(()=>{});
    }
    const queuedRun=queuedResponses.get(url.pathname.split('/').at(-1));
    if(queuedRun){
      if(queuedRun.run_id==='queued-run-0'&&requestInfoGate){
        const gate=requestInfoGate;requestInfoGate=null;
        await gate;
        return route.fulfill({json:queuedRun}).catch(()=>{});
      }
      if(failRequestInfo){failRequestInfo=false;return route.fulfill({status:503,json:{detail:'temporarily unavailable'}});}
      return route.fulfill({json:queuedRun});
    }
    if(url.pathname==='/api/auth/me'){
      if(slowAuth)await new Promise(resolve=>setTimeout(resolve,11000));
      payload={authenticated:Boolean(activeUser),username:activeUser};
    }else if(url.pathname==='/api/agent/conversation-summaries'&&request.method()==='GET'){
      await historyGate;
      payload=activeUser==='tester'?[savedConversation(),...warmRows].map(({messages,response,...summary})=>summary):[];
    }else if(url.pathname==='/api/agent/runs/original-run/events'){
      const visible=finished?[...events,continuedEvent,finalEvent]:holdSnapshots?[...events,continuedEvent]:events;
      const cursor=Number(url.searchParams.get('after_seq')||0),remaining=visible.filter(e=>e.seq>cursor);
      const batch=cursor===0?remaining.slice(0,2):remaining;
      payload={events:batch,next_after_seq:batch.at(-1)?.seq||cursor,
        has_more:remaining.length>batch.length,...(holdSnapshots?{}:{execution:{is_active:!finished}})};
    }else if(url.pathname==='/api/agent/runs/original-run'){
      if(holdSnapshots)await snapshotGate;
      payload=finished?final:{run_id:'original-run',status:'running',execution:{is_active:true,response_ready:false}};
    }else if(url.pathname==='/api/agent/members')payload={members:[]};
    else if(url.pathname.endsWith('/client-diagnostics')){diagnostics.push(request.postDataJSON());payload={recorded:true};}
    else if(url.pathname==='/api/agent/sessions/session/attachments'){
      if(attachmentGate)await attachmentGate;
      payload={attachments:holdSnapshots?[draft]:[]};
    }else if(url.pathname.endsWith('/attachments'))payload={attachments:[]};
    else if(url.pathname.includes('suggested-question'))payload={questions:[]};
    else if(url.pathname==='/api/agent/stream'||url.pathname==='/api/agent/chat')throw new Error('refresh must never start another run');
    try{await route.fulfill({status:200,headers:{'X-Request-ID':'fixture-request'},contentType:'application/json',body:JSON.stringify(payload)});}catch(error){if(!slowAuth)throw error;}
  });
  const origin='http://127.0.0.1:'+server.address().port;
  await page.goto(origin);
  await page.getByText('正在加载聊天记录…',{exact:true}).waitFor();
  assert.equal(await page.getByText('正在恢复会话…',{exact:true}).count(),0,'new chat is independent of history loading');
  releaseHistory();
  await page.getByRole('button',{name:'刷新恢复测试',exact:true}).click();
  await page.getByText('多智能体',{exact:true}).waitFor();
  holdSnapshots=true;
  let releaseDetail,releaseAttachments;
  detailGate=new Promise(resolve=>{releaseDetail=resolve;});
  attachmentGate=new Promise(resolve=>{releaseAttachments=resolve;});
  const reloadRequestStart=requests.length;
  const detailStarted=page.waitForRequest(request=>request.url().includes('/conversations/session?include_events=true'));
  const attachmentsStarted=page.waitForRequest(request=>request.url().endsWith('/sessions/session/attachments'));
  await page.reload();
  await Promise.all([detailStarted,attachmentsStarted]);
  await page.getByRole('button',{name:'刷新恢复测试',exact:true}).waitFor();
  await page.getByText('正在恢复会话…',{exact:true}).waitFor();
  assert.equal(await page.getByText('请派出成本核算员',{exact:true}).count(),0);
  const detailReceived=page.waitForResponse(response=>response.url().includes('/conversations/session?include_events=true'));
  releaseDetail();
  await detailReceived;
  detailGate=null;
  await page.getByText('正在恢复会话…',{exact:true}).waitFor();
  assert.equal(await page.getByText('多智能体',{exact:true}).count(),0,'partial history must wait for attachments');
  releaseAttachments();
  attachmentGate=null;
  await page.getByText('多智能体',{exact:true}).waitFor();
  await page.getByLabel('本轮附件').getByText(draft.file_name,{exact:true}).waitFor();
  assert.equal(await page.getByText('正在核对采购方案',{exact:true}).count(),1);
  assert.equal(await page.getByText('多智能体',{exact:true}).count(),1);
  assert.equal(await page.getByRole('button',{name:'停止整轮运行',exact:true}).count(),1);
  const pages=requests.slice(reloadRequestStart).filter(item=>item.path==='/api/agent/runs/original-run/events');
  assert(pages.some(item=>new URLSearchParams(item.query).get('after_seq')==='4'),'live recovery must continue after the bundled events');
  // The legacy snapshot response is still blocked; replayed text and canvas must already be visible.
  await page.waitForTimeout(1200);
  assert.equal(await page.getByText('多智能体',{exact:true}).count(),1);
  const replayStart=diagnostics.filter(item=>item.stage==='replay_started').at(-1);
  const replayRead=diagnostics.find(item=>item.stage==='replay_events_received'&&item.page_id===replayStart.page_id);
  const replayPaint=diagnostics.find(item=>item.stage==='timeline_render'&&item.page_id===replayStart.page_id);
  assert(replayRead&&replayPaint,'restore must report the first event response and rendered timeline before a final snapshot');
  assert.equal(replayRead.request_id,'fixture-request');
  assert.equal(replayRead.event_count,1);
  assert(replayPaint.dom_chars>0);
  assert.equal(diagnostics.filter(item=>item.stage==='replay_events_received'&&item.page_id===replayStart.page_id).length,1);
  assert(!diagnostics.some(item=>JSON.stringify(item).includes('正在核对采购方案')),'diagnostics must not upload answer text');
  holdSnapshots=false;
  releaseSnapshots();
  await page.context().setOffline(true);
  await page.waitForTimeout(2200);
  await page.context().setOffline(false);
  finished=true;
  await page.getByText(final.answer,{exact:true}).waitFor();
  await page.locator('[data-agent-turn-timing] [aria-label^="用时 "]').waitFor();
  const ended=await page.locator('[data-agent-turn-timing]').last().innerText();
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('[data-agent-turn-timing]').last().innerText(),ended);
  await page.reload();
  await page.getByText(final.answer,{exact:true}).waitFor();
  slowAuth=true;
  await page.reload();
  await page.getByText('暂时无法验证登录状态，请检查连接后重试。',{exact:true}).waitFor({timeout:15000});
  assert.equal(await page.getByText(final.answer,{exact:true}).count(),0,'private content requires successful auth');
  slowAuth=false;
  await page.getByRole('button',{name:'重新连接',exact:true}).click();
  await page.getByText(final.answer,{exact:true}).waitFor();
  const questions=['UI8-Q1 计算123+456','UI8-Q2 计算77×13','UI8-Q3 计算99+1'];
  const answers=['UI8-Q1 = 579','UI8-Q2 = 1001','UI8-Q3 = 100'];
  queuedTurns=questions.map((message,index)=>({queue_id:'queue-'+index,run_id:'queued-run-'+index,
    request_id:'queued-request-'+index,session_id:'session',message,status:'queued',position:index+1,error:''}));
  const syncQueue=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await syncQueue();
  const queue=page.getByLabel('待发送的问题',{exact:true});
  await queue.getByText(questions[0],{exact:true}).waitFor();
  const queueBox=await queue.boundingBox(),composerBox=await page.locator('.agent-composer').boundingBox();
  assert(queueBox&&composerBox&&queueBox.y+queueBox.height<=composerBox.y,'pending questions belong above the composer');
  const previousMessages=[{role:'user',content:'请派出成本核算员'},
    {role:'assistant',content:final.answer,runId:final.run_id,response:final,executionStatus:'completed'}];
  for(let index=0;index<questions.length;index++){
    const item=queuedTurns[index];
    // The chat can reach the browser before the queue completion receipt.
    queuedTurns=queuedTurns.map((row,i)=>({...row,status:i<index?'completed':i===index?'running':'queued'}));
    const answer={...final,run_id:item.run_id,trace_id:'trace-'+index,environment:'local',
      client_request_id:item.request_id,answer:answers[index],agentEvents:[]};
    queuedResponses.set(item.run_id,answer);
    previousMessages.push({role:'user',content:questions[index]},
      {role:'assistant',content:answer.answer,runId:answer.run_id,response:answer,executionStatus:'completed'});
    queuedConversation={session_id:'session',title:'请派出成本核算员',updated_at:new Date().toISOString(),
      messages:previousMessages.map(({response,...message})=>message),response:answer};
    await syncQueue();
    await page.getByText(answer.answer,{exact:true}).waitFor();
    assert.equal(await page.getByText(questions[index],{exact:true}).count(),1,'a sent question appears only in the conversation');
    if(index<questions.length-1){
      assert.equal(await queue.getByText(questions[index],{exact:true}).count(),0,'a sent question must leave the pending queue');
      assert.equal(await queue.getByText(questions[index+1],{exact:true}).count(),1,'the next question stays pending until it is dispatched');
    }else{
      assert.equal(await queue.count(),0,'all sent questions must leave the pending queue');
    }
  }
  queuedTurns=queuedTurns.map(row=>({...row,status:'completed'}));
  await syncQueue();
  await page.reload();
  await page.getByText(answers[2],{exact:true}).waitFor();
  assert.equal(await queue.count(),0,'completed queue entries stay hidden after refresh');
  assert.equal(await page.getByText('UI8-Q1 = 579',{exact:true}).count(),1);
  const infoButton=index=>page.locator('[data-agent-task-turn]').filter({has:page.getByText(answers[index],{exact:true})})
    .getByRole('button',{name:'查看请求信息',exact:true});
  const requestInfo=page.locator('.agent-request-popover');
  const requestCount=index=>requests.filter(request=>request.path==='/api/agent/runs/queued-run-'+index).length;
  assert.equal(requestCount(0),0,'refresh must not eagerly load complete snapshots for historical turns');
  await infoButton(2).click();
  await requestInfo.getByText('trace-2',{exact:true}).waitFor();
  assert.equal(requestCount(2),0,'current response metadata is already available');
  await infoButton(2).click();
  let releaseRequestInfo;
  requestInfoGate=new Promise(resolve=>{releaseRequestInfo=resolve;});
  await infoButton(0).click();
  await requestInfo.getByText('读取中…',{exact:true}).first().waitFor();
  failRequestInfo=true;
  await infoButton(1).click();
  await requestInfo.getByRole('button',{name:'重新读取请求信息',exact:true}).waitFor();
  releaseRequestInfo();
  await requestInfo.getByRole('button',{name:'重新读取请求信息',exact:true}).click();
  await requestInfo.getByText('trace-1',{exact:true}).waitFor();
  await requestInfo.getByText('queued-request-1',{exact:true}).waitFor();
  assert.equal(await requestInfo.getByText('trace-0',{exact:true}).count(),0,'late Q1 metadata must not enter Q2');
  await infoButton(1).click();
  await infoButton(0).click();
  await requestInfo.getByText('trace-0',{exact:true}).waitFor();
  await requestInfo.getByText('queued-request-0',{exact:true}).waitFor();
  await requestInfo.getByText('queued-run-0',{exact:true}).waitFor();
  const loadedCount=requestCount(0);
  await infoButton(0).click();
  await infoButton(0).click();
  await requestInfo.getByText('trace-0',{exact:true}).waitFor();
  assert.equal(requestCount(0),loadedCount,'reopening a loaded popover reuses its metadata');
  await page.getByRole('button',{name:'新聊天',exact:true}).click();
  await page.getByRole('button',{name:'请派出成本核算员',exact:true}).click();
  await page.getByText(answers[2],{exact:true}).waitFor();
  await infoButton(0).click();
  await requestInfo.getByText('trace-0',{exact:true}).waitFor();
  await requestInfo.getByText('queued-request-0',{exact:true}).waitFor();
  await infoButton(0).click();
  const turnNavigator=page.getByRole('navigation',{name:'本次对话问题导航',exact:true});
  const channels=color=>color.startsWith('#')
    ? color.slice(1).match(/../g).map(value=>parseInt(value,16))
    : color.match(/[\d.]+/g).map(Number);
  const luminance=color=>channels(color).slice(0,3).map(value=>{
    const channel=value/255;
    return channel<=0.04045?channel/12.92:((channel+0.055)/1.055)**2.4;
  }).reduce((sum,value,index)=>sum+value*[0.2126,0.7152,0.0722][index],0);
  const contrast=(foreground,background)=>{
    const light=luminance(foreground),dark=luminance(background);
    return (Math.max(light,dark)+0.05)/(Math.min(light,dark)+0.05);
  };
  for(const [theme,scheme] of [['warm-white','light'],['warm-orange','light'],['charcoal','dark'],['ink-blue','dark']]){
    await page.mouse.move(1100,70);
    await page.evaluate(({theme,scheme})=>{
      document.documentElement.dataset.theme=theme;
      document.documentElement.dataset.scheme=scheme;
    },{theme,scheme});
    await page.waitForTimeout(200);
    const background=await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--app-bg').trim());
    const colors=await turnNavigator.locator('button > span').evaluateAll(markers=>markers.map(marker=>getComputedStyle(marker).backgroundColor));
    assert(colors.length>=3);
    for(const color of colors)assert(contrast(color,background)>=3,`${theme}: every turn marker must remain visible (${color} on ${background})`);
    await turnNavigator.getByRole('button').nth(1).hover();
    const tooltip=page.getByRole('tooltip');
    await tooltip.getByText(questions[0],{exact:true}).waitFor();
    const tooltipColors=await tooltip.evaluate(element=>{
      const styles=getComputedStyle(element);
      return {background:styles.backgroundColor,text:styles.color};
    });
    assert((channels(tooltipColors.background)[3]??1)===1,`${theme}: the question tooltip must have an opaque background`);
    assert(contrast(tooltipColors.text,tooltipColors.background)>=4.5,`${theme}: tooltip text must remain readable`);
    const hovered=await turnNavigator.getByRole('button').nth(1).boundingBox();
    const rail=await turnNavigator.boundingBox();
    await page.screenshot({path:join(tmpdir(),'steel-agent-turn-nav-'+theme+'.png'),animations:'disabled',
      clip:{x:rail.x,y:Math.max(0,hovered.y-42),width:470,height:136}});
    await infoButton(0).click();
    await requestInfo.getByText('trace-0',{exact:true}).waitFor();
    const infoColors=await requestInfo.evaluate(element=>({
      background:getComputedStyle(element).backgroundColor,
      text:[...element.querySelectorAll('span,code')].map(child=>getComputedStyle(child).color),
      buttons:[...element.querySelectorAll('button:not(:disabled)')].map(child=>getComputedStyle(child).color),
    }));
    assert((channels(infoColors.background)[3]??1)===1,`${theme}: request information needs an opaque background`);
    for(const color of infoColors.text)assert(contrast(color,infoColors.background)>=4.5,`${theme}: all request identifiers and labels must remain readable`);
    for(const color of infoColors.buttons)assert(contrast(color,infoColors.background)>=3,`${theme}: copy controls must remain visible`);
    await infoButton(0).click();
  }
  warmRows=[1,2,3].map(number=>({session_id:'warm-'+number,title:'预取会话 '+number,
    updated_at:new Date(startedAt-number*1000).toISOString(),response:null,
    messages:[{role:'user',content:'后台准备内容 '+number}]}));
  let releasePrefetch;
  prefetchGate=new Promise(resolve=>{releasePrefetch=resolve;});
  const warmDetailPath=number=>'/api/agent/conversations/warm-'+number;
  const warmDetails=number=>requests.filter(request=>request.path===warmDetailPath(number));
  const warmStarted=page.waitForRequest(request=>new URL(request.url()).pathname===warmDetailPath(2));
  await page.reload();
  await page.getByText(answers[2],{exact:true}).waitFor();
  await warmStarted;
  assert.equal(warmDetails(1).length,1,'the first history was loaded silently');
  assert.equal(warmDetails(3).length,0,'background history requests run one at a time');
  await page.getByRole('button',{name:'预取会话 3',exact:true}).click();
  await page.getByText('后台准备内容 3',{exact:true}).waitFor();
  assert.equal(warmDetails(3).length,1,'user selection must overtake the background request');
  await page.getByRole('button',{name:'预取会话 1',exact:true}).click();
  await page.getByText('后台准备内容 1',{exact:true}).waitFor();
  assert.equal(warmDetails(1).length,1,'opening a prefetched chat reuses the complete data');
  releasePrefetch();
  prefetchGate=null;

  const broadcastAuth=message=>page.evaluate(message=>{
    const channel=new BroadcastChannel('steel-agent-auth');
    channel.postMessage(message);
    channel.close();
  },message);
  activeUser='';
  await broadcastAuth('logout');
  await page.getByText('欢迎回来',{exact:true}).waitFor();
  assert.equal(await page.getByText('后台准备内容 1',{exact:true}).count(),0);
  activeUser='tester';
  await broadcastAuth('login');
  await page.getByText('后台准备内容 1',{exact:true}).waitFor();
  assert.equal(warmDetails(1).length,2,'same-account login restores the previous conversation');
  activeUser='';
  await broadcastAuth('logout');
  await page.getByText('欢迎回来',{exact:true}).waitFor();
  activeUser='another-user';
  await broadcastAuth('login');
  await page.getByText('Hi，我是钢铁智能体',{exact:true}).waitFor();
  assert.equal(await page.getByText('后台准备内容 1',{exact:true}).count(),0);
  assert.equal(warmDetails(1).length,2,'another account must not fetch the previous account’s history');
  await broadcastAuth('logout');
  await page.getByText('欢迎回来',{exact:true}).waitFor();
  activeUser='tester';
  await broadcastAuth('login');
  await page.getByText('后台准备内容 1',{exact:true}).waitFor();
  await page.getByRole('button',{name:'新聊天',exact:true}).click();
  const backgroundFromNew=page.waitForRequest(request=>request.url().includes('/conversations/session?include_events=true'));
  await page.reload();
  await page.getByText('Hi，我是钢铁智能体',{exact:true}).waitFor();
  await backgroundFromNew;
  assert.equal(await page.getByText('正在恢复会话…',{exact:true}).count(),0);
  assert.equal(await page.getByText(answers[2],{exact:true}).count(),0,'prefetch never changes the current chat');

  assert(!requests.some(r=>['/api/agent/stream','/api/agent/chat','/api/agent/conversations'].includes(r.path)));
  assert.deepEqual(errors,[]);
  console.log('Full App: history summaries, atomic restoration, prefetch priority, same-account login, recovery and queued turns passed');
}finally{
  if(browser)await browser.close();
  await new Promise(resolve=>server.close(resolve));
}
