import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import { attachmentFileUrl, attachmentPath } from "../../services/agentAttachments";
import { desktopFetch, downloadDesktopFile, isSteelDesktop } from "../../desktop/api";
import KnowledgeContent from "../knowledge/KnowledgeContent";
import PdfCanvasViewer from "../PdfCanvasViewer";
import { ImageContextMenu, useImageContextMenu } from "./ImageContextMenu";

export type AttachmentPreviewItem = {id: string; name: string; mime?: string; src?: string};

const WIDTH_KEY = "agent.attachment.preview.width.v2";
const DEFAULT_WIDTH = 280;
const MIN_WIDTH = 240;
const MAX_WIDTH_RATIO = 0.42;

function maxWidth() {
  return Math.floor(window.innerWidth * MAX_WIDTH_RATIO);
}

function readWidth() {
  try {
    const value = Number(localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(value) && value >= MIN_WIDTH) return Math.min(value, maxWidth());
  } catch {
    // ignore
  }
  return DEFAULT_WIDTH;
}

/** Inline right pane that shrinks the chat column (Codex-style split). */
export default function AgentAttachmentPreview({item, sessionId, onClose}: {
  item: AttachmentPreviewItem; sessionId: string; onClose: () => void;
}) {
  const [content, setContent] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [width, setWidth] = useState(readWidth);
  const imageMenu = useImageContextMenu();
  const dragCleanup = useRef<(() => void) | null>(null);
  const visual = item.mime === "application/pdf" || item.mime?.startsWith("image/");
  const desktop = isSteelDesktop();

  useEffect(() => () => dragCleanup.current?.(), []);
  useEffect(() => {
    try { localStorage.setItem(WIDTH_KEY, String(width)); } catch { /* ignore */ }
  }, [width]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (item.mime?.startsWith("image/") && item.src) return;
    const controller = new AbortController();
    let objectUrl = "";
    setContent(""); setTruncated(false); setUrl(""); setError("");
    void (async () => {
      try {
        const path = visual ? attachmentFileUrl(sessionId, item.id) : `${attachmentPath(sessionId, item.id)}/content`;
        const response = desktop
          ? await desktopFetch(path, { signal: controller.signal })
          : await fetch(path, {credentials: "include", signal: controller.signal, cache: "no-store"});
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(typeof payload.detail === "string" ? payload.detail : "附件预览不可用，请重试");
        }
        if (visual) {
          const blob = await response.blob();
          if (controller.signal.aborted) return;
          objectUrl = URL.createObjectURL(blob); setUrl(objectUrl);
        } else {
          const data = await response.json();
          if (!controller.signal.aborted) {
            setContent(String(data.content || ""));
            setTruncated(Boolean(data.truncated));
          }
        }
      } catch (failure: any) {if (!controller.signal.aborted) setError(failure.message);}
    })();
    return () => {controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl);};
  }, [sessionId, item.id, visual, desktop]);

  const clampWidth = (value: number) =>
    Math.max(MIN_WIDTH, Math.min(maxWidth(), value));

  if (item.mime?.startsWith("image/")) {
    if (typeof document === "undefined") return null;
    const imageUrl = item.src || url;
    return createPortal(
      <div
        className="app-modal-backdrop agent-image-lightbox fixed inset-0 z-[120] flex items-center justify-center overscroll-contain p-4"
        role="dialog"
        aria-modal="true"
        aria-label="图片预览"
        onPointerDown={onClose}
      >
        <div className="flex max-h-full max-w-full items-center justify-center" onPointerDown={(event) => event.stopPropagation()}>
          {imageUrl ? (
            <img alt="图片预览" src={imageUrl} width={1200} height={800}
              onContextMenu={(event) => imageMenu.open(event, {
                src: imageUrl, id: item.id, sessionId, name: item.name,
              })}
              className="max-h-[88vh] max-w-[90vw] h-auto w-auto rounded-lg object-contain shadow-2xl" />
          ) : error ? (
            <p role="alert" aria-live="polite" className="rounded-lg bg-white px-4 py-3 text-red-600">{error}</p>
          ) : (
            <p role="status" aria-live="polite" className="text-sm text-white/80">正在读取图片…</p>
          )}
        </div>
        <div className="absolute right-4 top-4 flex items-center gap-2">
          <a
            href={`${attachmentFileUrl(sessionId, item.id)}?download=true`}
            onPointerDown={(event) => event.stopPropagation()}
            aria-label="下载原图"
            title="下载原图"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Download size={18} aria-hidden="true" />
          </a>
          <button
            type="button"
            aria-label="关闭预览"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <ImageContextMenu target={imageMenu.target} error={imageMenu.error}
          setError={imageMenu.setError} onClose={imageMenu.close} />
      </div>,
      document.body,
    );
  }

  return (
    <aside
      className="agent-attachment-preview relative flex h-full min-h-0 shrink-0 flex-col border-l border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text)] max-md:absolute max-md:inset-0 max-md:z-40 max-md:!w-full max-md:!max-w-none max-md:border-l-0"
      style={{ width: `${width}px`, maxWidth: `${MAX_WIDTH_RATIO * 100}vw` }}
      aria-label={item.name}
    >
      <div
        role="separator"
        tabIndex={0}
        aria-label="调整预览宽度"
        aria-orientation="vertical"
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={maxWidth()}
        aria-valuenow={width}
        className="absolute inset-y-0 left-0 z-20 hidden w-1.5 cursor-col-resize touch-none hover:bg-[var(--app-accent)]/25 focus-visible:bg-[var(--app-accent)]/35 focus-visible:outline-none md:block"
        onKeyDown={(event) => {
          if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
          event.preventDefault();
          setWidth((current) => clampWidth(
            event.key === "Home" ? MIN_WIDTH
              : event.key === "End" ? window.innerWidth
              : current + (event.key === "ArrowLeft" ? 32 : -32),
          ));
        }}
        onPointerDown={(event) => {
          event.preventDefault();
          dragCleanup.current?.();
          const startX = event.clientX;
          const startWidth = width;
          const previousCursor = document.body.style.cursor;
          const previousSelect = document.body.style.userSelect;
          document.body.style.cursor = "col-resize";
          document.body.style.userSelect = "none";
          const move = (value: PointerEvent) => setWidth(clampWidth(startWidth + startX - value.clientX));
          const finish = () => {
            window.removeEventListener("pointermove", move);
            window.removeEventListener("pointerup", finish);
            window.removeEventListener("pointercancel", finish);
            document.body.style.cursor = previousCursor;
            document.body.style.userSelect = previousSelect;
            dragCleanup.current = null;
          };
          window.addEventListener("pointermove", move);
          window.addEventListener("pointerup", finish);
          window.addEventListener("pointercancel", finish);
          dragCleanup.current = finish;
        }}
      />
      <header className="flex shrink-0 items-center gap-2 border-b border-[var(--app-border)] px-4 py-3">
        <h2 className="min-w-0 flex-1 truncate text-base font-semibold" title={item.name}>{item.name}</h2>
        <a
          href={`${attachmentFileUrl(sessionId, item.id)}?download=true`}
          onClick={event => {
            if (!desktop) return;
            event.preventDefault();
            void downloadDesktopFile(attachmentFileUrl(sessionId, item.id), item.name)
              .catch((failure: Error) => setError(failure.message));
          }}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-sm text-[var(--app-accent)] hover:bg-[var(--app-surface-hover)]"
          title="下载原文件"
        >
          <Download size={15} aria-hidden="true" />
          <span className="max-[360px]:hidden">下载原文件</span>
        </a>
        <button type="button" aria-label="关闭预览" onClick={onClose} className="shrink-0 rounded-md p-2 text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
        {error ? <p role="alert" aria-live="polite" className="text-red-600">{error}</p> : visual && url ? (
          item.mime === "application/pdf"
            ? (desktop
                ? <PdfCanvasViewer title={item.name} url={url} />
                : <iframe title={item.name} src={url} className="min-h-0 w-full flex-1 rounded border border-[var(--app-border)] bg-white"/>)
            : <div className="min-h-0 flex-1 overflow-auto overscroll-contain"><img alt={item.name} src={url} width={1200} height={800} className="mx-auto max-h-full w-full h-auto object-contain"/></div>
        ) : !content ? (
          <p role="status" aria-live="polite" className="text-sm text-[var(--app-text-muted)]">正在读取附件…</p>
        ) : (
          <div className="ai-markdown-body min-h-0 flex-1 overflow-auto overscroll-contain break-words text-[17px] leading-relaxed text-[var(--app-text)]">
            <KnowledgeContent
              content={content}
              components={{
                // Let .ai-markdown-body theme styles win (KnowledgeContent defaults force light slate boxes).
                pre: ({children}) => <pre>{children}</pre>,
                code: ({className, children, ...props}) => <code className={className} {...props}>{children}</code>,
                table: ({children}) => <div className="overflow-x-auto"><table>{children}</table></div>,
                th: ({children, colSpan, rowSpan}) => <th colSpan={colSpan} rowSpan={rowSpan}>{children}</th>,
                td: ({children, colSpan, rowSpan}) => <td colSpan={colSpan} rowSpan={rowSpan}>{children}</td>,
              }}
            />
            {truncated ? (
              <p className="mt-4 text-sm text-[var(--app-text-muted)]">当前为正文预览，请下载原文件查看完整内容。</p>
            ) : null}
          </div>
        )}
      </div>
    </aside>
  );
}
