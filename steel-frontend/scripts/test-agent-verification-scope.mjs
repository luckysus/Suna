import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const source = fs.readFileSync("src/utils/verificationScope.ts", "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 } }).outputText;
const { verificationScope } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
assert.deepEqual(verificationScope(), { passed: [], failed: [], notEvaluated: [] });
assert.deepEqual(verificationScope({ structure: "passed", count: "not_evaluated", values: "failed", answer_semantics: "not_evaluated" }), {
  passed: ["字段结构"], failed: ["字段值"], notEvaluated: ["条数", "全文语义"],
});
assert.deepEqual(verificationScope({ tool_contract: "passed", runtime_facts: "passed", answer_semantics: "not_evaluated" }).notEvaluated, ["全文语义"]);
assert.deepEqual(verificationScope({ evidence: "passed", tool_execution: "failed", answer_semantics: "not_evaluated" }), {
  passed: ["证据引用"], failed: ["工具执行"], notEvaluated: ["全文语义"],
});
const answer = fs.readFileSync("src/components/agent/AgentAnswerRenderer.tsx", "utf8");
const detail = fs.readFileSync("src/components/agent/canvas/TaskDetail.tsx", "utf8");
assert.doesNotMatch(answer, /VerificationScope|data-agent-verification-scope/);
assert.match(fs.readFileSync("src/components/agent/VerificationScope.tsx", "utf8"), /本任务的检查范围/);
assert.match(detail, /<VerificationScope dimensions=\{dimensions\}/);
assert.match(detail, /taskQualityLabel\(task\)/);
const projection = ts.transpileModule(fs.readFileSync("src/components/agent/canvas/projection.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { projectCanvas, taskQualityLabel } = await import(`data:text/javascript;base64,${Buffer.from(projection).toString("base64")}`);
const events = [{ event_id: "finished-review", run_id: "run", seq: 1, task_id: "review", phase: "task_finished",
  status: "completed", timestamp: "2026-11-17T18:12:59", actor_id: "reviewer", payload_summary: {
    task_protocol: 1, parent_task_id: "parent", result: { quality_status: "passed", validation_results: {
      delivery_quality: { scope: "evidence_references", dimensions: { evidence: "passed", tool_execution: "failed" } },
    } },
  } }];
assert.equal(taskQualityLabel(projectCanvas(events).tasks.review), "引用检查通过 · 工具异常");
assert.equal(taskQualityLabel(projectCanvas(JSON.parse(JSON.stringify(events))).tasks.review), "引用检查通过 · 工具异常");
console.log("agent verification scope tests passed");
