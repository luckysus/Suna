import { useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import { FileText, Loader2, Paperclip, RotateCcw, X } from "lucide-react";
import type { AgentAttachmentController } from "../../hooks/useAgentAttachments";
import { attachmentFileUrl } from "../../services/agentAttachments";
import type { AttachmentPreviewItem } from "./AgentAttachmentPreview";
import { ImageContextMenu, useImageContextMenu } from "./ImageContextMenu";

function dragHasFiles(event: { dataTransfer?: DataTransfer | null }) {
  return Array.from(event.dataTransfer?.types ?? []).includes("Files");
}

/** Block browser navigation when files are dropped outside the composer. */
export function useDocumentFileDropGuard() {
  useEffect(() => {
    const block = (event: globalThis.DragEvent) => {
      if (!dragHasFiles(event)) return;
      event.preventDefault();
    };
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);
}

/** Drop-zone handlers for the chat composer; depth tracking avoids flicker over children. */
export function useAttachmentFileDrop(controller: AgentAttachmentController | undefined, disabled: boolean) {
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);

  const reset = () => {
    depth.current = 0;
    setDragging(false);
  };

  return {
    dragging,
    dropHandlers: {
      onDragEnter: (event: DragEvent) => {
        if (!dragHasFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (disabled) return;
        depth.current += 1;
        setDragging(true);
      },
      onDragOver: (event: DragEvent) => {
        if (!dragHasFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = disabled ? "none" : "copy";
      },
      onDragLeave: (event: DragEvent) => {
        if (!dragHasFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        depth.current = Math.max(0, depth.current - 1);
        if (depth.current === 0) setDragging(false);
      },
      onDrop: (event: DragEvent) => {
        // Always preventDefault so the browser does not navigate to the file.
        event.preventDefault();
        event.stopPropagation();
        reset();
        if (disabled) return;
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length > 0) void controller?.upload(files);
      },
    },
  };
}

export function AgentAttachmentDrafts({controller, sessionId, disabled, onPreview}: {
  controller: AgentAttachmentController; sessionId: string; disabled: boolean;
  onPreview?: (item: AttachmentPreviewItem) => void;
}) {
  const imageMenu = useImageContextMenu();
  return <>
    {controller.drafts.length > 0 && <div className="mb-2 flex flex-wrap gap-2 px-1" aria-label="本轮附件">
      {controller.drafts.map(item => {
        const image = item.mime_type?.startsWith("image/");
        const failed = item.status === "failed" || item.status === "upload_failed";
        if (image) {
          const preview = item.localPreviewUrl || (item.id ? attachmentFileUrl(sessionId, item.id) : undefined);
          return <div key={item.key} className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border bg-[#f7efe5] ${failed ? "border-red-300" : "border-[#e3d7ca]"}`}>
            <button type="button" disabled={!item.id || item.status !== "ready"} title="预览图片"
              onClick={() => item.id && onPreview?.({id: item.id, name: item.file_name, mime: item.mime_type, src: preview})}
              className="block h-full w-full">
              {preview
                ? <img src={preview} alt="图片附件" width={56} height={56}
                    onContextMenu={item.id ? (event) => imageMenu.open(event, {
                      src: preview, id: item.id!, sessionId, name: item.file_name,
                    }) : undefined}
                    className="h-full w-full object-cover"/>
                : <span className="block h-full w-full bg-[#e7dfd4]"/>}
            </button>
            {failed && <button type="button" disabled={disabled} onClick={() => void controller.retry(item)} aria-label="重试图片"
              className="absolute inset-0 flex items-center justify-center bg-black/35 text-white transition-colors hover:bg-black/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-60">
              <RotateCcw size={16} aria-hidden="true"/>
            </button>}
            <button type="button" disabled={disabled || item.status === "uploading"} onClick={() => void controller.remove(item)}
              aria-label="移除图片"
              className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/45 text-white transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-40">
              <X size={12} aria-hidden="true"/>
            </button>
          </div>;
        }
        return <div key={item.key} className="flex max-w-full items-center gap-2 rounded-lg border border-[#e3d7ca] bg-[#f7efe5] px-2 py-1.5">
          <button type="button" disabled={!item.id || item.status !== "ready"} title="预览附件"
            onClick={() => item.id && onPreview?.({id: item.id, name: item.file_name, mime: item.mime_type})}
            className="flex min-w-0 items-center gap-2 rounded text-left hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]">
            <FileText size={20} aria-hidden="true"/>
            <span className="min-w-0"><span className="block max-w-48 truncate text-sm">{item.file_name}</span>
              {(item.status === "uploading" || failed) && (
                <span className="block max-w-64 break-words text-xs text-[#6f6258]" role="status">
                  {item.status === "uploading" ? `上传中 ${item.progress}%` : item.error_message || "处理失败"}
                </span>
              )}</span>
          </button>
          {(item.status === "processing" || item.status === "uploaded") && <Loader2 size={14} aria-hidden="true" className="animate-spin motion-reduce:animate-none"/>}
          {failed && <button type="button" disabled={disabled}
            className="rounded p-0.5 transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            onClick={() => void controller.retry(item)} aria-label={`重试 ${item.file_name}`}><RotateCcw size={15} aria-hidden="true"/></button>}
          <button type="button" disabled={disabled || item.status === "uploading"} onClick={() => void controller.remove(item)}
            aria-label={`移除 ${item.file_name}`} className="rounded p-0.5 transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-40"><X size={15} aria-hidden="true"/></button>
        </div>;
      })}
    </div>}
    {controller.error && <p role="alert" aria-live="polite" className="mb-2 px-2 text-xs text-red-600">{controller.error}</p>}
    <ImageContextMenu target={imageMenu.target} error={imageMenu.error}
      setError={imageMenu.setError} onClose={imageMenu.close}/>
  </>;
}

/** Persistent hidden file input so mobile/desktop triggers keep the same upload pipeline. */
export function AgentAttachmentFileInput({
  controller,
  inputRef,
  accept,
}: {
  controller: AgentAttachmentController;
  inputRef: RefObject<HTMLInputElement>;
  accept?: string;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept={accept}
      aria-label="选择上传文件"
      multiple
      hidden
      onChange={(event) => {
        if (event.target.files) void controller.upload(Array.from(event.target.files));
        event.target.value = "";
      }}
    />
  );
}

export function AgentAttachmentButton({
  controller,
  disabled,
  onPick,
  title = "上传文档、图片或音频，也可拖入输入框",
}: {
  controller: AgentAttachmentController;
  disabled: boolean;
  onPick?: () => void;
  title?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="relative flex items-center">
      {!onPick && <AgentAttachmentFileInput controller={controller} inputRef={input} />}
      <button
        type="button"
        disabled={disabled}
        onClick={() => (onPick ? onPick() : input.current?.click())}
        aria-label="添加附件"
        title={title}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-[#e3d7ca] text-[#6f6258] transition-colors hover:bg-[#f7efe5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-50"
      >
        <Paperclip size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
