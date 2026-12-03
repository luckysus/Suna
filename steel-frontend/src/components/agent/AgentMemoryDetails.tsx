import { Brain } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentRunEvent } from "../../agent/types";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";

export default function AgentMemoryDetails({ events }: { events: AgentRunEvent[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const position = usePopoverPosition(open, trigger, 288);
  useDismissiblePopover(open, panel, () => setOpen(false), trigger);
  const memories = new Map<string, { id: string; content: string; kind: string; origin: string }>();
  for (const event of events) {
    if (event.phase !== "memory_recalled") continue;
    const used = event.payload_summary?.memories;
    if (!Array.isArray(used)) continue;
    for (const item of used) {
      if (item && typeof item === "object" && typeof item.id === "string" && typeof item.content === "string") {
        memories.set(item.id, item);
      }
    }
  }
  if (!memories.size) return null;
  return <div className="relative text-sm text-[var(--app-text-muted)]">
    <button ref={trigger} type="button" aria-label="查看本轮记忆" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(value => !value)} className="flex items-center gap-1 rounded-lg px-2 py-1 hover:bg-[var(--app-surface-hover)]">
      <Brain size={15}/><span>记忆 {memories.size}</span>
    </button>
    {open && createPortal(<div ref={panel} role="dialog" aria-label="本轮带入的记忆" style={{ left: position.left, bottom: position.bottom,
      width: position.width, maxHeight: Math.min(256, position.maxHeight) }} className="fixed z-[100] space-y-3 overflow-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-4 text-sm text-[var(--app-text)] shadow-lg">
      <p className="font-medium">本轮带入的记忆</p>
      {[...memories.values()].map(item => <p key={item.id} className="whitespace-pre-wrap break-words">{item.content}</p>)}
    </div>, document.body)}
  </div>;
}
