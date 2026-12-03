import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';

const requests = [];
const releases = [];
let result = {ok: true};
const utilities = {exports: {}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/utils/agentConversationTurns.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, utilities);
const context = { exports: {}, require: name => name.endsWith('/api') ? {API_BASE: ''} : utilities.exports, fetch: async (_url, init) => {
  requests.push(JSON.parse(init.body));
  await new Promise(resolve => releases.push(resolve));
  return result;
} };
const code = ts.transpileModule(fs.readFileSync('src/services/agentConversations.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
vm.runInNewContext(code, context);
const save = context.exports.saveAgentConversationRemote;
const base = { sessionId: 's', title: 'test', messages: [{ role: 'user', content: 'question' }], response: null };
const first = save(base);
const final = save({ ...base, messages: [...base.messages, { role: 'assistant', content: 'final answer' }] });
await new Promise(resolve => setImmediate(resolve));
assert.equal(requests.length, 1);
releases.shift()();
await first;
await new Promise(resolve => setImmediate(resolve));
assert.equal(requests.length, 2);
assert.equal(requests[1].messages[1].content, 'final answer');
releases.shift()();
await final;

const events = Array.from({length: 1600}, (_, seq) => ({event_id: `e${seq}`, run_id: 'r', seq, detail: '事件明细'.repeat(200)}));
const fullResponse = {run_id: 'r', status: 'completed', answer: '完整回答', agentEvents: events,
  workflow: {events, started_at: '2026-11-06T03:23:01Z', ended_at: '2026-11-06T03:23:59Z'}};
const snapshot = {...base, messages: [base.messages[0], {role: 'assistant', content: '完整回答',
  response: fullResponse, agentEvents: events, runStartedAt: 1000, runEndedAt: 59000}], response: fullResponse};
assert(Buffer.byteLength(JSON.stringify(snapshot)) > 2*1024*1024);
const compactSave = save(snapshot);
await new Promise(resolve => setImmediate(resolve));
const compact = requests.at(-1);
assert(Buffer.byteLength(JSON.stringify(compact)) < 20000, 'run events must not be reuploaded with the chat snapshot');
assert.equal(compact.messages[1].runId, 'r');
assert.equal(compact.messages[1].executionStatus, 'completed');
assert.equal(compact.messages[1].agentEvents, undefined);
assert.equal(compact.response.agentEvents, undefined);
assert.equal(compact.response.workflow.events, undefined);
assert.equal(compact.response.answer, '完整回答');
assert.equal(fullResponse.agentEvents.length, 1600, 'saving must not mutate the live timeline');
releases.shift()();
await compactSave;

result = {ok: false, status: 413, json: async () => ({detail: '请求体过大'})};
const failed = save(base);
const rejected = assert.rejects(failed, /HTTP 413.*请求体过大/);
await new Promise(resolve => setImmediate(resolve));
releases.shift()();
await rejected;
result = {ok: true};
const retry = save(base);
await new Promise(resolve => setImmediate(resolve));
releases.shift()();
await retry;
console.log('conversation writes preserve final snapshot order');
console.log('conversation sync omits durable runtime events and reports failed saves');
