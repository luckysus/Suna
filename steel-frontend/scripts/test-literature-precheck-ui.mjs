import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const hook = read("src", "hooks", "useLiteratureUpload.ts");
const workflow = read("src", "utils", "literatureUploadWorkflow.ts");
const wizard = read("src", "components", "KnowledgeBaseWizard.tsx");
const uploadRow = read("src", "components", "KnowledgeUploadFileRow.tsx");
const service = read("src", "services", "literature.ts");

assert.match(service, /export async function precheckLiteratureDocument/);
assert.match(service, /export async function getLiteratureFileSha256/);
assert.match(hook, /prepareKnowledgeUpload/);
assert.match(workflow, /getLiteratureFileSha256/);
assert.match(workflow, /precheckLiteratureDocument/);
assert.match(workflow, /createLiteratureBatch/);
assert.match(hook, /status: "prechecking"/);
assert.match(hook, /precheckStatus/);
assert.match(uploadRow, /预检中/);
assert.match(uploadRow, /suggested_upload_mode/);
assert.match(uploadRow, /duplicate_document_id/);
assert.match(uploadRow, /needs_ocr/);

console.log("literature precheck UI contract passed");
