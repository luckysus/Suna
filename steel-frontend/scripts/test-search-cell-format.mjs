import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const sourcePath = new URL("../src/utils/searchResponse.ts", import.meta.url);
const panelPath = new URL("../src/components/search/SearchResultsPanel.tsx", import.meta.url);
const source = await readFile(sourcePath, "utf8");
const panelSource = await readFile(panelPath, "utf8");
const transpiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled).toString("base64")}`;
const searchResponse = await import(moduleUrl);

assert.equal(searchResponse.formatSearchCell(null), "");
assert.equal(searchResponse.formatSearchCell(1270), 1270);
assert.equal(searchResponse.formatSearchCell(true), "是");
assert.equal(searchResponse.formatSearchCell(["missing_required_value", "placeholder_row"]), "missing_required_value, placeholder_row");
assert.equal(
  searchResponse.formatSearchCell({ YS: 1270, TS: 1550 }),
  '{"YS":1270,"TS":1550}',
);
assert.match(panelSource, /formatSearchCell\(row\[col\]\)/);

console.log(`passed: ${scriptDir}`);
