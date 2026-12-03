import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const rendererPath = path.join(root, "src", "components", "agent", "AgentAnswerRenderer.tsx");
const timelinePath = path.join(root, "src", "components", "agent", "AgentTimeline.tsx");
const timelineUtilsPath = path.join(root, "src", "utils", "agentTimeline.ts");
const typesPath = path.join(root, "src", "agent", "types.ts");
const runtimePath = path.join(root, "src", "hooks", "useAgentRuntime.ts");

const renderer = fs.readFileSync(rendererPath, "utf8");
const timeline = fs.readFileSync(timelinePath, "utf8");
const timelineUtils = fs.readFileSync(timelineUtilsPath, "utf8");
const types = fs.readFileSync(typesPath, "utf8");
const runtime = fs.readFileSync(runtimePath, "utf8");

assert.match(timelineUtils, /已思考（用时/);
assert.match(timelineUtils, /phase === "assistant_message"/);
assert.match(timelineUtils, /phase === "tool_call_started"/);
assert.match(timelineUtils, /phase === "tool_call_progress"/);
assert.match(timelineUtils, /phase === "tool_call_completed"/);
assert.match(timeline, /正在思考/);
assert.match(timeline, /useState\(\(\) => !completed\)/);
assert.match(timeline, /setOpen\(false\)/);
assert.match(timelineUtils, /toolCallKey/);
assert.doesNotMatch(types, /AgentExecutionTraceEntry/);
assert.doesNotMatch(types, /executionTrace/);
assert.match(types, /agentEvents\?: AgentRunEvent\[\]/);
assert.doesNotMatch(runtime, /reasoning_delta/);
assert.doesNotMatch(runtime, /execution_trace/);
assert.match(runtime, /agent_event/);
assert.match(renderer, /<AgentTimeline/);
assert.doesNotMatch(renderer, /ReactMarkdown/);
assert.doesNotMatch(renderer, /<AgentSubagentTimeline/);
assert.match(timeline, /agentEvents/);
assert.match(timeline, /AgentCanvas events=\{agentEvents\}/);
assert.doesNotMatch(timeline, /data-agent-subagent-task/);
assert.doesNotMatch(timeline, /思考\s*[-→>]+.*工具\s*[-→>]+.*分析\s*[-→>]+.*返回/s);
assert.match(timelineUtils, /seq/);
assert.match(timelineUtils, /event_id/);
assert.doesNotMatch(timelineUtils, /legacyEvents/);
assert.doesNotMatch(timelineUtils, /executionTrace/);
assert.doesNotMatch(timeline, /legacyReasoning|legacyExecutionTrace|AgentExecutionTraceEntry/);
assert.doesNotMatch(renderer, /executionTrace|legacyReasoning|legacyExecutionTrace/);
assert.doesNotMatch(renderer, /className="agent-reasoning-md"/);
assert.match(renderer, /AgentTimeline agentEvents=\{agentEvents\}/);

console.log("agent execution trace self-test passed");
