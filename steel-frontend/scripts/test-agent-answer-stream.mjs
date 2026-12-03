import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const answer = ('晶粒度结果已经过本轮交付校验。' + '等效晶粒度为G10.5，晶界图和逐粒数据可下载。'.repeat(45)).slice(0, 869);
const response = {run_id:'run',session_id:'session',status:'completed',answer,follow_up_questions:[]};
const approvalAnswer = ('审批已完成。' + '正式报告已更新，请核对当前版本。'.repeat(60)).slice(0, 869);
const frame = payload => `data: ${JSON.stringify(payload)}\n\n`;
const contents = `
import React, {useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {initialAgentProgress} from './src/agent/AgentProgressBar';
import {useAgentRuntime} from './src/hooks/useAgentRuntime';
import {useAgentConversations} from './src/hooks/useAgentConversations';
import AgentAnswerRenderer from './src/components/agent/AgentAnswerRenderer';
const noop = () => {};
function Fixture() {
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [progress, setProgress] = useState(initialAgentProgress);
  const [error, setError] = useState('');
  const [mount, setMount] = useState(0);
  const activeSessionIdRef = useRef('');
  const agentSessionRuntimeRef = useRef(new Map());
  const abortControllerRef = useRef(null);
  const conversations = useAgentConversations({authChecked:true,isAuthenticated:true,authUserKey:'fixture',
    agentLoading:loading,setAgentLoading:setLoading,setAgentStreaming:setStreaming,setAgentProgress:setProgress,
    setAgentError:setError,setQuery:noop,setAgentScrollToBottomKey:noop,
    activeSessionIdRef,agentSessionRuntimeRef,abortControllerRef});
  const {agentMessages:messages,agentResponse:response,agentSessionId} = conversations;
  const runtime = useAgentRuntime(new Proxy({
    ...conversations,agentLoading:loading,setAgentLoading:setLoading,
    agentStreaming:streaming,setAgentStreaming:setStreaming,agentProgress:progress,setAgentProgress:setProgress,
    activeSessionIdRef,agentSessionRuntimeRef,abortControllerRef,
    setAgentError:setError,persistAgentConversation(){},optimizerComposition:{},
  },{get:(props,key)=>key in props?props[key]:String(key).startsWith('set')?()=>{}:undefined}));
  window.backgroundReplyReady = () => Boolean(agentSessionRuntimeRef.current.get('session')?.response);
  const last = messages.at(-1);
  return <div data-session={agentSessionId}>
    <button onClick={() => runtime.runAgent('金相测试')}>开始</button>
    <button onClick={() => setMount(value => value + 1)}>切换回来</button>
    <button onClick={() => conversations.selectAgentConversation({sessionId:'session'})}>主会话</button>
    <button onClick={() => conversations.selectAgentConversation({sessionId:'other'})}>另一会话</button>
    <button onClick={() => runtime.confirmAgentAction({action_id:'confirm'},true)}>确认</button>
    <span data-committed={Boolean(response)} data-approved={response?.answer?.startsWith('审批已完成。')}>{error}</span>
    {last?.role === 'assistant' && <AgentAnswerRenderer key={mount} message={last} streaming={streaming} answerOnly/>}
  </div>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const bundle = await build({stdin:{contents,resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,
  format:'esm',jsx:'automatic',loader:{'.css':'empty'},
  define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},
  plugins:[{name:'unused-preview-assets',setup(build) {
    build.onResolve({filter:/\?(?:.*&)?(?:url|raw)$/},() => ({path:'asset',namespace:'fixture'}));
    build.onLoad({filter:/.*/,namespace:'fixture'},() => ({contents:'export default ""'}));
    build.onResolve({filter:/\/PdfCanvasViewer$/},() => ({path:'preview',namespace:'fixture'}));
    build.onResolve({filter:/(?:useAgentAttachments|AppSettingsContext)$/},args => ({path:args.path,namespace:'shell'}));
    build.onLoad({filter:/.*/,namespace:'shell'},() => ({contents:`
      export const useAppSettings = () => ({followUpBehavior:'queue'});
      export const useAgentAttachments = () => ({canSend:()=>true,ready:()=>[],drafts:[],consume(){}});
    `}));
  }}]});

let stream;
let streamRequests = 0;
let recoveryReads = 0;
const server = createServer((request, reply) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  if (request.url === '/bundle.js') {
    reply.writeHead(200, {'Content-Type':'text/javascript'}).end(bundle.outputFiles[0].text);
  } else if (request.url === '/api/agent/stream') {
    streamRequests += 1;
    stream = reply.writeHead(200, {'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
    stream.write(frame({type:'started',run_id:'run'}));
    stream.write(frame({type:'agent_event',event:{event_id:'finish',seq:1,phase:'run_completed',
      status:'completed',run_id:'run',actor_id:'supervisor',actor_type:'supervisor'}}));
    stream.write(frame({type:'answer_delta',delta:answer.slice(0,48)}));
  } else if (request.url.startsWith('/api/agent/runs/run/events')) {
    reply.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({events:[],is_active:false}));
  } else if (request.url === '/api/agent/runs/run') {
    recoveryReads += 1;
    reply.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(response));
  } else if (request.url === '/api/agent/confirm') {
    reply.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({...response,answer:approvalAnswer}));
  } else if (path === '/api/agent/conversations/session' || path === '/api/agent/conversations/other') {
    reply.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({
      session_id:path.split('/').at(-1),title:'测试会话',messages:[],response:null,
    }));
  } else if (path.endsWith('/attachments')) {
    reply.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({attachments:[]}));
  } else if (request.url.startsWith('/api/')) {
    reply.writeHead(200,{'Content-Type':'application/json'}).end('[]');
  } else {
    reply.end('<!doctype html><meta charset="utf-8"><div id="root"></div><script type="module" src="/bundle.js"></script>');
  }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
  browser = await chromium.launch({channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL || 'chrome',headless:true});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  const url = `http://127.0.0.1:${server.address().port}`;
  await page.goto(url);
  const selectConversation = async (name, id) => {
    await page.getByRole('button',{name,exact:true}).click();
    await page.waitForSelector(`[data-session="${id}"]`,{state:'attached'});
  };
  await selectConversation('主会话','session');
  await page.getByRole('button',{name:'开始'}).click();
  const body = page.locator('[data-agent-answer]');
  await page.waitForFunction(() => (document.querySelector('[data-agent-answer]')?.textContent || '').length >= 4);
  const prefix = await body.textContent();
  assert.ok(answer.startsWith(prefix) && prefix.length <= 48, 'the first fragment is visible before the remaining frames are sent');

  const remaining = answer.slice(48).match(/.{1,48}/gu);
  const finishStream = () => stream.end(remaining.map(delta => frame({type:'answer_delta',delta})).join('')
    + frame({type:'answer_done'}) + frame({type:'final',response}) + 'data: [DONE]\n\n');
  finishStream();
  await page.waitForSelector('[data-committed="true"]',{state:'attached'});
  const afterCommit = await body.textContent();
  assert.ok(afterCommit.startsWith(prefix) && afterCommit.length < answer.length,
    'the final response is committed while the display still has text left');
  await page.getByRole('button',{name:'切换回来'}).click();
  assert.ok((await body.textContent()).startsWith(afterCommit),'an in-progress reply resumes from its visible prefix');
  await page.waitForFunction(text => document.querySelector('[data-agent-answer]')?.textContent === text,answer);
  await page.getByRole('button',{name:'切换回来'}).click();
  assert.equal(await body.textContent(),answer,'an already shown reply stays fully visible');
  assert.equal(recoveryReads,0);

  await page.reload();
  await page.waitForSelector('[data-session="session"]',{state:'attached'});
  await page.getByRole('button',{name:'开始'}).click();
  await page.waitForFunction(() => (document.querySelector('[data-agent-answer]')?.textContent || '').length >= 4);
  const beforeDrop = await body.textContent();
  stream.destroy();
  await page.waitForSelector('[data-committed="true"]',{state:'attached'});
  const afterRecovery = await body.textContent();
  assert.ok(afterRecovery.startsWith(beforeDrop) && afterRecovery.length < answer.length,
    'recovery keeps the visible prefix and displays only the remaining text');
  await page.waitForFunction(text => document.querySelector('[data-agent-answer]')?.textContent === text,answer);
  assert.equal(recoveryReads,1);
  await page.getByRole('button',{name:'确认',exact:true}).click();
  await page.waitForSelector('[data-approved="true"]',{state:'attached'});
  const approvalPrefix = await body.textContent();
  assert.ok(approvalPrefix.length < approvalAnswer.length && approvalAnswer.startsWith(approvalPrefix),
    'a newly approved response drains from the new text even if it replaces a same-length reply');
  await page.waitForFunction(text => document.querySelector('[data-agent-answer]')?.textContent === text,approvalAnswer);

  await page.reload();
  await page.waitForSelector('[data-session="session"]',{state:'attached'});
  await page.getByRole('button',{name:'开始'}).click();
  await page.waitForFunction(() => (document.querySelector('[data-agent-answer]')?.textContent || '').length >= 4);
  const beforeSwitch = await body.textContent();
  await selectConversation('另一会话','other');
  await selectConversation('主会话','session');
  assert.ok((await body.textContent()).startsWith(beforeSwitch),'returning to the still-running chat keeps the visible prefix');
  await selectConversation('另一会话','other');
  finishStream();
  await page.waitForFunction(() => window.backgroundReplyReady());
  await selectConversation('主会话','session');
  assert.equal(await body.textContent(),answer,'opening a completed chat shows the full text immediately even if its display was interrupted');
  assert.equal(streamRequests,3,'opening history never generates a new answer');
  assert.equal(recoveryReads,1,'opening a committed reply does not need recovery');
  assert.deepEqual(errors,[]);
  console.log(`${answer.length} characters: incremental display, disconnect recovery, approval, and reopening history all passed`);
} finally {
  if (stream && !stream.writableEnded) stream.end();
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
