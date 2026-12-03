import { useEffect, useMemo, useRef } from "react";
import type { Dispatch, SetStateAction } from "react";
import { Brain, Database, FileSearch, Gauge, Globe, KeyRound, Mail, Settings2, ShieldCheck, Sparkles, UserPlus, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type ProfileTab = "general" | "memory" | "account" | "model" | "usage" | "skills" | "registration" | "email" | "knowledge" | "infrastructure" | "parser" | "compute" | "captcha";

interface ProfileTabsProps {
  profileTab: ProfileTab;
  setProfileTab: Dispatch<SetStateAction<ProfileTab>>;
  isSecurityAdmin: boolean;
  isComputeAdmin: boolean;
}

type ProfileTabItem = { tab: ProfileTab; label: string; icon: LucideIcon; access: false | "security" | "compute" };

const PROFILE_GROUPS: Array<{ label: string; items: ProfileTabItem[] }> = [
  { label: "账户", items: [
    { tab: "general", label: "常规设置", icon: Settings2, access: false },
    { tab: "memory", label: "长期记忆", icon: Brain, access: false },
    { tab: "account", label: "用户信息", icon: UserRound, access: false },
    { tab: "skills", label: "领域技能", icon: Sparkles, access: false },
  ] },
  { label: "模型", items: [
    { tab: "model", label: "模型配置", icon: KeyRound, access: false },
    { tab: "usage", label: "用量与配额", icon: Gauge, access: false },
  ] },
  { label: "空间与集成", items: [
    { tab: "knowledge", label: "知识库共享", icon: Globe, access: "security" },
    { tab: "infrastructure", label: "存储与向量库", icon: Database, access: "security" },
    { tab: "parser", label: "解析引擎", icon: FileSearch, access: "security" },
    { tab: "registration", label: "注册设置", icon: UserPlus, access: "security" },
    { tab: "email", label: "邮箱验证", icon: Mail, access: "security" },
    { tab: "compute", label: "计算材料", icon: Database, access: "compute" },
    { tab: "captcha", label: "人机验证", icon: ShieldCheck, access: "security" },
  ] },
];

function canView(access: false | "security" | "compute", isSecurityAdmin: boolean, isComputeAdmin: boolean) {
  return access === false;
}

function useVisibleProfileItems(isSecurityAdmin: boolean, isComputeAdmin: boolean) {
  return useMemo(
    () => PROFILE_GROUPS.flatMap((group) => group.items.filter(({ access }) => canView(access, isSecurityAdmin, isComputeAdmin))),
    [isSecurityAdmin, isComputeAdmin],
  );
}

function TabButton({
  active,
  label,
  icon: Icon,
  onClick,
  variant,
}: {
  active: boolean;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  variant: "sidebar" | "chip";
}) {
  if (variant === "chip") {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold leading-none transition-colors ${
          active
            ? "bg-[var(--app-accent)] text-[var(--app-bg)]"
            : "border border-[var(--app-border)] bg-transparent text-[var(--app-text-muted)] active:bg-[var(--app-surface-hover)]"
        }`}
      >
        <Icon size={16} className={active ? "text-[var(--app-bg)]" : "text-[var(--app-text-muted)]"} aria-hidden />
        <span className="whitespace-nowrap">{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex h-10 w-full min-w-0 items-center gap-3 whitespace-nowrap rounded-lg px-3 text-sm font-semibold leading-tight transition-colors ${
        active
          ? "text-[var(--app-text)] ring-1 ring-inset ring-[var(--app-border)]"
          : "text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]"
      }`}
    >
      <Icon size={20} className={active ? "text-[var(--app-accent)]" : "text-[var(--app-text-muted)]"} aria-hidden />
      {label}
    </button>
  );
}

export function ProfileTabs({ profileTab, setProfileTab, isSecurityAdmin, isComputeAdmin }: ProfileTabsProps) {
  const visibleItems = useVisibleProfileItems(isSecurityAdmin, isComputeAdmin);
  const mobileNavRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = mobileNavRef.current;
    if (!nav) return;
    const active = nav.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [profileTab]);

  return (
    <>
      <nav
        className="profile-tabs hidden w-64 shrink-0 flex-col gap-1 border-r border-[var(--app-border)] bg-transparent p-3 md:flex"
        aria-label="系统设置分类"
      >
        {PROFILE_GROUPS.map((group) => {
          const items = group.items.filter(({ access }) => canView(access, isSecurityAdmin, isComputeAdmin));
          if (!items.length) return null;
          return (
            <div key={group.label} className="mb-2 last:mb-0">
              <div className="px-3 pb-1 pt-2 text-xs font-semibold text-slate-400">{group.label}</div>
              {items.map(({ tab, label, icon }) => (
                <TabButton
                  key={tab}
                  variant="sidebar"
                  active={profileTab === tab}
                  label={label}
                  icon={icon}
                  onClick={() => setProfileTab(tab)}
                />
              ))}
            </div>
          );
        })}
      </nav>

      <nav
        ref={mobileNavRef}
        className="profile-tabs-mobile flex shrink-0 gap-2 overflow-x-auto border-b border-[var(--app-border)] bg-transparent px-3 py-2.5 [-ms-overflow-style:none] [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
        aria-label="系统设置分类"
      >
        {visibleItems.map(({ tab, label, icon }) => (
          <TabButton
            key={tab}
            variant="chip"
            active={profileTab === tab}
            label={label}
            icon={icon}
            onClick={() => setProfileTab(tab)}
          />
        ))}
      </nav>
    </>
  );
}
