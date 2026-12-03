import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
function load(path, dependencies = {}) {
  let source = ts.transpileModule(fs.readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  source = source.replace(/from "([^"]+)"/g, (_, name) => {
    assert(dependencies[name], `missing test dependency: ${name}`);
    return `from "${dependencies[name]}"`;
  });
  return moduleUrl(source);
}
const teamMessagesUrl = load("src/utils/agentTeamMessages.ts");
const conversationTurnsUrl = load("src/utils/agentConversationTurns.ts");
const { upsertTeamInstruction, applyTeamInstructionEvents, pendingAgentRun, instructionTimelineEvents } = await import(teamMessagesUrl);
const instruction = { run_id: "run", message_id: "message", status: "received" };
const initial = [{ role: "user", content: "采购核算" }, { role: "assistant", content: "处理中", runId: "run" }];
let messages = upsertTeamInstruction(initial, instruction, "预算改为1100元");
assert.deepEqual(messages.map(message => message.role), ["user", "user", "assistant"]);
messages = upsertTeamInstruction(messages, { ...instruction, status: "read" }, "预算改为1100元");
assert.equal(upsertTeamInstruction(messages, instruction, "预算改为1100元"), messages, "late ACK must not downgrade a read receipt");
assert.equal(pendingAgentRun(messages), "run");
assert.equal(pendingAgentRun([...messages.slice(0, -1), { ...messages.at(-1), runEndedAt: 42 }]), "");
assert.equal(applyTeamInstructionEvents(messages, [{ phase: "user_instruction", run_id: "run", detail: "给成员", payload_summary: { message_id: "worker-note", target_task_id: "worker" } }]), messages);
const localSend = { ...instruction, message_id:"pending-key", client_request_id:"key", status:"sending", after_seq:20 };
let optimistic = upsertTeamInstruction(initial,localSend,"预算改为1100元");
optimistic = applyTeamInstructionEvents(optimistic,[{phase:"user_instruction",run_id:"run",seq:22,timestamp:"2026-10-30T00:56:22",
  detail:"预算改为1100元",payload_summary:{message_id:"canonical",client_request_id:"key"}}]);
assert.equal(optimistic.filter(message=>message.teamInstruction).length,1,"SSE before HTTP ACK replaces the local bubble");
optimistic = applyTeamInstructionEvents(optimistic,[{phase:"team_instruction_received",run_id:"run",task_id:"run:supervisor",
  payload_summary:{message_id:"canonical",sender_id:"user:7"}}]);
assert.equal(upsertTeamInstruction(optimistic,{...localSend,status:"failed"},"预算改为1100元"),optimistic,"a lost HTTP ACK cannot downgrade an SSE-confirmed send");
assert.equal(upsertTeamInstruction(optimistic,{...localSend,message_id:"canonical",status:"received"},"预算改为1100元")[1].teamInstruction.status,"read");
const oldServer = [...upsertTeamInstruction(initial,localSend,"预算改为1100元")];
oldServer.splice(2,0,{role:"user",content:"预算改为1100元",teamInstruction:{...instruction,message_id:"canonical",status:"read",seq:22}});
const reconciled = upsertTeamInstruction(oldServer,{...localSend,message_id:"canonical",status:"received"},"预算改为1100元");
assert.equal(reconciled.filter(message=>message.teamInstruction).length,1,"late ACK merges both identities from an older server");
assert.equal(reconciled[1].teamInstruction.seq,22);
assert.equal(reconciled[1].teamInstruction.status,"read");
const { buildAgentTraceSteps, partitionAgentTimelineAtCanvas, reconcileAgentTimelineSnapshot } = await import(load("src/utils/agentTimeline.ts"));
const supervisorEvent = (seq, phase, detail, extra = {}) => ({ event_id:`timeline-${seq}`, run_id:"run", seq, timestamp:`2026-10-30T00:56:${String(seq).padStart(2,"0")}`,
  actor_type:"supervisor",actor_id:"supervisor",actor_name:"主智能体",task_id:"run:supervisor",phase,status:"completed",detail,title:phase,...extra });
const waiting = supervisorEvent(20,"assistant_message","两个临时 Worker 已受理，正在后台核算。我等待结果。",{turn_id:"before"});
const processing = supervisorEvent(24,"reasoning","按1100元更新预算余量",{turn_id:"after"});
const received = supervisorEvent(22,"user_instruction","预算改为1100元",{actor_type:"user",actor_id:"7",actor_name:"用户",status:"queued",payload_summary:{message_id:"message"}});
const readReceipt = supervisorEvent(23,"team_instruction_received","预算改为1100元",{payload_summary:{message_id:"message",sender_id:"user:7"}});
const around = [supervisorEvent(10,"dag_planned","派工"),waiting,processing];
const fallback = instructionTimelineEvents(around,[{role:"user",content:"预算改为1100元",teamInstruction:{...instruction,after_seq:20}}]);
assert.deepEqual(buildAgentTraceSteps(fallback).filter(step=>["assistant_message","user_instruction","reasoning"].includes(step.phase)).map(step=>step.phase),["assistant_message","user_instruction","reasoning"]);
const canonical = instructionTimelineEvents([...around,received,readReceipt],[{role:"user",content:"预算改为1100元",teamInstruction:{...instruction,status:"read",seq:22}}]);
const steps = buildAgentTraceSteps(canonical);
assert.equal(steps.filter(step=>step.instructionId === "message").length,1);
assert.equal(steps.find(step=>step.instructionId === "message").status,"completed");
assert.deepEqual(partitionAgentTimelineAtCanvas(canonical,steps).after.filter(step=>["assistant_message","user_instruction","reasoning"].includes(step.phase)).map(step=>step.phase),["assistant_message","user_instruction","reasoning"]);
const hydrated = instructionTimelineEvents(around,[{role:"user",content:"预算改为1100元",teamInstruction:{...instruction,status:"read",seq:22,timestamp:received.timestamp}}]);
assert.deepEqual(buildAgentTraceSteps(hydrated).map(step=>step.phase),buildAgentTraceSteps(fallback).map(step=>step.phase),"history metadata restores the same relative position when the final response omitted the external instruction event");
const earlyFallback = instructionTimelineEvents(around,[{role:"user",content:"预算改为1100元",teamInstruction:{...instruction,after_seq:10}}]);
const previousSnapshot = reconcileAgentTimelineSnapshot(null,earlyFallback);
const reorderedSnapshot = reconcileAgentTimelineSnapshot(previousSnapshot,hydrated);
assert.deepEqual(reorderedSnapshot.traceSteps.map(step=>step.phase),buildAgentTraceSteps(hydrated).map(step=>step.phase),"late authoritative sequence must invalidate the earlier timeline cache even when the final event is unchanged");

const apiUrl = moduleUrl('export const API_BASE = "http://test";');
const requestUrl = moduleUrl('let next = 0; export const createClientRequestId = () => `request-${++next}`;');
const serviceUrl = load("src/services/agentTeam.ts", { "./api": apiUrl, "./requestId": requestUrl });
const recoveryUrl = load("src/utils/agentRunRecovery.ts");
const stateUrl = load("src/utils/agentRuntimeState.ts");
const sseUrl = load("src/utils/agentSse.ts");
const hooks = { values: [], cursor: 0, effects: [], layoutEffects: [] };
globalThis.__teamTestHooks = hooks;
const reactUrl = moduleUrl(`
export const useCallback = callback => callback;
export const useMemo = callback => callback();
export function useRef(value) { const h = globalThis.__teamTestHooks, i = h.cursor++; return h.values[i] ??= {current:value}; }
export function useState(value) { const h = globalThis.__teamTestHooks, i = h.cursor++; if (!(i in h.values)) h.values[i] = typeof value === "function" ? value() : value; return [h.values[i], next => {h.values[i] = typeof next === "function" ? next(h.values[i]) : next;}]; }
export const useEffect = callback => globalThis.__teamTestHooks.effects.push(callback);
export const useLayoutEffect = callback => globalThis.__teamTestHooks.layoutEffects.push(callback);
`);
const runtimeUrl = load("src/hooks/useAgentRuntime.ts", {
  react: reactUrl,
  "../agent/AgentProgressBar": moduleUrl('export const AGENT_PROGRESS_ORDER = ["analysis","answer"]; export const initialAgentProgress = {active:false,completed:[],current:"analysis"}; export const buildAgentProgress = (current,statusText,mode) => ({active:true,current,statusText,mode,completed:[]}); export const progressFromWorkflowNode = () => ({step:"answer",text:"整理"});'),
  "../services/api": apiUrl,
  "../context/AppSettingsContext": moduleUrl('export const useAppSettings = () => ({followUpBehavior: globalThis.__teamTestHooks.followUpBehavior ?? "queue"});'),
  "../services/agentAttachments": moduleUrl('export const attachmentReferences = () => []; export const buildAttachmentMessageContext = () => undefined;'),
  "./useAgentAttachments": moduleUrl('export const useAgentAttachments = () => ({drafts:[],ready:()=>[],canSend:()=>true,consume:()=>{}});'),
  "./useAgentMessageCopy": moduleUrl('export const useAgentMessageCopy = () => () => {};'),
  "./useAgentTurnQueue": moduleUrl('export const useAgentTurnQueue = () => ({items:[],sending:false,enqueue:async payload=>{globalThis.__queueRequests.push(payload);return true;},cancel:async()=>{},mutate:async()=>null});'),
  "../services/agentConversations": moduleUrl('export const normalizeAgentConversation = x => x; export const resetAgentSessionMemory = async () => {}; export const sendAgentFeedback = async () => {};'),
  "../services/requestId": requestUrl,
  "../services/agentTeam": serviceUrl,
  "../utils/agentTeamMessages": teamMessagesUrl,
  "../utils/agentConversationTurns": conversationTurnsUrl,
  "../utils/agentFlow": moduleUrl('export const buildEditedAgentBranch = () => null;'),
  "../utils/agentSse": sseUrl,
  "../utils/agentRunDuration": load("src/utils/agentRunDuration.ts"),
  "../utils/agentRenderDiagnostics": moduleUrl('export const recordAgentRenderDiagnostic = () => {};'),
  "../utils/agentRunRecovery": recoveryUrl,
  "../utils/agentRuntimeState": stateUrl,
});
const { useAgentRuntime } = await import(runtimeUrl);
const realFetch = globalThis.fetch, realWindow = globalThis.window, realDocument = globalThis.document;
globalThis.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
const tick = (ms = 10) => new Promise(resolve => setTimeout(resolve, ms));
const json = (payload, status = 200) => new Response(JSON.stringify(payload), { status, headers: { "Content-Type": "application/json" } });
const event = (seq, phase, extra = {}) => ({ event_id: `event-${seq}`, run_id: "run", seq, phase, status: "running",
  actor_type: "system", actor_id: "runtime", actor_name: "运行时", title: phase, timestamp: `2026-10-30T00:00:${String(seq).padStart(2,"0")}Z`, ...extra });
try {
  hooks.values = []; hooks.effects = [];
  const ui = { query: "", agentSessionId: "session", selectedMemberId: "", agentMessages: [], agentResponse: null,
    agentLoading: false, agentStreaming: false, agentProgress: { active: false, completed: [] }, agentScrollToBottomKey: 0 };
  const refs = { activeSessionIdRef: { current: "session" }, agentSessionRuntimeRef: { current: new Map() }, abortControllerRef: { current: null } };
  const saves = [], requests = [];
  const args = new Proxy({}, { get: (_, key) => {
    if (key in refs) return refs[key];
    if (key === "persistAgentConversation") return (sessionId, messages, response) => saves.push({ sessionId, messages, response });
    if (String(key).startsWith("set")) {
      const field = key[3].toLowerCase() + key.slice(4);
      return next => { ui[field] = typeof next === "function" ? next(ui[field]) : next; };
    }
    if (key in ui) return ui[key];
    if (["cancelEditAgentMessage", "removeConversationBySessionId"].includes(key)) return () => {};
    return undefined;
  }});
  const render = () => { hooks.cursor = 0; return useAgentRuntime(args); };
  let stream, finalResponse = null, events = [];
  const encoder = new TextEncoder();
  const push = payload => stream.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
  let releaseReceipt;
  const receiptGate = new Promise(resolve=>{releaseReceipt=resolve;});
  let replyToInstruction = async () => { await receiptGate; return json({accepted:true,message_id:"message",run_id:"run"}); };
  globalThis.fetch = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    if (String(url).endsWith("/stream")) return new Response(new ReadableStream({ start(controller) { stream = controller; } }));
    if (String(url).endsWith("/messages")) return replyToInstruction();
    if (String(url).endsWith("/cancel")) return json({ cancelled: true, run_id: "run" });
    if (String(url).includes("/events?")) return json({ events, execution: { is_active: !finalResponse }, is_active: !finalResponse });
    if (String(url).endsWith("/runs/run")) return json(finalResponse || { run_id: "run", status: "running" });
    throw new Error(`unexpected request: ${url}`);
  };
  let runtime = render();
  const running = runtime.runAgent("采购核算");
  await tick(); push({ type: "started", run_id: "run", session_id: "session" }); await tick();
  runtime = render();
  globalThis.__queueRequests = [];
  await runtime.handleAgentSubmit("下一轮执行的问题");
  assert.equal(globalThis.__queueRequests[0].message, "下一轮执行的问题");
  assert.equal(requests.filter(request=>request.url.endsWith("/messages")).length, 0, "default follow-ups queue instead of steering");
  hooks.followUpBehavior = "steer";
  runtime = render();
  ui.query = "预算改为1100元";
  const submitting = runtime.handleAgentSubmit("预算改为1100元");
  assert.equal(ui.agentMessages[1].content, "预算改为1100元");
  assert.equal(ui.agentMessages[1].teamInstruction.status,"sending","clicking Send must display the bubble before HTTP returns");
  assert.equal(ui.query,"");
  await render().handleAgentSubmit("预算改为1100元");
  assert.equal(requests.filter(request=>request.url.endsWith("/messages")).length,1,"repeat clicks cannot send another copy");
  const requestKey = JSON.parse(requests.find(request=>request.url.endsWith("/messages")).options.body).client_request_id;
  push({type:"agent_event",event:event(1,"user_instruction",{detail:"预算改为1100元",payload_summary:{message_id:"message",client_request_id:requestKey}})});
  const earlyRead = event(2,"team_instruction_received",{task_id:"run:supervisor",detail:"预算改为1100元",payload_summary:{message_id:"message",sender_id:"user:7"}});
  push({type:"agent_event",event:earlyRead}); await tick(20);
  assert.equal(ui.agentMessages[1].teamInstruction.status,"read");
  releaseReceipt(); await submitting;
  assert.equal(ui.agentMessages.filter(message=>message.teamInstruction).length,1);
  assert.equal(ui.agentMessages[1].teamInstruction.status,"read","late ACK cannot reset a read receipt");
  const realTimer = globalThis.setTimeout;
  globalThis.setTimeout = (callback,delay,...args)=>realTimer(callback,delay===32?60000:delay,...args);
  try {
    push({type:"agent_event",event:event(3,"reasoning",{actor_id:"supervisor",task_id:"run:supervisor",turn_id:"turn-4",detail:"继续核算"})}); await tick(10);
    assert(ui.agentMessages.at(-1).agentEvents.some(event=>event.seq===3),"first reasoning chunk bypasses a throttled batching timer");
    push({type:"agent_event",event:event(4,"assistant_message",{actor_id:"supervisor",task_id:"run:supervisor",turn_id:"turn-4",detail:"收到预算变化",payload_summary:{is_delta:true}})}); await tick(10);
    assert(ui.agentMessages.at(-1).agentEvents.some(event=>event.seq===4),"assistant prose appears before the next reasoning turn");
    push({type:"agent_event",event:event(5,"reasoning",{actor_id:"supervisor",task_id:"run:supervisor",turn_id:"turn-5",detail:"通知核算员"})}); await tick(10);
    assert(ui.agentMessages.at(-1).agentEvents.some(event=>event.seq===5),"a new reasoning turn appears independently");
  } finally {globalThis.setTimeout=realTimer;}
  assert.equal(ui.agentMessages[1].content, "预算改为1100元", "stream UI flush must retain the instruction");
  replyToInstruction = async()=>{throw new Error("network lost");};
  await render().handleAgentSubmit("交期改为7天");
  assert.equal(ui.agentMessages.find(message=>message.content==="交期改为7天").teamInstruction.status,"failed");
  assert.equal(ui.query,"交期改为7天","failed sends restore the draft for retry");
  const failedKey=JSON.parse(requests.filter(request=>request.url.endsWith("/messages")).at(-1).options.body).client_request_id;
  replyToInstruction = async()=>json({accepted:true,message_id:"retried",run_id:"run"});
  await render().handleAgentSubmit("交期改为7天");
  assert.equal(JSON.parse(requests.filter(request=>request.url.endsWith("/messages")).at(-1).options.body).client_request_id,failedKey);
  assert.equal(ui.agentMessages.filter(message=>message.content==="交期改为7天").length,1);
  assert.equal(ui.agentMessages.find(message=>message.content==="交期改为7天").teamInstruction.status,"received");
  let loseAcceptedReply;
  replyToInstruction = ()=>new Promise((_resolve,reject)=>{loseAcceptedReply=reject;});
  const acceptedButLost = render().handleAgentSubmit("补充独立复核");
  const acceptedKey=JSON.parse(requests.filter(request=>request.url.endsWith("/messages")).at(-1).options.body).client_request_id;
  push({type:"agent_event",event:event(6,"user_instruction",{detail:"补充独立复核",payload_summary:{message_id:"accepted-before-error",client_request_id:acceptedKey}})});
  push({type:"agent_event",event:event(7,"team_instruction_received",{task_id:"run:supervisor",detail:"补充独立复核",payload_summary:{message_id:"accepted-before-error",sender_id:"user:7"}})});
  await tick(10); loseAcceptedReply(new Error("HTTP reply lost")); await acceptedButLost;
  assert.equal(ui.agentMessages.find(message=>message.content==="补充独立复核").teamInstruction.status,"read");
  assert.equal(ui.agentError,"","SSE delivery evidence must prevent a false send-failed error");
  assert.equal(ui.query,"");
  refs.activeSessionIdRef.current = "another-session";
  ui.agentMessages = [{ role: "user", content: "另一个会话" }];
  const read = event(8, "team_instruction_received", { task_id: "run:supervisor", detail: "预算改为1100元",
    payload_summary: { message_id: "message", sender_id: "user:7" } });
  push({ type: "agent_event", event: read }); await tick(50);
  assert.equal(ui.agentMessages[0].content, "另一个会话", "background receipts must not overwrite the visible session");
  refs.activeSessionIdRef.current = "session";
  ui.agentMessages = refs.agentSessionRuntimeRef.current.get("session").messages;
  assert.equal(ui.agentMessages[1].teamInstruction.status, "read");
  runtime = render();
  await Promise.all([runtime.stopAgentRun(), runtime.stopAgentRun()]);
  assert.equal(requests.filter(request => request.url.endsWith("/cancel")).length, 1, "repeat stop clicks submit one cancellation");
  assert.equal(refs.abortControllerRef.current.signal.aborted, false, "stop must not merely abort SSE");
  assert.equal(ui.agentLoading, true, "wait for the server terminal result before showing stopped");
  events = [read, event(9, "run_cancelled", { status: "cancelled" })];
  finalResponse = { run_id: "run", session_id: "session", status: "cancelled", answer: "已停止", follow_up_questions: [], agentEvents: events };
  push({ type: "final", response: finalResponse }); stream.close(); await running; await tick(50);
  assert.equal(ui.agentLoading, false);
  assert.equal(ui.agentMessages[1].content, "预算改为1100元");
  assert.equal(ui.agentMessages[1].teamInstruction.status, "read");
  assert.equal(ui.agentMessages.at(-1).content, "已停止");
  assert(saves.some(save => save.response?.status === "cancelled" && save.messages[1].teamInstruction?.status === "read"));
  const memoryConfirmation = {action_id:"memory-action",tool_name:"remember_memory",title:"保存记忆",permission:"confirm"};
  for (const switchDuringRequest of [false, true]) {
    const approved = switchDuringRequest;
    const pending = {run_id:"memory-run",session_id:"session",status:"needs_confirmation",answer:"等待确认",
      follow_up_questions:[],pending_confirmations:[memoryConfirmation],
      agentEvents:[event(1,"run_completed",{run_id:"memory-run",status:"needs_confirmation"})]};
    const pendingMessages = [{role:"user",content:"保存测试记忆"},
      {role:"assistant",content:pending.answer,runId:pending.run_id,response:pending,agentEvents:pending.agentEvents}];
    ui.agentResponse = pending;
    ui.agentMessages = pendingMessages;
    refs.agentSessionRuntimeRef.current.set("session", {messages:pendingMessages,response:pending,loading:false});
    const settled = {...pending,status:approved ? "completed" : "cancelled",pending_confirmations:[],
      answer:approved ? "已完成此操作。" : "已拒绝此操作。"};
    settled.agentEvents = [...pending.agentEvents,event(2,`run_${settled.status}`,{run_id:"memory-run",status:settled.status})];
    let releaseConfirm;
    let postCount = 0;
    globalThis.fetch = (url, options) => {
      assert(String(url).endsWith("/confirm"));
      assert.deepEqual(JSON.parse(options.body), {session_id:"session",action_id:"memory-action",approved});
      postCount += 1;
      return new Promise(resolve => { releaseConfirm = () => resolve(json(settled)); });
    };
    const saveCount = saves.length;
    runtime = render();
    const confirming = runtime.confirmAgentAction(memoryConfirmation, approved);
    await runtime.confirmAgentAction(memoryConfirmation, approved);
    const otherMessages = [{role:"user",content:"另一个会话"}];
    const switchAway = () => {
      refs.activeSessionIdRef.current = ui.agentSessionId = "another-session";
      ui.agentMessages = otherMessages;
      ui.agentResponse = null;
      ui.agentLoading = false;
    };
    if (switchDuringRequest) switchAway();
    releaseConfirm();
    await confirming;
    if (switchDuringRequest) {
      assert.equal(ui.agentMessages, otherMessages, "an approval response must not update the visible chat after switching away");
    } else {
      assert.equal(ui.agentResponse.status, settled.status);
      switchAway();
    }
    // Session selection restores this snapshot before falling back to saved history.
    const restored = refs.agentSessionRuntimeRef.current.get("session");
    refs.activeSessionIdRef.current = ui.agentSessionId = "session";
    ui.agentMessages = restored.messages;
    ui.agentResponse = restored.response;
    ui.agentLoading = restored.loading;
    assert.equal(ui.agentResponse.status, settled.status, "switching back must show the settled approval");
    assert.equal(ui.agentResponse.pending_confirmations.length, 0);
    assert.equal(ui.agentMessages.at(-1).content, settled.answer);
    assert.deepEqual(ui.agentMessages.at(-1).agentEvents, settled.agentEvents);
    assert.equal(ui.agentLoading, false);
    assert.equal(postCount, 1);
    assert.equal(saves.length, saveCount + 1);
    assert.equal(saves.at(-1).sessionId, "session");
  }
  for (const additional of [[], [{...memoryConfirmation,action_id:"another-action"}]]) {
    ui.agentResponse = {run_id:"memory-run",session_id:"session",status:"needs_confirmation",answer:"等待确认",
      follow_up_questions:[],pending_confirmations:[memoryConfirmation,...additional]};
    ui.agentMessages = [{role:"user",content:"保存测试记忆"},{role:"assistant",content:"等待确认",response:ui.agentResponse}];
    globalThis.fetch = async url => {
      assert(String(url).endsWith("/confirm"));
      return json({status:"completed",action_id:"memory-action",result:{success:true,memory_id:"saved"},
        interaction_receipt:{action_id:"memory-action",status:"settled",decision:{approved:true}}});
    };
    runtime = render();
    await runtime.confirmAgentAction(memoryConfirmation,true);
    assert(ui.agentMessages.every(message => typeof message.content === "string"),"compact confirmation receipts cannot append an undefined answer");
    assert.equal(ui.agentMessages.length,2);
    assert.equal(ui.agentResponse.pending_confirmations.length,additional.length);
    assert.equal(ui.agentResponse.status,additional.length?"needs_confirmation":"completed");
  }
  let stored;
  globalThis.fetch = async (_url,options)=>{stored=JSON.parse(options.body);return json({});};
  const attachmentsUrl=moduleUrl('export const attachmentReferences=()=>[];export const listAttachments=async()=>({attachments:[]});');
  const diagnosticsUrl=moduleUrl('export const recordAgentRenderDiagnostic=()=>{};');
  const conversationServiceUrl=load("src/services/agentConversations.ts",{"./api":apiUrl,
    "./agentAttachments":attachmentsUrl,"../utils/agentConversationTurns":conversationTurnsUrl});
  const {saveAgentConversationRemote}=await import(conversationServiceUrl);
  await saveAgentConversationRemote({sessionId:"unconfirmed",title:"核算",messages:[...initial,
    {role:"user",content:"尚在发送",teamInstruction:localSend},
    {role:"user",content:"发送失败",teamInstruction:{...localSend,status:"failed"}},
    {role:"user",content:"已经确认",teamInstruction:instruction}],response:null});
  assert.deepEqual(stored.messages.map(message=>message.content),[...initial.map(message=>message.content),"已经确认"],"unconfirmed bubbles must not enter server history");
  const conversationHistoryUrl=load("src/hooks/useAgentConversationHistory.ts",{react:reactUrl,
    "../services/api":apiUrl,"../services/agentConversations":conversationServiceUrl,
    "../utils/agentRuntimeState":stateUrl,"../utils/agentRenderDiagnostics":diagnosticsUrl});
  const conversationsUrl=load("src/hooks/useAgentConversations.ts",{react:reactUrl,
    "./useAgentConversationHistory":conversationHistoryUrl,
    "../services/agentTeam":serviceUrl,
    "../utils/agentRenderDiagnostics":diagnosticsUrl,
    "../agent/AgentProgressBar":moduleUrl('export const initialAgentProgress = {};'),
    "../services/api":apiUrl,"../services/agentConversations":conversationServiceUrl,
    "../utils/agentRuntimeState":stateUrl,
    "../utils/agentConversationTurns":conversationTurnsUrl,
    "../utils/agentTeamMessages":teamMessagesUrl,
    "../services/agentAttachments":attachmentsUrl,
    "../utils/agentViewport":moduleUrl('export const isNarrowAgentViewport=()=>false;'),
    "../utils/agentAttachSession":moduleUrl('export const clearAttachSession=()=>{};export const readAttachSession=()=>null;')});
  const {useAgentConversations}=await import(conversationsUrl);
  hooks.values=[]; hooks.effects=[];
  const conversationArgs=new Proxy({authChecked:true,isAuthenticated:true,authUserKey:"one",agentLoading:false,...refs},
    {get:(target,key)=>key in target?target[key]:String(key).startsWith("set")?()=>{}:undefined});
  const renderConversation=()=>{
    hooks.cursor=0;
    const state=useAgentConversations(conversationArgs);
    for(const effect of hooks.layoutEffects.splice(0)) effect();
    return state;
  };
  let conversationState=renderConversation();
  conversationState.setAgentSessionId("source");
  conversationState.setAgentMessages([initial[0],{role:"user",content:"未送达",teamInstruction:{...localSend,status:"failed"}},initial[1]]);
  conversationState=renderConversation();
  let forkCount=0;
  globalThis.fetch=async (_url,options)=>{
    if(options.method==="POST") {
      forkCount++;
      stored=JSON.parse(options.body);
    }
    return json({session_id:"branch",title:"分支",messages:[]});
  };
  await conversationState.forkAgentConversation(1);
  assert.equal(forkCount,0,"unconfirmed sends cannot become branch points");
  await conversationState.forkAgentConversation(2);
  assert.equal(forkCount,1);
  assert.equal(stored.message_index,1,"client-only failed rows must not shift the server's branch index");

  // Reopening a chat observes the existing run and never POSTs a new chat.
  hooks.values = []; hooks.effects = [];
  refs.agentSessionRuntimeRef.current = new Map();
  ui.agentMessages = upsertTeamInstruction(initial, instruction, "预算改为1100元");
  ui.agentResponse = null; ui.agentLoading = false; ui.agentStreaming = false;
  let releaseReplay;
  const replayGate = new Promise(resolve => { releaseReplay = resolve; });
  const reopenRequests = [];
  globalThis.fetch = async url => {
    reopenRequests.push(String(url));
    if (String(url).endsWith("/cancel")) return json({ cancelled: true, run_id: "run" });
    if (String(url).includes("/events?")) { await replayGate; return json({ events, execution: { is_active: false } }); }
    if (String(url).endsWith("/runs/run")) return json(finalResponse);
    throw new Error(`reopening must not create a new run: ${url}`);
  };
  runtime = render();
  const closeObserver = hooks.effects[3]();
  assert.equal(ui.agentLoading, true);
  await runtime.stopAgentRun();
  releaseReplay(); await tick(50); closeObserver();
  assert.equal(ui.agentLoading, false);
  assert.equal(ui.agentMessages.filter(message => message.teamInstruction).length, 1);
  assert.equal(ui.agentMessages[1].teamInstruction.status, "read");
  assert.equal(ui.agentMessages.at(-1).content, "已停止");
  assert(reopenRequests.some(url => url.endsWith("/cancel")));
  assert(!reopenRequests.some(url => url.endsWith("/chat") || url.endsWith("/stream")));

  // A new turn can start after final while the old SSE socket is still closing.
  hooks.values = []; hooks.effects = [];
  refs.agentSessionRuntimeRef.current = new Map();
  ui.agentMessages = []; ui.agentResponse = null; ui.agentLoading = false; ui.agentStreaming = false;
  const sockets = [];
  globalThis.fetch = async url => {
    assert(String(url).endsWith("/stream"), "a completed turn must allow a new normal request");
    return new Response(new ReadableStream({ start(controller) { sockets.push(controller); } }));
  };
  const emit = (index, payload) => sockets[index].enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
  const firstRun = render().runAgent("第一轮");
  await tick(); emit(0, { type: "started", run_id: "first-run", session_id: "session" }); await tick();
  emit(0, { type: "final", response: { run_id: "first-run", session_id: "session", status: "completed", answer: "第一轮回答", follow_up_questions: [] } });
  await tick();
  const secondRun = render().handleAgentSubmit("第二轮");
  await tick(); emit(1, { type: "started", run_id: "second-run", session_id: "session" }); await tick();
  sockets[0].close(); await firstRun; await tick(50);
  assert.equal(ui.agentLoading, true, "old stream cleanup must not clear a newer turn's loading flag");
  assert.equal(ui.agentMessages[2].content, "第二轮");
  assert.equal(refs.agentSessionRuntimeRef.current.get("session").messages[3].runId, "second-run");
  emit(1, { type: "final", response: { run_id: "second-run", session_id: "session", status: "completed", answer: "第二轮回答", follow_up_questions: [] } });
  sockets[1].close(); await secondRun; await tick(50);
  assert.equal(ui.agentMessages.at(-1).content, "第二轮回答");

  const projectionUrl = load("src/components/agent/canvas/projection.ts");
  const { projectCanvas, taskElapsed } = await import(projectionUrl);
  const transportUrl = load("src/components/agent/canvas/transport.ts", { "../../../services/api": apiUrl });
  const { cancelCanvasTask } = await import(transportUrl);
  const planned = event(1, "task_planned", { task_id: "worker", payload_summary: { task_protocol: 1, parent_task_id: "run:supervisor" } });
  let doc = projectCanvas([planned]);
  const store = { getState: () => ({ document: doc, ingest: incoming => { doc = projectCanvas([...doc.events, ...incoming]); }, setAnswer: () => {} }) };
  let calls = 0;
  globalThis.fetch = async url => {
    calls++;
    if (String(url).endsWith("/cancel")) return json({ detail: "本轮已结束" }, 409);
    return json({ events: [event(3, "run_cancelled", { status: "cancelled" })], execution: { is_active: false } });
  };
  await cancelCanvasTask(store, "worker");
  assert.equal(calls, 2, "409 must still fetch the true terminal state");
  assert.equal(doc.tasks.worker.status, "cancelled");
  assert.equal(taskElapsed(doc.tasks.worker, Date.now()), taskElapsed(doc.tasks.worker, Date.now() + 60000), "terminal task clocks must stop");

  globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  hooks.values = []; hooks.cursor = 0; hooks.effects = [];
  doc = projectCanvas([planned]); calls = 0;
  globalThis.fetch = async url => {
    if (++calls === 1) throw new Error("network disconnected");
    if (String(url).includes("/events?")) return json({ events: [event(3, "run_cancelled", { status: "cancelled" })], execution: { is_active: false } });
    return json(finalResponse);
  };
  const { useCanvasReplay } = await import(load("src/components/agent/canvas/useCanvasReplay.ts", {
    react: reactUrl, "../../../services/api": apiUrl, "./transport": transportUrl,
  }));
  useCanvasReplay(store);
  const cleanup = hooks.effects[0]();
  await tick(2100); cleanup();
  assert.equal(doc.tasks.worker.status, "cancelled", "inline canvas must retry a disconnected transport and obtain the terminal state");
  assert.equal(calls, 3);
  const panel = fs.readFileSync("src/components/agent/AgentChatPanel.tsx", "utf8");
  const sendHandler = panel.slice(panel.indexOf("const handleComposerSend"), panel.indexOf("const previewOpen"));
  assert.doesNotMatch(sendHandler, /onStop\(/, "sending must never become a stop action after clearing the composer");
} finally {
  globalThis.fetch = realFetch; globalThis.window = realWindow; globalThis.document = realDocument;
  delete globalThis.__teamTestHooks;
}
console.log("agent instruction, cancellation and canvas recovery tests passed");
