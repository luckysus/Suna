import { API_BASE } from "./api";
import { kbPath, knowledgeRequest, type FAQEntry } from "./knowledgeWorkspace";

export type FAQPreview = {entries: FAQEntry[]; total: number; existing_count: number; expected_snapshot: string};

export async function readFAQImport(file: File): Promise<unknown> {
  if (file.size > 10 * 1024 * 1024) throw new Error("导入文件不能超过10MB");
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "csv") {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
    let content: string;
    try {
      content = new TextDecoder(encoding, {fatal: true}).decode(buffer);
    } catch {
      content = new TextDecoder("gb18030").decode(buffer);
    }
    return {content};
  }
  if (ext === "json") {
    const parsed = JSON.parse(await file.text());
    const entries = Array.isArray(parsed) ? parsed : parsed?.entries;
    if (!Array.isArray(entries) || !entries.length || entries.length > 1000) throw new Error("JSON需要1–1000条问答数组或包含entries的对象");
    return {entries};
  }
  if (ext !== "xlsx" && ext !== "xls") throw new Error("请选择Excel、CSV或JSON文件");
  const XLSX = await import("xlsx");
  const book = XLSX.read(await file.arrayBuffer(), {type: "array", sheetRows: 1002, cellFormula: true});
  const populated = book.SheetNames.filter(name => book.Sheets[name]["!ref"]);
  if (populated.length !== 1) throw new Error("请使用只包含一个数据工作表的Excel文件");
  const sheet = book.Sheets[populated[0]];
  const range = XLSX.utils.decode_range(sheet["!fullref"] || sheet["!ref"]!);
  if (range.e.r - range.s.r > 1000 || range.e.c - range.s.c >= 20) throw new Error("Excel最多1000条问答、20列");
  for (const [key, cell] of Object.entries(sheet)) {
    if (!key.startsWith("!") && cell?.f) throw new Error("Excel包含公式，请先转为文本或值后导入");
  }
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {header: 1, defval: "", raw: false, blankrows: false});
  if (rows.length < 2) throw new Error("Excel需要表头和至少一条问答");
  return {rows};
}

export async function previewFAQImport(kbId: string, file: File): Promise<FAQPreview> {
  return knowledgeRequest(`${kbPath(kbId)}/faq-preview`, "POST", await readFAQImport(file));
}

export function submitFAQImport(kbId: string, preview: FAQPreview, mode: "append" | "replace") {
  return knowledgeRequest(`${kbPath(kbId)}/faq-jobs`, "POST", {
    action: "import", mode, entries: preview.entries,
    expected_snapshot: mode === "replace" ? preview.expected_snapshot : undefined,
  });
}

export async function downloadFAQImportFailures(kbId: string): Promise<Blob> {
  const response = await fetch(`${API_BASE}/api/knowledge-workspace${kbPath(kbId)}/faq/import/last-result/failed-entries`, {
    credentials: "include",
    cache: "no-store",
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(typeof payload.detail === "string" ? payload.detail : `下载失败（${response.status}）`);
  }
  return response.blob();
}
