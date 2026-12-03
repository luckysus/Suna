import { useRef, useState } from "react";
import { CornerDownRight, ListEnd, MessageSquarePlus, MoreHorizontal, Pencil, Trash2, X } from "lucide-react";
import type { QueuedAgentTurn } from "../../hooks/useAgentTurnQueue";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";

const actionClass = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--app-surface-hover)] disabled:opacity-40";

function AgentQueueMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useDismissiblePopover(open, ref, () => setOpen(false), trigger);
  return <div className="relative shrink-0" ref={ref}>
    <button ref={trigger} type="button" aria-label="消息操作" title="消息操作" aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(value => !value)} className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--app-surface-hover)]">
      <MoreHorizontal size={17}/>
    </button>
    {open && <div role="menu" onClick={event => {
      if ((event.target as Element).closest("button:not(:disabled)")) setOpen(false);
    }} className="absolute top-full right-0 z-40 mt-1 min-w-44 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface-raised)] p-1 text-[var(--app-text)] shadow-lg">
      {children}
    </div>}
  </div>;
}

export default function AgentQueuedMessages({ items, actingId, canSteer, onSteer, onCancel, onEdit, onSideChat }: {
  items: QueuedAgentTurn[]; actingId: string; canSteer: boolean; onSteer?: (item: QueuedAgentTurn) => void;
  onCancel?: (queueId: string) => void; onEdit?: (item: QueuedAgentTurn, message: string) => Promise<unknown>;
  onSideChat?: (item: QueuedAgentTurn) => void;
}) {
  const [editing, setEditing] = useState<{ item: QueuedAgentTurn; text: string } | null>(null);
  const save = async () => {
    if (!editing?.text.trim() || actingId) return;
    if (await onEdit?.(editing.item, editing.text.trim())) setEditing(null);
  };
  if (!items.length) return null;
  return <div className="mb-1 space-y-1 text-sm text-[var(--app-text)]" aria-label="待发送的问题" aria-live="polite">
    {items.map(item => <div key={item.queue_id} className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-1.5">
      {editing?.item.queue_id === item.queue_id ? <div className="space-y-2 py-1">
        <textarea autoFocus rows={1} aria-label="编辑排队消息" value={editing.text}
          onChange={event => { setEditing({ ...editing, text: event.target.value }); event.target.style.height = "auto"; event.target.style.height = `${event.target.scrollHeight}px`; }}
          onKeyDown={event => {
            if (event.key === "Escape") { event.preventDefault(); setEditing(null); }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void save(); }
          }} className="max-h-40 min-h-9 w-full resize-none rounded-lg border border-[var(--app-border)] bg-transparent p-2 outline-none focus:border-[var(--app-accent)]"/>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setEditing(null)} disabled={Boolean(actingId)} className="px-2 py-1">取消编辑</button>
          <button type="button" onClick={() => void save()} disabled={Boolean(actingId) || !editing.text.trim()}
            className="rounded-lg bg-[var(--app-accent)] px-3 py-1 text-[var(--app-bg)] disabled:opacity-40">保存消息</button>
        </div>
      </div> : <div className="flex items-center gap-2">
        <ListEnd size={15} className="shrink-0 text-[var(--app-text-muted)]"/>
        <span className="min-w-0 flex-1 truncate" title={item.error || item.message}>{item.message}</span>
        {item.status === "queued" ? <>
          <button type="button" onClick={() => onSteer?.(item)} disabled={Boolean(actingId) || !canSteer || item.can_steer === false}
            title="将这条消息交给当前主管" aria-label="引导" className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] disabled:opacity-40">
            <CornerDownRight size={15}/><span>引导</span>
          </button>
          <button type="button" onClick={() => onCancel?.(item.queue_id)} disabled={Boolean(actingId)} aria-label="删除排队消息" title="删除排队消息"
            className="rounded-lg p-1.5 text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] disabled:opacity-40"><Trash2 size={15}/></button>
          <AgentQueueMenu>
            <button type="button" role="menuitem" className={actionClass} disabled={Boolean(actingId)} onClick={() => setEditing({ item, text: item.message })}><Pencil size={15}/>编辑消息</button>
            <button type="button" role="menuitem" className={actionClass} disabled={Boolean(actingId)} onClick={() => onSideChat?.(item)}><MessageSquarePlus size={15}/>在侧边聊天中打开</button>
          </AgentQueueMenu>
        </> : <span role="status" className="flex items-center gap-1 text-xs text-[var(--app-text-muted)]">{item.status === "sending" ? "发送中…" : item.status === "running" ? "正在启动…" : "发送失败"}{item.status === "failed" && <X size={13}/>}</span>}
      </div>}
    </div>)}
  </div>;
}
