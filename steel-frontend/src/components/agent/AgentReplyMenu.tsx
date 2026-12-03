import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ellipsis, Play } from "lucide-react";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";

export default function AgentReplyMenu({ onReplay }: { onReplay: () => void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const position = usePopoverPosition(open, trigger, 148);
  useDismissiblePopover(open, menu, () => setOpen(false), trigger);

  return <>
    <button ref={trigger} type="button" aria-label="更多操作" title="更多操作" aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(value => !value)}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] aria-expanded:bg-[var(--app-surface-hover)]">
      <Ellipsis size={16} aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={menu} role="menu" aria-label="回复操作" style={position}
      className="fixed z-[100] overscroll-contain rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-1 text-[var(--app-text)] shadow-lg">
      <button type="button" role="menuitem" autoFocus className="flex w-full items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm hover:bg-[var(--app-surface-hover)] focus-visible:bg-[var(--app-surface-hover)] focus-visible:outline-none"
        onClick={() => {
          trigger.current?.focus();
          setOpen(false);
          onReplay();
        }}>
        <Play size={15} aria-hidden="true" />
        对话回放
      </button>
    </div>, document.body)}
  </>;
}
