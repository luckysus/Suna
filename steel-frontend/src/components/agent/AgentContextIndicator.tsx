import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { AgentContextCacheUsage, AgentContextUsage } from "../../agent/types";
import { contextCacheHitRateLabel, contextTokenCount, contextUsageSections, contextUsageRatio } from "../../utils/agentContextUsage";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";

export default function AgentContextIndicator({ usage, capacity, cacheUsage, locale }: {
  usage: AgentContextUsage | null;
  capacity?: number | null;
  cacheUsage: AgentContextCacheUsage | null;
  locale: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pointerOnTrigger = useRef(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>();
  const id = useId();
  const ratio = contextUsageRatio(usage?.used_tokens ?? null, capacity);
  const sections = contextUsageSections(usage);
  const cacheHitRateLabel = contextCacheHitRateLabel(cacheUsage?.hit_rate, import.meta.env.DEV);
  const progress = Math.min(1, ratio ?? 0);
  const percentageFormatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 1, style: "percent" });
  const percentage = percentageFormatter.format(progress);
  const renderable = ratio !== null && ratio > 0;
  const position = usePopoverPosition(open && renderable, trigger, 280, "center");
  useDismissiblePopover(open && renderable, panel, () => setOpen(false), trigger);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);

  if (!usage || !usage.used_tokens || !capacity || !renderable) return null;

  const closeAfterLeave = (relatedTarget: EventTarget | null) => {
    if (relatedTarget instanceof Node && (panel.current?.contains(relatedTarget) || trigger.current?.contains(relatedTarget))) return;
    clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => {
      if (!panel.current?.contains(document.activeElement) && document.activeElement !== trigger.current) setOpen(false);
    }, 150);
  };

  return <>
    <button ref={trigger} type="button" aria-label={`上下文容量${percentage ? `，已用 ${percentage}` : ""}`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      onPointerEnter={event => { clearTimeout(leaveTimer.current); if (event.pointerType !== "touch") { pointerOnTrigger.current = true; setOpen(true); } }}
      onPointerLeave={event => { pointerOnTrigger.current = false; closeAfterLeave(event.relatedTarget); }}
      onFocus={() => { if (!pointerOnTrigger.current) setOpen(true); }}
      onClick={() => setOpen(true)}
      className="flex h-10 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--app-text-muted)] outline-none hover:bg-[var(--app-surface-hover)] focus-visible:ring-2 focus-visible:ring-blue-400">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="var(--app-border)" strokeWidth="3" />
        <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="3"
          pathLength="100" strokeDasharray={`${progress * 100} 100`} strokeLinecap="round" transform="rotate(-90 12 12)" />
      </svg>
    </button>
    {open && createPortal(<div ref={panel} id={id} role="dialog" aria-label="上下文容量"
      onPointerEnter={() => clearTimeout(leaveTimer.current)}
      onPointerLeave={event => closeAfterLeave(event.relatedTarget)}
      style={position}
      className="fixed z-[100] overflow-y-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3 text-xs text-[var(--app-text)] shadow-md">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium">上下文容量</span>
        <span className="whitespace-nowrap tabular-nums text-[var(--app-text-muted)]"
          title={usage.measurement === "estimated" ? "压缩后水位：本地计算，等待上游校准" : "最近一次主模型请求的输入、输出用量"}>
          {usage.measurement === "estimated" ? "≈" : ""}
          {contextTokenCount(usage.used_tokens, locale)}/{contextTokenCount(capacity, locale, 0)} ({percentage})
        </span>
      </div>
      <div className="my-3 flex h-2 overflow-hidden rounded-full bg-[var(--app-border)]"
        role="progressbar" aria-label="上下文占用"
        aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Number((progress * 100).toFixed(1))}
        aria-valuetext={percentage}>
        <div aria-hidden="true" className="flex h-full shrink-0 overflow-hidden rounded-full"
          style={{ width: `${progress * 100}%`, backgroundColor: sections.length ? undefined : "var(--app-accent)" }}>
          {sections.map(({ key, percent, color: sectionColor }) => <span key={key} className="h-full shrink-0"
            style={{ flexBasis: `${percent * 100}%`, backgroundColor: sectionColor }} />)}
        </div>
      </div>
      {sections.length > 0 ? <ul className="space-y-1.5" aria-label="内容构成（按字符数）"
        title="按实际进入模型上下文的字符数计算；分项百分比不代表 Token 占比。">
        {sections.map(({ key, label, percent, color: sectionColor }) => <li key={key} className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full border border-[var(--app-border)]" style={{ backgroundColor: sectionColor }} />
          <span className="flex-1 text-[var(--app-text-muted)]">{label}</span>
          <span className="w-12 text-right tabular-nums text-[var(--app-text-muted)]">{percentageFormatter.format(percent)}</span>
        </li>)}
      </ul> : null}
      {cacheHitRateLabel !== null && <div className="mt-3 flex items-center justify-between gap-3 border-t border-[var(--app-border)] pt-3"
        title="本主会话的累计缓存读取 Token ÷ 累计输入 Token；切换模型不清零，缓存已包含在输入中。">
        <span className="text-[var(--app-text-muted)]">平均缓存命中率</span>
        <span className="tabular-nums">{cacheHitRateLabel}</span>
      </div>}
    </div>, document.body)}
  </>;
}
