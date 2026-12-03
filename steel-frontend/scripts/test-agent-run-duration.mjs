import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const component = fs.readFileSync(path.join(root, "src", "components", "agent", "AgentChatPanel.tsx"), "utf8");
const durationSource = fs.readFileSync(path.join(root, "src", "utils", "agentRunDuration.ts"), "utf8");
const durationModule = ts.transpileModule(durationSource, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const { agentRunTiming, agentTurnDuration, formatAgentRunDurationParts } = await import(`data:text/javascript;base64,${Buffer.from(durationModule).toString("base64")}`);

const startedAt = "2026-10-05T01:02:03.000Z";
const completedAt = "2026-10-05T01:04:06.000Z";
const rejectedAt = "2026-10-05T01:09:06.000Z";
assert.deepEqual(
  agentRunTiming({
    role: "assistant",
    content: "",
    agentEvents: [
      { phase: "run_started", timestamp: startedAt },
      { phase: "run_completed", timestamp: completedAt },
    ],
  }),
  { start: Date.parse(startedAt), end: Date.parse(completedAt) },
);
assert.deepEqual(agentRunTiming({
  role: "assistant", content: "已拒绝此操作。",
  response: { workflow: { started_at: startedAt, ended_at: rejectedAt } },
  agentEvents: [{ phase: "run_cancelled", timestamp: rejectedAt, payload_summary: { attempt_ended_at: completedAt } }],
}), { start: Date.parse(startedAt), end: Date.parse(completedAt) }, "approval waiting time is excluded after settlement");
assert.match(component, /agentTurnDuration\(messages, active \? clock : undefined/);
assert.match(component, /active \? "正在处理" : waiting \? "等待回答" : "用时"/);
assert.match(component, /formatAgentRunDurationParts\(timing\.duration\)/);
assert.match(component, /inline-grid shrink-0 place-items-center tabular-nums/);
assert.match(component, /style=\{\{ width: `\$\{part\.valueWidthCh\}ch` \}\}/);
assert.deepEqual(formatAgentRunDurationParts(9_000), {
  kind: "units",
  label: "9秒",
  parts: [{ value: 9, label: "秒", valueWidthCh: 2 }],
});
assert.deepEqual(formatAgentRunDurationParts(10_000), {
  kind: "units",
  label: "10秒",
  parts: [{ value: 10, label: "秒", valueWidthCh: 2 }],
});
assert.equal(formatAgentRunDurationParts(59_000).parts.at(-1).valueWidthCh, 2);
assert.deepEqual(formatAgentRunDurationParts(61_000).parts.map(({ label, valueWidthCh }) => ({ label, valueWidthCh })), [
  { label: "分", valueWidthCh: 2 },
  { label: "秒", valueWidthCh: 2 },
]);
assert.deepEqual(formatAgentRunDurationParts(0), {
  kind: "units",
  label: "1秒",
  parts: [{ value: 1, label: "秒", valueWidthCh: 2 }],
});
assert.deepEqual(formatAgentRunDurationParts(500), {
  kind: "units",
  label: "1秒",
  parts: [{ value: 1, label: "秒", valueWidthCh: 2 }],
});
for (const unit of ["年", "月", "天", "小时", "分", "秒"]) {
  assert.ok(durationSource.includes(`"${unit}"`), `missing duration unit ${unit}`);
}
assert.doesNotMatch(durationSource, /不足1秒/);
assert.doesNotMatch(component, /under_second/);

const first = {role:"assistant",content:"预算？",runStartedAt:1000,runEndedAt:10000};
const answer = {role:"user",content:"1100"};
const resumed = {role:"assistant",content:"完成",runStartedAt:70000,runEndedAt:82000};
assert.deepEqual(agentTurnDuration([first,answer,resumed]),{duration:21000,hasTiming:true},
  "one task accumulates processing time without the minute spent waiting for the user");
assert.deepEqual(agentTurnDuration([first,answer,{...resumed,runEndedAt:undefined}],75000),{duration:14000,hasTiming:true});
assert.deepEqual(agentTurnDuration([first]),{duration:9000,hasTiming:true},"waiting tasks keep a frozen duration");
assert.deepEqual(agentTurnDuration([{role:"assistant",content:""}],5000,3000),{duration:2000,hasTiming:true});
assert.deepEqual(agentTurnDuration([{role:"assistant",content:"old answer without timing"}]),{duration:0,hasTiming:false});

console.log("agent run duration self-test passed");
