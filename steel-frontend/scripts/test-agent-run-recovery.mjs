import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const recoveryPath = path.join(root, "src", "utils", "agentRunRecovery.ts");
assert.ok(fs.existsSync(recoveryPath), "agent run recovery utility must exist");

const source = fs.readFileSync(recoveryPath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const {
  isTerminalAgentRunEvent,
  mergeAgentRunEvents,
  recoverAgentRun,
  agentRunReplayDelay,
  watchAgentRunVisibility,
} = await import(moduleUrl);

const event = (eventId, seq, phase, status = "running") => ({
  event_id: eventId,
  run_id: "run-1",
  seq,
  actor_type: "supervisor",
  actor_id: "supervisor",
  actor_name: "主智能体",
  phase,
  status,
  title: eventId,
  detail: eventId,
  timestamp: `2026-01-01T00:00:0${seq}.000Z`,
});

const first = event("evt-1", 1, "turn_started");
const second = event("evt-2", 2, "reasoning");
const third = event("evt-3", 3, "run_completed", "completed");

assert.deepEqual(
  mergeAgentRunEvents([second], [first, second, third]).map(item => item.event_id),
  ["evt-1", "evt-2", "evt-3"],
  "replayed events must be deduplicated and ordered by sequence",
);
assert.equal(isTerminalAgentRunEvent(third), true);
assert.equal(isTerminalAgentRunEvent(second), false);
assert.equal(
  isTerminalAgentRunEvent({ ...event("child-failure", 4, "tool_result", "failed"), task_id: "run-1:child" }),
  false,
  "a failed child tool must not terminate the supervisor run",
);

const requestedUrls = [];
const replayedEvents = [];
let eventRequestCount = 0;
const response = (body, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

const recovered = await recoverAgentRun({
  apiBase: "/api-root",
  runId: "run-1",
  afterSeq: 1,
  maxAttempts: 3,
  sleep: async () => {},
  onEvents: events => replayedEvents.push(...events),
  fetcher: async (url) => {
    requestedUrls.push(url);
    if (url.includes("/events?")) {
      eventRequestCount += 1;
      if (eventRequestCount === 1) {
        return response({
          run_id: "run-1",
          next_after_seq: 2,
          has_more: false,
          events: [second, second],
        });
      }
      return response({
        run_id: "run-1",
        next_after_seq: 3,
        has_more: false,
        events: [third],
      });
    }
    if (eventRequestCount === 1) return response({ detail: "not persisted yet" }, false, 404);
    return response({
      run_id: "run-1",
      session_id: "session-1",
      status: "completed",
      answer: "恢复后的最终答案",
      follow_up_questions: [],
      agentEvents: [first, second, third],
    });
  },
});

assert.deepEqual(replayedEvents.map(item => item.event_id), ["evt-2", "evt-3"]);
assert.equal(recovered.lastSeq, 3);
assert.equal(recovered.response.answer, "恢复后的最终答案");
const eventUrls = requestedUrls.filter(url => url.includes("/events?"));
assert.match(eventUrls[0], /after_seq=1/);
assert.match(eventUrls[1], /after_seq=2/);
assert.equal(eventUrls.length, 2);

let terminalEventRequests = 0;
let terminalRunRequests = 0;
const terminalRun = await recoverAgentRun({
  apiBase: "/api-root",
  runId: "terminal-run",
  maxAttempts: 5,
  pollDelaysMs: [0, 0, 0, 0, 0],
  sleep: async () => {},
  fetcher: async (url) => {
    if (url.includes("/events?")) {
      terminalEventRequests += 1;
      return response({
        run_id: "terminal-run",
        next_after_seq: 4,
        has_more: false,
        events: [event("evt-terminal", 4, "error", "failed")],
      });
    }
    terminalRunRequests += 1;
    return response({ detail: "not persisted yet" }, false, 404);
  },
});

assert.equal(terminalEventRequests, 5, "terminal event may precede persisted final");
assert.equal(terminalRunRequests, 5, "retry final persistence within the bounded budget");
assert.equal(terminalRun.attempts, 5, "recovery must stay bounded");
assert.match(terminalRun.error, /运行已结束/);

for (const phase of ["finalizing", "recovering", "cancelling"]) {
  let snapshotReads = 0;
  const settled = await recoverAgentRun({
    apiBase: "", runId: "run-1", maxAttempts: 3, sleep: async () => {},
    fetcher: async url => {
      if (url.includes("/events?")) return response({ events: [third], is_active: true, has_more: false });
      snapshotReads++;
      return response(snapshotReads === 1
        ? { run_id: "run-1", status: "completed", answer: "尚未结算的旧快照",
            execution: { status: "running", phase, is_active: true, response_ready: false } }
        : { run_id: "run-1", status: "cancelled", answer: "已停止",
            execution: { status: "cancelled", phase: "finished", is_active: false, response_ready: true } });
    },
  });
  assert.equal(snapshotReads, 2, "the lease ledger must settle before a snapshot is committed to chat");
  assert.equal(settled.response.answer, "已停止");
  assert.equal(settled.active, false);
}

let visibilityListener = null;
const visibilityTarget = {
  visibilityState: "hidden",
  addEventListener(type, listener) {
    if (type === "visibilitychange") visibilityListener = listener;
  },
  removeEventListener(type, listener) {
    if (type === "visibilitychange" && visibilityListener === listener) visibilityListener = null;
  },
};
let visibleFlushes = 0;
let visibilityRecoveries = 0;
let releaseVisibilityRecovery;
const visibilityRecovery = new Promise(resolve => {
  releaseVisibilityRecovery = resolve;
});
const removeVisibilityWatcher = watchAgentRunVisibility({
  target: visibilityTarget,
  getRunId: () => "run-1",
  getAfterSeq: () => 7,
  onVisible: () => { visibleFlushes += 1; },
  recover: async (runId, afterSeq) => {
    assert.equal(runId, "run-1");
    assert.equal(afterSeq, 7);
    visibilityRecoveries += 1;
    await visibilityRecovery;
  },
});
assert.equal(typeof visibilityListener, "function", "visibility recovery must register a listener");
visibilityListener();
assert.equal(visibleFlushes, 0, "hidden pages must not trigger replay");
visibilityTarget.visibilityState = "visible";
visibilityListener();
visibilityListener();
await Promise.resolve();
assert.equal(visibleFlushes, 2, "each visible transition must flush pending UI state");
assert.equal(visibilityRecoveries, 1, "visibility replay must avoid concurrent duplicate recovery");
releaseVisibilityRecovery();
await Promise.resolve();
removeVisibilityWatcher();
assert.equal(visibilityListener, null, "visibility recovery must remove its listener");

console.log("agent run recovery checks passed");


for (const pendingStatus of ["running", "pending", ""]) {
  let reads = 0;
  const lateFinal = await recoverAgentRun({
    apiBase: "", runId: "run-1", maxAttempts: 3, sleep: async () => {},
    fetcher: async url => {
      if (url.includes("/events?")) return response({ events: [third], has_more: false });
      reads++;
      return response(reads === 1
        ? { run_id: "run-1", status: pendingStatus, answer: "", trace_id: null }
        : { run_id: "run-1", status: "completed", answer: "核验后的正文", trace_id: "real-trace" });
    },
  });
  assert.equal(reads, 2);
  assert.equal(lateFinal.response.answer, "核验后的正文");
  assert.equal(lateFinal.response.trace_id, "real-trace");
}
const activeRecovery = await recoverAgentRun({
  apiBase: "", runId: "run-1", maxAttempts: 1,
  fetcher: async url => response(url.includes("/events?") ? { events: [] }
    : { run_id: "run-1", status: "running", answer: "", trace_id: null }),
});
assert.equal(activeRecovery.response, null, "visibility recovery must not commit an active empty snapshot");
console.log("active snapshot and delayed final persistence regressions passed");

let liveSnapshotReads = 0;
const live = await recoverAgentRun({apiBase:"",runId:"active-run",maxAttempts:1,
  fetcher:async url=>{
    if(url.includes("/events?"))return response({events:[first],execution:{is_active:true},has_more:false});
    liveSnapshotReads++;
    return response({run_id:"active-run",status:"running"});
  }});
assert.equal(liveSnapshotReads,0,"active replay must not wait for a final-snapshot read");
assert.equal(live.events.length,1);
assert.equal(live.error,"");

let backlogSnapshotReads = 0;
const backlog = await recoverAgentRun({apiBase:"",runId:"active-run",maxAttempts:1,
  fetcher:async url=>{
    if(url.includes('/events?'))return response({events:[first],has_more:true});
    backlogSnapshotReads++;
    throw new Error('A final-snapshot request must not block the next event page');
  }});
assert.equal(backlogSnapshotReads,0);
assert.equal(backlog.hasMore,true);
assert.equal(agentRunReplayDelay(backlog),0,'an available next page needs no idle wait');
assert(agentRunReplayDelay(live)<500,'new output should be fetched in smaller batches');
assert(agentRunReplayDelay({...live,events:[]})>=1000,'idle runs should avoid busy polling');
assert.equal(agentRunReplayDelay(live,false),2000,'background tabs keep the slower cadence');
assert.equal(agentRunReplayDelay({...live,active:false}),2000,'final snapshot retry budget stays unchanged');
