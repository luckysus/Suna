import fs from "node:fs";
import assert from "node:assert/strict";

const main = fs.readFileSync("src/components/layout/RagMainContent.tsx", "utf8");
const shell = fs.readFileSync("src/components/layout/RagAppShell.tsx", "utf8");
const overlays = fs.readFileSync("src/components/layout/RagAppOverlays.tsx", "utf8");
const controller = fs.readFileSync("src/hooks/useRagAppController.ts", "utf8");
const tabs = fs.readFileSync("src/components/profile/ProfileTabs.tsx", "utf8");
const center = fs.readFileSync("src/components/profile/ProfileCenter.tsx", "utf8");
const page = fs.readFileSync("src/pages/RagPage.tsx", "utf8");
const workspace = fs.readFileSync("src/components/rag/RagWorkspace.tsx", "utf8");
const profilePageCall = overlays.match(/<ProfilePage[\s\S]*?\/>/)?.[0] ?? "";

assert.match(main, /RAG/);
assert.match(main, /知识库[\s\S]*RAG[\s\S]*模型训练/);
assert.match(main, /onOpenRag|setShowRag/);
assert.match(shell, /showRag/);
assert.match(overlays, /RagPage/);
assert.match(controller, /showRag/);
assert.match(page, /RagWorkspace/);
assert.match(workspace, /showRag/);
for (const label of ["文献解析", "检索模型", "查询增强", "RAG 对比实验"]) {
  assert.match(workspace, new RegExp(label));
}
for (const explanatoryText of [
  "集中管理文献解析、检索链路、查询增强和 RAG 对比实验。",
  "配置论文解析和入库前处理",
  "配置 Embedding 与 Rerank",
  "管理检索前的问题扩展",
  "比较 RAG 与非 RAG 的回答质量",
  "文献解析统一调用 MinerU 官方线上 API。API Key 只会加密保存，不会在前端回显。",
  "文献检索统一使用硅基流动云端 API。API Key 只会加密保存，不会在前端回显。",
]) {
  assert.doesNotMatch(workspace, new RegExp(explanatoryText));
}
assert.match(workspace, /fixed inset-0[^\"]*text-base/);
assert.match(workspace, /block text-base font-semibold/);
assert.match(workspace, /h-10[^\"]*text-base/);
for (const tab of ["mineru", "retrieval", "query-enhancements", "evaluations"]) {
  assert.doesNotMatch(tabs, new RegExp(`tab: "${tab}"`));
}
assert.doesNotMatch(center, /QueryEnhancementPanel|EvaluationDashboard/);
for (const prop of [
  "evaluationDashboard",
  "queryEnhancementConfig",
  "mineruProcessingConfig",
  "retrievalModelsConfig",
]) {
  assert.doesNotMatch(profilePageCall, new RegExp(`\\s${prop}=`));
}

console.log("RAG workspace UI contract passed");
