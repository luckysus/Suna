import { useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { attachmentFileUrl } from "../../services/agentAttachments";

export type ImageMenuTarget = {
  x: number; y: number; src: string; id: string; sessionId: string; name: string;
};

async function clipboardPng(src: string): Promise<Blob> {
  const response = await fetch(src, {credentials: "include"});
  if (!response.ok) throw new Error("fetch");
  const blob = await response.blob();
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas");
  context.drawImage(bitmap, 0, 0);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
    (result) => result ? resolve(result) : reject(new Error("encode")), "image/png"));
}

export function useImageContextMenu() {
  const [target, setTarget] = useState<ImageMenuTarget | null>(null);
  const [error, setError] = useState("");

  const open = (event: ReactMouseEvent, data: Omit<ImageMenuTarget, "x" | "y">) => {
    event.preventDefault();
    event.stopPropagation();
    setError("");
    setTarget({...data, x: event.clientX, y: event.clientY});
  };
  const close = () => { setTarget(null); setError(""); };

  useEffect(() => {
    if (!target) return;
    const dismiss = (event: Event) => {
      const element = event.target as Element | null;
      if (element?.closest?.("[data-image-menu]")) return;
      setTarget(null);
      setError("");
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        setTarget(null);
        setError("");
      }
    };
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", dismiss, true);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [target]);

  return {target, error, setError, open, close};
}

export function ImageContextMenu({target, error, setError, onClose}: {
  target: ImageMenuTarget | null; error: string;
  setError: (value: string) => void; onClose: () => void;
}) {
  if (!target || typeof document === "undefined") return null;

  const copyImage = async () => {
    setError("");
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("unsupported");
      const png = await clipboardPng(target.src);
      await navigator.clipboard.write([new ClipboardItem({"image/png": png})]);
      onClose();
    } catch {
      setError("复制失败，请使用下载");
    }
  };
  const saveImage = () => {
    const link = document.createElement("a");
    link.href = `${attachmentFileUrl(target.sessionId, target.id)}?download=true`;
    link.download = target.name || "image";
    document.body.appendChild(link);
    link.click();
    link.remove();
    onClose();
  };

  return createPortal(
    <div
      data-image-menu="true"
      className="fixed z-[140] w-40 overflow-hidden rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] py-1 text-sm text-[var(--app-text)] shadow-2xl"
      style={{
        left: Math.max(4, Math.min(target.x, window.innerWidth - 168)),
        top: Math.max(4, Math.min(target.y, window.innerHeight - 88)),
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button type="button" onClick={() => void copyImage()}
        className="block w-full px-3 py-2 text-left hover:bg-[var(--app-surface-hover)]">
        复制图片
      </button>
      <button type="button" onClick={saveImage}
        className="block w-full px-3 py-2 text-left hover:bg-[var(--app-surface-hover)]">
        保存图片
      </button>
      {error ? <p role="alert" className="px-3 pb-1 pt-0.5 text-xs text-red-600">{error}</p> : null}
    </div>,
    document.body,
  );
}
