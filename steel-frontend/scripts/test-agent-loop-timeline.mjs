import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const timelinePath = path.join(root, "src", "utils", "agentTimeline.ts");
const componentPath = path.join(root, "src", "components", "agent", "AgentTimeline.tsx");
const panelPath = path.join(root, "src", "components", "agent", "AgentChatPanel.tsx");
const rendererPath = path.join(root, "src", "components", "agent", "AgentAnswerRenderer.tsx");
const runtimeHookPath = path.join(root, "src", "hooks", "useAgentRuntime.ts");
const streamHookPath = path.join(root, "src", "agent", "useAgentStream.ts");
const sseUtilityPath = path.join(root, "src", "utils", "agentSse.ts");

assert.ok(fs.existsSync(timelinePath), "agent timeline reducer must exist");
assert.ok(fs.existsSync(componentPath), "unified agent timeline component must exist");
assert.ok(fs.existsSync(sseUtilityPath), "SSE consumer utility must exist");

const timeline = fs.readFileSync(timelinePath, "utf8");
const component = fs.readFileSync(componentPath, "utf8");
const panel = fs.readFileSync(panelPath, "utf8");
const renderer = fs.readFileSync(rendererPath, "utf8");
const runtimeHook = fs.readFileSync(runtimeHookPath, "utf8");
const streamHook = fs.readFileSync(streamHookPath, "utf8");
const sseUtility = fs.readFileSync(sseUtilityPath, "utf8");

assert.match(timeline, /seq/);
assert.match(timeline, /event_id/);
assert.match(timeline, /turn_id/);
assert.match(timeline, /buildAgentTraceSteps/);
assert.match(component, /agentEvents/);
assert.match(component, /agentEvents\.filter\(isPublicAgentEvent\)/);
assert.match(component, /AgentCanvas events=\{publicEvents\}/);
assert.doesNotMatch(component, /data-agent-subagent-task/);
assert.match(component, /shouldShowStepStatus/);
assert.match(component, /Atom/);
assert.match(component, /正在思考/);
assert.match(component, /memo/);
assert.match(component, /ThoughtStep/);
assert.match(component, /TraceStepRow/);
assert.match(component, /sameStep/);
assert.match(component, /flex min-w-0 flex-wrap items-center gap-2 text-\[17px\]/);
assert.match(component, /text-\[17px\] leading-relaxed text-slate-700/);
assert.doesNotMatch(component, /text-\[14px\] leading-6 text-slate-700/);
assert.doesNotMatch(panel, /<AgentProgressBar\s+progress=\{progress\}\s*\/>/);
assert.doesNotMatch(renderer, /ReasoningBlock/);
assert.doesNotMatch(renderer, /<Atom/);
assert.match(runtimeHook, /consumeSsePayloads/);
assert.match(sseUtility, /parseSsePayloads/);
assert.match(sseUtility, /yieldControl/);
assert.match(runtimeHook, /shouldFlushAgentEventImmediately/);
assert.match(sseUtility, /shouldFlushAgentEventImmediately/);
assert.match(streamHook, /parseSsePayloads/);
assert.match(streamHook, /yieldToBrowser/);
assert.doesNotMatch(runtimeHook, /requestAnimationFrame/);
assert.doesNotMatch(streamHook, /requestAnimationFrame/);
assert.match(runtimeHook, /scheduleNonVisualTask/);
assert.match(streamHook, /scheduleNonVisualTask/);
assert.match(runtimeHook, /streamFlushCancel/);
assert.match(runtimeHook, /scheduleStreamUiFlush/);
assert.doesNotMatch(runtimeHook, /cancelAnimationFrame/);
assert.doesNotMatch(runtimeHook, /setTimeout\(flushAgentEvents/);
assert.doesNotMatch(runtimeHook, /await new Promise.*setTimeout\(resolve, 0\)/s);
assert.doesNotMatch(streamHook, /await new Promise.*setTimeout\(resolve, 0\)/s);
assert.match(sseUtility, /decoder\.decode\(\)/);
assert.match(streamHook, /decoder\.decode\(\)/);
assert.match(timeline, /thoughtStatusLabel/);
assert.doesNotMatch(timeline, /<span className="font-semibold text-\[#6f6258\]">Thought<\/span>/);
assert.doesNotMatch(component, /event\.actor_name && event\.task_id/);
assert.match(panel, /agentMessageHasVisibleOutput/);
assert.doesNotMatch(panel, /showPendingDots/);
assert.match(renderer, /AgentTimeline/);
assert.doesNotMatch(renderer, /<AgentExecutionTrace/);
assert.doesNotMatch(renderer, /<AgentSubagentTimeline/);

const compiledTimeline = ts.transpileModule(timeline, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const timelineModuleUrl = `data:text/javascript;base64,${Buffer.from(compiledTimeline).toString("base64")}`;
const {
  buildAgentTraceSteps,
  buildAgentTimelineSnapshot,
  compactEventDetail,
  effectiveEventStatus,
  fullEventDetail,
  mainTimelineEvents,
  partitionAgentTimelineAtCanvas,
  reduceAgentEvents,
  reconcileAgentTimelineSnapshot,
} = await import(timelineModuleUrl);
for (const status of ["completed", "failed"]) {
  const result = { phase: "tool_result", status, detail: "检索结果", payload_summary: { status, error: "internal" } };
  assert.equal(compactEventDetail(result), "检索结果");
  assert.equal(fullEventDetail(result), "检索结果");
}
const compiledSseUtility = ts.transpileModule(sseUtility, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const sseUtilityModuleUrl = `data:text/javascript;base64,${Buffer.from(compiledSseUtility).toString("base64")}`;
const { shouldFlushAgentEventImmediately } = await import(sseUtilityModuleUrl);
// The same sequence must render identically live and after history reload.
const contentFlow = [
  ["reasoning", "内部分析", {}, "running", "t1"],
  ["assistant_message", "我先", { is_delta: true }, "running", "t1"],
  ["assistant_message", "查询。", { is_delta: true }, "running", "t1"],
  ["assistant_message", "我先查询。", { is_final_answer: false }, "completed", "t1"],
  ["tool_call_started", "", { call_id: "lookup-1" }, "running", "t1"],
  ["tool_call_completed", "", { call_id: "lookup-1" }, "completed", "t1"],
  ["reasoning", "检查结果", {}, "running", "t2"],
  ["assistant_message", "最终答案", { is_delta: true }, "running", "t2"],
  ["assistant_message", "最终答案", { is_final_answer: true }, "completed", "t2"],
].map(([phase, detail, payload_summary, status, turn_id], index) => ({
  event_id: `content-${index}`, run_id: "content-flow", seq: index + 1,
  actor_type: "agent", actor_id: "supervisor", actor_name: "主智能体",
  phase, detail, payload_summary, status, turn_id, title: "",
  tool_name: phase.startsWith("tool_") ? "lookup" : undefined,
}));
let contentSnapshot = null;
for (let i = 1; i <= contentFlow.length; i++) {
  contentSnapshot = reconcileAgentTimelineSnapshot(contentSnapshot, contentFlow.slice(0, i));
  assert.deepEqual(contentSnapshot, buildAgentTimelineSnapshot(contentFlow.slice(0, i)));
}
assert.deepEqual(contentSnapshot.traceSteps.filter(step => !step.isFinalAnswer).map(step => step.phase),
  ["reasoning", "assistant_message", "tool_call_completed", "reasoning"]);
assert.equal(contentSnapshot.traceSteps[1].detail, "我先查询。");
assert.equal(contentSnapshot.traceSteps[0].detail, "内部分析");
assert.equal(contentSnapshot.traceSteps[0].thoughtCompleted, true);
// Text completion clears its fade while tool arguments are still arriving.
const preparingArguments = [
  contentFlow[1], contentFlow[2],
  { ...contentFlow[3], payload_summary: { is_final_answer: false, stream_segment_complete: true } },
];
const textCompleteSnapshot = buildAgentTimelineSnapshot(preparingArguments);
const textCompleteSteps = textCompleteSnapshot.traceSteps.filter(step => step.phase === "assistant_message");
assert.equal(textCompleteSteps.length, 1);
assert.equal(textCompleteSteps[0].status, "completed");
assert.equal(textCompleteSteps[0].isFinalAnswer, false);
assert.equal(textCompleteSteps[0].detail, "我先查询。");
assert.deepEqual(partitionAgentTimelineAtCanvas(preparingArguments, textCompleteSteps).before, textCompleteSteps);
assert.ok(!preparingArguments.some(event => ["dag_planned", "task_planned", "run_completed"].includes(event.phase)));
const afterArguments = [
  ...preparingArguments,
  { ...contentFlow[3], event_id: "model-completed", seq: 5 },
  { ...contentFlow[0], event_id: "real-canvas-plan", seq: 6, phase: "dag_planned", task_id: "root", detail: "" },
];
const afterArgumentsSnapshot = reconcileAgentTimelineSnapshot(textCompleteSnapshot, afterArguments);
assert.deepEqual(afterArgumentsSnapshot, buildAgentTimelineSnapshot(afterArguments));
assert.equal(afterArgumentsSnapshot.traceSteps.filter(step => step.phase === "assistant_message").length, 1);
assert.match(component, /streaming=\{step\.status === "running"\}/);
for (const [status, label] of [
  ["needs_identifier", "需要补充信息"], ["needs_clarification", "需要补充信息"],
  ["failed", "失败"], ["cancelled", "已取消"], ["unknown", "未完成"],
]) {
  const snapshot = buildAgentTimelineSnapshot([{
    ...contentFlow[5], status,
  }]);
  assert.ok(snapshot.traceSteps[0].label.endsWith(label));
  assert.ok(!snapshot.traceSteps[0].label.startsWith("已完成"));
}
assert.equal(shouldFlushAgentEventImmediately("tool_call_requested"), true);
assert.equal(shouldFlushAgentEventImmediately("tool_started"), true);
assert.equal(shouldFlushAgentEventImmediately("tool_result"), true);
assert.equal(shouldFlushAgentEventImmediately("reasoning"), false);
assert.equal(shouldFlushAgentEventImmediately("answer_delta"), false);

const canvasOrderingEvents = [
  { ...contentFlow[7], event_id: "pre-plan-answer", seq: 1, detail: "派工前导语", turn_id: "pre" },
  { ...contentFlow[0], event_id: "graph-plan", seq: 2, phase: "dag_planned", task_id: "root", detail: "" },
  { ...contentFlow[7], event_id: "post-plan-answer", seq: 3, detail: "派工后正文", turn_id: "post" },
];
const canvasOrderingSteps = [
  { id: "pre", eventIds: ["pre-plan-answer"] },
  { id: "post", eventIds: ["post-plan-answer"] },
];
const canvasOrdering = partitionAgentTimelineAtCanvas(canvasOrderingEvents, canvasOrderingSteps);
assert.deepEqual(canvasOrdering.before.map(step => step.id), ["pre"]);
assert.deepEqual(canvasOrdering.after.map(step => step.id), ["post"]);
assert.match(component, /before\.map\(renderStep\)[\s\S]*<AgentCanvas[\s\S]*after\.map\(renderStep\)/);
assert.match(renderer, /<AgentTimeline[\s\S]*<div ref=\{answerElement\}[\s\S]*data-agent-answer/);

const sampleEvents = [
  {
    event_id: "run",
    run_id: "r",
    seq: 1,
    actor_type: "supervisor",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "run_started",
    status: "running",
    title: "主智能体开始处理",
    detail: "处理当前用户请求并给出最终答复",
  },
  {
    event_id: "turn",
    run_id: "r",
    seq: 2,
    actor_type: "agent",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "turn_started",
    status: "running",
    title: "开始第 1 轮模型回合",
    detail: "将当前任务和已返回的工具结果交给同一个智能体继续判断。",
    turn_id: "turn-r-1",
    timestamp: "2026-01-01T00:00:00.000Z",
  },
  {
    event_id: "thought",
    run_id: "r",
    seq: 2.5,
    actor_type: "supervisor",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "reasoning",
    status: "running",
    title: "模型思考",
    detail: "先判断是否需要委派生产数据子智能体。",
    turn_id: "turn-r-1",
    timestamp: "2026-01-01T00:00:01.000Z",
  },
  {
    event_id: "delegation",
    run_id: "r",
    seq: 3,
    actor_type: "agent",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "delegation",
    status: "completed",
    title: "委派production_data_agent",
    detail: "完成生产数据分析",
    task_id: "task:production",
    graph_id: "graph-1",
    turn_id: "turn-r-1",
    timestamp: "2026-01-01T00:00:02.000Z",
  },
  {
    event_id: "agent-started",
    run_id: "r",
    seq: 4,
    actor_type: "agent",
    actor_id: "production_data_agent",
    actor_name: "生产数据子智能体",
    phase: "agent_started",
    status: "running",
    title: "生产数据子智能体开始处理",
    detail: "统计 QS340-P 生产数据",
    task_id: "task:production",
    graph_id: "graph-1",
  },
  {
    event_id: "tool",
    run_id: "r",
    seq: 5,
    actor_type: "tool",
    actor_id: "query_production_data",
    actor_name: "查询生产数据",
    phase: "tool_call_requested",
    status: "completed",
    title: "请求调用query_production_data",
    detail: "模型决定先执行该工具，再根据返回结果继续当前回合。",
    tool_name: "query_production_data",
    payload_summary: {
      arguments: { query: "查询QS340-P钢卷，并统计抗拉强度和延伸率" },
      call_id: "call-1",
      result_summary: "查询到 50 条生产数据。",
    },
  },
  {
    event_id: "tool-result",
    run_id: "r",
    seq: 6,
    actor_type: "tool",
    actor_id: "query_production_data",
    actor_name: "查询生产数据",
    phase: "tool_result",
    status: "completed",
    title: "查询生产数据完成",
    detail: "返回 50 条记录。",
    task_id: "task:production",
    tool_name: "query_production_data",
    payload_summary: {
      record_count: 50,
      result_summary: "返回 50 条记录。",
      status: "completed",
    },
  },
  {
    event_id: "synthesis",
    run_id: "r",
    seq: 7,
    actor_type: "agent",
    actor_id: "production_data_agent",
    actor_name: "生产数据子智能体",
    phase: "agent_synthesis",
    status: "completed",
    title: "智能体完成本轮分析",
    detail: "{\"normalized_inputs\":{\"steel_grade\":\"QS340-P\"},\"records_summary\":{\"record_count\":50}}",
    task_id: "task:production",
    graph_id: "graph-1",
    payload_summary: {
      structured_outputs: {
        normalized_inputs: { steel_grade: "QS340-P" },
        records_summary: { record_count: 50 },
        validation_results: { steel_grade_consistent: true },
      },
    },
  },
];

assert.deepEqual(
  mainTimelineEvents(sampleEvents).map(event => event.event_id),
  ["thought"],
);
const toolEvent = sampleEvents.find(event => event.event_id === "tool");
const toolResultEvent = sampleEvents.find(event => event.event_id === "tool-result");
assert.ok(toolEvent);
assert.ok(toolResultEvent);
const toolStartedEvent = {
  ...toolEvent,
  event_id: "tool-started",
  phase: "tool_started",
  status: "running",
  seq: 5.5,
  task_id: "task:production",
};
assert.equal(effectiveEventStatus(toolStartedEvent, [toolStartedEvent, toolResultEvent]), "completed");
assert.doesNotMatch(compactEventDetail(toolEvent), /arguments|call_id/);
assert.match(compactEventDetail(toolEvent), /准备调用 query_production_data/);
assert.match(fullEventDetail(toolEvent), /arguments/);
assert.equal(compactEventDetail(toolResultEvent), "返回 50 条记录。");
const longThought = {
  ...sampleEvents[2],
  detail: "这是一个超过摘要限制的完整 Thought，应该保留全部内容而不是显示省略号。".repeat(12),
};
assert.equal(compactEventDetail(longThought), longThought.detail);

const traceSteps = buildAgentTraceSteps(sampleEvents);
assert.deepEqual(
  traceSteps.map(step => step.label),
  ["Thought"],
);
assert.equal(traceSteps[0].thoughtCompleted, true);
assert.equal(traceSteps[0].thoughtDurationMs, 2000);
assert.match(traceSteps[0].thoughtStatusLabel, /已思考（用时 2 秒）/);
assert.doesNotMatch(traceSteps.map(step => step.title).join("\n"), /主智能体|turn_started|run_started|call_id/);

const initialSnapshot = buildAgentTimelineSnapshot(sampleEvents);
const diagnostics = [
  { ...sampleEvents[1], event_id: "internal-nudge", seq: 2.1, phase: "decision", title: "调整执行策略",
    detail: "收敛提醒：工具=todo_write", payload_summary: { convergence: { reason: "unproductive_rounds" } } },
  { ...sampleEvents[1], event_id: "internal-replan", seq: 2.2, phase: "tool_result", tool_name: "replan",
    status: "failed", detail: "replan_retry_scope_mismatch" },
  { ...toolResultEvent, event_id: "worker-internal-decision", seq: 5.7, phase: "decision", detail: "收敛收尾" },
];
const eventsWithDiagnostics = [...sampleEvents, ...diagnostics];
assert.deepEqual(buildAgentTimelineSnapshot(eventsWithDiagnostics), initialSnapshot);
assert.deepEqual(reconcileAgentTimelineSnapshot(initialSnapshot, eventsWithDiagnostics), initialSnapshot);
assert.equal(initialSnapshot.runId, "r");
assert.equal(initialSnapshot.eventCursor, sampleEvents.length);
assert.deepEqual(initialSnapshot.taskOrder, ["task:production"]);
assert.deepEqual(
  initialSnapshot.taskEventsById["task:production"].map(event => event.event_id),
  ["delegation", "agent-started", "tool-result", "synthesis"],
);
assert.match(initialSnapshot.taskEventsById["task:production"].find(event => event.event_id === "tool-result")?.detail ?? "", /50/);
assert.match(initialSnapshot.taskEventsById["task:production"].find(event => event.event_id === "synthesis")?.detail ?? "", /normalized_inputs/);
const sameSnapshot = reconcileAgentTimelineSnapshot(initialSnapshot, sampleEvents);
assert.equal(sameSnapshot.traceSteps, initialSnapshot.traceSteps);
assert.equal(sameSnapshot.taskEventsById, initialSnapshot.taskEventsById);

const fragmentedReasoning = [
  {
    ...sampleEvents[2],
    event_id: "thought-fragment-1",
    seq: 10,
    turn_id: null,
    detail: "先检查目标强度。",
    timestamp: "2026-01-01T00:00:10.000Z",
  },
  {
    ...sampleEvents[2],
    event_id: "thought-fragment-2",
    seq: 11,
    turn_id: null,
    detail: "再匹配可用钢卷。",
    timestamp: "2026-01-01T00:00:11.000Z",
  },
];
const reducedFragments = reduceAgentEvents(fragmentedReasoning);
assert.equal(reducedFragments.length, 1);
assert.equal(reducedFragments[0].detail, "先检查目标强度。再匹配可用钢卷。");
assert.deepEqual(reducedFragments[0].merged_event_ids, ["thought-fragment-1", "thought-fragment-2"]);

const interleavedReasoning = [
  {
    ...fragmentedReasoning[0],
    event_id: "thought-interleaved-1",
    seq: 20,
    turn_id: "turn-interleaved",
    timestamp: "2026-01-01T00:00:20.000Z",
  },
  {
    ...fragmentedReasoning[0],
    event_id: "tool-between-thoughts",
    seq: 21,
    phase: "tool_result",
    status: "completed",
    detail: "工具结果",
    turn_id: null,
    timestamp: "2026-01-01T00:00:21.000Z",
  },
  {
    ...fragmentedReasoning[1],
    event_id: "thought-interleaved-2",
    seq: 22,
    turn_id: "turn-interleaved",
    timestamp: "2026-01-01T00:00:22.000Z",
  },
];
const reducedInterleaved = reduceAgentEvents(interleavedReasoning);
assert.equal(reducedInterleaved.length, 2);
assert.equal(reducedInterleaved[0].detail, "先检查目标强度。再匹配可用钢卷。");
assert.deepEqual(reducedInterleaved[0].merged_event_ids, ["thought-interleaved-1", "thought-interleaved-2"]);

const dependencyWaiting = [
  {
    ...sampleEvents[0],
    event_id: "dependency-waiting",
    run_id: "dependency-run",
    seq: 1,
    phase: "dependency_waiting",
    status: "running",
    title: "等待上游子任务",
    detail: "process 等待 1 个上游结果。",
    task_id: "task:process",
    turn_id: null,
  },
  {
    ...sampleEvents[0],
    event_id: "dependency-blocked",
    run_id: "dependency-run",
    seq: 2,
    phase: "dependency_waiting",
    status: "blocked",
    title: "上游子任务未完成",
    detail: "process 的上游任务未完成，已阻塞。",
    task_id: "task:process",
    turn_id: null,
  },
];
const dependencySnapshot = buildAgentTimelineSnapshot(dependencyWaiting);
assert.equal(dependencySnapshot.traceSteps.length, 0, "dependency events belong to the canvas and task details");
assert.deepEqual(dependencySnapshot.taskEventsById["task:process"].map(event => event.status), ["running", "blocked"]);
assert.deepEqual(mainTimelineEvents(dependencyWaiting), []);
const liveDependencySnapshot = reconcileAgentTimelineSnapshot(buildAgentTimelineSnapshot(dependencyWaiting.slice(0, 1)), dependencyWaiting);
assert.deepEqual(liveDependencySnapshot.traceSteps, dependencySnapshot.traceSteps, "streaming and history must project the same timeline");
assert.deepEqual(liveDependencySnapshot.taskEventsById, dependencySnapshot.taskEventsById);

const appendedSnapshot = reconcileAgentTimelineSnapshot(initialSnapshot, [
  ...sampleEvents,
  {
    event_id: "verify",
    run_id: "r",
    seq: 8,
    actor_type: "agent",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "verification",
    status: "completed",
    title: "校验结果",
    detail: "已完成最终校验。",
    turn_id: "turn-r-1",
    timestamp: "2026-01-01T00:00:03.000Z",
  },
]);
assert.equal(appendedSnapshot.traceSteps.length, initialSnapshot.traceSteps.length + 1);
assert.deepEqual(
  appendedSnapshot.traceSteps.slice(0, initialSnapshot.traceSteps.length).map(step => step.label),
  initialSnapshot.traceSteps.map(step => step.label),
);
assert.equal(appendedSnapshot.traceSteps.at(-1)?.label, "校验");
assert.equal(appendedSnapshot.eventCursor, sampleEvents.length + 1);
assert.doesNotMatch(
  timeline,
  /for\s*\(\s*let index = 0;\s*index < previous\.eventSignatures\.length;/,
  "incremental reconciliation must use a cursor instead of rescanning the full event prefix",
);

const nextRunEvents = sampleEvents.slice(0, 3).map((event, index) => ({
  ...event,
  event_id: `next-${index + 1}`,
  run_id: "next-run",
  seq: index + 1,
}));
const nextRunSnapshot = reconcileAgentTimelineSnapshot(initialSnapshot, nextRunEvents);
assert.equal(nextRunSnapshot.runId, "next-run");
assert.equal(nextRunSnapshot.eventCursor, nextRunEvents.length);
assert.deepEqual(nextRunSnapshot.traceSteps.map(step => step.id), ["next-3"]);

const pollutedEvents = [
  sampleEvents[0],
  sampleEvents[1],
  {
    event_id: "tool-legacy-c1",
    run_id: "r",
    seq: 1,
    actor_type: "tool",
    actor_id: "search_literature",
    actor_name: "文献搜索",
    phase: "tool_result",
    status: "completed",
    title: "旧文献搜索完成",
    detail: "旧兼容工具结果不应进入新时间线。",
    tool_name: "search_literature",
  },
  sampleEvents[2],
  sampleEvents[5],
  sampleEvents[6],
];
const pollutedSnapshot = buildAgentTimelineSnapshot(pollutedEvents);
assert.deepEqual(
  pollutedSnapshot.traceSteps.map(step => step.label),
  ["Thought"],
);
assert.doesNotMatch(
  pollutedSnapshot.traceSteps.map(step => step.detail).join("\n"),
  /旧兼容工具结果/,
);

const turnOnlySnapshot = buildAgentTimelineSnapshot(sampleEvents.slice(0, 2));
assert.deepEqual(
  turnOnlySnapshot.traceSteps.map(step => step.label),
  [],
  "turn_started alone must not render a Thought placeholder",
);

const partialThoughtSnapshot = buildAgentTimelineSnapshot(sampleEvents.slice(0, 3));
assert.equal(partialThoughtSnapshot.traceSteps[0].thoughtStatusLabel, "正在思考");
const actionClosesThoughtSnapshot = reconcileAgentTimelineSnapshot(
  partialThoughtSnapshot,
  sampleEvents.slice(0, 6),
);
assert.equal(actionClosesThoughtSnapshot.traceSteps[0].thoughtCompleted, true);
assert.match(actionClosesThoughtSnapshot.traceSteps[0].thoughtStatusLabel, /已思考/);
assert.equal(actionClosesThoughtSnapshot.traceSteps.length, 1);
assert.equal(actionClosesThoughtSnapshot.taskEventsById["task:production"].length, 2);

const explicitThoughtCompleted = buildAgentTraceSteps([
  ...sampleEvents.slice(0, 3),
  {
    ...sampleEvents[2],
    event_id: "thought-completed",
    seq: 2.75,
    status: "completed",
    detail: "",
    timestamp: "2026-01-01T00:00:02.000Z",
  },
]);
assert.equal(explicitThoughtCompleted[0].thoughtCompleted, true);
assert.equal(explicitThoughtCompleted[0].status, "completed");
assert.equal(explicitThoughtCompleted[0].thoughtDurationMs, 2000);

const thoughtCompletionAfterAnswerStarted = buildAgentTraceSteps([
  ...sampleEvents.slice(0, 3),
  {
    ...sampleEvents[2],
    event_id: "answer-started-before-thought-completed",
    seq: 3.25,
    phase: "answer_started",
    status: "running",
    detail: "",
    timestamp: "2026-01-01T00:00:02.500Z",
  },
  {
    ...sampleEvents[2],
    event_id: "thought-completed-after-answer-started",
    seq: 3.5,
    status: "completed",
    detail: "",
    timestamp: "2026-01-01T00:00:03.000Z",
  },
]);
assert.deepEqual(
  thoughtCompletionAfterAnswerStarted.map(step => step.label),
  ["Thought"],
  "a late empty reasoning completion marker must update the existing Thought",
);
assert.equal(thoughtCompletionAfterAnswerStarted[0].detail, sampleEvents[2].detail);
assert.equal(thoughtCompletionAfterAnswerStarted[0].thoughtCompleted, true);
assert.equal(thoughtCompletionAfterAnswerStarted[0].status, "completed");

const toolFirstWithoutReasoning = [
  {
    event_id: "turn-without-reasoning",
    run_id: "r-tool-first",
    seq: 1,
    actor_type: "agent",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "turn_started",
    status: "running",
    title: "开始第 1 轮模型回合",
    detail: "",
    turn_id: "turn-r-tool-first-1",
    timestamp: "2026-01-01T00:00:00.000Z",
  },
  {
    event_id: "tool-request-after-turn",
    run_id: "r-tool-first",
    seq: 2,
    actor_type: "agent",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "tool_call_requested",
    status: "completed",
    title: "请求调用 lookup",
    detail: "模型决定调用工具。",
    tool_name: "lookup",
    turn_id: "turn-r-tool-first-1",
    timestamp: "2026-01-01T00:00:01.000Z",
  },
];
const toolFirstTrace = buildAgentTraceSteps(toolFirstWithoutReasoning);
assert.deepEqual(
  toolFirstTrace.map(step => step.label),
  [],
  "a model turn without reasoning_content must not render a Thought placeholder",
);

const actionWithoutTurnStarted = [
  {
    event_id: "action-without-turn",
    run_id: "r-action-without-turn",
    seq: 1,
    actor_type: "agent",
    actor_id: "supervisor",
    actor_name: "主智能体",
    phase: "tool_call_requested",
    status: "completed",
    title: "请求调用 lookup",
    detail: "模型决定调用工具。",
    tool_name: "lookup",
    turn_id: "turn-action-without-turn-1",
    timestamp: "2026-01-01T00:00:01.000Z",
  },
];
const actionWithoutTurnTrace = buildAgentTraceSteps(actionWithoutTurnStarted);
assert.deepEqual(
  actionWithoutTurnTrace.map(step => step.label),
  [],
  "a tool action without reasoning_content must not create a fallback Thought",
);

const actionWithToolActor = [
  {
    ...actionWithoutTurnStarted[0],
    event_id: "action-with-tool-actor",
    actor_type: "tool",
    actor_id: "lookup",
    actor_name: "查询工具",
  },
];
const actionWithToolActorTrace = buildAgentTraceSteps(actionWithToolActor);
assert.deepEqual(
  actionWithToolActorTrace.map(step => step.label),
  [],
  "a tool call request without reasoning_content must not create a fallback Thought",
);

console.log("agent loop timeline self-test passed");
