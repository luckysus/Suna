// Actual React hooks and Chromium with an isolated HTTP fixture; no business data.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { build } from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../tailwind.config.js';

const require = createRequire(import.meta.url);
const {chromium} = process.env.KNOWLEDGE_TEST_NODE_MODULES
  ? createRequire(join(process.env.KNOWLEDGE_TEST_NODE_MODULES, '_resolve.cjs'))('playwright') : require('playwright-core');
const bundle = await build({stdin: {resolveDir: process.cwd(), loader: 'tsx', contents: `
import React, {useState,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {AuthProvider,useAuth} from './src/context/AuthContext';
import {AppSettingsProvider} from './src/context/AppSettingsContext';
import {useAgentRuntime} from './src/hooks/useAgentRuntime';
import {initialAgentProgress} from './src/agent/AgentProgressBar';
import Panel from './src/components/agent/AgentChatPanel';
import AgentAnswerRenderer from './src/components/agent/AgentAnswerRenderer';
import {saveAgentConversationRemote} from './src/services/agentConversations';
const noop=()=>{};
function App(){
 const [query,setQuery]=useState(''),[session,setSession]=useState(new URLSearchParams(location.search).get('session')||'');
 const [messages,setMessages]=useState([]),[response,setResponse]=useState(null),[loading,setLoading]=useState(false),[streaming,setStreaming]=useState(false);
 const [error,setError]=useState(''),[progress,setProgress]=useState(initialAgentProgress),[menu,setMenu]=useState(false);
 const [chatMode,setChatMode]=useState('agent');
 const [editing,setEditing]=useState(null),[editText,setEditText]=useState(''),[copied,setCopied]=useState(null);
 const active=useRef(session), runtimes=useRef(new Map()), abort=useRef(null), scroll=useRef(null), end=useRef(null);
 const {authUser,markLoggedIn}=useAuth();
 useEffect(()=>{if(session)history.replaceState({},'', '?session='+encodeURIComponent(session));},[session]);
 useEffect(()=>{if(session)fetch('/api/agent/conversations').then(r=>r.json()).then(rows=>{
  const row=rows.find(r=>r.sessionId===session);if(row)setMessages(row.messages);
 });},[]);
 const runtime=useAgentRuntime({query,setQuery,agentSessionId:session,setAgentSessionId:setSession,agentMessages:messages,setAgentMessages:setMessages,
 agentResponse:response,setAgentResponse:setResponse,agentLoading:loading,setAgentLoading:setLoading,agentStreaming:streaming,setAgentStreaming:setStreaming,agentChatMode:chatMode,
 setAgentScrollToBottomKey:noop,activeSessionIdRef:active,agentSessionRuntimeRef:runtimes,setAgentError:setError,agentProgress:progress,setAgentProgress:setProgress,
 setAgentModelMenuOpen:setMenu,setCopiedAgentMessageIndex:setCopied,editingAgentMessageIndex:editing,editingAgentMessageText:editText,cancelEditAgentMessage:()=>setEditing(null),
 persistAgentConversation:(id,m,r)=>saveAgentConversationRemote({sessionId:id,title:'附件对话',updatedAt:new Date().toISOString(),messages:m,response:r}),
 removeConversationBySessionId:noop,abortControllerRef:abort,optimizerComposition:{},activeLlmConfig:{api_key_configured:true},profileInfo:null,
 currentChatProvider:'custom',currentChatBaseUrl:'https://model.test/v1',currentChatModelName:'test-model',currentChatModelProfileId:'',currentChatModelHasApiKey:true});
 const newSession=()=>{active.current='other-session';setSession('other-session');setMessages([]);setResponse(null);setError('');};
 return <><div><button onClick={newSession}>切换测试会话</button><button onClick={()=>markLoggedIn({username:authUser?.username==='one'?'two':'one'})}>切换测试账户</button></div>
 <div style={{height:'850px',display:'flex'}}><Panel messagesRef={scroll} messagesEndRef={end} isFollowingLatest onFollowLatest={noop} messages={messages}
 loading={loading} streaming={streaming} error={error} progress={progress} response={response} sessionId={session} query={query} editingMessageIndex={editing}
 chatMode={chatMode} onSelectChatMode={setChatMode}
 editingMessageText={editText} copiedMessageIndex={copied} modelMenuOpen={menu} availableChatModels={[{id:'test',name:'test-model'}]} currentChatModelName='test-model'
 currentChatModelId='test' activeModelDisplayName='test-model' webSearchEnabled={runtime.webSearchEnabled} onToggleWebSearch={runtime.toggleWebSearch}
 attachmentController={runtime.agentAttachmentController} setQuery={setQuery} setEditingMessageText={setEditText} setModelMenuOpen={setMenu} onCancelEdit={()=>setEditing(null)}
 onSubmitEditedMessage={runtime.submitEditedAgentMessage} onCopyMessage={runtime.copyAgentMessage} onBeginEditMessage={(text,index)=>{setEditing(index);setEditText(text);}}
 onForkMessage={noop} onOpenOptimizer={noop} onFeedback={noop} onConfirmAction={noop} onSubmit={runtime.handleAgentSubmit} onStop={noop} onSwitchModel={noop}
 renderAnswer={m=>m.response?.web_sources?.length?<AgentAnswerRenderer message={m}/>:<span>{m.content}</span>}/></div></>;
}
createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><App/></AppSettingsProvider></AuthProvider>);
`}, bundle: true, write: false, outfile: 'bundle.js', format: 'esm', jsx: 'automatic',
  define: {'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}'},
  plugins:[{name:'unused-preview-assets',setup(build){
    build.onResolve({filter:/\?(?:.*&)?(?:url|raw)$/},()=>({path:'asset',namespace:'fixture'}));
    build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default ""'}));
  }}]});
const css = (await postcss([tailwind({...config,content:['./src/**/*.{ts,tsx}']})]).process('@tailwind base;@tailwind components;@tailwind utilities;', {from:undefined})).css;
const uploads = [], chats = [], saves = new Map(), documents = new Map(), knownSessions = new Set(), raceLog = [];
let processReady = false, failUpload = false, delayed = null;
let conversationPutDelayMs = 0;
const server = createServer(async (req,res) => {
  const url = new URL(req.url, 'http://fixture.test'), path = url.pathname;
  const json = value => {res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
  if(path==='/bundle.js'){res.setHeader('Content-Type','text/javascript');res.end(bundle.outputFiles.find(file=>file.path.endsWith('.js')).text);return;}
  if(path==='/style.css'){res.setHeader('Content-Type','text/css');res.end(css);return;}
  if(!path.startsWith('/api/')){res.setHeader('Content-Type','text/html');res.end('<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>');return;}
  const raw=[];for await(const part of req)raw.push(part);
  if(path==='/api/auth/me')return json({authenticated:true,username:'one'});
  if(path==='/api/user/settings')return json({show_follow_up_suggestions:false});
  if(path==='/api/asr/status')return json({enabled:false});
  if(path==='/api/knowledge-bases/model-profiles')return json({models:[{id:'vision',name:'视觉测试',kind:'vision'},{id:'asr',name:'语音测试',kind:'asr'}]});
  if(path==='/api/agent/suggested-questions')return json({questions:[]});
  if(path==='/api/agent/conversations')return json([...saves.values()]);
  if(path.startsWith('/api/agent/conversations/') && req.method==='PUT'){
    const data=JSON.parse(Buffer.concat(raw).toString());raceLog.push(`put:${data.session_id}:start`);
    if(conversationPutDelayMs)await new Promise(resolve=>setTimeout(resolve,conversationPutDelayMs));
    saves.set(data.session_id,{sessionId:data.session_id,messages:data.messages,title:data.title,response:data.response});knownSessions.add(data.session_id);raceLog.push(`put:${data.session_id}:done`);return json({});
  }
  const match=path.match(/^\/api\/agent\/sessions\/([^/]+)\/attachments(?:\/([^/]+))?(?:\/(content|file|retry))?$/);
  if(match){
    const session=decodeURIComponent(match[1]),id=match[2],operation=match[3];
    if(req.method==='POST' && !id){
      if(failUpload){failUpload=false;res.statusCode=503;return json({detail:'临时上传故障'});}
      knownSessions.add(session);
      const value={id:`file-${uploads.length+1}`,session_id:session,file_name:url.searchParams.get('filename'),mime_type:'text/markdown',file_size:Buffer.concat(raw).length,
        status:'processing',error_message:'',token_count:20,chunk_count:1,expires_at:new Date(Date.now()+86400000).toISOString()};
      uploads.push({value,options:JSON.parse(url.searchParams.get('options'))});documents.set(value.id,value);
      if(value.file_name==='slow.md'){delayed=()=>{res.statusCode=202;json(value);};return;}
      res.statusCode=202;return json(value);
    }
    if(req.method==='GET' && !id){
      raceLog.push(`attachments:${session}:get`);
      if(!knownSessions.has(session)){res.statusCode=404;return json({detail:'会话不存在或不可访问'});}
      return json({attachments:[...documents.values()].filter(v=>v.session_id===session).map(v=>({...v,status:processReady&&v.status==='processing'?'ready':v.status}))});
    }
    if(operation==='content')return json({content:'Steel evidence: 850 MPa.',truncated:false});
    if(operation==='file'){res.setHeader('Content-Type','text/plain');res.end('Steel evidence: 850 MPa.');return;}
    if(operation==='retry'){documents.get(id).status='processing';return json(documents.get(id));}
    if(req.method==='DELETE'){documents.delete(id);res.statusCode=202;return json({accepted:true});}
  }
  if(path==='/api/agent/stream'){
    const data=JSON.parse(Buffer.concat(raw).toString());chats.push(data);
    const webSources=data.chat_mode==='quick'&&data.context?.web_search?[{
      index:1,title:'公开网页资料',author:'测试作者',url:'https://example.test/source?utm_source=fixture',
    }]:[];
    const answer=webSources.length?'公开网页结果[1]。':'附件分析完成。';
    res.setHeader('Content-Type','text/event-stream');res.end('data: '+JSON.stringify({type:'final',response:{run_id:'run-'+chats.length,session_id:data.session_id,answer,
      evidence:[],web_sources:webSources,tool_calls:[],recommendations:[],follow_up_questions:[],pending_confirmations:[],workflow:null,status:'completed'}})+'\n\n');return;
  }
  return json({});
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,
  channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL || (process.env.KNOWLEDGE_TEST_NODE_MODULES ? undefined : 'chrome')});
try{
  if(!process.argv.includes('--send-only')){
  const page=await browser.newPage({viewport:{width:1280,height:1000}}), errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.goto(origin);await page.getByRole('button',{name:'添加附件',exact:true}).waitFor();
  const input=page.locator('input[type=file]');
  await input.setInputFiles({name:'steel.md',mimeType:'text/markdown',buffer:Buffer.from('# Steel\n\n850 MPa.')});
  await page.getByLabel('本轮附件').locator('svg.animate-spin').waitFor();
  const textarea=page.locator('textarea').first();await textarea.fill('屈服强度是多少？');await textarea.press('Enter');
  assert.equal(chats.length,0);assert.equal(await textarea.inputValue(),'屈服强度是多少？');
  processReady=true;
  await page.getByTitle('预览附件',{exact:true}).click();
  await page.getByText('Steel evidence: 850 MPa.',{exact:true}).waitFor();await page.keyboard.press('Escape');
  await page.locator('.agent-attachment-preview').waitFor({state:'hidden'});
  await textarea.press('Enter');await page.getByText('附件分析完成。',{exact:true}).waitFor();
  assert.deepEqual(chats[0].attachments,[{id:'file-1'}]);assert.equal(chats[0].message,'屈服强度是多少？');
  assert(!JSON.stringify(chats[0]).includes('base64'));await page.getByRole('button',{name:'移除 steel.md',exact:true}).waitFor({state:'hidden'});
  const session=chats[0].session_id;
  await page.waitForFunction(()=>document.querySelector('[data-agent-user-turn]'));
  await page.reload();await page.getByText('屈服强度是多少？',{exact:true}).waitFor();
  assert.equal(saves.get(session).messages[0].context.files[0].id,'file-1');
  await page.getByTitle('预览附件',{exact:true}).click();await page.getByText('Steel evidence: 850 MPa.',{exact:true}).waitFor();
  await page.keyboard.press('Escape');await page.locator('.agent-attachment-preview').waitFor({state:'hidden'});
  await page.locator('[data-agent-user-turn] button').filter({has:page.locator('svg.lucide-pencil')}).click();
  await page.locator('textarea').first().fill('重新分析附件');await page.locator('.agent-user-edit-submit').click();
  await page.waitForFunction(()=>document.querySelector('[data-agent-user-turn]')?.textContent.includes('重新分析附件'));
  assert.deepEqual(chats.at(-1).attachments,[{id:'file-1'}]);
  failUpload=true;await input.setInputFiles({name:'retry.md',mimeType:'text/markdown',buffer:Buffer.from('retry')});
  await page.getByText('临时上传故障',{exact:true}).waitFor();await page.getByRole('button',{name:'重试 retry.md',exact:true}).click();
  await page.locator('button[title="预览附件"]:enabled').waitFor();
  await page.getByRole('button',{name:'移除 retry.md',exact:true}).click();await page.getByText('retry.md',{exact:true}).waitFor({state:'hidden'});
  await input.setInputFiles({name:'slow.md',mimeType:'text/markdown',buffer:Buffer.from('slow')});
  await page.getByText('slow.md',{exact:true}).waitFor();await page.getByRole('button',{name:'切换测试会话',exact:true}).click();
  delayed?.();await page.getByText('slow.md',{exact:true}).waitFor({state:'hidden'});
  await page.getByRole('button',{name:'切换测试账户',exact:true}).click();
  assert.equal(await page.getByText('slow.md',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('Agent attachments Chromium regression passed: upload/status/send guard/preview/ID request/history/edit/retry/remove/session and account scope.');
  }
  for(const method of ['click','enter']){
    const fresh=await browser.newPage();
    try{
      await fresh.goto(origin);
      const composer=fresh.locator('textarea').first(),send=fresh.getByRole('button',{name:'发送',exact:true});
      await composer.waitFor();assert.equal(await send.isEnabled(),false,'An empty new chat cannot send');
      const message=`纯文字新会话验收（${method}）\n请计算材料指标。`;
      await composer.fill(message);
      assert.equal(await send.isEnabled(),true,'Text-only sending must not require an existing session');
      const before=chats.length;
      if(method==='click')await send.click();else await composer.press('Enter');
      await fresh.getByText('附件分析完成。',{exact:true}).waitFor();
      assert.equal(chats.length,before+1);assert.equal(chats.at(-1).message,message);
      assert.deepEqual(chats.at(-1).attachments??[],[]);
    }finally{await fresh.close();}
  }
  const raced=await browser.newPage();
  try{
    conversationPutDelayMs=300;raceLog.length=0;
    await raced.goto(origin);
    const composer=raced.locator('textarea').first(),send=raced.getByRole('button',{name:'发送',exact:true});
    await composer.fill('新会话保存竞态验收');await send.click();
    await raced.getByText('附件分析完成。',{exact:true}).waitFor();
    const session=chats.at(-1).session_id;
    await raced.waitForTimeout(500);
    assert.equal(await raced.getByText('会话不存在或不可访问',{exact:true}).count(),0);
    assert(raceLog.indexOf(`put:${session}:done`)>=0,'The conversation PUT must complete');
    assert(raceLog.indexOf(`attachments:${session}:get`)>raceLog.indexOf(`put:${session}:done`),
      'Attachment polling must wait until the new conversation row is committed');
  }finally{conversationPutDelayMs=0;await raced.close();}
  const guarded=await browser.newPage();
  try{
    processReady=false;await guarded.goto(origin);
    await guarded.locator('input[type=file]').setInputFiles({name:'pending.md',mimeType:'text/markdown',buffer:Buffer.from('pending')});
    await guarded.getByLabel('本轮附件').locator('svg.animate-spin').waitFor();
    const composer=guarded.locator('textarea').first(),send=guarded.getByRole('button',{name:'发送',exact:true});
    await composer.fill('移除未就绪附件后发送纯文字');
    assert.equal(await send.isEnabled(),false,'Unready attachments must still block sending');
    const before=chats.length;await composer.press('Enter');assert.equal(chats.length,before);
    await guarded.getByRole('button',{name:'移除 pending.md',exact:true}).click();
    await guarded.getByText('pending.md',{exact:true}).waitFor({state:'hidden'});
    assert.equal(await send.isEnabled(),true,'Removing the last draft must restore text-only sending');
    await send.click();await guarded.getByText('附件分析完成。',{exact:true}).waitFor();
    assert.equal(chats.length,before+1);assert.deepEqual(chats.at(-1).attachments??[],[]);
  }finally{await guarded.close();}
  const searchChat=await browser.newPage();
  try{
    await searchChat.goto(origin);
    const mode=searchChat.getByRole('button',{name:'问答模式'});
    const search=searchChat.getByRole('button',{name:'智能搜索'});
    const composer=searchChat.locator('textarea').first();
    for(const [label,chatMode,enabled] of [
      ['快速问答','quick',true], ['快速问答','quick',false], ['智能推理','agent',true],
    ]){
      await mode.click();
      await searchChat.getByRole('option',{name:label,exact:true}).click();
      await search.click();
      assert.equal(await search.getAttribute('aria-pressed'),String(enabled));
      await composer.fill(label+'联网验收');
      const posted=searchChat.waitForRequest(req=>req.url().endsWith('/api/agent/stream')&&req.method()==='POST');
      await composer.press('Enter');
      const payload=(await posted).postDataJSON();
      assert.equal(payload.chat_mode,chatMode);
      assert.equal(payload.context.web_search,enabled);
      if(chatMode==='quick'&&enabled){
        await searchChat.getByRole('button',{name:'已搜索 1 个网页'}).click();
        const citation=searchChat.getByRole('link',{name:/公开网页资料.*测试作者/});
        assert.equal(await citation.getAttribute('href'),'https://example.test/source?utm_source=fixture');
      }
    }
  }finally{await searchChat.close();}
  console.log('Composer sending Chromium regression passed: new text-only chat by button and Enter, first-save attachment race, unready attachment guard, and sending after removing the last draft.');
  console.log('Both chat modes submit the shared web search toggle in Chromium.');
}finally{
  await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
