import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

/**
 * Keeps the SSE contract single-sourced across the backend and both stream
 * consumers. Without this, adding a payload type to the backend and wiring it
 * into only one hook stays silent until someone notices the missing UI.
 */

const root = process.cwd();
const repoRoot = path.join(root, "..");
const typesPath = path.join(root, "src", "agent", "types.ts");
const runtimePath = path.join(root, "src", "hooks", "useAgentRuntime.ts");
const streamHookPath = path.join(root, "src", "agent", "useAgentStream.ts");

const compiled = ts.transpileModule(fs.readFileSync(typesPath, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { AGENT_SSE_PAYLOAD_TYPES } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);
assert.ok(Array.isArray(AGENT_SSE_PAYLOAD_TYPES), "types.ts must export the SSE payload type list");

// --- 1. The union must match what the backend actually yields -------------
const backendSources = [
  "backend/services/agent_streaming.py",
  "backend/agent/streaming.py",
  "backend/agent/runtime.py",
];
const emitted = new Set();
for (const relative of backendSources) {
  const text = fs.readFileSync(path.join(repoRoot, relative), "utf8");
  for (const match of text.matchAll(/"type":\s*"([a-z_]+)"/g)) emitted.add(match[1]);
}

const declared = new Set(AGENT_SSE_PAYLOAD_TYPES);
const missingFromUnion = [...emitted].filter(name => !declared.has(name)).sort();
const notEmitted = [...declared].filter(name => !emitted.has(name)).sort();
assert.deepEqual(missingFromUnion, [],
  `backend emits payload types absent from AGENT_SSE_PAYLOAD_TYPES: ${missingFromUnion.join(", ")}`);
assert.deepEqual(notEmitted, [],
  `AGENT_SSE_PAYLOAD_TYPES declares types the backend never emits: ${notEmitted.join(", ")}`);

// --- 2. Both consumers must agree on what they handle ---------------------
// A type listed here is deliberately ignored by that hook. Add an entry with a
// reason, or handle the payload — do not widen this list to silence a failure.
const INTENTIONAL_GAPS = {
  "useAgentRuntime.ts": {
    tool_progress_update: "载荷是 tool_progress 状态增量，前端尚未建模其形状",
  },
  "useAgentStream.ts": {
    web_sources: "知识库助手不开联网检索，后端不会为它发射该事件",
    stream_fallback: "知识库助手只走单次请求，不展示工作流回退提示",
    tool_progress_update: "同 useAgentRuntime：载荷形状未建模",
  },
};

for (const hookPath of [runtimePath, streamHookPath]) {
  const name = path.basename(hookPath);
  const source = fs.readFileSync(hookPath, "utf8");
  const handled = new Set(
    [...source.matchAll(/payload\.type === "([a-z_]+)"/g)].map(match => match[1]),
  );

  const stale = [...handled].filter(type => !declared.has(type)).sort();
  assert.deepEqual(stale, [],
    `${name} dispatches on payload types the backend never emits: ${stale.join(", ")}`);

  const waived = INTENTIONAL_GAPS[name] ?? {};
  const unhandled = [...declared].filter(type => !handled.has(type) && !(type in waived)).sort();
  assert.deepEqual(unhandled, [],
    `${name} silently drops backend payload types: ${unhandled.join(", ")}. ` +
    "Handle them, or record a reason in INTENTIONAL_GAPS.");

  const staleWaivers = Object.keys(waived).filter(type => handled.has(type) || !declared.has(type)).sort();
  assert.deepEqual(staleWaivers, [],
    `${name} has INTENTIONAL_GAPS entries that are no longer gaps: ${staleWaivers.join(", ")}`);
}

console.log(`agent SSE contract OK — ${declared.size} payload types, both consumers aligned`);
