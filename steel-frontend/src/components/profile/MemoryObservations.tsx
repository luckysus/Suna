import { useEffect, useState } from "react";
import { memoryRequest, type MemorySignal } from "../../services/memory";

export default function MemoryObservations({ kind, suffix, busy, canPromote, act }: {
  kind: "topics" | "documents"; suffix: string; busy: boolean; canPromote: boolean;
  act: (operation: () => Promise<unknown>, success?: string) => Promise<void>;
}) {
  const [items, setItems] = useState<MemorySignal[] | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setItems(null); setError("");
    void memoryRequest<{ items: MemorySignal[] }>(`/${kind}${suffix}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setItems(result.items); })
      .catch(cause => { if (!controller.signal.aborted) setError(cause.message); });
    return () => controller.abort();
  }, [kind, suffix, reload]);
  const topic = kind === "topics";
  if (error) return <p role="alert" className="text-sm">{error} <button type="button" className="underline" onClick={() => setReload(value => value + 1)}>重试</button></p>;
  if (!items) return <p role="status" className="text-sm text-[var(--app-text-muted)]">正在读取…</p>;
  if (!items.length) return <p className="py-5 text-center text-sm text-[var(--app-text-muted)]">{topic ? "暂无关注主题" : "暂无文档偏好"}</p>;
  const change = (item: MemorySignal, action: "promote" | "stop") =>
    void act(() => memoryRequest(`/${kind}/${item.id}${suffix}`, {
      method: topic ? "PUT" : "DELETE",
      body: JSON.stringify(topic ? { revision: item.revision, action } : { revision: item.revision }),
    }), action === "promote" ? "已加入长期关注" : topic ? "已停止跟踪" : "已移除文档偏好");
  return <ul className="divide-y divide-[var(--app-border)] rounded-xl border border-[var(--app-border)] px-4">
    {items.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <div className="min-w-0">
        <p className="break-words font-medium">{item.title}</p>
        <p className="mt-1 text-xs text-[var(--app-text-muted)]">
          {item.session_count} 个会话{item.status === "promoted" ? " · 长期关注" : item.status === "stopped" ? " · 已停止" : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {topic && item.status !== "promoted" && <button type="button" disabled={busy || !canPromote} className="underline disabled:opacity-40"
          onClick={() => change(item, "promote")}>加入长期关注</button>}
        {item.status !== "stopped" && <button type="button" disabled={busy} className="underline disabled:opacity-40"
          onClick={() => change(item, "stop")}>{topic ? "停止跟踪" : "移除偏好"}</button>}
      </div>
    </li>)}
  </ul>;
}
