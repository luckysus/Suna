import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Info } from "lucide-react";
import type { AgentResponse } from "../../agent/types";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";
import { API_BASE } from "../../services/api";

type AgentRequestInfo = Pick<AgentResponse, "run_id" | "session_id" | "trace_id" | "client_request_id">;

export default memo(function AgentRequestInfoPopover({ runId, sessionId, response }: {
  runId: string;
  sessionId: string;
  response?: AgentResponse;
}) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [restored, setRestored] = useState<AgentRequestInfo | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const position = usePopoverPosition(open, triggerRef, 430, "start");
  useDismissiblePopover(open, popoverRef, () => setOpen(false), triggerRef);
  const knownResponse = response?.run_id === runId && response.session_id === sessionId ? response : undefined;
  const restoredInfo = restored?.run_id === runId && restored.session_id === sessionId ? restored : undefined;
  const info = restoredInfo || knownResponse;
  const needsRead = !restoredInfo && !(knownResponse?.trace_id && knownResponse.client_request_id);
  const reading = open && needsRead && !readFailed;
  const ids = [
    { key: "trace", label: "Trace ID", value: info?.trace_id || "" },
    { key: "request", label: "请求 ID", value: info?.client_request_id || "" },
    { key: "message", label: "消息 ID", value: runId },
    { key: "session", label: "会话 ID", value: sessionId },
  ];

  useEffect(() => {
    if (!open || !needsRead) return;
    const controller = new AbortController();
    let cancelled = false;
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    setReadFailed(false);
    void (async () => {
      try {
        const result = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}`, {
          credentials: "include", signal: controller.signal,
        });
        if (!result.ok) throw new Error("request_info_unavailable");
        const payload: AgentResponse = await result.json();
        if (payload.run_id !== runId || payload.session_id !== sessionId) throw new Error("request_info_mismatch");
        if (!cancelled) setRestored({
          run_id: runId,
          session_id: sessionId,
          trace_id: payload.trace_id,
          client_request_id: payload.client_request_id,
        });
      } catch {
        if (!cancelled) setReadFailed(true);
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [open, needsRead, runId, sessionId, retry]);

  const copy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied(current => current === key ? null : current), 1200);
    } catch {
      // Clipboard permissions are optional; the IDs remain selectable text.
    }
  };

  const copyAll = () => {
    const text = ids.filter(item => item.value).map(item => `${item.label}: ${item.value}`).join("\n");
    void copy("all", text);
  };

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setOpen(value => !value)} aria-label="查看请求信息" aria-expanded={open} title="请求信息" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700">
        <Info size={16} strokeWidth={2} />
      </button>
      {open && createPortal(
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="请求信息"
          style={position}
          onMouseDown={(event) => event.stopPropagation()}
          className="agent-request-popover fixed z-[100] overflow-y-auto overscroll-contain rounded-xl border p-3 shadow-[0_16px_40px_rgba(72,52,38,0.18)]"
        >
          <div className="mb-2 flex items-center justify-between border-b border-[var(--app-border)] pb-2 text-sm font-semibold">
            <span>请求信息</span>
            <button type="button" onClick={copyAll} disabled={!ids.some(item => item.value)} aria-label="复制全部请求信息" title="复制全部" className="rounded p-1 text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-40">
              {copied === "all" ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <div className="space-y-1.5">
            {ids.map(item => (
              <div key={item.key} className="flex items-start gap-2 text-xs">
                <span className="w-16 shrink-0 pt-0.5 text-[var(--app-text)] sm:w-[72px]">{item.label}</span>
                <code className="min-w-0 flex-1 select-text break-all font-mono text-[11px] leading-relaxed text-[var(--app-text)]">{item.value || (reading ? "读取中…" : "暂不可用")}</code>
                <button type="button" onClick={() => void copy(item.key, item.value)} disabled={!item.value} aria-label={`复制${item.label}`} title={`复制${item.label}`} className="shrink-0 rounded p-1 text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] disabled:cursor-not-allowed disabled:opacity-40">
                  {copied === item.key ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </div>
            ))}
          </div>
          {readFailed && needsRead && (
            <button type="button" onClick={() => setRetry(value => value + 1)} aria-label="重新读取请求信息" className="mt-2 text-xs text-[var(--app-text)] underline">
              读取失败，点击重试
            </button>
          )}
        </div>,
        document.body,
      )}
    </>
  );
});
