import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import PdfCanvasViewer from "../components/PdfCanvasViewer";
import { desktopFetch, desktopJson, desktopSourceLabel, downloadDesktopFile, type DesktopSource } from "./api";

const buttonClass = "inline-flex shrink-0 items-center gap-2 rounded-lg border border-[var(--app-border)] px-3 py-2 text-sm hover:bg-[var(--app-surface-hover)] disabled:opacity-50";

export function DesktopSourcePreview({ source, onClose }: { source: DesktopSource; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const excerpt = useRef<HTMLParagraphElement>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [nearby, setNearby] = useState<DesktopSource[]>([]);
  const [error, setError] = useState("");
  const filePath = `/api/desktop/documents/${source.document_id}/file`;
  const pdf = source.location.kind === "pdf_page";

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    let objectUrl = "";
    const request = pdf
      ? desktopFetch(filePath, { signal }).then(response => response.blob()).then(blob => {
          if (signal.aborted) return;
          objectUrl = URL.createObjectURL(blob);
          setPdfUrl(objectUrl);
        })
      : desktopJson<DesktopSource[]>(`/api/desktop/documents/${source.document_id}/excerpt/${source.chunk_id}`, { signal })
          .then(rows => { if (!signal.aborted) setNearby(rows); });
    void request.catch((failure: Error) => { if (!signal.aborted) setError(failure.message); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [source.document_id, source.chunk_id, filePath, pdf]);

  useEffect(() => {
    excerpt.current?.scrollIntoView({ block: "center" });
  }, [nearby]);

  return (
    <dialog ref={dialog} aria-labelledby="desktop-source-title"
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="m-auto h-[85vh] w-[min(950px,94vw)] overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text)] shadow-2xl backdrop:bg-black/40">
      <div className="flex h-full flex-col">
        <header className="flex items-center gap-2 border-b border-[var(--app-border)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id="desktop-source-title" className="truncate text-base font-semibold">{source.file_name}</h2>
            <p className="text-sm text-[var(--app-text-muted)]">{desktopSourceLabel(source)}</p>
          </div>
          <button type="button" className={buttonClass} onClick={() => {
            void downloadDesktopFile(filePath, source.file_name).catch((failure: Error) => setError(failure.message));
          }}><Download size={16} aria-hidden="true" />下载原文</button>
          <button type="button" className={buttonClass} aria-label="关闭原文" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        </header>
        {error && <p role="alert" className="px-4 py-2 text-sm text-red-600">{error}</p>}
        {source.location.kind === "pdf_page"
          ? (pdfUrl
            ? <PdfCanvasViewer title={source.file_name} url={pdfUrl} locator={{ page: source.location.page }} />
            : !error && <p role="status" className="p-4 text-sm">正在打开原文…</p>)
          : <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">
            {(nearby.length ? nearby : [source]).map(item => (
              <p key={item.chunk_id} ref={item.chunk_id === source.chunk_id ? excerpt : undefined}
                className={`whitespace-pre-wrap break-words rounded-md p-3 text-sm leading-7 ${item.chunk_id === source.chunk_id ? "border border-amber-500/50 bg-amber-500/10" : ""}`}>
                {item.text}
              </p>
            ))}
          </div>}
      </div>
    </dialog>
  );
}
