import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const runtimePath = path.join(root, "src", "hooks", "useAgentRuntime.ts");
const obsoleteRetrievalFlowPath = path.join(root, "src", "utils", "agentRetrievalOptimizationFlow.ts");
const conversationsPath = path.join(root, "src", "hooks", "useAgentConversations.ts");
const controllerPath = path.join(root, "src", "hooks", "useRagAppController.ts");
const scrollPath = path.join(root, "src", "hooks", "useAgentScroll.ts");
const scrollUtilityPath = path.join(root, "src", "utils", "agentScroll.ts");
const runtimeStatePath = path.join(root, "src", "utils", "agentRuntimeState.ts");
const sseUtilityPath = path.join(root, "src", "utils", "agentSse.ts");
const panelPath = path.join(root, "src", "components", "agent", "AgentChatPanel.tsx");
const rendererPath = path.join(root, "src", "components", "agent", "AgentAnswerRenderer.tsx");
const streamHookPath = path.join(root, "src", "agent", "useAgentStream.ts");
const timelineComponentPath = path.join(root, "src", "components", "agent", "AgentTimeline.tsx");

assert.equal(fs.existsSync(obsoleteRetrievalFlowPath), false, "the legacy agent retrieval shortcut must stay deleted");

for (const filePath of [runtimePath, scrollPath, scrollUtilityPath, runtimeStatePath, sseUtilityPath, panelPath, rendererPath, streamHookPath, timelineComponentPath]) {
  assert.ok(fs.existsSync(filePath), `${path.basename(filePath)} must exist`);
}

const runtime = fs.readFileSync(runtimePath, "utf8");
const conversations = fs.readFileSync(conversationsPath, "utf8");
const controller = fs.readFileSync(controllerPath, "utf8");
const runtimeState = fs.readFileSync(runtimeStatePath, "utf8");
const sseUtility = fs.readFileSync(sseUtilityPath, "utf8");
const scroll = fs.readFileSync(scrollPath, "utf8");
const panel = fs.readFileSync(panelPath, "utf8");
const renderer = fs.readFileSync(rendererPath, "utf8");
const streamHook = fs.readFileSync(streamHookPath, "utf8");
const timelineComponent = fs.readFileSync(timelineComponentPath, "utf8");

assert.match(runtime, /STREAM_UI_FLUSH_DELAY_MS/);
assert.match(runtime, /scheduleNonVisualTask\(flushStreamUi, STREAM_UI_FLUSH_DELAY_MS\)/);
assert.match(runtime, /activeSessionIdRef/);
assert.match(runtime, /createAgentRunSessionId/);
assert.match(runtime, /canCommitAgentRun/);
assert.match(runtime, /runMessages/);
assert.match(scroll, /isAgentScrollNearBottom/);
assert.match(scroll, /agentIsFollowingLatest/);
assert.match(scroll, /followAgentMessagesToLatest/);
assert.match(panel, /onFollowLatest/);
assert.match(panel, /isFollowingLatest/);
assert.match(panel, /回到最新内容/);
assert.match(renderer, /streaming/);
const appendDeltaBlock = runtime.match(/const appendDelta = \(delta: string[^)]*\) => \{[\s\S]*?\n\s+\};/);
assert.ok(appendDeltaBlock, "the main stream must keep one answer-delta update block");
assert.doesNotMatch(
  appendDeltaBlock[0],
  /setAgentProgress/,
  "answer deltas must not re-render the global progress state once per token",
);
const streamAppendDeltaBlock = streamHook.match(/const appendDelta = \(delta: string[^)]*\) => \{[\s\S]*?\n\s+\};/);
assert.ok(streamAppendDeltaBlock, "the compatibility stream must keep one answer-delta update block");
assert.doesNotMatch(
  streamAppendDeltaBlock[0],
  /onProgressChange/,
  "compatibility answer deltas must not re-render progress once per token",
);
assert.match(runtime, /const runAgent = useCallback/);
assert.doesNotMatch(runtime, /runAgentRetrievalOptimizationFlow|parseAgentRetrievalFlowTargets|shouldRunAgentRetrievalOptimizationFlow/);
assert.doesNotMatch(runtime, /\/api\/search/, "agent chat must always use the multi-agent runtime");
assert.doesNotMatch(controller, /prepareAgentRetrievalOptimizationFlow/);
assert.match(runtime, /reset_session_memory: options\?\.resetSessionMemory \?\? false/);
assert.match(runtime, /agentSessionRuntimeRef/);
assert.match(runtime, /consumeSsePayloads/);
assert.match(runtime, /isTerminalAgentRunEvent/);
assert.match(streamHook, /isTerminalAgentRunEvent/);
assert.match(sseUtility, /await yieldControl\(\)/);
assert.match(conversations, /agentSessionRuntimeRef/);
assert.match(conversations, /runtimeSession/);
assert.match(conversations, /runtimeSession\?\.messages/);
assert.match(controller, /const agentSessionRuntimeRef = useRef/);
assert.match(runtimeState, /AgentSessionRuntimeSnapshot/);
assert.match(runtimeState, /updateAgentSessionRuntimeSnapshot/);
assert.match(runtime, /updateAgentSessionRuntimeSnapshot/);
assert.match(conversations, /getAgentSessionRuntimeSnapshot/);
assert.match(runtime, /event\.phase !== "answer_delta"/);
assert.match(runtime, /existingAgent\?\.agentEvents/);
assert.match(runtime, /if \(timelineEvents\.some\(isTerminalAgentRunEvent\)\) terminalRunObserved = true;/);
assert.match(timelineComponent, /memo\(function AgentTimeline/);

function loadTypescriptModule(filePath) {
  const source = fs.readFileSync(filePath, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2020,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
}

const { isAgentScrollNearBottom, getAgentScrollDelay, AGENT_SCROLL_THROTTLE_MS } = await loadTypescriptModule(scrollUtilityPath);
assert.equal(isAgentScrollNearBottom({ scrollTop: 600, clientHeight: 400, scrollHeight: 1000 }), true);
assert.equal(isAgentScrollNearBottom({ scrollTop: 400, clientHeight: 400, scrollHeight: 1000 }), false);
assert.equal(isAgentScrollNearBottom({ scrollTop: 400, clientHeight: 400, scrollHeight: 1000 }, 200), true);
assert.equal(getAgentScrollDelay(1000, 0), 0);
assert.equal(getAgentScrollDelay(1000 + AGENT_SCROLL_THROTTLE_MS / 2, 1000), AGENT_SCROLL_THROTTLE_MS / 2);
assert.equal(getAgentScrollDelay(1000 + AGENT_SCROLL_THROTTLE_MS, 1000), 0);

const {
  canCommitAgentRun,
  createAgentRunSessionId,
  createAgentSessionRuntimeSnapshot,
  getAgentSessionRuntimeSnapshot,
  updateAgentSessionRuntimeSnapshot,
  deleteAgentSessionRuntimeSnapshot,
  clearAgentSessionRuntimeSnapshots,
} = await loadTypescriptModule(runtimeStatePath);
assert.equal(createAgentRunSessionId("session-a", "request-a"), "session-a");
assert.equal(createAgentRunSessionId("", "request-a"), "agent_request-a");
assert.equal(canCommitAgentRun("session-a", "session-a"), true);
assert.equal(canCommitAgentRun("session-b", "session-a"), false);

const runtimeStore = new Map();
const runtimeController = new AbortController();
const runtimeSnapshot = createAgentSessionRuntimeSnapshot("session-a", {
  messages: [{ role: "user", content: "后台问题" }],
  loading: true,
  streaming: true,
  error: "",
  controller: runtimeController,
});
updateAgentSessionRuntimeSnapshot(runtimeStore, runtimeSnapshot);
assert.equal(getAgentSessionRuntimeSnapshot(runtimeStore, "session-a")?.loading, true);
assert.equal(getAgentSessionRuntimeSnapshot(runtimeStore, "session-a")?.messages[0].content, "后台问题");
updateAgentSessionRuntimeSnapshot(runtimeStore, "session-a", {
  messages: [{ role: "user", content: "后台问题" }, { role: "agent", content: "部分回答" }],
  streaming: true,
});
assert.equal(getAgentSessionRuntimeSnapshot(runtimeStore, "session-a")?.messages.length, 2);
assert.equal(getAgentSessionRuntimeSnapshot(runtimeStore, "session-a")?.streaming, true);
deleteAgentSessionRuntimeSnapshot(runtimeStore, "session-a");
assert.equal(getAgentSessionRuntimeSnapshot(runtimeStore, "session-a"), undefined);
updateAgentSessionRuntimeSnapshot(runtimeStore, createAgentSessionRuntimeSnapshot("session-b", { controller: runtimeController, loading: true }));
clearAgentSessionRuntimeSnapshots(runtimeStore, { abort: true });
assert.equal(runtimeController.signal.aborted, true);
assert.equal(runtimeStore.size, 0);

console.log("agent live runtime self-test passed");
