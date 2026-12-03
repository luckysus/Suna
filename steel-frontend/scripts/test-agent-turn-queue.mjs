import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { setImmediate } from "node:timers/promises";

const url = source => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const react = url(`
  export const useCallback=fn=>fn;
  export const useRef=value=>{const h=globalThis.queueHooks,i=h.cursor++;return h.values[i]??={current:value};};
  export const useState=value=>{const h=globalThis.queueHooks,i=h.cursor++;if(!(i in h.values))h.values[i]=value;
    return [h.values[i],next=>{h.values[i]=typeof next==='function'?next(h.values[i]):next;}];};
  export const useEffect=(effect,deps)=>{const h=globalThis.queueHooks,i=h.cursor++,old=h.effects[i];
    if(!old||deps.some((value,index)=>value!==old.deps[index])){old?.cleanup?.();h.effects[i]={deps,cleanup:effect()};}};
`);
const dependencies = {
  react,
  "../services/api": url('export const API_BASE="";'),
  "../services/agentConversations": url('export const normalizeAgentConversation=x=>({...x,sessionId:x.session_id});'),
};
let source = ts.transpileModule(fs.readFileSync("src/hooks/useAgentTurnQueue.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 },
}).outputText;
source = source.replace(/from "([^"]+)"/g, (_, name) => `from "${dependencies[name]}"`);
const { useAgentTurnQueue } = await import(url(source));
const original = { fetch: globalThis.fetch, window: globalThis.window, document: globalThis.document };
let nextTimer = 0;
const timers = new Map();
globalThis.window = { setTimeout: fn => { timers.set(++nextTimer, fn); return nextTimer; }, clearTimeout: id => timers.delete(id) };
globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
const settle = async () => { await setImmediate(); await setImmediate(); };
let props, api, snapshots, errors;
function mount() {
  globalThis.queueHooks = { values: [], effects: [], cursor: 0 };
  props = { sessionId: "session", busy: true, currentRunId: "original" };
  snapshots = []; errors = [];
  render();
}
function render() {
  queueHooks.cursor = 0;
  api = useAgentTurnQueue(props.sessionId, props.busy, props.currentRunId, item => snapshots.push(item), error => errors.push(error));
  return api;
}
function unmount() { queueHooks.effects.forEach(effect => effect?.cleanup?.()); }
let rows = [], posts = [], release, failNext = false, loseAck = false, historyReady = true;
globalThis.fetch = async (target, init = {}) => {
  if (target === "/api/agent/queue") {
    const body = JSON.parse(init.body); posts.push(body);
    if (failNext) { failNext = false; throw new Error("connection lost"); }
    if (loseAck) {
      rows.push({ queue_id: "accepted", request_id: body.client_request_id, session_id: body.session_id,
        message: body.message, status: "queued", run_id: "accepted-run", position: 2 });
      await new Promise(resolve => { release = resolve; });
      loseAck = false; throw new Error("ack lost");
    }
    await new Promise(resolve => { release = resolve; });
    rows.push({ queue_id: "queued-1", request_id: body.client_request_id, session_id: body.session_id,
      message: body.message, status: "queued", run_id: "next-run", position: 1 });
    return json(rows.at(-1));
  }
  if (target.endsWith("/cancel")) { rows[0].status = "cancelled"; return json({ status: "cancelled" }); }
  if (target.includes("/conversations/")) return json({ session_id: "session", title: "会话",
    messages: [{ role: "assistant", content: "", runId: historyReady ? rows.at(-1)?.run_id : "original" }], response: null });
  return json(rows);
};
try {
  mount(); await settle();
  let ids = 0;
  const request = { session_id: "session", message: "下一轮问题", chat_mode: "agent" };
  const sent = api.enqueue(request, () => `key-${++ids}`);
  assert.equal(render().items[0].status, "sending", "queued text must appear before HTTP acknowledgment");
  document.dispatchEvent(new Event("visibilitychange")); await settle(); render();
  assert.equal(api.items[0].status, "sending", "a queue poll cannot erase a send still awaiting acknowledgment");
  assert.equal(await api.enqueue(request, () => `key-${++ids}`), false, "double click must not submit twice");
  assert.equal(posts.length, 1);
  release(); assert.equal(await sent, true); render(); await settle(); render();
  assert.equal(api.items[0].status, "queued");
  assert.equal(api.sending, false);
  await api.cancel("queued-1"); render(); await settle(); render();
  assert.equal(api.items[0].status, "cancelled");

  failNext = true;
  assert.equal(await api.enqueue(request, () => `key-${++ids}`), false);
  const retry = api.enqueue(request, () => `key-${++ids}`);
  assert.equal(posts.at(-1).client_request_id, posts.at(-2).client_request_id, "lost ACK retries keep the same request identity");
  release(); await retry;
  loseAck = true;
  const errorCount = errors.length;
  const acknowledgedSend = api.enqueue({ ...request, message: "回执丢失测试" }, () => `key-${++ids}`);
  document.dispatchEvent(new Event("visibilitychange")); await settle(); render();
  assert.equal(api.items.at(-1).queue_id, "accepted");
  release(); assert.equal(await acknowledgedSend, true, "a server-confirmed send stays accepted after a lost POST acknowledgment");
  assert.equal(errors.length, errorCount);
  unmount();

  rows = [{ queue_id: "restored", session_id: "session", status: "running", run_id: "background-run", position: 1 }];
  historyReady = false;
  mount(); props.busy = false; render(); await settle(); render();
  assert.equal(api.items[0].queue_id, "restored", "refresh must restore the durable queue");
  assert.equal(snapshots.length, 0, "a queue claim must not mistake the previous turn for the new run");
  historyReady = true;
  document.dispatchEvent(new Event("visibilitychange")); await settle(); render();
  assert.equal(snapshots.length, 1, "a server-started turn must restore its conversation without another POST");
  assert.equal(posts.length, 4);
  unmount();

  let releaseOld;
  globalThis.fetch = (target) => target.includes("/sessions/session/")
    ? new Promise(resolve => { releaseOld = resolve; }) : Promise.resolve(json([]));
  mount(); props.sessionId = "another-session"; render(); await settle();
  releaseOld(json([{ queue_id: "old", session_id: "session", status: "queued", position: 1 }]));
  await settle(); render();
  assert.deepEqual(api.items, [], "late queue responses cannot enter another session");
  assert.equal(snapshots.length, 0);
  unmount();
  rows = [{queue_id:"editable",request_id:"stable",session_id:"session",message:"原问题",status:"queued",run_id:"later-run",position:1,revision:"v1"}];
  let mutations = 0, loseMutationAck = false;
  globalThis.fetch = async (target, init = {}) => {
    if (init.method === "PATCH") {
      mutations++; const body = JSON.parse(init.body);
      assert.equal(body.revision,"v1");
      rows = [{...rows[0],message:body.message,revision:"v2"}];
      return json(rows[0]);
    }
    if (target.endsWith("/steer") || target.endsWith("/side-chat")) {
      mutations++;
      const side = target.endsWith("/side-chat");
      rows = [{...rows[0],status:side?"side_chat":"steered",resolution:side
        ? {session_id:"side",context_message_count:2} : {run_id:"original",message_id:"real-instruction"}}];
      if (loseMutationAck) throw new Error("response lost");
      return json(rows[0].resolution);
    }
    return json(rows);
  };
  mount(); await settle(); render();
  assert((await api.mutate(api.items[0],"edit",{message:"编辑后的问题"})).message === "编辑后的问题");
  render(); await settle(); render();
  assert.equal(api.items[0].revision,"v2");
  loseMutationAck = true;
  assert.equal((await api.mutate(api.items[0],"steer",{run_id:"original"})).message_id,"real-instruction","lost steering acknowledgments recover their actual receipt");
  render(); assert.equal(api.items[0].status,"steered");
  assert.deepEqual(errors,[]);
  rows = [{...rows[0],status:"queued",resolution:undefined}];
  document.dispatchEvent(new Event("visibilitychange")); await settle(); render();
  assert.equal((await api.mutate(api.items[0],"side-chat")).session_id,"side");
  render(); assert.equal(api.items[0].status,"side_chat");
  assert.equal(mutations,3);
  unmount();
  console.log("agent queue checks passed — optimistic sends, deduplication, retries, cancel, refresh, background dispatch and session isolation");
} finally {
  globalThis.fetch = original.fetch; globalThis.window = original.window; globalThis.document = original.document;
  delete globalThis.queueHooks;
}
