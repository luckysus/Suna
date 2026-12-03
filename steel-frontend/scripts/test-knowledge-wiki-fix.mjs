// Exercise the actual component handlers without a server or extra test framework.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const compiled = ts.transpileModule(fs.readFileSync('src/components/knowledge/KnowledgeWikiFixAssistant.tsx', 'utf8'), {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX},
}).outputText;
const states = [], requests = [];
let cursor = 0, effect, mounted = false, saved;
const hooks = {
  useState(initial) {const slot = cursor++; if (!(slot in states)) states[slot] = initial; return [states[slot], value => {states[slot] = value;}];},
  useEffect(callback) {if (!mounted) effect = callback;},
};
const module = {exports: {}};
new Function('require', 'module', 'exports', compiled)(name => {
  if (name === 'react') return hooks;
  if (name.endsWith('/knowledgeWorkspace')) return {
    kbPath: id => '/' + id,
    knowledgeRequest: (path, method, body) => new Promise((resolve, reject) => requests.push({path, method, body, resolve, reject})),
  };
  if (name === './KnowledgeDialog') return {default: 'dialog'};
  if (name === './KnowledgeSettingsForm') return {};
  if (name === './KnowledgeWikiSources') return {default: 'document-sources'};
  return require(name);
}, module, module.exports);
const props = {kb: {id: 'kb'}, page: {id: 'page', title: 'Wiki', revision: 1, sources: []}, onClose() {}, async onApplied(id) {saved = id;}};
let tree;
const render = () => {cursor = 0; tree = module.exports.default(props); if (effect) {effect();effect = null;mounted = true;} return tree;};
const nodes = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
const text = node => typeof node === 'string' ? node : Array.isArray(node) ? node.map(text).join('') : text(node?.props?.children || '');
const button = label => nodes(tree).find(node => node.type === 'button' && text(node) === label);
const settle = () => new Promise(resolve => setImmediate(resolve));
render();
assert.equal(button('生成修复草稿').props.disabled, true);
nodes(tree).find(node => node.type === 'document-sources').props.onAvailabilityChange(true, []);
render();
assert.equal(button('生成修复草稿').props.disabled, true, 'no sources cannot generate');
nodes(tree).find(node => node.type === 'document-sources').props.onChange(['doc']);
render();button('生成修复草稿').props.onClick();
assert.equal(requests[0].path, '/kb/wiki/page/fix-draft');
assert.deepEqual(requests[0].body.document_ids, ['doc']);
const draft = {draft_id: 'draft1', before: {content: 'Original', summary: 'Original summary'}, after: {content: 'Fixed[1]', summary: 'Summary[1]'}, sources: [{document_id: 'doc', title: 'Source'}]};
requests.shift().resolve(draft);await settle();render();
assert.match(text(tree), /Original/);assert.match(text(tree), /Fixed\[1\]/);
assert.equal(button('确认应用修复').props.disabled, true);
nodes(tree).find(node => node.type === 'textarea').props.onChange({target: {value: '保留单位'}});
render();button('继续修复并预览').props.onClick();
assert.equal(requests[0].body.previous_draft_id, 'draft1');
assert.equal(requests[0].body.instructions, '保留单位');
requests.shift().reject(new Error('来源已变化'));await settle();render();
assert.equal(button('确认应用修复'), undefined, 'failed continuation invalidates old draft');
button('生成修复草稿').props.onClick();
assert.equal(requests[0].body.previous_draft_id, null);
requests.shift().resolve({...draft, draft_id: 'draft2'});await settle();render();
nodes(tree).filter(node => node.type === 'input').at(-1).props.onChange({target: {checked: true}});
render();assert.equal(button('确认应用修复').props.disabled, false);
button('确认应用修复').props.onClick();
assert.deepEqual(requests[0].body, {draft_id: 'draft2'}, 'apply sends no client-editable content or fingerprints');
requests.shift().resolve({page_id: 'page'});await settle();render();
assert.equal(saved, 'page');
assert.equal(button('确认应用修复'), undefined);
console.log('Wiki fix UI passed: sources, preview, continuation, failed-draft invalidation and explicit confirmation.');
