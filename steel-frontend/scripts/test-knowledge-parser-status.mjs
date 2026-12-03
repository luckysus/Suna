import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const source = fs.readFileSync('src/components/knowledge/KnowledgeParserStatus.tsx', 'utf8');
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX}}).outputText;
const module = {exports: {}};
new Function('require', 'module', 'exports', compiled)(name => name === '../../services/api' ? {fetchJson: () => {throw new Error('SSR must not request data');}} : require(name), module, module.exports);
const {default: Status, parserFeedback} = module.exports;
const available = {status: 'available', message: '内置解析可用'};
const configured = {status: 'configured', message: '配置就绪；尚未验证远端'};
const unavailable = {status: 'unavailable', message: '缺少语音模型'};
const data = {engines: {builtin: available, mineru: configured, asr: unavailable}, file_types: {'.txt': {...available, engine: 'builtin'}, '.pdf': {...configured, engine: 'mineru'}, '.wav': {...unavailable, engine: 'asr'}}, xlsx_builtin: available, xls_builtin: available, libreoffice: available, remote_checked: false};
assert.deepEqual(parserFeedback(data, ['a.PDF', 'b.pdf', 'a.txt', 'a.wav', 'no-extension', 'a.exe']).map(row => [row.label, row.status]), [['.pdf', 'configured'], ['.txt', 'available'], ['.wav', 'unavailable'], ['无扩展名', 'unavailable'], ['.exe', 'unavailable']]);
assert.equal(parserFeedback(data).length, 7);
const legacy = {status: 'unavailable', message: '旧Office内置解析需要LibreOffice'};
const withLegacy = {...data, libreoffice: legacy, file_types: {...data.file_types, '.xls': {...legacy, engine: 'builtin'}, '.doc': {...configured, engine: 'mineru'}, '.ppt': {...configured, engine: 'mineru'}}};
assert.equal(parserFeedback(withLegacy).at(-1).message, legacy.message);
assert.deepEqual(parserFeedback(withLegacy, ['old.XLS', 'old.DOC', 'old.PPT']).map(row => row.status), ['unavailable', 'configured', 'configured']);
assert.deepEqual(parserFeedback(data, []), []);
const html = renderToStaticMarkup(React.createElement(Status, {kbId: 'private'}));
assert.match(html, /正在检测解析器配置/);
assert.match(html, /配置就绪不代表远端服务可用/);
assert.match(html, /type="button"/);
assert.match(html, /aria-live="polite"/);
console.log('Parser feedback tests passed: file types, deduplication, unknown formats, honest status and accessible loading.');

// Exercise effects without starting a browser or HTTP server.
const states = [], requests = [];
let cursor = 0, effectCursor = 0;
const effectDeps = [], cleanups = [], effects = [];
const cleanup = () => cleanups.forEach(fn => fn?.());
const hooks = {
  useState(initial) {
    const slot = cursor++;
    if (!(slot in states)) states[slot] = initial;
    return [states[slot], value => {states[slot] = typeof value === 'function' ? value(states[slot]) : value;}];
  },
  useEffect(callback, deps) {
    const slot = effectCursor++;
    if (!effectDeps[slot] || deps.some((value, index) => value !== effectDeps[slot][index])) {
      effects[slot] = callback; effectDeps[slot] = deps;
    }
  },
};
const live = {exports: {}};
new Function('require', 'module', 'exports', compiled)(name => name === 'react' ? hooks : name === '../../services/api' ? {
  fetchJson: (path, init) => new Promise((resolve, reject) => requests.push({path, init, resolve, reject})),
} : require(name), live, live.exports);
const render = props => {
  cursor = 0;effectCursor = 0;
  const tree = live.exports.default(props);
  effects.forEach((effect, slot) => {if (effect) {cleanups[slot]?.();cleanups[slot] = effect();effects[slot] = null;}});
  return tree;
};
const settle = () => new Promise(resolve => setImmediate(resolve));
render({kbId: 'first'});
render({kbId: 'second'});
assert.equal(requests[0].init.signal.aborted, true);
requests[0].resolve(data);
await settle();
assert.equal(states[0], null, 'stale response must not replace current KB state');
assert.equal(requests[1].path, '/api/knowledge-parsers/status?kb_id=second');
requests[1].reject(new Error('secret raw server error'));
await settle();
assert.match(states[1], /可用性未知/);
assert.equal(states[1].includes('secret'), false);
const failedTree = render({kbId: 'second'});
failedTree.props.children[0].props.children[1].props.onClick();
render({kbId: 'second'});
assert.equal(states[1], '');
requests[2].resolve(data);
await settle();
assert.equal(states[0].data, data);
cleanup();
assert.equal(requests[2].init.signal.aborted, true);
console.log('Parser effects passed: KB switching, stale responses, safe errors, refresh and unmount cancellation.');

const rulesSource = fs.readFileSync('src/components/knowledge/KnowledgeParserRules.tsx', 'utf8');
const rulesCode = ts.transpileModule(rulesSource, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX}}).outputText;
const rulesModule = {exports: {}};
new Function('require', 'module', 'exports', rulesCode)(name => name === './KnowledgeParserStatus' ? {default: () => null} : name === './KnowledgeSettingsForm' ? {inputClass: 'input'} : require(name), rulesModule, rulesModule.exports);
const rulesHtml = renderToStaticMarkup(React.createElement(rulesModule.exports.default, {value: [{file_types: ['xlsx', 'xls'], engine: 'builtin'}], onChange: () => {}}));
assert.equal((rulesHtml.match(/电子表格第一行作为表头/g) || []).length, 1, 'XLSX label must stay unique');
assert.match(rulesHtml, /旧版 Excel（XLS）第一行作为表头/);
assert.match(rulesHtml, /\.doc/);
assert.match(rulesHtml, /\.ppt/);
assert.match(rulesHtml, /思维导图/);
console.log('Legacy Office rule labels passed: XLS and XLSX controls are distinct.');
