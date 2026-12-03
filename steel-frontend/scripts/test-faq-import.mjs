// File parsing and API contracts; no application server or user data.
import assert from "node:assert/strict";
import {build} from "esbuild";
import * as XLSX from "xlsx";
import {createRequire} from "node:module";

const bundle = await build({entryPoints: ["src/services/faqImport.ts"], bundle: true, platform: "node", format: "cjs", packages: "external", write: false});
const compiled = {exports: {}};
new Function("require", "module", "exports", bundle.outputFiles[0].text)(createRequire(import.meta.url), compiled, compiled.exports);
const {readFAQImport, previewFAQImport, submitFAQImport} = compiled.exports;
const records = [{question: "问题", answers: ["答案一", "答案二"], negative_questions: ["反例"]}];
assert.deepEqual(await readFAQImport(new File([JSON.stringify(records)], "faq.JSON")), {entries: records});
const csv = 'question,answers\nQ,"[""A""]"';
assert.deepEqual(await readFAQImport(new File([csv], "faq.csv")), {content: csv});
function excel(ext, rows, formula = false, extra = false) {
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  if (formula) sheet.B2 = {t: "n", f: "1+1", v: 2};
  XLSX.utils.book_append_sheet(book, sheet, "问答");
  if (extra) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "其他");
  return new File([XLSX.write(book, {type: "array", bookType: ext === "xls" ? "biff8" : "xlsx"})], `faq.${ext}`);
}
for (const ext of ["xlsx", "xls"]) {
  const file = excel(ext, [["question", "answers", "negative_questions"], ["问题", '["答案一","多行\\n答案"]', '["反例"]']]);
  const parsed = await readFAQImport(file);
  assert.equal(parsed.rows[1][0], "问题");
  assert.deepEqual(JSON.parse(parsed.rows[1][1]), ["答案一", "多行\n答案"]);
}
await assert.rejects(readFAQImport(excel("xlsx", [["question", "answer"], ["Q", "A"]], true)), /公式/);
await assert.rejects(readFAQImport(excel("xlsx", [["question", "answer"], ["Q", "A"]], false, true)), /一个数据工作表/);
await assert.rejects(readFAQImport(excel("xlsx", [["question", "answer"], ...Array.from({length: 1001}, () => ["Q", "A"])])), /1000/);
await assert.rejects(readFAQImport(new File(["[]"], "empty.json")), /1–1000/);
await assert.rejects(readFAQImport(new File(["text"], "invalid.txt")), /Excel/);
await assert.rejects(readFAQImport(new File([new Uint8Array(10 * 1024 * 1024 + 1)], "huge.csv")), /10MB/);
const requests = [];
globalThis.fetch = async (url, options) => {
  requests.push({url, body: JSON.parse(options.body)});
  return {ok: true, json: async () => ({entries: records, total: 1, existing_count: 2, expected_snapshot: "a".repeat(64)})};
};
const preview = await previewFAQImport("kb", new File([JSON.stringify(records)], "faq.json"));
assert.equal(requests.length, 1);
assert.ok(requests[0].url.endsWith("/faq-preview"));
await submitFAQImport("kb", preview, "replace");
assert.equal(requests[1].body.mode, "replace");
assert.equal(requests[1].body.expected_snapshot, "a".repeat(64));
await submitFAQImport("kb", preview, "append");
assert.equal(requests[2].body.expected_snapshot, undefined);
console.log("FAQ import: JSON/CSV/XLSX/XLS, validation, read-only preview and confirmation contracts passed.");
