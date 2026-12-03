import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Download, FileWarning, Minus, Plus } from "lucide-react";
import * as XLSX from "xlsx";
import { renderAsync } from "docx-preview";
import PdfCanvasViewer from "./PdfCanvasViewer";
import StructuredSourceViewer from "./StructuredSourceViewer";
const PptxSourceViewer = lazy(() => import('./PptxSourceViewer'));
import { normalizedQuote, type OriginalDocument, type SourceLocator } from "../types/sourceLocations";

type RawDocumentViewerProps = {
  url: string;
  title: string;
  locator?: SourceLocator;
  sourceDocument?: OriginalDocument;
};

const IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "tif", "tiff"];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.1;

function getExtension(name: string) {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

function sanitizeTableHtml(html: string) {
  const document = new DOMParser().parseFromString(html, "text/html");
  document.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach((node) => node.remove());
  document.querySelectorAll("*").forEach((element) => {
    const keep = element.tagName === "TD" || element.tagName === "TH"
      ? new Set(["colspan", "rowspan"])
      : element.tagName === "TR" ? new Set(["data-source-row"]) : new Set<string>();
    Array.from(element.attributes).forEach((attribute) => {
      if (!keep.has(attribute.name)) element.removeAttribute(attribute.name);
    });
  });
  return document.body.innerHTML;
}

function sanitizeDocumentLinks(root: HTMLElement) {
  root.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((link) => {
    try {
      const url = new URL(link.getAttribute("href") || "", window.location.href);
      if (!["http:", "https:", "mailto:"].includes(url.protocol)) {
        link.removeAttribute("href");
      } else {
        link.setAttribute("rel", "noopener noreferrer");
      }
    } catch {
      link.removeAttribute("href");
    }
  });
}

function guessImageMime(ext: string) {
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "svg") return "image/svg+xml";
  return `image/${ext}`;
}

export default function RawDocumentViewer({ url, title, locator, sourceDocument }: RawDocumentViewerProps) {
  const ext = useMemo(() => getExtension(title), [title]);
  const isImage = IMAGE_EXTS.includes(ext);
  const isDocx = ext === "docx";
  const isXlsx = ['xlsx', 'xls', 'csv'].includes(ext);
  const isPdf = ext === "pdf";
  const isPptx = ext === "pptx" || ext === "ppt";
  const needsFetch = isImage || isDocx || isXlsx;

  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">(needsFetch ? "loading" : "ready");
  const [imageUrl, setImageUrl] = useState("");
  const [sheets, setSheets] = useState<{ name: string; html: string }[]>([]);
  const [zoom, setZoom] = useState(1);
  const [locationError, setLocationError] = useState("");
  const [imageFrame, setImageFrame] = useState(0), [frameCount, setFrameCount] = useState(1);
  useEffect(() => {setImageFrame(0);setFrameCount(1);}, [url]);
  const sheetsRef = useRef<HTMLDivElement>(null);
  const blobRef = useRef<Blob | null>(null);
  const docxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    blobRef.current = null;
    setImageUrl("");
    setSheets([]);
    setZoom(1);
    setLocationError("");

    if (!needsFetch) {
      setStatus("ready");
      return;
    }

    let cancelled = false;
    let objectUrl = "";
    setStatus("loading");

    (async () => {
      try {
        const previewUrl = new URL(url, window.location.href);
        if (['tif', 'tiff'].includes(ext)) {previewUrl.pathname = previewUrl.pathname.replace(/\/raw$/, '/image-preview');previewUrl.searchParams.set('frame', String(imageFrame));}
        const response = await fetch(previewUrl, { credentials: "include" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        if (['tif', 'tiff'].includes(ext)) setFrameCount(Number(response.headers.get('X-Image-Frame-Count')) || 1);
        const blob = await response.blob();
        if (cancelled) return;
        if (blob.size > 25 * 1024 * 1024) throw new Error("文档超过 25MB，浏览器预览已限制，请下载原文");
        if (!['tif', 'tiff'].includes(ext)) blobRef.current = blob;

        if (isImage) {
          objectUrl = URL.createObjectURL(new Blob([blob], { type: ['tif', 'tiff'].includes(ext) ? 'image/png' : guessImageMime(ext) }));
          setImageUrl(objectUrl);
          setStatus("ready");
          return;
        }

        if (isXlsx) {
          const buffer = await blob.arrayBuffer();
          if (cancelled) return;
          let csv = '';
          if (ext === 'csv') {
            const bytes = new Uint8Array(buffer);
            const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
            try {csv = new TextDecoder(encoding, {fatal: true}).decode(buffer);}
            catch {csv = new TextDecoder('gb18030').decode(buffer);}
          }
          const workbook = ext === 'csv' ? XLSX.read(csv, {type: 'string'}) : XLSX.read(buffer, {type: 'array'});
          const parsed = workbook.SheetNames.map(name => {
            const sheet = workbook.Sheets[name];
            const document = new DOMParser().parseFromString(XLSX.utils.sheet_to_html(sheet, { editable: false }), "text/html");
            const firstRow = XLSX.utils.decode_range(sheet["!ref"] || "A1").s.r + 1;
            document.querySelectorAll<HTMLTableRowElement>("tr").forEach((row, index) => {row.dataset.sourceRow = String(firstRow + index);});
            return {name: ext === 'csv' ? title.replace(/\.csv$/i, '') : name, html: sanitizeTableHtml(document.body.innerHTML)};
          });
          setSheets(parsed);
          setStatus("ready");
          return;
        }

        if (isDocx) {
          // docx 内容在下方 effect 里等容器挂载后渲染
          setStatus("ready");
          return;
        }
      } catch (error) {
        if (!cancelled) {
          console.error("加载原始文档失败", error);
          setStatus("error");
        }
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, ext, isImage, isDocx, isXlsx, needsFetch, imageFrame]);

  useEffect(() => {
    if (!isDocx || status !== "ready") return;
    const blob = blobRef.current;
    const container = docxRef.current;
    if (!blob || !container) return;
    let cancelled = false;
    container.innerHTML = "";
    renderAsync(blob, container, undefined, {
      className: "docx-preview",
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
    }).then(() => {
      sanitizeDocumentLinks(container);
      if (cancelled || locator?.type !== "docx") return;
      const blocks = Array.from(container.querySelectorAll<HTMLElement>("article > p, article > table"));
      const original = blocks[locator.block - 1];
      const quote = normalizedQuote(locator.quote);
      const matches = blocks.filter(block => normalizedQuote(block.textContent || "").includes(quote));
      const target = original && normalizedQuote(original.textContent || "").includes(quote) ? original : matches.length === 1 ? matches[0] : null;
      if (!target) { setLocationError("无法在 Word 原文中核实此引用，未执行高亮"); return; }
      setLocationError("");
      target.style.backgroundColor = "#fef3c7";
      target.style.outline = "2px solid #fbbf24";
      target.scrollIntoView({ block: "center", behavior: "smooth" });
    }).catch(error => {
      if (cancelled) return;
      console.error("DOCX 渲染失败", error);
      setStatus("error");
    });
    return () => {
      cancelled = true;
    };
  }, [isDocx, status, locator]);

  useEffect(() => {
    if (locator?.type !== "sheet" || status !== "ready") return;
    const section = Array.from(sheetsRef.current?.querySelectorAll<HTMLElement>("[data-sheet]") || []).find(item => item.dataset.sheet === locator.sheet);
    const rows = Array.from(section?.querySelectorAll<HTMLTableRowElement>("tr") || []);
    rows.forEach(row => { row.style.backgroundColor = ""; });
    const targets = rows.filter(row => Number(row.dataset.sourceRow) >= locator.row_start && Number(row.dataset.sourceRow) <= locator.row_end);
    if (!targets.length || !targets.some(row => normalizedQuote(row.textContent || "").includes(normalizedQuote(locator.quote)))) {
      setLocationError("无法在表格原文中核实此引用，未执行高亮"); return;
    }
    setLocationError("");
    targets.forEach(row => { row.style.backgroundColor = "#fef3c7"; });
    targets[0]?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [locator, sheets, status]);

  const download = async () => {
    try {
      const blob = blobRef.current || (await (await fetch(url, { credentials: "include" })).blob());
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = title;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      console.error("下载原文失败", error);
    }
  };

  // PDF 走既有的 pdf.js 渲染器（自带缩放/翻页工具条）
  if (isPdf) {
    return <PdfCanvasViewer url={url} title={title} locator={locator?.type === "pdf" ? locator : undefined} />;
  }
  if (ext === 'pptx') return <Suspense fallback={<p role="status">正在加载幻灯片预览…</p>}><PptxSourceViewer url={url} title={title} locator={locator}/></Suspense>;
  if (sourceDocument && !isImage && !isDocx && !isXlsx) return <StructuredSourceViewer url={url} document={sourceDocument} locator={locator}/>;

  const zoomLabel = `${Math.round(zoom * 100)}%`;
  const zoomOut = () => setZoom(current => Math.max(MIN_ZOOM, Number((current - ZOOM_STEP).toFixed(2))));
  const zoomIn = () => setZoom(current => Math.min(MAX_ZOOM, Number((current + ZOOM_STEP).toFixed(2))));
  const showZoomToolbar = status === "ready" && (isImage || isDocx || isXlsx);
  const zoomStyle = { zoom } as CSSProperties;

  return (
    <div className="relative h-full overflow-hidden bg-[#f5f0e8]" aria-label={title}>
      {locationError && <p role="alert" className="absolute bottom-2 left-2 right-2 z-30 rounded bg-amber-50 p-2 text-sm text-amber-900">{locationError}</p>}
      {showZoomToolbar && (
        <div className="absolute right-3 top-2 z-20 flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1.5 text-xs text-slate-500 shadow-lg ring-1 ring-slate-200 backdrop-blur">
          <button
            type="button"
            onClick={zoomOut}
            disabled={zoom <= MIN_ZOOM}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="缩小"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className="min-w-12 text-center tabular-nums text-slate-500">{zoomLabel}</span>
          <button
            type="button"
            onClick={zoomIn}
            disabled={zoom >= MAX_ZOOM}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
            aria-label="放大"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {frameCount > 1 && <nav aria-label="TIFF页码" className="absolute left-3 top-2 z-20 flex items-center gap-2 rounded bg-white p-2 text-xs"><button type="button" disabled={imageFrame === 0 || status === 'loading'} onClick={() => setImageFrame(value => value - 1)}>上一页</button><span>{imageFrame + 1} / {frameCount}</span><button type="button" disabled={imageFrame + 1 >= frameCount || status === 'loading'} onClick={() => setImageFrame(value => value + 1)}>下一页</button></nav>}

      <div className="h-full overflow-auto px-5 pb-5 pt-12">
        {status === "loading" ? (
          <div className="mx-auto mt-20 max-w-sm text-center text-sm text-[#8f8174]">正在加载原始文档…</div>
        ) : status === "error" ? (
          <div className="mx-auto mt-20 max-w-sm rounded-lg border border-red-100 bg-white px-4 py-6 text-center text-sm text-red-500">
            原始文档加载失败，请稍后重试
          </div>
        ) : isImage ? (
          <div style={zoomStyle} className="flex min-h-full items-start justify-center">
            <img src={imageUrl} alt={title} className="max-w-full rounded-lg bg-white shadow-sm" />
          </div>
        ) : isXlsx ? (
          <div ref={sheetsRef} style={zoomStyle} className="space-y-6">
            {sheets.map(sheet => (
              <div key={sheet.name} data-sheet={sheet.name} className="rounded-lg border border-[#eadccf] bg-white p-3 shadow-sm">
                <div className="mb-2 text-xs font-semibold text-[#8b7b6e]">{sheet.name}</div>
                <div className="xlsx-preview overflow-auto text-sm text-[#241b15]" dangerouslySetInnerHTML={{ __html: sheet.html }} />
              </div>
            ))}
          </div>
        ) : isDocx ? (
          <div style={zoomStyle}>
            <div ref={docxRef} className="mx-auto max-w-3xl rounded-lg bg-white p-2 shadow-sm" />
          </div>
        ) : isPptx ? (
          <div className="mx-auto mt-16 max-w-sm rounded-xl border border-[#eadccf] bg-white px-6 py-8 text-center shadow-sm">
            <FileWarning className="mx-auto mb-3 h-8 w-8 text-[#c99a52]" />
            <div className="text-sm font-medium text-[#241b15]">旧版 PPT 暂不支持在线预览</div>
            <div className="mt-2 text-xs leading-6 text-[#8f8174]">
              右侧可查看解析后的文本内容，或下载原文在本地打开
            </div>
            <button
              type="button"
              onClick={() => void download()}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#cc785c] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#a9583e]"
            >
              <Download className="h-3.5 w-3.5" />
              下载原文
            </button>
          </div>
        ) : (
          <div className="mx-auto mt-16 max-w-sm text-center text-sm text-[#8f8174]">该格式暂不支持在线预览</div>
        )}
      </div>
    </div>
  );
}
