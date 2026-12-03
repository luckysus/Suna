import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const compile = file => ts.transpileModule(fs.readFileSync(file, "utf8"), {
  compilerOptions: {module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX},
}).outputText;
const locationsUrl = `data:text/javascript;base64,${Buffer.from(compile("src/types/sourceLocations.ts")).toString("base64")}`;
const module = await import(locationsUrl);
const {quoteRange, verifiedSourceLocator, sameSourcePosition} = module;
const digest = "a".repeat(64);
const text = "前文😀\n钢材强度来自细晶强化。";
const original = {type: "text", source_hash: digest, quote: text, start: 0, end: Array.from(text).length};
const locator = {...original, start: 4, quote: "钢材强度来自细晶强化。"};
const document = {source_hash: digest, filename: "paper.txt", blocks: [{locator: original}]};
assert.equal(verifiedSourceLocator(document, locator), true);
assert.equal(verifiedSourceLocator(document, {...locator, start: 5}), false);
assert.equal(verifiedSourceLocator({...document, source_hash: "b".repeat(64)}, locator), false);
assert.deepEqual(quoteRange(text, locator.quote), [5, text.length]);
assert.deepEqual(quoteRange("<p>**钢材** | 强度😀</p>", "钢材强度😀"), [5, 16]);
assert.equal(quoteRange(text, "模型编造的来源"), null);
const region = {type: "pdf", page: 2, bbox: [.1, .2, .5, .3], source_hash: digest, quote: "原文"};
assert.equal(sameSourcePosition(region, {...region, bbox: [.5, .5, .8, .8]}), false);
assert.equal(verifiedSourceLocator({source_hash: digest, blocks: [{locator: region}]}, {...region, quote: "其他原文"}), false);
const sheet = {type: "sheet", sheet: "实验", row_start: 5, row_end: 5, source_hash: digest, quote: "Q355"};
assert.equal(sameSourcePosition(sheet, {...sheet, row_start: 6, row_end: 6}), false);
const time = {type: "time", start_ms: 1200, end_ms: 2500, source_hash: digest, quote: "试验记录"};
assert.equal(verifiedSourceLocator({source_hash: digest, blocks: [{locator: time}]}, time), true);
assert.equal(sameSourcePosition(time, {...time, start_ms: 2600, end_ms: 2800}), false);
const require = createRequire(import.meta.url);
const viewerSource = compile("src/components/StructuredSourceViewer.tsx")
  .replace(/from "\.\.\/types\/sourceLocations"/g, `from "${locationsUrl}"`)
  .replace(/from "([^".][^"]*)"/g, (_, name) => name.startsWith("data:") ? `from "${name}"` : `from "${pathToFileURL(require.resolve(name)).href}"`);
const { default: Viewer } = await import(`data:text/javascript;base64,${Buffer.from(viewerSource).toString("base64")}`);
const render = (document, locator) => renderToStaticMarkup(React.createElement(Viewer, {document, locator, url: "/protected/original"}));
const markup = render(document, locator);
assert.match(markup, /<mark[^>]*>钢材强度来自细晶强化。<\/mark>/);
assert.doesNotMatch(render(document, {...locator, quote: "不存在的引用"}), /<mark/);
assert.match(render({filename: "audio.wav", source_hash: digest, blocks: [{locator: time}]}, time), /<audio[^>]*controls/);
const malicious = {...original, quote: '<script>alert("bad")</script>'};
assert.doesNotMatch(render({filename: "source.txt", blocks: [{locator: malicious}]}, undefined), /<script/);
console.log("Source locator verification, Unicode offsets, PDF regions, sheets and transcript times passed");
