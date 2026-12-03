import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

function moduleUrl(file, dependencies = {}) {
  let source = fs.readFileSync(file, "utf8");
  for (const [path, url] of Object.entries(dependencies)) source = source.replace(`"${path}"`, `"${url}"`);
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
  return `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
}
const replayModule = moduleUrl(
  "src/components/agent/replay/replayTimeline.ts", {
    "../../../utils/agentRunDuration": moduleUrl("src/utils/agentRunDuration.ts"),
    "../../../utils/agentTeamMessages": moduleUrl("src/utils/agentTeamMessages.ts"),
  },
);
const { buildReplayTimeline, replayEntryAt, advanceReplayScroll, replayScrollRemaining } = await import(replayModule);
const { buildDemoSteps, buildDemoPlayback, demoPositionAt, demoFrameAt, advanceDemoPlayback, positionDemoViewport } = await import(moduleUrl("src/components/agent/replay/demoTimeline.ts", {
  "../canvas/projection": moduleUrl("src/components/agent/canvas/projection.ts"),
  "./replayTimeline": replayModule,
}));
const epoch = Date.parse("2026-11-19T11:00:00Z");
const runId = "saved-run";
const event = (seq, duration, phase, detail = "") => ({
  event_id: `event-${seq}`, run_id: runId, seq, timestamp: new Date(epoch + duration).toISOString(), phase, detail,
});
const instruction = { role: "user", content: "补问", teamInstruction: {
  run_id: runId, message_id: "instruction", status: "read", seq: 2, timestamp: new Date(epoch + 650).toISOString(),
} };
const timeline = buildReplayTimeline([
  { role: "user", content: "第一轮提问" },
  instruction,
  { role: "assistant", runId, content: "第一段\n\n最后一行", agentEvents: [
    event(1, 0, "run_started"), event(3, 1000, "answer_started"),
    event(4, 1100, "answer_delta", "第一段\n\n"), event(5, 1700, "answer_delta", "最后一行"),
    event(6, 1900, "run_completed"),
  ] },
  { role: "user", content: "第二轮提问" },
  { role: "assistant", content: "旧记录第一段\n\n旧记录最后一行" },
]);
const [first, answer, second, legacy] = timeline.entries;
assert.equal(first.source.content, "第一轮提问");
assert.equal(timeline.instructions.get("saved-run:instruction"), instruction);
assert.equal(answer.events[1].phase, "user_instruction");
assert.equal(replayEntryAt(answer, answer.at + 649).eventCount, 1);
assert.equal(replayEntryAt(answer, answer.at + 650).eventCount, 2);
assert.equal(replayEntryAt(answer, answer.at + 1099).answerLength, 0);
assert.equal(answer.answer.slice(0, replayEntryAt(answer, answer.at + 1100).answerLength), "第一段\n\n");
assert.equal(replayEntryAt(answer, answer.at + 1700).answerLength, answer.answer.length);
assert.equal(replayEntryAt(answer, answer.at + 1700).done, false);
assert.equal(replayEntryAt(answer, answer.end).done, true);
assert.ok(second.at > answer.end);
assert.ok(legacy.reveals[0].time < legacy.reveals[1].time);
assert.equal(replayEntryAt(legacy, timeline.duration).answerLength, legacy.answer.length);
const [supervisor] = buildReplayTimeline([{ role: "assistant", runId, content: "先前已输出\n\n完整报告", agentEvents: [
  event(1, 0, "run_started"),
  { ...event(2, 900, "assistant_message", "先前已输出"), payload_summary: { is_delta: true } },
  event(3, 1000, "answer_started"),
  { ...event(4, 1200, "assistant_message", "先前已输出\n\n完整报告"), status: "completed", payload_summary: { is_final_answer: true } },
  event(5, 1300, "run_completed"),
] }]).entries;
assert.equal(replayEntryAt(supervisor, 1100).answerLength, "先前已输出".length);
assert.ok(replayEntryAt(supervisor, 1200).answerLength < supervisor.answer.length);
assert.equal(replayEntryAt(supervisor, supervisor.end).answerLength, supervisor.answer.length);
const [streamed] = buildReplayTimeline([{ role: "assistant", runId, content: "第一段\n\n最后一行", agentEvents: [
  event(1, 0, "run_started"),
  { ...event(2, 900, "assistant_message", "第一段\n\n"), payload_summary: { is_delta: true } },
  { ...event(3, 1500, "assistant_message", "最后一行"), payload_summary: { is_delta: true } },
  event(4, 1700, "run_completed"),
] }]).entries;
assert.equal(replayEntryAt(streamed, 900).answerLength, "第一段\n\n".length);
assert.equal(replayEntryAt(streamed, 1500).answerLength, streamed.answer.length);
assert.equal(replayEntryAt(streamed, streamed.end).done, true);
assert.deepEqual(buildDemoSteps(timeline).map(step => step.kind), ["input", "answer", "input", "answer"]);
const demo = buildDemoSteps(buildReplayTimeline([
  { role: "user", content: "整理检验记录" },
  { role: "assistant", content: "已收到，先安排复核。" },
  { role: "assistant", runId, content: "完整答复", agentEvents: [
    { ...event(1, 0, "agent_started"), task_id: "main", actor_id: "supervisor", actor_type: "agent" },
    event(2, 400, "reasoning", "过程文字"),
    { ...event(3, 1200, "dag_planned"), task_id: "main", status: "completed",
      payload_summary: { tasks: [{ task_id: "review", receiver_agent_id: "reviewer" }] } },
    { ...event(4, 2200, "task_finished"), task_id: "review", status: "completed" },
    { ...event(5, 2600, "run_completed"), status: "completed" },
  ] },
  { role: "user", content: "再确认记录编号" },
  { role: "assistant", content: "记录编号是 17。" },
]));
assert.deepEqual(demo.map(step => step.kind), ["input", "canvas", "answer", "input", "answer"]);
assert.equal(demo[1].start, 1200);
assert.equal(demo[1].end, 2600);
assert.equal(demo[2].entry.answer, "完整答复");
assert.equal(demo[4].entry.answer, "记录编号是 17。");
const demoPlayback = buildDemoPlayback(demo, 1);
const sending = demoFrameAt(demoPlayback, demoPositionAt(demoPlayback, 650));
assert.equal(sending.input, "sending");
const approachingCanvas = demoFrameAt(demoPlayback, demoPositionAt(demoPlayback, 990));
assert.equal(approachingCanvas.index, 1);
assert.equal(approachingCanvas.transition, .5);
const demoViewport = { firstElementChild: { lastElementChild: { offsetTop: 800 } }, scrollHeight: 2400, clientHeight: 800, scrollTop: 0 };
assert.equal(positionDemoViewport(demoViewport, approachingCanvas), true);
assert.equal(demoViewport.scrollTop, 400);
const canvasTiming = demoPlayback.timings[1];
const completedCanvas = demoFrameAt(demoPlayback, { index: 1, elapsed: canvasTiming.readAt });
assert.equal(completedCanvas.eventCount, demo[1].entry.events.length);
const answerPosition = { index: 2, elapsed: demoPlayback.timings[2].readAt };
assert.deepEqual(advanceDemoPlayback(demoPlayback, answerPosition, demoViewport, 1000), { position: answerPosition, scrolled: true });
assert.equal(demoViewport.scrollTop, 860);
const fastDemo = buildDemoPlayback(demo, 40);
assert.equal(fastDemo.timings[1].transition, canvasTiming.transition);
assert.equal(fastDemo.timings[1].readAt - fastDemo.timings[1].transition, 850);
const viewport = { scrollHeight: 2200, clientHeight: 800, scrollTop: 0 };
assert.equal(advanceReplayScroll(viewport, 1000), true);
assert.equal(viewport.scrollTop, 460);
advanceReplayScroll(viewport, 5000);
assert.equal(replayScrollRemaining(viewport), 0);
assert.equal(advanceReplayScroll(viewport, 20), false);
console.log("agent history replay timing, demo stages, full answer and scroll tests passed");

if (process.argv[2]) {
  const fixture = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const { before, catchup, history, response, initial, resumed, task_ids: [producerId, reviewId] } = fixture;
  const { run_id: recoveredRunId } = response;
  const projection = moduleUrl("src/components/agent/canvas/projection.ts");
  const { createCanvasStore } = await import(moduleUrl("src/components/agent/canvas/store.ts", {
    "./projection": projection,
    "zustand/vanilla": import.meta.resolve("zustand/vanilla"),
  }));
  const { projectCanvas } = await import(projection);
  const { taskProcessRows } = await import(moduleUrl("src/components/agent/canvas/detail.ts"));
  const { recoverAgentRun } = await import(moduleUrl("src/utils/agentRunRecovery.ts"));
  const { fetchCanvasEvents } = await import(moduleUrl("src/components/agent/canvas/transport.ts", {
    "../../../services/api": `data:text/javascript,${encodeURIComponent('export const API_BASE = ""')}`,
  }));
  const runPath = `/api/agent/runs/${recoveredRunId}`;
  const fetchHistory = async input => {
    const url = new URL(String(input), "https://agent.test");
    if (url.pathname === runPath) return Response.json(response);
    assert.equal(url.pathname, runPath + "/events");
    const cursor = Number(url.searchParams.get("after_seq"));
    if (cursor === 0) return Response.json(history);
    assert.equal(cursor, before.next_after_seq);
    return Response.json(catchup);
  };

  const live = createCanvasStore(recoveredRunId);
  for (const event of initial) live.getState().ingest([event]);
  const waiting = live.getState().document;
  assert.equal(waiting.tasks[producerId].status, "running");
  assert.equal(waiting.tasks[reviewId].status, "waiting");
  assert.deepEqual(waiting.tasks[reviewId].dependsOn, [producerId]);
  for (const event of resumed) live.getState().ingest([event]);
  const completed = live.getState().document;
  assert.deepEqual(completed.order.filter(id => completed.tasks[id].parentId), [producerId, reviewId]);
  assert.equal(completed.runStatus, "completed");
  assert.equal(completed.tasks[producerId].status, "completed");
  assert.deepEqual(taskProcessRows(completed.tasks[producerId])
    .filter(row => row.kind === "tool").map(row => [row.toolName, row.status]), [["get_job_status", "completed"]]);
  assert.equal(completed.tasks[reviewId].status, "completed");
  assert.deepEqual(completed.tasks[reviewId].result.outputs, { record: "archive-job-17", review: "verified" });
  assert.equal(completed.tasks[reviewId].qualityStatus, "passed");
  assert.equal(completed.tasks[reviewId].result.validation_results.delivery_quality.dimensions.values, "passed");

  const reconnected = createCanvasStore(recoveredRunId);
  reconnected.getState().ingest(before.events);
  const recovered = await recoverAgentRun({
    apiBase: "", runId: recoveredRunId, afterSeq: reconnected.getState().document.cursor,
    fetcher: fetchHistory, maxAttempts: 1,
    onEvents: events => reconnected.getState().ingest(events),
  });
  assert.equal(recovered.response?.answer, "已收齐真实结果");
  reconnected.getState().ingest(recovered.response.agentEvents);
  assert.deepEqual(reconnected.getState().document, completed, "reconnection retains the original tasks and tool result");

  const originalFetch = globalThis.fetch;
  let saved;
  try {
    globalThis.fetch = fetchHistory;
    saved = await fetchCanvasEvents(recoveredRunId, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(saved.execution.status, "completed");
  assert.equal(saved.execution.response_ready, true);
  assert.deepEqual(projectCanvas(saved.events), completed, "a refreshed canvas agrees with the live stream");
  const [replay] = buildReplayTimeline([{ role: "assistant", runId: recoveredRunId,
    content: response.answer, agentEvents: saved.events, response }]).entries;
  const end = replayEntryAt(replay, replay.end);
  assert.equal(end.answerLength, response.answer.length);
  assert.deepEqual(projectCanvas(replay.events.slice(0, end.eventCount)), completed,
    "history playback reaches the same canvas and verified output");
  console.log("live, reconnected, refreshed and replayed canvases agree on the recovered run");
}

const { applyReplayPlaybackRate } = await import(moduleUrl("src/components/agent/replay/replayAnimation.ts"));
const rateAnimations = [{ playbackRate: 1 }, { playbackRate: 1 }];
const rateRoot = { getAnimations: options => options && options.subtree === true ? rateAnimations : [] };
assert.equal(applyReplayPlaybackRate(rateRoot, 8), 2);
assert.deepEqual(rateAnimations.map(item => item.playbackRate), [8, 8]);
console.log("replay animations follow the playback rate");
