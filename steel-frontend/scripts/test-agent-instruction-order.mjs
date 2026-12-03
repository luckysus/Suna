// Isolated browser replay: real chat components, fixture events, no model calls.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "tailwindcss";
import config from "../tailwind.config.js";

const require = createRequire(import.meta.url);
const { chromium } = process.env.COMPOSER_TEST_NODE_MODULES
  ? createRequire(join(process.env.COMPOSER_TEST_NODE_MODULES, "_resolve.cjs"))("playwright") : require("playwright");
const note = "预算改为1100元，请通知核算员更新全部预算余量。";
const waiting = process.env.AGENT_INSTRUCTION_WAITING || "两个临时 Worker 已受理，正在后台核算。我等待结果。";
const event = (seq, phase, detail, extra = {}) => ({ event_id:`event-${seq}`,run_id:"run",seq,
  timestamp:`2026-10-30T00:56:${String(seq).padStart(2,"0")}`,actor_type:"supervisor",actor_id:"supervisor",actor_name:"主智能体",
  task_id:"run:supervisor",phase,status:"completed",title:phase,detail,...extra });
const fixture = process.env.AGENT_INSTRUCTION_FIXTURE ? JSON.parse(fs.readFileSync(process.env.AGENT_INSTRUCTION_FIXTURE,"utf8")) : {
  events:[event(1,"assistant_message","先派出两个 Worker",{turn_id:"first"}),event(10,"dag_planned","派工"),
    event(20,"assistant_message",waiting,{turn_id:"waiting"}),
    event(22,"user_instruction",note,{event_id:"instruction-message",actor_type:"user",actor_id:"7",actor_name:"用户",payload_summary:{message_id:"message"}}),
    event(23,"team_instruction_received",note,{payload_summary:{message_id:"message",sender_id:"user:7"}}),
    event(24,"reasoning","主管已读取预算变化，通知核算员更新余量。",{turn_id:"processing"}),
    event(25,"assistant_message","已更新预算并收齐结果",{turn_id:"result"}),event(26,"run_completed","完成")],
  messages:[{role:"user",content:"请派两个临时 Worker 核算成本并审查交期。"}],
};
const source = fixture.events.find(item=>item.phase === "user_instruction" && item.detail === note);
assert(source, "fixture must contain the accepted budget instruction");
const runId = source.run_id, messageId = source.payload_summary.message_id;
const question = fixture.messages.find(message=>message.role === "user" && !message.teamInstruction)?.content || "采购核算";
const messages = [{role:"user",content:question},{role:"user",content:note,
  teamInstruction:{run_id:runId,message_id:messageId,status:"read",seq:source.seq,timestamp:source.timestamp}},
  {role:"assistant",content:"预算更新完成。",runId,agentEvents:fixture.events,runEndedAt:Date.now()}];
const bundle = await build({stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
  import React,{useRef,useState} from 'react';
  import {createRoot} from 'react-dom/client';
  import Panel from './src/components/agent/AgentChatPanel';
  import Answer from './src/components/agent/AgentAnswerRenderer';
  import {AuthProvider} from './src/context/AuthContext';
  import {AppSettingsProvider} from './src/context/AppSettingsContext';
  const initial = ${JSON.stringify(messages)}, noop = () => {};
  function Harness() {
    const [messages,setMessages] = useState(initial), messagesRef = useRef(null), messagesEndRef = useRef(null);
    window.updateReceipt = status => setMessages(messages => messages.map(message => message.teamInstruction
      ? {...message,teamInstruction:{...message.teamInstruction,status}} : message));
    window.replayPrefix = seq => setMessages(initial.map(message => message.role === 'assistant'
      ? {...message,content:'',runEndedAt:undefined,agentEvents:message.agentEvents.filter(event=>event.seq<=seq)} : message));
    window.replayComplete = () => setMessages(initial);
    window.replayHistory = () => setMessages(initial.map(message => message.role === 'assistant'
      ? {...message,agentEvents:message.agentEvents.filter(event=>event.phase!=='user_instruction')} : message));
    return <Panel messagesRef={messagesRef} messagesEndRef={messagesEndRef} isFollowingLatest onFollowLatest={noop}
      messages={messages} loading={false} streaming={false} error="" progress={{}} response={null} sessionId="fixture"
      query="" setQuery={noop} editingMessageIndex={null} editingMessageText="" copiedMessageIndex={null} modelMenuOpen={false}
      availableChatModels={[]} currentChatModelName="fixture" currentChatModelId="fixture" activeModelDisplayName="Fixture"
      webSearchEnabled={false} onToggleWebSearch={noop} attachmentController={{drafts:[],canSend:()=>true,upload:noop}}
      setEditingMessageText={noop} setModelMenuOpen={noop} onCancelEdit={noop} onSubmitEditedMessage={noop}
      onCopyMessage={noop} onBeginEditMessage={noop} onForkMessage={noop} onOpenOptimizer={noop} onFeedback={noop}
      onConfirmAction={noop} onSubmit={noop} onStop={noop} onSwitchModel={noop}
      renderAnswer={(message,streaming,instructions,renderInstruction)=><Answer message={message} streaming={streaming}
        sessionId="fixture" instructions={instructions} renderInstruction={renderInstruction}/>} />;
  }
  createRoot(document.getElementById('root')).render(<AuthProvider><AppSettingsProvider><Harness/></AppSettingsProvider></AuthProvider>);
`},bundle:true,write:false,format:"esm",jsx:"automatic",loader:{".css":"empty"},
  define:{"process.env.NODE_ENV":'"development"',"import.meta.env":"{}"},
  plugins:[{name:"isolated-canvas-and-case-safe-helper",setup(build){
    build.onResolve({filter:/\?.*(?:url|raw)$/},()=>({path:"unused-preview-asset",namespace:"asset-fixture"}));
    build.onLoad({filter:/.*/,namespace:"asset-fixture"},()=>({loader:"js",contents:'export default ""'}));
    build.onResolve({filter:/^\.\/agentTurnNavigator$/},()=>({path:resolve("src/components/agent/agentTurnNavigator.ts")}));
    build.onResolve({filter:/canvas\/CanvasModule$/},()=>({path:"canvas-fixture",namespace:"fixture"}));
    build.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"tsx",resolveDir:process.cwd(),contents:'export const useCanvasHub=()=>null; export default function Canvas(){return <div data-testid="canvas" style={{height:220,border:"1px solid #aaa"}}>多智能体画布</div>}'}));
  }}]});
const css=(await postcss([tailwind(config)]).process("@tailwind base; @tailwind components; @tailwind utilities;",{from:undefined})).css;
const server=createServer((request,response)=>{
  if(request.url==="/bundle.js"){response.setHeader("Content-Type","text/javascript");response.end(bundle.outputFiles[0].text);}
  else if(request.url==="/style.css"){response.setHeader("Content-Type","text/css");response.end(css);}
  else response.end('<!doctype html><meta charset="UTF-8"><link rel="stylesheet" href="/style.css"><style>html,body,#root{height:100%;margin:0}#root{display:flex}</style><div id="root"></div><script type="module" src="/bundle.js"></script>');
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({headless:true,channel:process.env.COMPOSER_TEST_BROWSER_CHANNEL||undefined});
try {
  const page=await browser.newPage({viewport:{width:1440,height:1000}}), errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/api/**",route=>route.fulfill({json:{enabled:false,questions:[]}}));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  const bubble=page.locator(`[data-agent-instruction="${messageId}"]`);
  await bubble.waitFor();
  const check=async()=>{
    assert.equal(await bubble.count(),1,"one instruction bubble per message ID");
    assert.equal(await page.locator('[data-agent-user-turn="1"]').count(),1,"the stored user row must not also appear at the top");
    const order=await bubble.evaluate((node,waiting)=>{
      const prior=[...document.querySelectorAll('.ai-markdown-body')].find(element=>element.textContent.trim()===waiting);
      const text=[...node.querySelectorAll('div')].find(element=>element.textContent.trim()===node.querySelector('[data-agent-user-turn] .whitespace-pre-wrap')?.textContent);
      const rect=(text||node).getBoundingClientRect();
      return {afterWait:Boolean(prior&&(prior.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)),right:rect.right,left:rect.left};
    },waiting);
    assert.equal(order.afterWait,true,"budget message belongs after the waiting prose");
    const rightBox=await bubble.locator('.whitespace-pre-wrap').evaluate(node=>node.parentElement.getBoundingClientRect().toJSON());
    const leftBox=await page.getByText(waiting,{exact:true}).boundingBox();
    assert(rightBox.x>leftBox.x+100,"user bubble stays on the right");
    assert.equal(await page.getByTestId("canvas").count(),1,"interleaving must not duplicate the run canvas");
    assert.equal(await bubble.getByRole("status").count(),0,"successful instruction receipts do not add explanatory text");
  };
  // Receipt-only updates must repaint even when the assistant/event object is unchanged.
  for(const [status,label] of [["sending","正在发送…"],["failed","发送失败，请重试"],["received",null],["read",null]]){
    await page.evaluate(status=>window.updateReceipt(status),status);
    if(label)await bubble.getByText(label,{exact:true}).waitFor();
    else await bubble.getByRole("status").waitFor({state:"detached"});
  }
  const firstThought=fixture.events.find(event=>event.seq>source.seq&&event.actor_id==="supervisor"&&event.phase==="reasoning"&&event.status==="running");
  const firstProse=firstThought&&fixture.events.find(event=>event.seq>firstThought.seq&&event.actor_id==="supervisor"&&event.phase==="assistant_message"&&event.turn_id===firstThought.turn_id);
  const nextThought=firstProse&&fixture.events.find(event=>event.seq>firstProse.seq&&event.actor_id==="supervisor"&&event.phase==="reasoning"&&event.status==="running"&&event.turn_id!==firstThought.turn_id);
  if(firstThought&&firstProse&&nextThought){
    await page.evaluate(seq=>window.replayPrefix(seq),firstThought.seq);
    await page.getByText("正在思考",{exact:true}).waitFor();
    assert.equal(await page.getByText(firstProse.detail,{exact:true}).count(),0,"reasoning appears before acknowledgement prose");
    await page.evaluate(seq=>window.replayPrefix(seq),firstProse.seq);
    await page.getByText(firstProse.detail,{exact:true}).waitFor();
    await page.evaluate(seq=>window.replayPrefix(seq),nextThought.seq);
    await page.getByText("正在思考",{exact:true}).waitFor();
    assert.equal(await bubble.count(),1);
    await page.evaluate(()=>window.replayComplete());
  }
  await check();
  await page.evaluate(()=>window.replayHistory()); await check();
  await page.reload(); await bubble.waitFor(); await check();
  if(process.env.AGENT_INSTRUCTION_SCREENSHOT){
    await bubble.scrollIntoViewIfNeeded();
    await page.screenshot({path:process.env.AGENT_INSTRUCTION_SCREENSHOT});
  }
  assert.deepEqual(errors,[]);
  console.log(`instruction ${source.seq}: right-side chronological placement, history recovery and reload checks passed`);
} finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
