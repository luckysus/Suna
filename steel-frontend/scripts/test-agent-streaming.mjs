import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const root = process.cwd();
const ssePath = path.join(root, "src", "utils", "agentSse.ts");
const runtimePath = path.join(root, "src", "hooks", "useAgentRuntime.ts");
const streamHookPath = path.join(root, "src", "agent", "useAgentStream.ts");

assert.ok(fs.existsSync(ssePath), "SSE parser utility must exist");

const source = fs.readFileSync(ssePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const { consumeSsePayloads, isAgentTimelineEvent, parseSsePayloads, scheduleNonVisualTask, splitSseFrames, yieldToBrowser } = await import(moduleUrl);
assert.equal(typeof consumeSsePayloads, "function", "the main stream needs a fair SSE consumer");
assert.equal(typeof yieldToBrowser, "function", "SSE batches need a browser-yield helper");
assert.equal(typeof scheduleNonVisualTask, "function", "stream UI needs a non-visual task scheduler");
assert.equal(isAgentTimelineEvent({ phase: "reasoning" }), true);
assert.equal(isAgentTimelineEvent({ phase: "answer_delta" }), false);

const previousWindow = globalThis.window;
globalThis.window = {
  requestAnimationFrame: () => 0,
};
const hiddenPageYield = await Promise.race([
  yieldToBrowser().then(() => true),
  new Promise(resolve => setTimeout(() => resolve(false), 50)),
]);
assert.equal(hiddenPageYield, true, "stream processing must continue when requestAnimationFrame is paused in a hidden page");
if (previousWindow === undefined) delete globalThis.window;
else globalThis.window = previousWindow;

const previousDocument = globalThis.document;
globalThis.document = { visibilityState: "hidden" };
const previousMessageChannel = globalThis.MessageChannel;
globalThis.MessageChannel = class ThrottledMessageChannel {
  port1 = { onmessage: null, close() {} };
  port2 = { postMessage() {}, close() {} };
};
const hiddenDirectYield = await Promise.race([
  yieldToBrowser().then(() => true),
  new Promise(resolve => setTimeout(() => resolve(false), 50)),
]);
assert.equal(hiddenDirectYield, true, "direct stream consumers must not wait for a throttled hidden-page channel");
let hiddenScheduled = false;
scheduleNonVisualTask(() => { hiddenScheduled = true; });
await Promise.resolve();
assert.equal(hiddenScheduled, true, "hidden-page UI flushes must not depend on a throttled channel");
if (previousMessageChannel === undefined) delete globalThis.MessageChannel;
else globalThis.MessageChannel = previousMessageChannel;

let hiddenReadCount = 0;
const hiddenReader = {
  async read() {
    hiddenReadCount += 1;
    if (hiddenReadCount === 1) {
      return { done: false, value: new TextEncoder().encode('data: {"type":"hidden"}\n\n') };
    }
    return { done: true, value: undefined };
  },
};
const hiddenConsumer = consumeSsePayloads(
  hiddenReader,
  () => {},
  () => new Promise(() => {}),
);
const hiddenConsumerFinished = await Promise.race([
  hiddenConsumer.then(() => true),
  new Promise(resolve => setTimeout(() => resolve(false), 50)),
]);
assert.equal(hiddenConsumerFinished, true, "a hidden page must not block SSE reads on a visual-yield callback");
if (previousDocument === undefined) delete globalThis.document;
else globalThis.document = previousDocument;

const visiblePayloadOrder = [];
let visibleReadCount = 0;
const visibleReader = {
  async read() {
    visibleReadCount += 1;
    if (visibleReadCount === 1) {
      return {
        done: false,
        value: new TextEncoder().encode(
          'data: {"type":"first"}\n\n'
          + 'data: {"type":"second"}\n\n',
        ),
      };
    }
    return { done: true, value: undefined };
  },
};
await consumeSsePayloads(
  visibleReader,
  payload => visiblePayloadOrder.push(payload.type),
  async () => visiblePayloadOrder.push("yield"),
);
assert.deepEqual(
  visiblePayloadOrder,
  ["first", "yield", "second", "yield"],
  "visible SSE frames must yield between payloads so React can render each live step",
);

let frames = splitSseFrames("data: first\n\ndata: second");
assert.deepEqual(frames.frames, ["data: first"]);
assert.equal(frames.remainder, "data: second");
frames = splitSseFrames(frames.remainder, true);
assert.deepEqual(frames.frames, ["data: second"]);
assert.equal(frames.remainder, "");

let result = parseSsePayloads(
  'data: {"type":"agent_event","event":{"detail":"Thought',
);
assert.deepEqual(result.payloads, []);
assert.notEqual(result.remainder, "");

result = parseSsePayloads(`${result.remainder} 内容"}}\r\n\r\n`, false);
assert.equal(result.payloads.length, 1);
assert.equal(result.payloads[0].event.detail, "Thought 内容");
assert.equal(result.remainder, "");

result = parseSsePayloads(
  'data: {"type":"bad"\n\n'
  + 'data: {"type":"answer_delta","delta":"后续内容"}\n\n',
);
assert.deepEqual(result.payloads, [{ type: "answer_delta", delta: "后续内容" }]);
assert.equal(result.invalidCount, 1);

result = parseSsePayloads(
  'data: {"type":"final","response":{"answer":"流尾部完整"}}',
  true,
);
assert.deepEqual(result.payloads, [{ type: "final", response: { answer: "流尾部完整" } }]);
assert.equal(result.remainder, "");

const runtime = fs.readFileSync(runtimePath, "utf8");
const streamHook = fs.readFileSync(streamHookPath, "utf8");
assert.match(runtime, /consumeSsePayloads/);
assert.match(streamHook, /parseSsePayloads/);
for (const sourceText of [runtime, streamHook]) {
  assert.match(sourceText, /scheduleNonVisualTask/);
  assert.doesNotMatch(sourceText, /requestAnimationFrame/);
  assert.match(sourceText, /let hasReceivedStreamPayload = false/);
  assert.match(sourceText, /payload\?\.type && payload\.type !== "heartbeat"/);
}
assert.match(streamHook, /yieldToBrowser/);
assert.match(source, /decoder\.decode\(\)/);
assert.match(streamHook, /decoder\.decode\(\)/);
assert.match(runtime, /scheduleStreamUiFlush/);
assert.match(runtime, /streamFlushCancel/);
assert.match(runtime, /isAgentTimelineEvent/);
assert.doesNotMatch(runtime, /cancelAnimationFrame/);
assert.match(runtime, /if \(hasReceivedStreamPayload\) \{[\s\S]*?setAgentError\(streamError\)/);
assert.match(streamHook, /if \(hasReceivedStreamPayload\) \{\s*throw error;/s);
assert.match(streamHook, /if \(hasReceivedStreamPayload\) \{\s*callbacks\.onError/s);

console.log("agent streaming self-test passed");
