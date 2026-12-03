import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

const require = createRequire(import.meta.url);
function load(path, overrides = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(path, 'utf8'), {compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText;
  const module = {exports: {}};
  new Function('require', 'module', 'exports', compiled)(name => overrides[name] ?? require(name), module, module.exports);
  return module.exports;
}
const {default: Pipeline} = load('src/components/knowledge/KnowledgeImagePipelineSettings.tsx', {'./KnowledgeSettingsForm': {inputClass: 'input'}, '../../services/knowledgeWorkspace': {}});
const {default: Settings} = load('src/components/knowledge/KnowledgeMultimodalSettings.tsx', {'./KnowledgeSettingsForm': {inputClass: 'input'}, './KnowledgeImagePipelineSettings': {default: Pipeline}});
const {emptySettings, settingsOf} = load('src/services/knowledgeWorkspace.ts', {'./api': {API_BASE: ''}});
const profiles = [{id: 'vision', name: 'Vision', kind: 'vision', model_name: 'vlm'}, {id: 'chat', name: 'Chat', kind: 'chat', model_name: 'chat'}, {id: 'asr', name: 'ASR', kind: 'asr', model_name: 'whisper'}];
const values = {...emptySettings(), image_enabled: true, image_model_id: 'vision', image_description_language: 'zh', image_instructions: '显微组织', audio_model_id: 'asr', asr_enabled: false, search_enabled: false};
const restored = settingsOf({...values, id: 'kb'});
for (const key of ['image_enabled', 'image_model_id', 'image_description_language', 'image_instructions', 'asr_enabled', 'audio_model_id', 'search_enabled']) assert.equal(restored[key], values[key]);
assert.equal(settingsOf({...values, asr_enabled: undefined}).asr_enabled, true);
let changed;
const render = (mode, value = values) => Settings({mode, value, profiles, onChange: next => {changed = next;}});
const html = renderToStaticMarkup(render('image'));
assert.match(html, /显微组织/);
assert.match(html, /value="zh" selected/);
assert.match(html, /Vision/);
assert.doesNotMatch(html, />Chat/);
const children = [];
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) return node.forEach(walk);
  children.push(node);
  walk(node.props?.children);
}
walk(render('asr'));
assert.equal(children.filter(node => node.type === 'select').length, 0, 'disabled ASR hides its model controls');
children.find(node => node.type === 'input').props.onChange({target: {checked: true}});
assert.equal(changed.asr_enabled, true);
assert.equal(changed.audio_model_id, 'asr');
assert.equal(changed.search_enabled, false);
children.length = 0;
walk(render('asr', changed));
assert.equal(children.find(node => node.type === 'select').props.value, 'asr');
children.length = 0;
walk(render('image'));
children.find(node => node.type === 'input').props.onChange({target: {checked: false}});
assert.equal(changed.image_enabled, false);
assert.equal(changed.image_model_id, 'vision');
assert.equal(changed.image_instructions, '显微组织');
console.log('Multimodal settings tests passed: round trip, typed model choices, language, instructions, independent toggles and source exclusion.');
