import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import ts from 'typescript';

const source = fs.readFileSync('src/utils/agentFlow.ts', 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const context = { exports: {}, require: () => ({}) };
vm.runInNewContext(code, context);

const messages = [
  { role: 'user', content: '第一问' },
  { role: 'assistant', content: '第一答' },
  { role: 'user', content: '旧追问', context: { images: [{ name: '试样.png', data: 'image-data' }], tags: ['联网搜索'] } },
  { role: 'assistant', content: '旧回答' },
  { role: 'user', content: '后续问题' },
];
const branch = context.exports.buildEditedAgentBranch(messages, 2, '  新追问  ');
assert.equal(branch.content, '新追问');
assert.deepEqual(branch.baseMessages.map(message => message.content), ['第一问', '第一答']);
assert.equal(branch.context.images[0].data, 'image-data');
assert.equal(context.exports.buildEditedAgentBranch(messages, 1, '不可编辑'), null);
assert.equal(context.exports.buildEditedAgentBranch(messages, 2, '   ').content, '');
console.log('edited turns branch at the edited user message and retain its context');
