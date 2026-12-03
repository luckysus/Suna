import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const sourcePath = path.join(root, "src", "agent", "agentRunDisplay.ts");
const source = fs.readFileSync(sourcePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ES2020,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;

const moduleUrl = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
const { stripInternalAgentBlocks } = await import(moduleUrl);

assert.equal(
  stripInternalAgentBlocks("结论 A\n<memory_compiler>{\"secret\":1}</memory_compiler>\n结论 B"),
  "结论 A\n\n\n结论 B",
);
assert.equal(
  stripInternalAgentBlocks("可展示\n```agent-internal\nhidden\n```\n继续"),
  "可展示\n\n\n继续",
);

console.log("agentRunDisplay self-test passed");

const require = createRequire(import.meta.url);
const rendererSource = fs.readFileSync(path.join(root, "src/components/answer/AnswerRenderer.tsx"), "utf8")
  .replace(/import \{ proxyImg \} from "[^"]+";/, "const proxyImg = (value: string) => value;")
  .replace(/import CitationDrawer from "[^"]+";/, "const CitationDrawer = () => null;");
const rendererJs = ts.transpileModule(rendererSource, {
  compilerOptions: { module: ts.ModuleKind.ES2020, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText.replace(/from "([^".][^"]*)"/g, (_, name) => `from "${pathToFileURL(require.resolve(name)).href}"`);
const { default: AnswerRenderer } = await import(`data:text/javascript;base64,${Buffer.from(rendererJs).toString("base64")}`);
const markdown = "介绍\n\n**一、比较**\n\n| 维度 | 结果 |\n| --- | --- |\n| 性能 | 高 |\n\n一句话概括。\n\n**二、建议**\n\n- **重点**：内容\n\n下一段。";
assert.equal(stripInternalAgentBlocks(markdown), markdown);
assert.equal(stripInternalAgentBlocks("第一行  \n第二行"), "第一行  \n第二行");
const render = (answer, streaming) => renderToStaticMarkup(React.createElement(AnswerRenderer, { answer, literatureResults: [], streaming }));
const finalHtml = render(stripInternalAgentBlocks(markdown), false);
const streamingHtml = render(markdown, true);
assert.notEqual(streamingHtml, finalHtml);
assert.match(streamingHtml, /stream-fade-tail/);
assert.match(finalHtml, /<strong>重点<\/strong>/);
assert.ok(finalHtml.indexOf("</table>") < finalHtml.indexOf("一句话概括"));
assert.ok(finalHtml.indexOf("</table>") < finalHtml.indexOf("二、建议"));
for (let end = 1; end <= markdown.length; end++) render(markdown.slice(0, end), true);
console.log("streaming Markdown and table boundaries passed");
