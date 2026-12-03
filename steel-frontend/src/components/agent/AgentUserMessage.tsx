import { BookOpen, Check, Copy, FileText, GitBranch, Image as ImageIcon, Pencil, Tag } from "lucide-react";
import type { AgentMessage, AgentMessageContext } from "../../agent/types";
import { attachmentFileUrl } from "../../services/agentAttachments";
import type { AttachmentPreviewItem } from "./AgentAttachmentPreview";
import { ImageContextMenu, useImageContextMenu } from "./ImageContextMenu";

export default function AgentUserMessage({
  message,
  sessionId,
  index,
  loading,
  editingMessageIndex,
  editingMessageText,
  copiedMessageIndex,
  setEditingMessageText,
  onCancelEdit,
  onSubmitEditedMessage,
  onCopyMessage,
  onBeginEditMessage,
  onForkMessage,
  onPreviewAttachment,
  readOnly = false,
}: {
  message: AgentMessage;
  sessionId: string;
  index: number;
  loading?: boolean;
  editingMessageIndex?: number | null;
  editingMessageText?: string;
  copiedMessageIndex?: number | null;
  setEditingMessageText?: (value: string) => void;
  onCancelEdit?: () => void;
  onSubmitEditedMessage?: () => void;
  onCopyMessage?: (content: string, index: number) => void;
  onBeginEditMessage?: (content: string, index: number) => void;
  onForkMessage?: (index: number) => void;
  onPreviewAttachment?: (item: AttachmentPreviewItem) => void;
  readOnly?: boolean;
}) {
  const context = message.context;
  const knowledgeBases = context?.knowledgeBases ?? [];
  const files = context?.files ?? [];
  const images = context?.images ?? [];
  const tags = context?.tags ?? [];
  const imageMenu = useImageContextMenu();

  const fileSize = (size?: number) => {
    if (!size) return "";
    if (size < 1024) return `${size} B`;
    if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  };

  const imageSource = (image: NonNullable<AgentMessageContext["images"]>[number]) => {
    return image.id ? attachmentFileUrl(sessionId, image.id) : "";
  };

  return (
    <div className="group flex justify-end" data-agent-user-turn={index}>
      {!readOnly && editingMessageIndex === index ? (
        <div className="agent-user-edit-panel w-full max-w-[760px] rounded-[28px] bg-slate-100 px-4 py-4 shadow-sm ring-1 ring-slate-200 max-md:max-w-full">
          <textarea
            autoFocus
            value={editingMessageText}
            onChange={(event) => setEditingMessageText?.(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onCancelEdit?.();
              }
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                event.preventDefault();
                onSubmitEditedMessage?.();
              }
            }}
            rows={3}
            className="agent-user-edit-textarea min-h-[96px] w-full resize-none bg-transparent px-1 py-1 text-base leading-relaxed text-slate-900 outline-none"
          />
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancelEdit}
              className="agent-user-edit-cancel h-9 rounded-full border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              onClick={onSubmitEditedMessage}
              disabled={loading || !editingMessageText?.trim()}
              className="agent-user-edit-submit h-9 rounded-full bg-slate-900 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              发送
            </button>
          </div>
        </div>
      ) : (
        <div className="group/message flex max-w-[76%] flex-col items-end gap-1.5 max-md:max-w-[92%]">
          {(knowledgeBases.length > 0 || files.length > 0 || tags.length > 0) && (
            <div className="flex max-w-full flex-wrap justify-end gap-1.5">
              {knowledgeBases.map((name) => (
                <span key={`kb-${name}`} className="agent-user-context-chip agent-user-context-chip-kb">
                  <BookOpen size={13} />
                  <span>{name}</span>
                </span>
              ))}
              {files.map((file, fileIndex) => (
                <button type="button" disabled={!file.id} onClick={() => file.id && onPreviewAttachment?.({id: file.id, name: file.name, mime: file.mime})}
                  key={`file-${file.name}-${fileIndex}`} className="agent-user-context-chip agent-user-context-chip-file" title="预览附件">
                  <FileText size={20} className="shrink-0" />
                  <span className="min-w-0 max-w-64 truncate">{file.name}</span>
                  {fileSize(file.size) ? <span className="shrink-0 opacity-70">{fileSize(file.size)}</span> : null}
                </button>
              ))}
              {tags.map((tag) => (
                <span key={`tag-${tag}`} className="agent-user-context-chip agent-user-context-chip-tag">
                  <Tag size={13} />
                  <span>{tag}</span>
                </span>
              ))}
            </div>
          )}
          {images.length > 0 && (
            <div className="flex max-w-full flex-wrap justify-end gap-1.5">
              {images.map((image, imageIndex) => {
                const src = imageSource(image);
                return src ? (
                  <button type="button" key={`image-${image.name || imageIndex}`} aria-label={`预览 ${image.name || "图片"}`}
                    onClick={() => onPreviewAttachment?.({id: image.id, name: image.name || "图片", mime: image.mime, src})}>
                    <img src={src} alt={image.name || `上传图片 ${imageIndex + 1}`}
                      onContextMenu={!readOnly && image.id ? (event) => imageMenu.open(event, {
                        src, id: image.id, sessionId, name: image.name || "图片",
                      }) : undefined}
                      className="h-20 w-20 rounded-xl border border-[#e3d7ca] object-cover shadow-sm"/>
                  </button>
                ) : (
                  <span key={`image-${image.name || imageIndex}`} className="agent-user-image-placeholder" title={image.name || "图片"}>
                    <ImageIcon size={18} />
                  </span>
                );
              })}
            </div>
          )}
          <div className="agent-user-message-content rounded-2xl rounded-tr-md bg-[#4f382a] px-4 py-3 text-base leading-relaxed text-white shadow-sm">
            <div className="whitespace-pre-wrap break-words">
              {message.content}
            </div>
          </div>
          {message.teamInstruction && ["sending", "failed"].includes(message.teamInstruction.status) && <span className="text-xs text-[var(--app-text-muted)]" role="status">
            {message.teamInstruction.status === "sending" ? "正在发送…" : "发送失败，请重试"}
          </span>}
          {!readOnly && <div className="agent-user-message-actions mt-1 flex h-8 items-center justify-end gap-1 opacity-0 transition-opacity duration-100 group-hover/message:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              onClick={() => onForkMessage?.(index)}
              title="从此消息创建分支"
              aria-label="从此消息创建分支"
              className="agent-user-message-action flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
            >
              <GitBranch size={17}/>
            </button>
            <button
              type="button"
              onClick={() => onCopyMessage?.(message.content, index)}
              className="agent-user-message-action flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label={copiedMessageIndex === index ? "已复制" : "复制消息"}
              title={copiedMessageIndex === index ? "已复制" : "复制消息"}
            >
              {copiedMessageIndex === index ? <Check size={17} /> : <Copy size={17} />}
            </button>
            <button
              type="button"
              onClick={() => onBeginEditMessage?.(message.content, index)}
              className="agent-user-message-action flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label="编辑消息"
              title="编辑消息"
            >
              <Pencil size={17} />
            </button>
          </div>}
        </div>
      )}
      <ImageContextMenu target={imageMenu.target} error={imageMenu.error}
        setError={imageMenu.setError} onClose={imageMenu.close}/>
    </div>
  );
}
