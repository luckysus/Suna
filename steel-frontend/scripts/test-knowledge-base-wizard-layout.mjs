import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import assert from "node:assert/strict";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const root = resolve(scriptDir, "..");

const wizard = readFileSync(resolve(root, "src/components/KnowledgeBaseWizard.tsx"), "utf8");
const batchCenter = readFileSync(resolve(root, "src/components/BatchCenter.tsx"), "utf8");

assert(
  wizard.includes("lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"),
  "knowledge name and batch center should use a 40/60 desktop grid",
);

assert(
  wizard.indexOf("知识库名称") < wizard.indexOf("<BatchCenter"),
  "knowledge name card should appear before the batch center card",
);

assert(
  batchCenter.includes("className?: string"),
  "BatchCenter should allow the wizard to control card height/layout",
);

assert(
  !batchCenter.includes("上传、解析和向量入库进度会在这里持续更新"),
  "batch center helper text should be removed",
);

console.log("knowledge base wizard layout ok");
