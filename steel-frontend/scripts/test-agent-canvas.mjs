import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
const source = fs.readFileSync("src/components/agent/canvas/projection.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
const { projectCanvas, safeCanvasData, statusLabels, taskDisplayStatus, taskElapsed } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const event = (seq, task, phase, status, payload = {}, actor = "worker") => ({
  event_id: `e${seq}`, run_id: "run", seq, task_id: task, actor_type: "agent", actor_id: actor,
  actor_name: actor === "supervisor" ? "主智能体" : "工作成员", phase, status, title: phase,
  detail: "任务细节", timestamp: `2026-10-18T10:00:${String(seq).padStart(2, "0")}.000Z`, payload_summary: payload,
});
const samples = [
  event(1, "parent", "agent_started", "running", { task_protocol: 1, member_id: "supervisor", parent_task_id: null }, "supervisor"),
  event(2, "a", "task_planned", "queued", { task_protocol: 1, member_id: "worker", parent_task_id: "parent", objective: "查找证据" }),
  event(3, "b", "task_planned", "waiting", { task_protocol: 1, member_id: "worker", parent_task_id: "parent", objective: "汇总" }),
  { ...event(4, "parent", "dag_planned", "completed", { tasks: [{ task_id: "a", receiver_agent_id: "worker", depends_on: [], objective: "查找证据" }, { task_id: "b", receiver_agent_id: "worker", depends_on: ["a"], objective: "汇总" }] }, "supervisor") },
  event(5, "a", "agent_started", "running", { task_protocol: 1, parent_task_id: "parent", input: { user_query: "问题" }, model: { model_name: "example" } }),
  { ...event(6, "a", "tool_result", "failed"), tool_name: "lookup" },
  event(7, "a", "task_finished", "completed", { task_protocol: 1, result: { answer: "查得证据", evidence_refs: ["source1"] } }),
  event(8, "b", "agent_started", "running", { task_protocol: 1, parent_task_id: "parent" }),
  event(9, "b", "task_finished", "needs_confirmation", { result: { answer: "确认前已整理的结果", confirmation_action_ids: ["approval"] } }),
  event(10, null, "run_completed", "needs_confirmation", {}, "supervisor"),
];
let doc;
for (let i = 1; i <= samples.length; i++) {
  doc = projectCanvas(samples.slice(0, i), doc);
  assert.deepEqual(doc, projectCanvas(samples.slice(0, i)), "streaming and historical projection must agree");
}
assert.equal(projectCanvas(samples, doc), doc, "unchanged events preserve the snapshot");
assert.deepEqual(doc.order, ["parent", "a", "b"]);
const inheritedPlan = [samples[0],
  event(2, "parent", "team_plan_continued", "completed", { tasks: [
    { task_id: "old-source", source_run_id: "prior", graph_id: "old", status: "completed", quality_status: "passed", receiver_agent_id: "writer", depends_on: [] },
    { task_id: "old-review", source_run_id: "prior", graph_id: "old", status: "completed", receiver_agent_id: "reviewer", depends_on: ["old-source"] },
  ] }, "supervisor"),
  event(3, "parent", "dag_planned", "completed", { tasks: [{ task_id: "new", receiver_agent_id: "worker", depends_on: ["old-review"] }] }, "supervisor"),
  event(4, "new", "task_finished", "completed", { result: { quality_status: "passed" } }),
  event(5, null, "run_completed", "completed", {}, "supervisor"),
];
const continuedPlan = inheritedPlan.reduce((projection, _, index) => projectCanvas(inheritedPlan.slice(0, index + 1), projection), undefined);
assert.deepEqual(continuedPlan, projectCanvas(inheritedPlan));
assert.equal(continuedPlan.tasks["old-source"].sourceRunId, "prior");
assert.equal(continuedPlan.tasks["old-source"].status, "completed");
assert.equal(continuedPlan.tasks["old-source"].qualityStatus, "passed");
assert.ok(continuedPlan.links.some(link => link.source === "old-source" && link.target === "old-review"));
assert.ok(continuedPlan.links.some(link => link.source === "old-review" && link.target === "new"));
const inlineWorkers = projectCanvas([
  event(1, "one", "task_planned", "queued", { task_protocol: 1, member_id: "one", member_name: "临时核算员", parent_task_id: "parent" }, "one"),
  event(2, "two", "task_planned", "queued", { task_protocol: 1, member_id: "materials_design_agent", member_name: "候选审查员", parent_task_id: "parent" }, "materials_design_agent"),
  event(3, "parent", "dag_planned", "completed", { tasks: [{ task_id: "one", receiver_agent_id: "one" }, { task_id: "two", receiver_agent_id: "materials_design_agent" }] }, "supervisor"),
  { ...event(4, "two", "agent_started", "running", { task_protocol: 1 }, "materials_design_agent"), actor_name: "候选审查员" },
  { ...event(5, "two", "tool_result", "completed", {}, "materials_design_agent"), tool_name: "calculate_material_metrics" },
]);
assert.equal(inlineWorkers.tasks.one.name, "临时核算员", "queued workers retain their role while the DAG arrives");
assert.equal(inlineWorkers.tasks.two.name, "候选审查员", "template IDs do not overwrite a task-local role");
assert.equal(doc.tasks.a.status, "completed");
assert.equal(doc.tasks.b.status, "awaiting_confirmation");
const continuationEvents = [
  event(1, "parent", "agent_started", "running", { task_protocol: 1, member_id: "supervisor", parent_task_id: null }, "supervisor"),
  event(2, "lead", "task_planned", "queued", { task_protocol: 1, member_id: "lead", member_name: "小组主管", parent_task_id: "parent", objective: "旧任务" }),
  event(3, "lead", "task_finished", "completed", { task_protocol: 1, result: { answer: "首轮缺失" } }),
  event(4, "lead:recall:one", "task_planned", "queued", { task_protocol: 1, member_id: "lead", member_name: "小组主管", parent_task_id: "parent", objective: "续做", source_task_id: "lead", continuation_index: 1 }),
  event(5, "lead:recall:one", "agent_started", "running", { task_protocol: 1, parent_task_id: "parent" }),
  event(6, "child", "task_planned", "queued", { task_protocol: 1, member_id: "jia", parent_task_id: "lead:recall:one" }),
  event(7, "lead:recall:one", "task_finished", "completed", { task_protocol: 1, result: { answer: "最终结果" } }),
];
let continued;
for (let i = 1; i <= continuationEvents.length; i++) {
  continued = projectCanvas(continuationEvents.slice(0, i), continued);
  assert.deepEqual(continued, projectCanvas(continuationEvents.slice(0, i)), "continuation folds identically live and on replay");
}
assert.deepEqual(continued.order, ["parent", "lead", "child"], "a continued worker keeps one seat node");
assert.equal(continued.tasks.lead.continuationTaskId, "lead:recall:one");
assert.equal(continued.tasks.child.parentId, "lead", "children of the continuation attach to the original seat");
assert.equal(continued.tasks.lead.status, "completed");
assert.equal(continued.tasks.lead.result.answer, "最终结果");
assert.equal(continued.links.filter(link => link.kind === "delegation").length, 2);
const legacyContinued = projectCanvas(continuationEvents.map(item => item.phase === "task_planned" && item.task_id === "lead:recall:one"
  ? { ...item, payload_summary: { ...item.payload_summary, source_task_id: "", worker_id: "lead" } } : item));
assert.deepEqual(legacyContinued.order, ["parent", "lead", "child"], "existing runs fold by worker_id");
const awaiting = projectCanvas([...samples.slice(0, 6), samples[9]]);
assert.equal(awaiting.runStatus, "needs_confirmation");
assert.equal(awaiting.tasks.a.status, "running", "ending a stream to wait for approval preserves active tasks");
assert.equal(awaiting.tasks.b.status, projectCanvas(samples.slice(0, 6)).tasks.b.status);
assert.equal(awaiting.endedAt, samples[9].timestamp, "the waiting time is excluded from the current attempt");
const refusal = event(11, null, "run_cancelled", "cancelled", { attempt_ended_at: samples[9].timestamp }, "supervisor");
const refused = projectCanvas([...samples, refusal], doc);
assert.deepEqual(refused, projectCanvas([...samples, refusal]), "replay and incremental cancellation agree");
assert.equal(refused.runStatus, "cancelled");
assert.equal(refused.endedAt, samples[9].timestamp);
assert.equal(refused.tasks.a.status, "completed");
assert.equal(refused.tasks.b.status, "cancelled", "a settled refusal clears the waiting worker state");
assert.equal(doc.tasks.a.input.user_query, "问题");
assert.equal(doc.tasks.a.result.answer, "查得证据");
assert.deepEqual(doc.tasks.a.result.evidence_refs, ["source1"]);
assert.equal(doc.links.filter(e => e.kind === "dependency").length, 1);
assert.equal(doc.links.filter(e => e.kind === "delegation").length, 2);
const toolFailure = projectCanvas(samples.slice(0, 6));
assert.equal(toolFailure.tasks.a.status, "running", "a failed tool may be corrected and must not finish its agent");
assert.equal(toolFailure.topology, projectCanvas(samples.slice(0, 7)).topology);
assert.equal(toolFailure.links, projectCanvas(samples.slice(0, 7), toolFailure).links, "content-only events do not trigger a layout");
assert.deepEqual(projectCanvas([...samples].reverse().concat(samples)), doc, "out-of-order and repeated events are idempotent");
const cancelled = projectCanvas([...samples, event(11, "b", "task_finished", "cancelled", { task_protocol: 1, parent_task_id: "parent" })]);
assert.equal(cancelled.tasks.b.status, "cancelled");
assert.equal(cancelled.tasks.b.result.answer, "确认前已整理的结果", "stopping a pending action preserves its partial result");
const interrupted = projectCanvas([...samples.slice(0, 6), event(7, null, "run_failed", "failed")]);
assert.equal(interrupted.tasks.a.status, "interrupted");
assert.equal(interrupted.tasks.b.status, "interrupted");
const legacy = projectCanvas([
  event(1, "parent", "agent_started", "running", {}, "supervisor"),
  event(2, "old", "agent_started", "running"),
  event(3, "old", "agent_synthesis", "completed"),
]);
assert.equal(legacy.tasks.old.parentId, "parent");
assert.equal(legacy.tasks.old.status, "completed");
assert.equal(legacy.tasks.old.modern, false);
for (const checkedId of ["a", "a:verification"]) {
  const verification = projectCanvas([
    event(1, "a", "agent_started", "running", {task_protocol:1, member_id:"literature_evidence_agent"}),
    event(2, "a:verification", "agent_started", "running", {task_protocol:1, parent_task_id:"a", member_id:"verification_agent"}, "verification_agent"),
    event(3, "a:verification", "agent_synthesis", "completed", {decision:"revise"}, "verification_agent"),
    {...event(4, checkedId, "verification", "failed", {decision:"revise", issues:["缺少直接来源"]}, "verification_agent"), actor_type:"validator"},
    event(5, "a", "task_finished", "blocked", {task_protocol:1, result:{error:"verification_revise"}}),
    event(6, null, "run_completed", "failed"),
  ]);
  assert.equal(verification.tasks["a:verification"].status, "completed", "an explicit verdict finishes the check in current and old histories");
  assert.equal(verification.tasks["a:verification"].result.decision, "revise");
  assert.equal(verification.tasks.a.status, "blocked", "a finished verifier does not pass its checked member");
}
assert.deepEqual(safeCanvasData({ api_key: "hidden", user_query: "keep", context: { _member_snapshot: {}, password: "secret" } }), { user_query: "keep", context: {} });
assert.equal(taskElapsed({ startedAt: "invalid", endedAt: "" }), "0秒");
const runStopped = projectCanvas([...samples.slice(0, 6), event(7, null, "run_cancelled", "cancelled")]);
assert.equal(runStopped.tasks.a.status, "cancelled");
assert.equal(runStopped.tasks.b.status, "cancelled");
const transportSource = fs.readFileSync("src/components/agent/canvas/transport.ts", "utf8").replace('import { API_BASE } from "../../../services/api";', 'const API_BASE = "";');
const transportJs = ts.transpileModule(transportSource, { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
const { fetchCanvasEvents } = await import(`data:text/javascript;base64,${Buffer.from(transportJs).toString("base64")}`);
const realFetch = globalThis.fetch;
let requests = 0;
try {
  globalThis.fetch = async url => {
    requests++;
    const cursor = Number(new URL(url, "http://test").searchParams.get("after_seq"));
    return new Response(JSON.stringify({ events: [event(cursor + 1, "a", "tool_call_progress", "running")], next_after_seq: cursor + 1, session_id: "session", has_more: requests < 3, is_active: true }));
  };
  const replay = await fetchCanvasEvents("run", 12);
  assert.deepEqual(replay.events.map(event => event.seq), [13, 14, 15]);
  assert.equal(replay.sessionId, "session"); assert.equal(replay.isActive, true);
  globalThis.fetch = async () => new Response(JSON.stringify({ events: [], has_more: true, next_after_seq: 15 }));
  await assert.rejects(fetchCanvasEvents("run", 15), /分页未前进/);
  globalThis.fetch = async () => new Response(JSON.stringify({ detail: "无权访问" }), { status: 404 });
  await assert.rejects(fetchCanvasEvents("run", 0), /无权访问/);
} finally { globalThis.fetch = realFetch; }
console.log("agent canvas projection tests passed");

const timelineSource = fs.readFileSync("src/components/agent/canvas/videoTimeline.ts", "utf8").replace('"./projection"',
  JSON.stringify(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`));
const timelineJs = ts.transpileModule(timelineSource, { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
const { canvasVideoTimeline, videoClock, videoPresets, VIDEO_FPS, VIDEO_FRAME_RATES, HIGH_VIDEO_FPS } = await import(`data:text/javascript;base64,${Buffer.from(timelineJs).toString("base64")}`);
const videoEvents = [
  samples[0], samples[1], samples[2], samples[4],
  { ...samples[7], timestamp: samples[4].timestamp },
  event(9, "a", "task_finished", "completed", { result: { quality_status: "passed" } }),
  event(10, "b", "task_finished", "failed", { result: { quality_status: "failed" } }),
  event(11, "parent", "answer_started", "running", {}, "supervisor"),
  event(12, null, "run_completed", "failed", {}, "supervisor"),
];
const videoRun = projectCanvas(videoEvents);
const { moments, start, end } = canvasVideoTimeline(videoRun);
assert.deepEqual(moments[0].document.order, ["parent"], "the first frame contains only the user input");
assert.equal(moments[0].showSummary, false);
assert.deepEqual(moments.find(moment => moment.time === Date.parse(samples[2].timestamp)).document.order, ["parent"],
  "planned tasks stay hidden until they enter execution");
const parallel = moments.find(moment => moment.time === Date.parse(samples[4].timestamp));
assert.deepEqual(parallel.document.order, ["parent", "a", "b"]);
assert.equal(parallel.document.tasks.a.status, "running");
assert.equal(parallel.document.tasks.b.status, "running");
assert.deepEqual(parallel.document.tasks.a.events.map(item => item.event_id),
  [samples[1].event_id, samples[4].event_id], "replay keeps the task event history used by the canvas cards");
assert.ok(moments.some(moment => moment.document.tasks.b?.status === "failed"));
assert.equal(moments.find(moment => moment.showSummary).time, Date.parse(videoEvents.at(-2).timestamp));
assert.equal(moments.at(-1).document, videoRun);
assert.equal(moments.at(-1).time, Date.parse(videoEvents.at(-1).timestamp));
assert.equal(canvasVideoTimeline(projectCanvas(videoEvents.slice(0, -2).concat(videoEvents.at(-1)))).moments.at(-1).showSummary, false,
  "a run that ended before answering does not display a summary node");
const original = videoClock(start, end, 1);
assert.equal(original.timeAt(VIDEO_FPS), start + 1000);
assert.equal(original.timeAt(3 * VIDEO_FPS + 1), start + 3000 + 1000 / VIDEO_FPS);
assert.equal(original.timeAt(original.frames - 1), end);
assert.equal(original.frames, (11 + 1.5) * VIDEO_FPS);
const rate = 3;
for (const fps of VIDEO_FRAME_RATES) {
  const fast = videoClock(start, start + 120_000, 40, fps);
  assert.equal(fast.timeAt(fps), start + 40_000, "40× always advances 40 seconds per playback second");
  assert.equal(fast.frames, (3 + 1.5) * fps, "the selected FPS does not change the playback speed");
}
const accelerated = videoClock(start, start + 120_000, rate);
assert.equal(accelerated.timeAt(VIDEO_FPS), start + 3000);
assert.equal(accelerated.timeAt(10 * VIDEO_FPS), start + 30_000);
assert.equal(accelerated.frames, (40 + 1.5) * VIDEO_FPS);
const highRate = videoClock(start, start + 120_000, rate, HIGH_VIDEO_FPS);
assert.equal(highRate.frames, accelerated.frames * 10, "300 fps encodes ten times as many frames at the same duration");
assert.equal(highRate.timeAt(10 * HIGH_VIDEO_FPS), accelerated.timeAt(10 * VIDEO_FPS));
assert.equal(highRate.timeAt(1), start + 10, "high-rate frames sample the original event clock individually");
for (const clock of [original, accelerated, highRate]) {
  for (const moment of moments) {
    const frame = clock.frameAt(moment.time);
    assert.ok(clock.timeAt(frame) >= moment.time);
    assert.ok(frame === 0 || clock.timeAt(frame - 1) < moment.time, "each event joins the first frame at or after its recorded time");
  }
}
assert.deepEqual(Object.values(videoPresets).map(x => [x.width, x.height]), [[1920, 1080], [3840, 2160]]);
console.log("agent canvas video timeline tests passed");

async function loadPureModule(path) {
  const compiled = ts.transpileModule(fs.readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}
const { writeVideoRangeI420 } = await loadPureModule("src/components/agent/canvas/videoColor.ts");
const limitedFrame = new Uint8Array(6);
const grayscale = [0, 255, 244, 228].flatMap(value => [value, value, value, 255]);
writeVideoRangeI420(new Uint8ClampedArray(grayscale), 2, 2, limitedFrame);
assert.deepEqual([...limitedFrame], [16, 235, 226, 212, 128, 128],
  "a standard video decoder preserves the light canvas and the thin gray border");
writeVideoRangeI420(new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 255]), 2, 2, limitedFrame);
assert.deepEqual([...limitedFrame], [63, 63, 63, 63, 102, 240], "BT.709 luma and chroma planes use the same video range");
const { canvasScene, failedBranchTaskIds, fitInlineCanvas, normalizePositions, graphNeighborhood, estimateCanvasBounds, layoutOptions } = await loadPureModule("src/components/agent/canvas/scene.ts");
const { minimumAvcLevel, normalizeAvcLevel } = await loadPureModule("src/components/agent/canvas/videoAvc.ts");
const highFrameRates = VIDEO_FRAME_RATES.slice(1);
assert.deepEqual(highFrameRates.map(fps => minimumAvcLevel(1920, 1080, fps)), [42, 51, 51, 52, 52, 60]);
assert.deepEqual(highFrameRates.map(fps => minimumAvcLevel(3840, 2160, fps)), [52, 60, 60, 61, 61, 62]);
const normalizeAvc = normalizeAvcLevel(62, 300);
const decoderDescription = Uint8Array.of(1, 100, 12, 42, 255, 225, 0, 4, 103, 100, 12, 42, 1, 0, 2, 104, 128);
const metadata = { decoderConfig: { codec: "avc1.640c2a", description: decoderDescription } };
const keyPacket = Uint8Array.of(0, 0, 0, 4, 103, 100, 12, 42, 0, 0, 0, 2, 101, 3);
normalizeAvc({ data: keyPacket }, metadata);
assert.equal(metadata.decoderConfig.codec, "avc1.640c3e");
assert.equal(metadata.decoderConfig.description[3], 62);
assert.equal(metadata.decoderConfig.description[11], 62, "out-of-band SPS declares the same level");
assert.equal(keyPacket[7], 62, "in-band SPS declares the same level");
assert.equal(keyPacket[13], 3, "picture data is preserved");
assert.equal(decoderDescription[3], 42, "browser-owned configuration is preserved");
normalizeAvcLevel(52, 240)({ data: keyPacket }, metadata);
assert.equal(metadata.decoderConfig.description[3], 62, "an already sufficient level is kept");
assert.equal(keyPacket[7], 62);
assert.throws(() => normalizeAvc({ data: Uint8Array.of(0, 0, 0, 4, 103) }), /H.264 码流/);
assert.throws(() => normalizeAvcLevel(42, 60)({ data: keyPacket }), /60 帧\/秒的 H.264 码流/);
const { canEditDependencies, canConnectDependency } = await loadPureModule("src/components/agent/canvas/dependencies.ts");
const { readableTaskValue, taskConclusion, taskProcessRows, taskResources } = await loadPureModule("src/components/agent/canvas/detail.ts");
const scene = canvasScene(doc);
const openingScene = canvasScene(moments[0].document, undefined, moments[0].showSummary);
assert.deepEqual(openingScene.nodes.map(node => node.kind), ["input"]);
assert.deepEqual(openingScene.edges, []);
assert.deepEqual(canvasScene(parallel.document, undefined, parallel.showSummary).nodes.map(node => node.kind), ["input", "member", "member"]);
assert.deepEqual(scene.nodes.map(node => node.kind), ["input", "member", "member", "captain"]);
assert.deepEqual(scene.edges.map(edge => [edge.source, edge.target]), [["a", "b"], ["input:run", "a"], ["b", "parent"]]);
assert.equal(canvasScene(projectCanvas(samples.slice(0, 7))).key, scene.key, "status/content do not alter the structural scene");
for (const [w, h, col] of [[1200, 300, 718], [258, 158, 718], [800, 1000, 390], [6000, 7000, 320]]) {
  const fit = fitInlineCanvas(w, h, col);
  assert(fit.height >= 180 && fit.height <= 520);
  assert(w * fit.zoom <= col + .001 && h * fit.zoom <= fit.height + .001, "all structural extents fit without clipping");
  assert(fit.zoom <= 1);
  assert(Math.abs(2 * fit.x + w * fit.zoom - col) < .001);
}
assert.equal(fitInlineCanvas(258, 158, 718).height, 180);
assert.equal(fitInlineCanvas(500, 2000, 718).height, 520);
const fanScene = { nodes: [{id:"input",kind:"input"},{id:"a",kind:"member"},{id:"b",kind:"member"},{id:"sink",kind:"captain"}],
  edges: [{source:"input",target:"a"},{source:"input",target:"b"},{source:"a",target:"sink"},{source:"b",target:"sink"}], inputId:"input",captainId:"sink" };
const normalized = normalizePositions({ input: {x:100,y:400},a:{x:390,y:100},b:{x:390,y:432},sink:{x:680,y:1000} }, fanScene, "horizontal");
assert.equal(normalized.positions.a.x, 314); assert.equal(normalized.positions.a.y, 24);
assert.equal(normalized.positions.input.y, 190); assert.equal(normalized.positions.sink.y, 190);
assert.equal(normalized.width, 838); assert.equal(normalized.height, 490);
assert.deepEqual([...graphNeighborhood(fanScene, "a")].sort(), ["a", "input", "sink"], "hover must not light up unrelated siblings");
assert.deepEqual(estimateCanvasBounds(scene, "horizontal"), {width:1128,height:158});
assert.equal(layoutOptions("horizontal", "width")["elk.spacing.nodeNode"], "56");
assert.equal(layoutOptions("tree", "view")["elk.layered.spacing.nodeNodeBetweenLayers"], "64");

const callEvent = (seq, phase, status, payload = {}, detail = "") => ({ ...event(seq, "a", phase, status, payload), tool_name:"lookup", turn_id:"turn", detail });
const processTask = { ...doc.tasks.a, events: [
  {...event(1,"a","reasoning","running"),turn_id:"thought",detail:"先核对"},
  {...event(2,"a","reasoning","running"),turn_id:"thought",detail:"来源"},
  {...event(3,"a","reasoning","completed"),turn_id:"thought",detail:""},
  callEvent(4,"tool_call_requested","completed",{provider_call_id:"p1",call_id:"p1",arguments:{query:"钢"}}),
  callEvent(5,"tool_started","running",{provider_call_id:"p1",call_id:"c1",permission:"auto"}),
  callEvent(6,"tool_call_progress","running",{provider_call_id:"p1",call_id:"c1",elapsed_ms:0}),
  callEvent(7,"tool_result","completed",{provider_call_id:"p1",call_id:"c1"},"找到两条证据"),
  callEvent(8,"tool_call_completed","completed",{provider_call_id:"p1",call_id:"c1",result_summary:"找到两条证据"}),
  callEvent(9,"tool_call_requested","completed",{provider_call_id:"p2",arguments:{query:"另一查询"}}),
  callEvent(10,"tool_result","failed",{provider_call_id:"p2",error:"timeout"},"服务超时"),
], result: { tool_calls:[{provider_call_id:"p1",call_id:"c1",tool_name:"lookup",duration_ms:1250},{provider_call_id:"p2",tool_name:"lookup",duration_ms:30}], tool_results:{lookup:{error:"timeout"}} } };
const processRows = taskProcessRows(processTask);
assert.equal(processRows.length, 3, "each invocation appears once, even with both canonical and legacy lifecycle events");
assert.equal(processRows[0].text, "先核对来源"); assert.equal(processRows[0].status, "completed");
assert.equal(processRows[1].status,"completed"); assert.equal(processRows[1].elapsed,1250);
assert.deepEqual(processRows[1].input,{query:"钢"});
assert.equal(processRows[1].output,"找到两条证据", "a later call's output is never attributed to an earlier invocation");
assert.equal(processRows[2].status,"failed");
assert.equal(taskProcessRows({...processTask,status:"cancelled",events:[callEvent(1,"tool_started","running",{provider_call_id:"pending"})]})[0].status,"cancelled");
assert.equal(taskProcessRows({...processTask,status:"cancelled",events:[callEvent(1,"tool_result","needs_confirmation",{provider_call_id:"pending"})]})[0].status,"cancelled");
assert.deepEqual(readableTaskValue('```json\n{"summary":"结论","candidate":"A"}\n```'),{summary:"结论",candidate:"A"});
assert.equal(taskConclusion({...doc.tasks.a,result:{answer:'{"summary":"有证据的结论","candidate":"A"}'}}),"有证据的结论");
assert.deepEqual(taskConclusion({...doc.tasks.a,result:{answer:'{"candidate":"A"}',outputs:{candidate:"A"}}}),{candidate:"A"});
const resourceTask = { ...doc.tasks.a, result: { evidence_refs:["文献1","文献1"], outputs:{sources:[{title:"论文",url:"https://example.org/paper"},{url:"javascript:alert(1)"},{url:"https://key:secret@example.org"},{url:"https://example.org/?token=secret"},{url:"//evil.example/"}], export:{download_url:"/api/exports/file"}}, tool_calls:[{artifact_ref:"artifact-1"}] } };
const resources = taskResources(resourceTask);
assert.equal(resources.length, 4);
assert.deepEqual(resources.filter(item => item.href).map(item => item.href),["https://example.org/paper","/api/exports/file"]);
assert.equal(taskResources({...resourceTask,result:{outputs:{url:"https://example.org/?%74oken=secret"}}}).length,0);
console.log("agent canvas geometry, process grouping and resource safety tests passed");

const planned = samples.slice(0, 4).map(item => ({ ...item, graph_id:"group" }));
const waiting = projectCanvas(planned);
assert(canEditDependencies(waiting, waiting.tasks.b));
assert(canConnectDependency(waiting, "a", "b"));
assert(!canConnectDependency(waiting, "b", "a"), "reject a dependency cycle");
assert(!canConnectDependency(waiting, "a", "a"));
assert(!canConnectDependency(waiting, "parent", "a"), "reject a different parent/group");
const capacity = (seq, status, payload = {}) => event(seq, "b", "task_capacity_changed", status, { task_protocol: 1, ...payload });
const capacityEvents = [...planned, event(5, "a", "task_finished", "completed"), capacity(6, "waiting_capacity")];
const waitingForSlot = projectCanvas(capacityEvents, waiting);
assert.equal(taskDisplayStatus(waiting.tasks.b), "waiting");
assert.equal(statusLabels[taskDisplayStatus(waitingForSlot.tasks.b)], "等待执行名额");
assert(canEditDependencies(waitingForSlot, waitingForSlot.tasks.b), "a ready task can still have its dependencies edited");
assert.equal(taskDisplayStatus(projectCanvas(capacityEvents).tasks.b), "waiting_capacity", "replay preserves the ready queue state");
const released = [...capacityEvents, capacity(7, "queued")];
assert.equal(taskDisplayStatus(projectCanvas(released, waitingForSlot).tasks.b), "queued");
assert.equal(taskDisplayStatus(projectCanvas([...released, event(8, "b", "agent_started", "running")]).tasks.b), "running");
assert.equal(taskDisplayStatus(projectCanvas([...capacityEvents, capacity(7, "waiting")]).tasks.b), "waiting");
assert.equal(taskDisplayStatus(projectCanvas([...capacityEvents, event(7, "b", "task_cancel_requested", "cancelling")]).tasks.b), "cancelling");
assert.equal(taskDisplayStatus(projectCanvas([...capacityEvents, event(7, "b", "task_finished", "cancelled")]).tasks.b), "cancelled");
const recovering = [...capacityEvents, event(7, null, "run_interrupted", "interrupted"), event(8, null, "run_recovered", "running")];
assert.equal(taskDisplayStatus(projectCanvas(recovering).tasks.b), "waiting", "recovery clears the previous attempt's wait");
const resuming = [...released, event(8, "b", "agent_started", "running"),
  event(9, "b", "worker_escalated", "waiting_supervisor"), event(10, "b", "worker_resumed", "running"),
  capacity(11, "waiting_capacity", { resuming: true })];
const resumedWait = projectCanvas(resuming);
assert.equal(taskDisplayStatus(projectCanvas(resuming.slice(0, -2)).tasks.b), "waiting_supervisor");
assert.equal(taskDisplayStatus(resumedWait.tasks.b), "waiting_capacity");
assert(!canEditDependencies(resumedWait, resumedWait.tasks.b), "an already started task cannot change dependencies while resuming");
assert.equal(taskDisplayStatus(projectCanvas([...resuming, capacity(12, "running")]).tasks.b), "running");

const removed = projectCanvas([...planned, { ...event(5,"b","task_dependencies_updated","queued",{task_revision:2}),graph_id:"group",depends_on:[] }]);
assert.deepEqual(removed.tasks.b.dependsOn,[]);
assert.equal(removed.tasks.b.taskRevision,2);
assert(canConnectDependency(removed,"b","a"), "a removed edge no longer causes a cycle");
const replayedPlan = projectCanvas([...removed.events, { ...planned[3], event_id:"replayed-plan",seq:6 }]);
assert.deepEqual(replayedPlan.tasks.b.dependsOn,[], "plan replay never restores a removed dependency");
const optionalPlan = [
  ...planned.slice(0, 3),
  { ...planned[3], payload_summary: { tasks: planned[3].payload_summary.tasks.map(task =>
    task.task_id === "b" ? { ...task, optional_depends_on: ["a"] } : task) } },
];
const beforeReplan = projectCanvas(optionalPlan);
assert.deepEqual(beforeReplan.tasks.a.optionalDependsOn, []);
assert.deepEqual(beforeReplan.tasks.b.optionalDependsOn, ["a"]);
const optionalReplan = [...optionalPlan,
  { ...event(5, "b", "task_dependencies_updated", "waiting", { task_protocol: 1, task_revision: 2,
    optional_depends_on: ["replacement"] }), depends_on: ["replacement", "a"] },
  { ...event(6, "b", "agent_started", "running", { task_protocol: 1, task_revision: 2,
    input: { missing_optional_dependencies: [{ task_id: "replacement", status: "failed" }] } }),
    depends_on: ["replacement", "a"] },
];
const afterReplan = projectCanvas(optionalReplan, beforeReplan);
assert.deepEqual(afterReplan, projectCanvas(optionalReplan));
assert.deepEqual(afterReplan.tasks.b.optionalDependsOn, ["replacement"]);
assert.deepEqual(afterReplan.tasks.b.input.missing_optional_dependencies, [{ task_id: "replacement", status: "failed" }]);
const withoutSupplement = projectCanvas([...optionalReplan.slice(0, -1),
  { ...event(6, "b", "task_dependencies_updated", "waiting", { task_revision: 3, optional_depends_on: [] }), depends_on: ["a"] },
]);
assert.deepEqual(withoutSupplement.tasks.b.optionalDependsOn, []);
const paused = projectCanvas([...samples.slice(0, 6),event(7,null,"run_interrupted","interrupted")]);
const dependencyEvents = [
  ...samples.slice(0, 4),
  event(5, "b", "dependency_waiting", "running", { receiver_agent_id: "worker" }, "supervisor"),
  event(6, "b", "dependency_waiting", "blocked", { receiver_agent_id: "worker" }, "supervisor"),
];
const blockedDependency = projectCanvas(dependencyEvents);
assert.equal(blockedDependency.tasks.b.status, "blocked", "legacy dependency events still update the canvas");
assert.equal(blockedDependency.tasks.parent.status, "running", "supervisor-authored child events do not change the root");
const rewiredDependencyEvents = [...dependencyEvents,
  { ...event(7, "b", "task_dependencies_updated", "waiting", { task_protocol: 1, task_revision: 2 }), depends_on: ["replacement"] },
  event(8, "b", "task_planned", "waiting", { task_protocol: 1, task_revision: 2 }),
];
const rewiredDependency = projectCanvas(rewiredDependencyEvents);
assert.deepEqual(rewiredDependency.tasks.b.dependsOn, ["replacement"]);
assert.equal(rewiredDependency.tasks.b.status, "waiting");
assert.deepEqual(projectCanvas(rewiredDependencyEvents, blockedDependency), rewiredDependency,
  "dependency replacement agrees between streaming and history");
const resumed = projectCanvas([...paused.events,event(8,null,"run_recovered","running")]);
assert.equal(resumed.endedAt,""); assert.equal(resumed.runStatus,"running");
assert.equal(resumed.tasks.a.status,"running"); assert.equal(resumed.tasks.b.status,"waiting");
assert.deepEqual(projectCanvas(resumed.events,paused),resumed, "incremental and historical recovery produce the same state");
const nested = projectCanvas([...planned,{...event(5,"nested","task_planned","queued",{task_protocol:1,parent_task_id:"a",delegation_depth:2}),graph_id:"nested-group"}]);
assert.equal(nested.tasks.nested.depth,2);
assert(!canConnectDependency(nested,"a","nested"), "nested groups have separate dependency scopes");
assert(canvasScene(nested).edges.some(edge=>edge.source==="a"&&edge.target==="nested"&&edge.kind==="delegation"));
assert(!canvasScene(nested).edges.some(edge=>edge.source==="input:run"&&edge.target==="nested"));
const historicalFailure = projectCanvas([...nested.events,
  event(6,"nested","task_finished","completed",{task_protocol:1}),
  event(7,"a","task_finished","failed",{task_protocol:1}),
  event(8,"b","task_dependencies_updated","queued",{task_protocol:1,depends_on:[],task_revision:2}),
]);
const foldedIds=failedBranchTaskIds(historicalFailure);
assert.deepEqual([...foldedIds].sort(),["a","nested"]);
const foldedScene=canvasScene(historicalFailure,foldedIds);
assert(!foldedScene.nodes.some(node=>foldedIds.has(node.id)));
assert(canvasScene(historicalFailure).nodes.some(node=>node.id==="a"),"expanding preserves failed tasks and their history");
const stillNeeded={...historicalFailure,links:[...historicalFailure.links,{source:"a",target:"b",kind:"dependency"}]};
assert.equal(failedBranchTaskIds(stillNeeded).size,0,"a failed source still used by another branch stays visible");
assert.equal(failedBranchTaskIds(nested).size,0,"live nested workers are never hidden");
const roleEvents=[event(1,"parent","agent_started","running",{member_id:"supervisor"},"supervisor"),
  event(2,"review","task_planned","queued",{task_protocol:1,parent_task_id:"parent",member_id:"production_data_agent",worker_role:"约束审查"}),
  event(3,"review","agent_started","running",{member_id:"production_data_agent",member_name:"生产数据子智能体"},"production_data_agent")];
assert.equal(projectCanvas(roleEvents).tasks.review.name,"约束审查","template names cannot overwrite this task's actual role");
assert.deepEqual(projectCanvas(roleEvents,projectCanvas(roleEvents.slice(0,2))),projectCanvas(roleEvents));

const {updateTaskDependencies,resumeCanvasRun}=await import(`data:text/javascript;base64,${Buffer.from(transportJs).toString("base64")}`);
let refreshed = [];
const fakeStore={getState:()=>({document:removed,ingest:incoming=>refreshed.push(...incoming)})};
try {
  globalThis.fetch=async (url,options)=>{
    if(options?.method==="PATCH") {
      assert.deepEqual(JSON.parse(options.body),{depends_on:["a"],revision:2});
      return new Response(JSON.stringify({detail:"任务已开始"}),{status:409});
    }
    return new Response(JSON.stringify({events:[event(6,"b","agent_started","running")],has_more:false}));
  };
  await assert.rejects(updateTaskDependencies(fakeStore,removed.tasks.b,["a"]),/任务已开始/);
  assert.equal(refreshed[0].phase,"agent_started", "a rejected edit refreshes server state");
  for(const retry of [false,true]) {
    globalThis.fetch=async (_url,options)=>{
      assert.deepEqual(JSON.parse(options.body),{retry_uncertain_tool:retry});
      return new Response("{}");
    };
    await resumeCanvasRun("run",retry);
  }
} finally {globalThis.fetch=realFetch;}
console.log("agent canvas dependency editing, nesting and recovery tests passed");

const asking = projectCanvas([...samples.slice(0, 6), event(7, "a", "worker_escalated", "waiting_supervisor", {question_id:"q1",reason:"wait"})]);
assert.equal(asking.tasks.a.status, "waiting_supervisor");
assert.equal(taskProcessRows(asking.tasks.a).filter(row=>row.kind==="notice")[0].title,"worker_escalated");
const decided = projectCanvas([...asking.events,event(8,"a","worker_resumed","running",{question_id:"q1"})],asking);
assert.equal(decided.tasks.a.status,"running");
assert.deepEqual(decided,projectCanvas(decided.events),"supervisor decisions survive historical projection");
const added = projectCanvas([...planned,{...event(5,"extra","task_planned","queued",{task_protocol:1,parent_task_id:"parent",objective:"追加审查"}),graph_id:"added-group"}]);
assert(canConnectDependency(added,"a","extra"),"later batches share their supervisor's live plan");
assert(!canConnectDependency(nested,"nested","b"),"a live plan cannot cross a supervisor boundary");
const controlRows = taskProcessRows({...asking.tasks.a,events:[event(8,"a","team_instruction_received","running",{message_id:"user1"})]});
assert.equal(controlRows.length,1); assert.equal(controlRows[0].kind,"notice");

const teamSource=fs.readFileSync("src/services/agentTeam.ts","utf8")
  .replace('import { API_BASE } from "./api";','const API_BASE="";')
  .replace('import { createClientRequestId } from "./requestId";','const createClientRequestId=()=>"request";');
const teamJs=ts.transpileModule(teamSource,{compilerOptions:{module:ts.ModuleKind.ES2020,target:ts.ScriptTarget.ES2020}}).outputText;
const {sendTeamMessage}=await import(`data:text/javascript;base64,${Buffer.from(teamJs).toString("base64")}`);
try {
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,"/api/agent/runs/run/messages");
    assert.deepEqual(JSON.parse(options.body),{message:"新的约束",target_task_id:"task",client_request_id:"same-id"});
    return new Response(JSON.stringify({accepted:true,run_id:"run",message_id:"saved"}));
  };
  assert((await sendTeamMessage("run","新的约束","task","same-id")).accepted);
  globalThis.fetch=async()=>new Response(JSON.stringify({detail:"运行已结束"}),{status:409});
  await assert.rejects(sendTeamMessage("run","无法送达"),/运行已结束/);
} finally {globalThis.fetch=realFetch;}
console.log("agent team escalation, live plan and instruction transport tests passed");
