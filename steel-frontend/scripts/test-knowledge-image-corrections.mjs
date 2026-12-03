import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const source = fs.readFileSync('src/components/knowledge/KnowledgeImageCorrections.tsx', 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX}}).outputText;
const states = [], requests = [];
let cursor = 0, mounted = false, effect;
const hooks = {
  useState(initial) { const index = cursor++; if (!(index in states)) states[index] = initial; return [states[index], value => {states[index] = typeof value === 'function' ? value(states[index]) : value;}]; },
  useEffect(callback) {if (!mounted) effect = callback;},
};
const module = {exports: {}};
new Function('require', 'module', 'exports', compiled)(name => {
  if (name === 'react') return hooks;
  if (name.endsWith('/knowledgeWorkspace')) return {knowledgeRequest: (path, method, body) => new Promise((resolve, reject) => requests.push({path, method, body, resolve, reject}))};
  if (name === './KnowledgeSettingsForm') return {};
  return require(name);
}, module, module.exports);
let tree;
const render = canWrite => {cursor = 0;tree = module.exports.default({path: '/kb/documents/doc', canWrite});if (effect) {effect();effect = null;mounted = true;}return tree;};
const nodes = node => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(nodes) : [node, ...nodes(node.props?.children)];
const text = node => typeof node === 'string' ? node : Array.isArray(node) ? node.map(text).join('') : text(node?.props?.children || '');
const button = label => nodes(tree).find(node => node.type === 'button' && text(node) === label);
const settle = () => new Promise(resolve => setImmediate(resolve));
render(false);
requests.shift().resolve({images: [{id: 1, name: 'Fig 1', caption: 'old', ocr_text: 'OCR', revision: 'a'.repeat(64)}]});
await settle();render(false);
assert.equal(button('纠正识别内容'), undefined);
render(true);button('纠正识别内容').props.onClick();render(true);
nodes(tree).find(node => node.type === 'textarea').props.onChange({target: {value: 'corrected'}});render(true);
nodes(tree).find(node => node.type === 'form').props.onSubmit({preventDefault() {}});render(true);
assert.equal(button('保存并更新向量…').props.disabled, true);
assert.equal(requests[0].method, 'PUT');assert.equal(requests[0].body.expected_revision, 'a'.repeat(64));
requests.shift().reject(new Error('版本冲突'));await settle();render(true);
assert.match(text(tree), /版本冲突/);
assert.equal(nodes(tree).find(node => node.type === 'textarea').props.value, 'corrected');
nodes(tree).find(node => node.type === 'form').props.onSubmit({preventDefault() {}});
requests.shift().resolve({});await settle();
requests.shift().resolve({images: [{id: 1, name: 'Fig 1', caption: 'corrected', ocr_text: 'OCR', revision: 'b'.repeat(64)}]});
await settle();render(true);
assert.match(text(tree), /已更新图片识别内容及关联分块/);
assert.equal(nodes(tree).some(node => node.type === 'textarea'), false);
console.log('Image correction UI passed: viewer permissions, revision, pending state, retained failed draft and successful refresh.');
