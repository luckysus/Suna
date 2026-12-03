import fs from "node:fs";
import assert from "node:assert/strict";

const service = fs.readFileSync("src/services/evaluation.ts", "utf8");
const hook = fs.readFileSync("src/hooks/useEvaluationDashboard.ts", "utf8");
const types = fs.readFileSync("src/types/evaluation.ts", "utf8");
const tabs = fs.readFileSync("src/components/profile/ProfileTabs.tsx", "utf8");
const center = fs.readFileSync("src/components/profile/ProfileCenter.tsx", "utf8");
const panel = fs.readFileSync("src/components/profile/EvaluationDashboard.tsx", "utf8");
const workspace = fs.readFileSync("src/components/rag/RagWorkspace.tsx", "utf8");

for (const path of ["evaluations/datasets", "evaluations/runs", "evaluations/runs/"]) {
  assert.match(service, new RegExp(path));
}
for (const field of ["summary_metrics", "ragas_metrics", "reference_answer", "expected_answer_points", "evidence_sources"]) {
  assert.match(types, new RegExp(field));
}
for (const field of ["startRun", "cancelRun", "selectedRun", "setInterval", "completed_with_errors"]) {
  assert.match(hook, new RegExp(field));
}
assert.match(hook, /setRuns\(nextRuns\);\s*setError\(""\)/, "successful polling should clear stale errors");
assert.match(workspace, /evaluations/);
assert.match(workspace, /RAG 对比实验/);
assert.match(workspace, /isSecurityAdmin/);
for (const label of ["非 RAG", "RAG", "回答正确率", "关键要点覆盖", "无依据声明", "Recall", "MRR", "NDCG", "must-recall", "provenance", "RAGAS", "未启用", "标准答案", "证据来源"]) {
  assert.match(panel, new RegExp(label));
}
for (const state of ["queued", "running", "completed_with_errors", "failed", "cancelled", "不可计算", "未标注"]) {
  assert.match(panel, new RegExp(state));
}
assert.match(panel, /include_internal_ids|label_mode/);
assert.match(workspace, /EvaluationDashboard/);
assert.doesNotMatch(tabs, /tab: "evaluations"/);
assert.doesNotMatch(center, /EvaluationDashboard/);

console.log("evaluation dashboard UI contract passed");
