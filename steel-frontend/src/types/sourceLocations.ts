type SourceEvidence = { source_hash: string; quote: string };
export type SourceLocator = SourceEvidence & (
  | { type: "pdf"; page: number; bbox?: [number, number, number, number] }
  | { type: "docx"; block: number }
  | { type: "slide"; slide: number }
  | { type: "sheet"; sheet: string; row_start: number; row_end: number }
  | { type: "text"; start: number; end: number }
  | { type: "time"; start_ms: number; end_ms: number }
  | { type: "section"; section: number }
  | { type: "image"; image_sha256: string }
);
export type SourceBlock = { locator: SourceLocator; cells?: string[] | null };
export type OriginalDocument = { source_hash: string; filename: string; blocks: SourceBlock[]; reading?: {kind: 'markdown' | 'html' | 'json' | 'epub'; content: string; sections: {title: string; content: string}[]} };
export type SourceReference = { knowledge_base_id?: string | null; document_id?: string | null; source_locators?: SourceLocator[]; desktop_chunk_id?: number };

export function sourceLocationLabel(locator: SourceLocator): string {
  switch (locator.type) {
    case "pdf": return `第 ${locator.page} 页`;
    case "docx": return `第 ${locator.block} 段/表格`;
    case "slide": return `第 ${locator.slide} 张幻灯片`;
    case "sheet": return `${locator.sheet} · 第 ${locator.row_start}—${locator.row_end} 行`;
    case "text": return `字符 ${locator.start + 1}—${locator.end}`;
    case "time": return `${(locator.start_ms / 1000).toFixed(1)}—${(locator.end_ms / 1000).toFixed(1)} 秒`;
    case "section": return `第 ${locator.section} 章`;
    case "image": return '图片 OCR 原文';
  }
}

export function normalizedQuote(text: string): string {
  return text.replace(/<[^>]+>/g, "").replace(/[\s|*`#\\]/gu, "");
}

export function sameSourcePosition(a: SourceLocator, b: SourceLocator): boolean {
  if (a.type !== b.type || a.source_hash !== b.source_hash) return false;
  switch (a.type) {
    case "pdf": return b.type === "pdf" && a.page === b.page && (!a.bbox || Boolean(b.bbox && a.bbox.every((value, index) => Math.abs(value - b.bbox![index]) < 0.000001)));
    case "docx": return b.type === "docx" && a.block === b.block;
    case "slide": return b.type === "slide" && a.slide === b.slide;
    case "sheet": return b.type === "sheet" && a.sheet === b.sheet && a.row_start <= b.row_end && b.row_start <= a.row_end;
    case "text": return b.type === "text" && a.start < b.end && b.start < a.end;
    case "time": return b.type === "time" && a.start_ms < b.end_ms && b.start_ms < a.end_ms;
    case "section": return b.type === "section" && a.section === b.section;
    case "image": return b.type === 'image' && a.image_sha256 === b.image_sha256;
  }
}

export function verifiedSourceLocator(document: OriginalDocument, locator: SourceLocator): boolean {
  if (document.source_hash !== locator.source_hash || !normalizedQuote(locator.quote)) return false;
  return document.blocks.some(({locator: original}) => {
    if (!sameSourcePosition(locator, original) || !normalizedQuote(original.quote).includes(normalizedQuote(locator.quote))) return false;
    if (locator.type === "text" && original.type === "text") {
      return locator.start >= original.start && locator.end <= original.end
        && Array.from(original.quote).slice(locator.start - original.start, locator.end - original.start).join("") === locator.quote;
    }
    return true;
  });
}

export function quoteRange(text: string, quote: string): [number, number] | null {
  const offsets: number[] = [];
  let plain = "", cursor = 0;
  for (const part of text.split(/(<[^>]+>)/g)) {
    if (/^<[^>]+>$/.test(part)) { cursor += part.length; continue; }
    for (const char of part) {
      if (!/[\s|*`#\\]/u.test(char)) { plain += char; for (let i = 0; i < char.length; i++) offsets.push(cursor + i); }
      cursor += char.length;
    }
  }
  const needle = normalizedQuote(quote), start = needle ? plain.indexOf(needle) : -1;
  return start < 0 ? null : [offsets[start], offsets[start + needle.length - 1] + 1];
}
