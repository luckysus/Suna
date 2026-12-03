import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const source = fs.readFileSync('src/components/knowledge/KnowledgeClearContents.tsx', 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX}}).outputText;
const state = [], calls = [];
let cursor = 0, tree;
const module = {exports: {}};
new Function('require', 'module', 'exports', compiled)(name => {
  if (name === 'react') return {
    useState(initial) {const index = cursor++; if (!(index in state)) state[index] = initial; return [state[index], value => {state[index] = typeof value === 'function' ? value(state[index]) : value;}];},
    useEffect() {},
  };
  if (name.endsWith('/knowledgeWorkspace')) return {kbPath: id => `/${id}`, knowledgeRequest: (path, method, body) => new Promise((resolve, reject) => calls.push({path, method, body, resolve, reject}))};
  if (name === './KnowledgeDialog') return {default: 'dialog'};
  if (name === './KnowledgeSettingsForm') return {};
  return require(name);
}, module, module.exports);
const render = (mine = true) => {cursor = 0; tree = module.exports.default({kb: {id: 'kb', name: '测试库', is_mine: mine}, onUpdated: async () => {}});};
const nodes = value => !value || typeof value !== 'object' ? [] : Array.isArray(value) ? value.flatMap(nodes) : [value, ...nodes(value.props?.children)];
const content = value => typeof value === 'string' ? value : Array.isArray(value) ? value.map(content).join('') : content(value?.props?.children || '');
const button = label => nodes(tree).find(value => value.type === 'button' && content(value) === label);
const settle = () => new Promise(resolve => setImmediate(resolve));
render(false); assert.equal(tree, null);
render(); button('清空知识库内容').props.onClick(); render();
assert.equal(button('确认永久清空').props.disabled, true);
nodes(tree).find(node => node.type === 'input').props.onChange({target: {value: '测试库'}}); render();
assert.equal(button('确认永久清空').props.disabled, false);
button('确认永久清空').props.onClick(); render();
assert.equal(button('确认永久清空').props.disabled, true);
assert.deepEqual(calls[0].body, {confirmation: '测试库'});
calls.shift().resolve({job: {id: 'job', status: 'failed', completed: 0, total: 2, items: [{id: 'a', title: '文档', error: '在途处理尚未结束'}]}});
await settle(); render();
assert.match(content(tree), /在途处理尚未结束/);
assert.equal(button('重新确认并继续').props.disabled, true);
nodes(tree).find(node => node.type === 'input').props.onChange({target: {value: '测试库'}}); render();
button('重新确认并继续').props.onClick();
assert.equal(calls[0].path, '/kb/clear-contents/job/resume');
calls.shift().reject(new Error('权限已失效')); await settle(); render();
assert.match(content(tree), /权限已失效/);
console.log('Clear UI passed: owner visibility, exact confirmation, pending state, progress, explicit retry, retained error.');
