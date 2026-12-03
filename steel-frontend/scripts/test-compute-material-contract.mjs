import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const scriptDir = fileURLToPath(new URL(".", import.meta.url));
const sourcePath = new URL("../src/utils/computeMaterialContract.ts", import.meta.url);
const controllerPath = new URL("../src/hooks/useRagAppController.ts", import.meta.url);
const searchModePath = new URL("../src/hooks/useSearchMode.ts", import.meta.url);
const resultWorkspacePath = new URL("../src/hooks/useResultWorkspace.ts", import.meta.url);
const sidebarPath = new URL("../src/components/search/RetrievalSidebarControls.tsx", import.meta.url);
const source = await readFile(sourcePath, "utf8");
const transpiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ES2020,
  },
}).outputText;
const moduleUrl = `data:text/javascript;base64,${Buffer.from(transpiled).toString("base64")}`;
const contract = await import(moduleUrl);
const controllerSource = await readFile(controllerPath, "utf8");
const searchModeSource = await readFile(searchModePath, "utf8");
const resultWorkspaceSource = await readFile(resultWorkspacePath, "utf8");
const sidebarSource = await readFile(sidebarPath, "utf8");

assert.equal(contract.WEAR_RESISTANT_FEATURES.length, 25);
assert.deepEqual(
  contract.recordToComposition("wear_resistant", {
    C: 0.2,
    MN: 1.2,
    碳: 9.9,
    "板坯宽度": 1234,
  }),
  { C: 0.2, MN: 1.2 },
);
assert.deepEqual(
  contract.recordToComposition("nb_microalloy", { 碳: 0.2, 锰: 1.2, C: 9.9 }),
  { 碳: 0.2, 锰: 1.2 },
);
assert.match(controllerSource, /selectedMaterial/);
assert.match(
  controllerSource,
  /setData\(null\);\s*setIncludeProduction\(false\);\s*setActiveTab\("literature"\);\s*\}, \[selectedMaterial\]/,
);
for (const field of [
  "austenitizingTempMin",
  "austenitizingTempMax",
  "austenitizingTimeMin",
  "austenitizingTimeMax",
  "temperingTempMin",
  "temperingTempMax",
  "temperingTimeMin",
  "temperingTimeMax",
]) {
  assert.match(searchModeSource, new RegExp(field));
  assert.match(resultWorkspaceSource, new RegExp(field));
}
assert.match(sidebarSource, /AUSTENITIZING_TEMP_Q/);
assert.match(sidebarSource, /TEMPERING_TEMP_T/);

console.log(`passed: ${scriptDir}`);
