import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, Check, Globe, Paperclip, Plus } from "lucide-react";
import type { AgentChatMode } from "../../agent/types";
import type { AgentMembersState } from "../../hooks/useAgentMembers";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";
import { buildAgentMemberOptionGroups } from "./AgentMemberSelector";

interface AgentComposerToolsMenuProps {
  attachmentsLocked: boolean;
  onPickAttachment: () => void;
  webSearchEnabled: boolean;
  webSearchDisabled: boolean;
  onToggleWebSearch: () => void;
  chatMode: AgentChatMode;
  onSelectChatMode?: (mode: AgentChatMode) => void;
  modeLocked: boolean;
  memberState?: AgentMembersState;
  selectedMemberId: string;
  onSelectMember?: (memberId: string) => void;
}

/** Compact `+` trigger for phone/tablet composer tool controls. */
export default function AgentComposerToolsMenu({
  attachmentsLocked,
  onPickAttachment,
  webSearchEnabled,
  webSearchDisabled,
  onToggleWebSearch,
  chatMode,
  onSelectChatMode,
  modeLocked,
  memberState,
  selectedMemberId,
  onSelectMember,
}: AgentComposerToolsMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const position = usePopoverPosition(open, triggerRef, 140, "start");

  useDismissiblePopover(open, menuRef, () => setOpen(false), triggerRef);

  const memberGroups =
    chatMode === "agent" && memberState && onSelectMember
      ? buildAgentMemberOptionGroups(memberState, selectedMemberId)
      : [];

  const hasNonDefaultSetting =
    webSearchEnabled || chatMode === "quick" || (chatMode === "agent" && Boolean(selectedMemberId));

  return (
    <div className="relative flex shrink-0 items-center lg:hidden">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="更多工具"
        title="附件、联网搜索、问答模式与智能体成员"
        className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
          open || hasNonDefaultSetting
            ? "border-[var(--app-border-strong)] bg-[var(--app-surface-muted)] text-[var(--app-text)]"
            : "border-[var(--app-border)] bg-transparent text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]"
        }`}
      >
        <Plus
          size={18}
          aria-hidden="true"
          className={`transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-45" : ""}`}
        />
        {hasNonDefaultSetting && !open && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--app-accent)]"
          />
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="dialog"
            aria-label="输入工具与模式设置"
            style={{
              left: position.left,
              bottom: position.bottom,
              maxHeight: position.maxHeight,
            }}
            className="fixed z-[100] w-max min-w-[136px] max-w-[min(196px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 text-[var(--app-text)] shadow-2xl"
            onMouseDown={(event) => event.stopPropagation()}
          >
            {/* 1. Quick actions: Attachment & Web Search */}
            <div className="space-y-0.5">
              <button
                type="button"
                disabled={attachmentsLocked}
                onClick={() => {
                  setOpen(false);
                  onPickAttachment();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-[13px] font-medium transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Paperclip size={15} aria-hidden="true" className="shrink-0 text-[var(--app-text-muted)]" />
                <span>添加附件</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={webSearchEnabled}
                disabled={webSearchDisabled}
                onClick={onToggleWebSearch}
                className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-[13px] font-medium transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Globe
                  size={15}
                  aria-hidden="true"
                  className={`shrink-0 ${webSearchEnabled ? "text-[var(--app-accent)]" : "text-[var(--app-text-muted)]"}`}
                />
                <span>智能搜索</span>
                <span
                  aria-hidden="true"
                  className={`inline-flex h-[18px] w-8 shrink-0 items-center rounded-full border p-0.5 transition-colors ${
                    webSearchEnabled
                      ? "border-[var(--app-accent)] bg-[var(--app-accent)]"
                      : "border-[var(--app-border-strong)] bg-[var(--app-surface-muted)]"
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-full transition-transform duration-150 motion-reduce:transition-none ${
                      webSearchEnabled
                        ? "translate-x-3.5 bg-[var(--app-bg)]"
                        : "translate-x-0 bg-[var(--app-text-muted)]"
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* 2. Chat mode vertical selector */}
            <div className="mt-2 border-t border-[var(--app-border)] pt-2.5">
              <div className="px-2 py-0.5 text-[11px] font-semibold text-[var(--app-text-muted)]">
                问答模式
              </div>
              <div className="mt-1 space-y-0.5">
                {(
                  [
                    { value: "quick", label: "快速问答" },
                    { value: "agent", label: "智能推理" },
                  ] as const
                ).map((option) => {
                  const active = chatMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      disabled={modeLocked || !onSelectChatMode}
                      aria-pressed={active}
                      onClick={() => onSelectChatMode?.(option.value)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-50 ${
                        active
                          ? "bg-[var(--app-surface-muted)] font-semibold text-[var(--app-text)]"
                          : "text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]"
                      }`}
                    >
                      <span>{option.label}</span>
                      {active && <Check size={14} aria-hidden="true" className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Agent member picker (Agent mode only) */}
            {memberGroups.length > 0 && onSelectMember && (
              <div className="mt-2 border-t border-[var(--app-border)] pt-2.5">
                <div className="flex items-center gap-1.5 px-1.5 text-[11px] font-semibold text-[var(--app-text-muted)]">
                  <Bot size={12} aria-hidden="true" />
                  <span>智能体成员</span>
                </div>
                <div className="mt-1.5 max-h-44 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
                  {memberGroups.map((group) => (
                    <div key={group.label || "default"} className="space-y-0.5">
                      {group.label && (
                        <div className="px-2 py-0.5 text-[11px] text-[var(--app-text-muted)]">
                          {group.label}
                        </div>
                      )}
                      {group.options.map((option) => {
                        const active = option.value === selectedMemberId;
                        return (
                          <button
                            key={option.value || "__auto__"}
                            type="button"
                            disabled={modeLocked || option.disabled}
                            aria-pressed={active}
                            onClick={() => {
                              onSelectMember(option.value);
                              setOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-45 ${
                              active
                                ? "bg-[var(--app-surface-muted)] font-semibold text-[var(--app-text)]"
                                : "hover:bg-[var(--app-surface-hover)]"
                            }`}
                          >
                            <span className="min-w-0 flex-1 truncate">{option.label}</span>
                            {active && <Check size={14} aria-hidden="true" className="shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
