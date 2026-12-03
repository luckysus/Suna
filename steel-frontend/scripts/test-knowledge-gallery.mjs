import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const source = fs.readFileSync(new URL("../src/components/knowledge/KnowledgeGalleryFilters.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
}}).outputText;
const module = {exports: {}};
new Function("require", "module", "exports", compiled)(name => {
  if (name === "./KnowledgePopover") return {default: ({children}) => React.createElement("details", null, children)};
  if (name === "./KnowledgeSettingsForm") return {buttonClass: "button"};
  return require(name);
}, module, module.exports);
const Filters = module.exports.default;

const searchable = ["name", "caption", "ocr_text"].map(name => ({
  id: `builtin:${name}`, name, source: "builtin", type: "text", label: name, description: "", values: [],
  usage: {in_filter: false, in_searchfield: true, in_sortfield: false},
}));
const attr = {id: "system:contain.text", name: "contain.text", source: "system", type: "extent",
  label: "图片中的文字", description: "", values: [{value: "none", label: "无"}, {value: "block", label: "大段"}],
  usage: {in_filter: true, in_searchfield: false, in_sortfield: false}};
const props = {
  config: {attributes: [...searchable, attr], search_in: null}, facets: [], rules: {}, selections: {}, saving: false,
  onRules: value => {props.rules = value;}, onSelections: value => {props.selections = value;},
  onSearchIn: async value => {props.config.search_in = value; return true;},
};
function elements(node) {
  if (!React.isValidElement(node)) return [];
  return [node, ...React.Children.toArray(node.props.children).flatMap(elements)];
}
const tree = () => Filters(props);
const inputs = type => elements(tree()).filter(node => node.type === "input" && node.props.type === type);
const field = index => inputs("checkbox")[index];

field(0).props.onChange({target: {checked: false}});
assert.deepEqual(props.config.search_in, ["builtin:caption", "builtin:ocr_text"]);
field(1).props.onChange({target: {checked: false}});
assert.deepEqual(props.config.search_in, ["builtin:ocr_text"]);
assert.equal(field(2).props.disabled, true, "cannot deselect the final search field");
field(0).props.onChange({target: {checked: true}});
field(1).props.onChange({target: {checked: true}});
assert.equal(props.config.search_in, null, "selecting every field restores all-field mode");
props.saving = true;
assert.ok(inputs("checkbox").slice(0, searchable.length).every(node => node.props.disabled), "only search scope controls wait for preference saving");
assert.ok(inputs("checkbox").slice(searchable.length).every(node => !node.props.disabled), "attribute filters remain usable while search scope saves");
props.saving = false;

function radio(value) {
  return inputs("radio").find(node => node.props.name === "gallery-rule:system:contain.text:none" && node.props.value === value);
}
radio("off").props.onChange();
assert.deepEqual(props.rules, {"system:contain.text": {none: "off"}});
assert.equal(radio("off").props.checked, true);
radio("on").props.onChange();
assert.deepEqual(props.rules, {"system:contain.text": {none: "on"}});
radio("default").props.onChange();
assert.deepEqual(props.rules, {}, "neutral rules must be removed from the API payload");

props.config.search_in = ["builtin:caption"];
props.rules = {"system:contain.text": {none: "off"}};
props.selections = {"system:contain.text": ["block"]};
const html = renderToStaticMarkup(tree());
assert.match(html, /筛选（3）/);
assert.match(html, /强制显示/);
elements(tree()).find(node => node.type === "button" && node.props.children === "清空筛选").props.onClick();
assert.equal(props.config.search_in, null);
assert.deepEqual(props.rules, {});
assert.deepEqual(props.selections, {});

props.config.attributes.push({...attr, id: "builtin:figure_type", name: "figure_type", values: []});
props.rules = {"builtin:figure_type": {micrograph: "off"}};
assert.match(renderToStaticMarkup(tree()), /micrograph/, "a hidden value must remain editable when no facet matches");
console.log("Gallery search scope, value rules, reset and empty facets passed");
