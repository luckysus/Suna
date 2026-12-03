import fs from "node:fs";
import assert from "node:assert/strict";

const tabs = fs.readFileSync("src/components/profile/ProfileTabs.tsx", "utf8");
const center = fs.readFileSync("src/components/profile/ProfileCenter.tsx", "utf8");
const workspace = fs.readFileSync("src/components/rag/RagWorkspace.tsx", "utf8");
const panel = fs.readFileSync("src/components/profile/QueryEnhancementPanel.tsx", "utf8");
const hook = fs.readFileSync("src/hooks/useProfileSettings.ts", "utf8");
const service = fs.readFileSync("src/services/user.ts", "utf8");
const types = fs.readFileSync("src/types/rag.ts", "utf8");

assert.match(workspace, /query-enhancements/);
assert.match(workspace, /查询增强/);
for (const label of ["上下文改写", "同义词扩展", "检索友好改写", "Multi-query", "HyDE", "Step-back", "问题拆解"]) {
  assert.match(panel, new RegExp(label));
}
for (const field of [
  "enable_contextual",
  "enable_alias_expansion",
  "enable_broad_rewrite",
  "enable_multi_query",
  "enable_hyde",
  "enable_step_back",
  "enable_decomposition",
  "max_multi_queries",
  "max_decomposed_queries",
  "max_variant_chars",
  "max_hyde_chars",
  "max_total_chars",
  "stage_timeout_seconds",
]) {
  assert.match(panel, new RegExp(field));
}
assert.match(hook, /getQueryEnhancementAdminConfig/);
assert.match(hook, /saveQueryEnhancementAdminConfig/);
assert.match(service, /security\/query-enhancements/);
assert.match(types, /QueryEnhancementConfigInfo/);
assert.match(workspace, /QueryEnhancementPanel/);
assert.doesNotMatch(tabs, /tab: "query-enhancements"/);
assert.doesNotMatch(center, /QueryEnhancementPanel/);

console.log("query enhancement admin UI contract passed");
