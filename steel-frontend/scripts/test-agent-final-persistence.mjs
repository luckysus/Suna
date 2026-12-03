import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import ts from 'typescript';

const cache = new Map();
const react = {useCallback: fn => fn, useMemo: fn => fn(), useState: value => [value, () => {}], useRef: value => ({current: value}),
  useEffect: () => {}, createContext: () => ({Provider: {}}),
  useContext: () => ({authUser: null, isAuthenticated: false}), memo: fn => fn};
const globals = {console, AbortController, TextDecoder, TextEncoder, ReadableStream, DOMException, Event,
  setTimeout, clearTimeout, queueMicrotask, Date, window: {setTimeout,clearTimeout,dispatchEvent(){}},
  document: {visibilityState:'hidden',addEventListener(){},removeEventListener(){}},
  crypto: {randomUUID:()=> 'request-id', getRandomValues:value=>value.fill(1)}};
function load(file) {
  file = path.resolve(file);
  if (cache.has(file)) return cache.get(file).exports;
  const module = {exports:{}}; cache.set(file,module);
  const code = ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,
    target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React}}).outputText;
  vm.runInNewContext(code,{...globals,module,exports:module.exports,require:name=> {
    if(name==='react')return react;
    if(name==="../context/AppSettingsContext")return {useAppSettings:()=>({followUpBehavior:'queue'})};
    if(name==="./useAgentAttachments")return {useAgentAttachments:()=>({canSend:()=>true,ready:()=>[],drafts:[],consume:()=>{}})};
    if(!name.startsWith('.'))return {};
    const base=path.resolve(path.dirname(file),name);
    const target=[base,base+'.ts',base+'.tsx',path.join(base,'index.ts')].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());
    return load(target);
  }},{filename:file});
  return module.exports;
}
const start = Date.parse('2026-10-04T07:19:23Z');
const event = (seq,phase,detail='')=>({event_id:`e${seq}`,run_id:'run1',seq,phase,detail,
 timestamp:new Date(start+seq*1000).toISOString(),actor_id:'supervisor',actor_type:'supervisor',actor_name:'主智能体',
 title:'',status:phase==='run_completed'?'completed':'running',payload_summary:{}});
const events=[event(0,'agent_started'),event(4,'reasoning','思考文字'),event(148,'run_completed')];
const response={run_id:'run1',session_id:'session',answer:'最终完整答案',follow_up_questions:[],agentEvents:events,
 status:'completed',workflow:{started_at:new Date(start).toISOString(),ended_at:new Date(start+149000).toISOString()}};
const frames=[...events.map(e=>({type:'agent_event',event:e})),{type:'answer_delta',delta:'最终完整答案'},
 {type:'answer_done'},{type:'final',response}];
globals.fetch=async ()=>({ok:true,body:new ReadableStream({start(c){
 for(const p of frames)c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(p)}\n\n`));c.close();
}})});
const saved=[], rendered=[];let displayed=[];
const args = new Proxy({agentSessionId:'session',agentMessages:[],activeSessionIdRef:{current:'session'},
 agentSessionRuntimeRef:{current:new Map()},abortControllerRef:{current:null},
 setAgentMessages:v=>{displayed=typeof v==='function'?v(displayed):v; rendered.push(displayed.at(-1))},
 persistAgentConversation:(s,m,r)=>saved.push({sessionId:s,messages:m,response:r}),
 optimizerComposition:{},data:null,activeLlmConfig:{api_key_configured:true}},
 {get:(obj,key)=>key in obj?obj[key]:String(key).startsWith('set')?()=>{}:undefined});
await load('src/hooks/useAgentRuntime.ts').useAgentRuntime(args).runAgent('解释终轧温度');
assert.equal(saved.length,2,'user snapshot and final snapshot must both be saved');
assert.ok(rendered.some(message=>message?.answerTextComplete && !message.response && message.content==='最终完整答案'),
  'answer_done must complete the visible text before final settles the run');
assert.equal(displayed.at(-1).content,'最终完整答案');
const revealing = rendered.find(message=>message?.answerTextComplete && !message.response);
assert.equal(displayed.at(-1).answerReveal,revealing.answerReveal,
  'connection settlement preserves the same display cursor');
assert.equal(saved.at(-1).messages.at(-1).agentEvents.length,3);
assert.equal(saved.at(-1).messages.at(-1).runEndedAt-saved.at(-1).messages.at(-1).runStartedAt,149000);
const {normalizeAgentConversation}=load('src/services/agentConversations.ts');
const restored=normalizeAgentConversation({...saved.at(-1),title:'test'});
const {agentRunTiming}=load('src/utils/agentRunDuration.ts');
const timing=agentRunTiming({...restored.messages.at(-1),runStartedAt:start+138000,runEndedAt:start+149000});
assert.equal(timing.end-timing.start,149000,'server duration overrides a stale 11-second browser snapshot');
assert.equal(restored.messages.at(-1).response.answer,'最终完整答案');
const {conversationChatMode,revealLatestAgentReply}=load('src/utils/agentConversationTurns.ts');
const last = {role:'assistant',content:'排队任务的最终答复',runId:'queued-run'};
const firstReveal = revealLatestAgentReply([last],[]);
assert.equal(firstReveal.at(-1).answerReveal.text,'');
firstReveal.at(-1).answerReveal.text = '排队任务';
assert.equal(revealLatestAgentReply([last],firstReveal).at(-1).answerReveal,firstReveal.at(-1).answerReveal);
assert.equal(revealLatestAgentReply([last],[last]).at(-1).answerReveal.text,last.content,
  'a prior saved answer does not restart when the queue syncs it');
assert.equal(conversationChatMode([]),'agent');
assert.equal(conversationChatMode([{role:'assistant',content:'快速回答',runId:'quick-run'}],{run_id:'quick-run',chat_mode:'quick'}),'quick');
assert.equal(conversationChatMode([{role:'assistant',content:'旧回答',chatMode:'agent'},{role:'user',content:'新问题',chatMode:'quick'}],{chat_mode:'agent'}),'quick');
assert.equal(conversationChatMode([{role:'assistant',content:'旧记录',chatMode:'unknown'}],{chat_mode:'invalid'}),'agent');
const {pendingAgentRun}=load('src/utils/agentTeamMessages.ts');
assert.equal(pendingAgentRun([{role:'assistant',content:'完成',runId:'past',executionStatus:'completed'}]),'',
  'compact history with a settled execution status must not lock the mode forever');
console.log('stream -> final save -> reload retains answer, Thought and 149-second run time');
