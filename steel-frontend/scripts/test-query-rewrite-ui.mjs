import fs from "node:fs";
import assert from "node:assert/strict";

const types = fs.readFileSync("src/agent/types.ts", "utf8");
const renderer = fs.readFileSync("src/components/agent/AgentAnswerRenderer.tsx", "utf8");

assert.match(types, /query_rewrite\?: AgentQueryRewrite/);
assert.match(renderer, /query_rewrite/);
assert.match(renderer, /original_query/);
assert.match(renderer, /retrieval_query/);
assert.match(renderer, /同义词扩展/);
assert.match(renderer, /Multi-query/);
assert.match(renderer, /HyDE/);
assert.match(renderer, /Step-back/);
assert.match(renderer, /子问题/);

console.log("query rewrite UI contract passed");
