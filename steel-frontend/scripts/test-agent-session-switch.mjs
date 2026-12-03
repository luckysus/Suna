import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const sourcePath = path.join(process.cwd(), "src", "utils", "agentSse.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;

const { consumeSsePayloads } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`,
);

const encoder = new TextEncoder();
const chunks = [
  "data: {\"type\":\"first\"}\n\n",
  "data: {\"type\":\"second\"}\n\n",
  "data: {\"type\":\"third\"}\n\n",
];
let nextChunk = 0;
let yieldCount = 0;
const payloads = [];
const reader = {
  async read() {
    if (nextChunk >= chunks.length) return { done: true, value: undefined };
    return { done: false, value: encoder.encode(chunks[nextChunk++]) };
  },
};

await consumeSsePayloads(
  reader,
  (payload) => payloads.push(payload.type),
  async () => {
    yieldCount += 1;
  },
);

assert.deepEqual(payloads, ["first", "second", "third"]);
assert.equal(
  yieldCount,
  chunks.length,
  "the stream consumer must yield between individual SSE chunks so clicks can switch sessions",
);

console.log("agent session switch stream self-test passed");
