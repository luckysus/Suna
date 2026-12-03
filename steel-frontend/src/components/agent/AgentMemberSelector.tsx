import type { AgentMembersState } from "../../hooks/useAgentMembers";
import { Bot } from "lucide-react";
import AppSelect, { type AppSelectGroup, type AppSelectOption } from "../ui/AppSelect";

export interface AgentMemberOptionGroup {
  label: string;
  options: AppSelectOption[];
}

/** Builds grouped selectable options and fallback entry for stale/disabled selections. */
export function buildAgentMemberOptionGroups(state: AgentMembersState, value: string): AgentMemberOptionGroup[] {
  const selected = state.members.find(member => member.id === value);
  const top: AppSelectOption[] = [{ value: "", label: "自动协作" }];
  if (value && !selected) {
    top.push({ value, label: "原选择已不可用，请重新选择", disabled: true });
  }

  const groups: AgentMemberOptionGroup[] = (["builtin", "personal"] as const).map((origin) => ({
    label: origin === "builtin" ? "系统内置成员" : "我的智能体",
    options: state.members
      .filter((member) => member.origin === origin && (origin === "builtin" || member.status === "enabled" || member.id === value))
      .map((member) => ({
        value: member.id,
        label: `${member.name}${
          member.status !== "enabled"
            ? "（未启用）"
            : member.availability?.status === "blocked"
              ? `（${member.availability.reasons.join("；")}）`
              : ""
        }`,
        disabled: member.status !== "enabled" || member.availability?.status === "blocked",
      })),
  })).filter(group => group.options.length > 0);

  return groups.length ? [{ label: "", options: top }, ...groups] : [{ label: "", options: top }];
}

export default function AgentMemberSelector({ state, value, onChange, compact = false, disabled = false }: {
  state: AgentMembersState; value: string; onChange: (value: string) => void; compact?: boolean; disabled?: boolean;
}) {
  const selected = state.members.find(member => member.id === value);
  const iconOnly = compact && !value;
  const description = selected
    ? `${selected.name} · ${selected.model_policy === "fixed" ? "使用固定模型" : "模型跟随会话"} · 保持选择直到主动切回`
    : "选择智能体：自动协作时由主智能体按任务选择成员";

  const groups = buildAgentMemberOptionGroups(state, value);

  return (
    <div title={description} className="agent-member-selector relative inline-flex min-w-0 shrink-0">
      <Bot size={16} aria-hidden="true" className={`pointer-events-none absolute ${iconOnly ? "left-2.5" : "left-3"} top-1/2 z-10 -translate-y-1/2 text-[var(--app-text-muted)]`} />
      <AppSelect
        aria-label="选择智能体"
        className={compact ? iconOnly ? "w-9" : "w-[8.5rem]" : "w-[11.5rem] max-md:w-[8.5rem]"}
        disabled={disabled}
        value={value}
        onChange={onChange}
        placement="top"
        groups={groups}
        triggerClassName={`h-9 rounded-full border-[var(--app-border)] bg-transparent py-0 text-[var(--app-text-muted)] hover:border-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] ${iconOnly ? "px-0 [&>span]:sr-only [&>svg]:hidden" : "pl-9 pr-3"}`}
      />
    </div>
  );
}

export function AgentMemberSelectionNotice({ state, value }: { state: AgentMembersState; value: string }) {
  const selected = state.members.find(member => member.id === value);
  const unavailable = Boolean(value && !state.loading && (!selected || selected.status !== "enabled" || selected.availability?.status === "blocked"));
  if (!unavailable && !state.error) return null;
  return <div role="alert" aria-live="polite" className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-2 text-xs text-amber-700">
    <span>{unavailable ? `${selected?.availability?.reasons.join("；") || "所选成员未启用或已不可用"}，请重新选择后发送。` : "智能体列表加载失败，请重试。"}</span>
    <button type="button" onClick={() => void state.refresh(true)} className="rounded underline underline-offset-2 hover:opacity-80 focus-visible:outline focus-visible:outline-2">刷新检查</button>
  </div>;
}
