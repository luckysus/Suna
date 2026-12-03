import { useEffect, useRef } from "react";
import { Pencil, X } from "lucide-react";
import type { AgentConversationSummary } from "../../agent/types";

interface AgentHistorySearchDialogProps {
  open: boolean;
  search: string;
  conversations: AgentConversationSummary[];
  status?: string;
  onSearchChange: (value: string) => void;
  onClose: () => void;
  onStartNew: () => void;
  onSelectConversation: (conversation: AgentConversationSummary) => void;
}

export default function AgentHistorySearchDialog({
  open,
  search,
  conversations,
  status,
  onSearchChange,
  onClose,
  onStartNew,
  onSelectConversation,
}: AgentHistorySearchDialogProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (window.matchMedia?.("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="app-modal-backdrop fixed inset-0 z-[60] flex items-start justify-center overscroll-contain px-4 pt-[16vh] max-md:px-3 max-md:pt-[8vh]"
      onPointerDown={onClose}
    >
      <div
        role="dialog"
        aria-label="搜索聊天"
        aria-modal="true"
        className="agent-history-search w-full max-w-2xl overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text)] shadow-2xl"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="flex h-14 items-center gap-2 border-b border-[var(--app-border)] px-4 focus-within:border-[var(--app-accent)]">
          <input
            ref={inputRef}
            name="history_search"
            type="search"
            aria-label="搜索聊天"
            autoComplete="off"
            value={search}
            maxLength={500}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="搜索聊天…"
            className="agent-history-search-input min-w-0 flex-1 border-0 bg-transparent text-base text-[var(--app-text)] outline-none placeholder:text-[var(--app-text-muted)]"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)]"
            title="关闭"
            aria-label="关闭搜索"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[54vh] overflow-y-auto overscroll-contain p-2 [scrollbar-gutter:stable]">
          <button
            type="button"
            onClick={onStartNew}
            className="agent-history-row flex h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-3 text-left text-sm font-semibold text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)]"
          >
            <Pencil size={17} className="shrink-0 text-[var(--app-text-muted)]" aria-hidden="true" />
            新聊天
          </button>

          <div className="px-3 pb-1.5 pt-4 text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--app-text-muted)]">
            {search.trim() ? "搜索结果" : "最近"}
          </div>

          {status ? (
            <div role="status" className="px-3 py-4 text-sm text-[var(--app-text-muted)]">{status}</div>
          ) : conversations.length === 0 ? (
            <div className="px-3 py-4 text-sm text-[var(--app-text-muted)]">没有匹配的聊天</div>
          ) : (
            <div className="pb-1">
              {conversations.map((conversation) => (
                <button
                  key={conversation.sessionId}
                  type="button"
                  onClick={() => onSelectConversation(conversation)}
                  className="agent-history-row flex h-11 w-full cursor-pointer items-center rounded-lg px-3 text-left text-sm font-medium text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)]"
                >
                  <span className="truncate">{conversation.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
