import { useEffect, useRef, useState } from "react";
import type { Dispatch, KeyboardEvent, ReactNode, SetStateAction } from "react";
import { createPortal } from "react-dom";
import { BotMessageSquare, BookOpen, Database, Sparkles, Check, ChevronDown, Ellipsis, LogOut, MessageCircle, Pin, Search, Settings, Share, Pencil, Trash2 } from "lucide-react";
import { BrandLogo } from "../BrandLogo";
import type { AgentConversationSummary } from "../../agent/types";
import { groupConversations } from "../../utils/conversationGroups";
import { isNarrowAgentViewport } from "../../utils/agentViewport";
import { useAppSettings } from "../../context/AppSettingsContext";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";

const SidebarPanelIcon = ({ size = 20, className = "" }: { size?: number; className?: string }) => (
  <svg
    aria-hidden="true"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="4.5" y="5.5" width="15" height="13" rx="3" />
    <path d="M10.5 5.5v13" />
  </svg>
);

const ChatGptNewChatIcon = ({ size = 18, className = "" }: { size?: number; className?: string }) => (
  <svg
    aria-hidden="true"
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="M12 5H7.5A2.5 2.5 0 0 0 5 7.5v9A2.5 2.5 0 0 0 7.5 19h9A2.5 2.5 0 0 0 19 16.5V12" />
    <path d="M14.2 4.8h5v5" />
    <path d="M19.2 4.8 10.5 13.5" />
    <path d="m9.8 14.2-.8 2.8 2.8-.8" />
  </svg>
);

interface AgentSidebarProps {
  isAgentMode: boolean;
  collapsed: boolean;
  recentChatsOpen: boolean;
  conversationSyncError: string;
  historyLoading?: boolean;
  navigationLocked?: boolean;
  conversations: AgentConversationSummary[];
  filteredConversations: AgentConversationSummary[];
  activeSessionId: string;
  renamingConversationId: string | null;
  renamingConversationTitle: string;
  conversationMenuId: string | null;
  profileInitial: string;
  profileUsername: string;
  profileAvatarUrl?: string | null;
  profileAvatarKnown?: boolean;
  setRenamingConversationTitle: Dispatch<SetStateAction<string>>;
  onExpand: () => void;
  onCollapse: () => void;
  onStartNew: () => void;
  onOpenHistorySearch: () => void;
  onOpenKnowledge?: () => void;
  knowledgeActive?: boolean;
  onOpenMembers?: () => void;
  membersActive?: boolean;
  onOpenProduction?: () => void;
  retrievalLabel?: string;
  onToggleRecentChats: () => void;
  onSelectConversation: (conversation: AgentConversationSummary) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onTogglePin: (conversation: AgentConversationSummary) => void;
  onToggleConversationMenu: (conversation: AgentConversationSummary) => void;
  onShareConversation: (conversation: AgentConversationSummary) => void;
  shareLabel?: string;
  onBeginRename: (conversation: AgentConversationSummary) => void;
  onDeleteConversation: (conversation: AgentConversationSummary) => void;
  onOpenProfile: () => void;
  onOpenModel?: () => void;
  onLogout?: () => void;
  onSwitchRetrieval: () => void;
  onSwitchAgent: () => void;
  children: ReactNode;
}

export default function AgentSidebar({
  isAgentMode,
  collapsed,
  recentChatsOpen,
  conversationSyncError,
  historyLoading = false,
  navigationLocked = false,
  conversations,
  filteredConversations,
  activeSessionId,
  renamingConversationId,
  renamingConversationTitle,
  conversationMenuId,
  profileInitial,
  profileUsername,
  profileAvatarUrl,
  profileAvatarKnown = false,
  setRenamingConversationTitle,
  onExpand,
  onCollapse,
  onStartNew,
  onOpenHistorySearch,
  onOpenKnowledge,
  knowledgeActive,
  onOpenMembers, membersActive,
  onOpenProduction,
  retrievalLabel,
  onToggleRecentChats,
  onSelectConversation,
  onCommitRename,
  onCancelRename,
  onTogglePin,
  onToggleConversationMenu,
  onShareConversation,
  shareLabel,
  onBeginRename,
  onDeleteConversation,
  onOpenProfile,
  onOpenModel,
  onLogout,
  onSwitchRetrieval,
  onSwitchAgent,
  children,
}: AgentSidebarProps) {
  const isCollapsed = collapsed;
  const [conversationMenuPosition, setConversationMenuPosition] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const conversationMenuTrigger = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      {/* 窄屏抽屉展开时的遮罩；桌面端不渲染视觉效果 */}
      {!isCollapsed && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 md:hidden"
          onClick={onCollapse}
          aria-hidden="true"
        />
      )}
      <aside
        aria-label="历史会话"
        className={`relative z-30 h-full shrink-0 overflow-visible transition-[width] duration-300 ease-out ${isCollapsed ? "w-16" : "w-80"} max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-50 max-md:w-80 max-md:transition-transform ${isCollapsed ? "max-md:-translate-x-full" : "max-md:translate-x-0"}`}
      >
      <div className={`agent-sidebar-shell flex h-full flex-col border-r border-[var(--app-border)] bg-[var(--app-bg)] transition-[width] duration-300 ease-out ${isCollapsed ? "w-16" : "w-80"} max-md:w-80`}>
        <div className="px-3 pt-3 pb-1">
          <div className="flex items-center gap-3 mb-2">
            <button
              type="button"
              onClick={() => {
                if (isCollapsed) onExpand();
              }}
              className="agent-brand-mark group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-text)] text-[var(--app-bg)] shadow-sm transition-opacity hover:opacity-90"
              title={isCollapsed ? "打开侧栏" : isAgentMode ? "钢铁智能体" : "多模态智能检索"}
              aria-label={isCollapsed ? "打开侧栏" : isAgentMode ? "钢铁智能体" : "多模态智能检索"}
            >
              {isCollapsed ? (
                <>
                  <BrandLogo size={33} className="transition-opacity duration-100 group-hover:opacity-0" />
                  <SidebarPanelIcon size={20} className="absolute opacity-0 transition-opacity duration-100 group-hover:opacity-100" />
                  <span className="pointer-events-none absolute left-12 top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-[var(--app-text)] px-2 py-1 text-xs font-medium text-[var(--app-bg)] opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
                    打开边栏
                  </span>
                </>
              ) : (
                <BrandLogo size={33} />
              )}
            </button>
            {isCollapsed ? (
              <div className="min-w-0 flex-1" />
            ) : (
              <ModeSwitcher
                isAgentMode={isAgentMode}
                retrievalLabel={retrievalLabel}
                disabled={navigationLocked}
                onSwitchRetrieval={onSwitchRetrieval}
                onSwitchAgent={onSwitchAgent}
                onCollapse={onCollapse}
              />
            )}
            <button
              type="button"
              onClick={onCollapse}
              className={`ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-transparent text-[var(--app-text-muted)] transition-[opacity,background-color,color] duration-150 hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${collapsed ? "pointer-events-none opacity-0" : "opacity-100"}`}
              aria-label="关闭侧栏"
              title="关闭侧栏"
            >
              <SidebarPanelIcon size={20} />
            </button>
          </div>
        </div>

        <div className={`flex-1 space-y-3 px-3 ${isCollapsed ? "overflow-visible" : "overflow-hidden"}`}>
          {isAgentMode ? (
            <div className="flex h-full min-h-0 flex-col pb-4">
              <div className={`space-y-1.5 ${collapsed ? "flex flex-col items-center" : ""}`}>
                <SidebarActionButton collapsed={collapsed} title="新聊天" icon={<ChatGptNewChatIcon size={18} className="shrink-0 text-[var(--app-text-muted)]" />} onClick={onStartNew} disabled={navigationLocked} />
                <SidebarActionButton collapsed={collapsed} title="搜索聊天" icon={<Search size={18} className="shrink-0 text-[var(--app-text-muted)]" />} onClick={onOpenHistorySearch} disabled={navigationLocked} />
                <SidebarActionButton collapsed={collapsed} title="知识库" icon={<BookOpen size={18} className={`shrink-0 ${knowledgeActive ? "text-[var(--app-accent)]" : "text-[var(--app-text-muted)]"}`} />} onClick={onOpenKnowledge} disabled={navigationLocked} />
                <SidebarActionButton collapsed={collapsed} title="智能体" icon={<Sparkles size={18} className={`shrink-0 ${membersActive ? "text-[var(--app-accent)]" : "text-[var(--app-text-muted)]"}`} />} onClick={onOpenMembers} disabled={navigationLocked} />
                {onOpenProduction && <SidebarActionButton collapsed={collapsed} title="生产查询"
                  icon={<Database size={18} className="shrink-0 text-[var(--app-text-muted)]" />}
                  onClick={onOpenProduction} disabled={navigationLocked} />}
                {collapsed && (
                  <button
                    type="button"
                    disabled={navigationLocked}
                    onClick={onToggleRecentChats}
                    className={`group relative flex h-10 w-10 items-center justify-center rounded-lg bg-transparent text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                      recentChatsOpen ? "bg-[var(--app-surface-hover)]" : ""
                    }`}
                    aria-label="最近聊天"
                    title="最近聊天"
                  >
                    <MessageCircle size={18} className="shrink-0 text-slate-600" aria-hidden="true" />
                    <span className="pointer-events-none absolute left-12 top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
                      最近聊天
                    </span>
                  </button>
                )}
              </div>

              <nav aria-label="最近聊天" className={`mt-5 min-h-0 flex-1 overflow-y-auto pr-1 transition-opacity duration-150 [scrollbar-gutter:stable] ${collapsed ? "pointer-events-none opacity-0" : "opacity-100"}`}>
                {conversationSyncError && (
                  <div className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-700">
                    {conversationSyncError}
                  </div>
                )}
                {conversations.length === 0 ? (
                  <div className="px-3 py-2 text-sm leading-relaxed text-[#a39384]">
                    {historyLoading ? "正在加载聊天记录…" : conversationSyncError ? "会话暂未加载" : "暂无聊天记录"}
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    {groupConversations(filteredConversations).map((group) => (
                      <section key={group.label} aria-label={group.label} className="mb-4">
                        <h3 className="mb-1 px-3 text-xs font-medium leading-6 text-[#7d7065]">{group.label}</h3>
                        {group.conversations.map((conversation) => {
                      const active = conversation.sessionId === activeSessionId;
                      return (
                        <div
                          key={conversation.sessionId}
                          className={`agent-conversation-item group relative flex h-9 w-full items-center rounded-lg pr-2 text-sm font-medium transition-colors ${
                            active
                              ? "bg-[var(--app-surface-hover)] text-[var(--app-text)]"
                              : "text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]"
                          }`}
                          data-active={active ? "true" : undefined}
                        >
                          {renamingConversationId === conversation.sessionId ? (
                            <input
                              name="conversation_title"
                              aria-label="重命名会话"
                              autoComplete="off"
                              value={renamingConversationTitle}
                              onChange={(event) => setRenamingConversationTitle(event.target.value)}
                              onBlur={onCommitRename}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") onCommitRename();
                                if (event.key === "Escape") onCancelRename();
                              }}
                              className="mx-1 min-w-0 flex-1 rounded-md border border-indigo-200 bg-white px-2 py-1 text-sm text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                            />
                          ) : (
                            <button
                              type="button"
                              disabled={navigationLocked}
                              aria-current={active ? "page" : undefined}
                              onClick={() => onSelectConversation(conversation)}
                              className="flex h-full min-w-0 flex-1 items-center rounded-lg px-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--app-accent)]"
                            >
                              <span className="min-w-0 flex-1 truncate">{conversation.title}</span>
                            </button>
                          )}
                          <div className={`ml-1 flex shrink-0 items-center gap-0.5 transition-opacity ${
                            active || conversationMenuId === conversation.sessionId || conversation.pinned
                              ? "opacity-100"
                              : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-within:opacity-100"
                          }`}>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                onTogglePin(conversation);
                              }}
                              className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-[#efe5da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                                conversation.pinned ? "text-[#cc785c]" : "text-[#7d7065]"
                              }`}
                              aria-label={conversation.pinned ? "取消置顶" : "置顶聊天"}
                              title={conversation.pinned ? "取消置顶" : "置顶聊天"}
                            >
                              <Pin size={15} aria-hidden="true" className={conversation.pinned ? "" : "rotate-45"} />
                            </button>
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                const bounds = event.currentTarget.getBoundingClientRect();
                                conversationMenuTrigger.current = event.currentTarget;
                                const menuWidth = Math.min(176, window.innerWidth - 16);
                                const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, bounds.right - menuWidth));
                                const top = bounds.bottom + 4;
                                setConversationMenuPosition({ left, top, maxHeight: Math.max(120, window.innerHeight - top - 8) });
                                onToggleConversationMenu(conversation);
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-md text-[#7d7065] transition-colors hover:bg-[#efe5da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                              aria-label="更多操作"
                              title="更多操作"
                              aria-haspopup="menu"
                              aria-expanded={conversationMenuId === conversation.sessionId}
                            >
                              <Ellipsis size={17} aria-hidden="true" />
                            </button>
                          </div>
                          {conversationMenuId === conversation.sessionId && (
                            conversationMenuPosition && createPortal(
                              <ConversationMenu
                                conversation={conversation}
                                onShareConversation={onShareConversation}
                                shareLabel={shareLabel}
                                onBeginRename={onBeginRename}
                                onTogglePin={onTogglePin}
                                onDeleteConversation={onDeleteConversation}
                                position={conversationMenuPosition}
                                onClose={() => onToggleConversationMenu(conversation)}
                                triggerRef={conversationMenuTrigger}
                              />,
                              document.body,
                            )
                          )}
                        </div>
                      );
                        })}
                      </section>
                    ))}
                  </div>
                )}
              </nav>

              <div className="shrink-0">
                {onOpenModel && <SidebarActionButton collapsed={collapsed} title="模型配置"
                  icon={<Settings size={17} className="shrink-0" />} onClick={onOpenModel} disabled={navigationLocked} />}
                <ProfileMenuButton
                  collapsed={collapsed}
                  profileInitial={profileInitial}
                  profileUsername={profileUsername}
                  profileAvatarUrl={profileAvatarUrl}
                  profileAvatarKnown={profileAvatarKnown}
                  onOpenProfile={onOpenProfile}
                  onLogout={onLogout}
                />
              </div>
            </div>
          ) : (
            <div className={`h-full space-y-3 overflow-y-auto overscroll-contain pb-4 transition-opacity duration-200 ease-out ${collapsed ? "pointer-events-none w-0 opacity-0" : "w-[296px] opacity-100 max-md:w-full"}`}>
              {!collapsed && children}
            </div>
          )}
        </div>
      </div>
      </aside>
    </>
  );
}

function ProfileAvatar({
  url,
  initial,
  avatarKnown = false,
}: {
  url?: string | null;
  initial: string;
  /** 已确认有无头像（含缓存 /auth/me）；未知时不闪字母 */
  avatarKnown?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [url]);
  // Cached images often fire load before React attaches onLoad; mark them loaded via ref.
  useEffect(() => {
    const img = imgRef.current;
    if (!img || !url) return;
    if (img.complete && img.naturalWidth > 0) setLoaded(true);
  }, [url]);
  const showImage = Boolean(url) && !failed;
  const showInitial = !showImage && avatarKnown;
  return (
    <span className="agent-profile-avatar flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-bold" aria-hidden={showImage && !loaded ? true : undefined}>
      {showImage ? (
        <img
          ref={imgRef}
          src={url || ""}
          alt=""
          width={36}
          height={36}
          className={`h-full w-full object-cover transition-opacity duration-150 ${loaded ? "opacity-100" : "opacity-0"}`}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
      {showInitial ? (
        <span className="flex h-full w-full items-center justify-center">{initial || "?"}</span>
      ) : null}
    </span>
  );
}

function ProfileMenuButton({
  collapsed,
  profileInitial,
  profileUsername,
  profileAvatarUrl,
  profileAvatarKnown = false,
  onOpenProfile,
  onLogout,
}: {
  collapsed: boolean;
  profileInitial: string;
  profileUsername: string;
  profileAvatarUrl?: string | null;
  profileAvatarKnown?: boolean;
  onOpenProfile: () => void;
  onLogout?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useDismissiblePopover(open, ref, () => setOpen(false));

  return (
    <div ref={ref} className="relative mt-3 shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`group relative flex items-center rounded-xl bg-transparent text-left transition-colors hover:bg-[var(--app-surface-hover)] ${
          collapsed
            ? "h-11 w-10 justify-center px-0 py-0"
            : "w-full gap-3 px-2 py-3"
        } ${open ? "bg-[var(--app-surface-hover)]" : "bg-transparent"}`}
        title="账户"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <ProfileAvatar url={profileAvatarUrl} initial={profileInitial} avatarKnown={profileAvatarKnown || Boolean(profileAvatarUrl)} />
        <span className={`min-w-0 flex-1 transition-opacity duration-100 ${collapsed ? "hidden" : "opacity-100"}`}>
          <span className="block truncate text-sm font-semibold text-[var(--app-text)]">{profileUsername}</span>
          <span className="block truncate text-xs text-[var(--app-text-muted)]">账户与设置</span>
        </span>
        {!collapsed && <Ellipsis size={18} className="shrink-0 text-[var(--app-text-muted)]" />}
        {collapsed && (
          <span className="pointer-events-none absolute left-12 top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
            账户
          </span>
        )}
      </button>
      {open && (
        <div className="profile-menu absolute bottom-full left-0 z-50 mb-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenProfile();
            }}
            className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
          >
            <Settings size={18} className="shrink-0 text-slate-500" />
            系统设置
          </button>
          {onLogout && <button
            type="button"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            className="profile-menu-logout flex h-10 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
          >
            <LogOut size={18} className="shrink-0" />
            退出登录
          </button>}
        </div>
      )}
    </div>
  );
}

function ModeSwitcher({
  isAgentMode,
  onSwitchRetrieval,
  onSwitchAgent,
  onCollapse,
  retrievalLabel,
  disabled,
}: {
  isAgentMode: boolean;
  onSwitchRetrieval: () => void;
  onSwitchAgent: () => void;
  onCollapse: () => void;
  retrievalLabel?: string;
  disabled?: boolean;
}) {
  const { language, agentTitle, retrievalTitle } = useAppSettings();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useDismissiblePopover(open, ref, () => setOpen(false));

  const options = [
    {
      key: "agent",
      label: language === "en" ? "Steel Agent" : agentTitle,
      description: retrievalLabel ? "流式聊天、附件和本地知识库"
        : language === "en" ? "Plan automatically, call tools, and summarize evidence" : "自动规划、调用工具、汇总证据",
      icon: <BotMessageSquare size={18} className="shrink-0" />,
      active: isAgentMode,
      onSelect: onSwitchAgent,
    },
    {
      key: "retrieval",
      label: retrievalLabel ?? (language === "en" ? "Multimodal Retrieval" : retrievalTitle),
      description: retrievalLabel ? "按材料和工艺条件筛选生产记录"
        : language === "en" ? "Multimodal retrieval, composition advice, and process optimization" : "多模态检索、成分建议、工艺优化",
      icon: <Search size={18} className="shrink-0" />,
      active: !isAgentMode,
      onSelect: onSwitchRetrieval,
    },
  ];

  return (
    <div ref={ref} className="relative min-w-0 flex-1">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className="flex max-w-full items-center gap-1.5 rounded-lg bg-transparent px-2 py-1.5 text-left text-xl font-bold text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)]"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span data-i18n-ignore="true" className="truncate">{options.find(option => option.active)?.label}</span>
        <ChevronDown size={16} className={`shrink-0 text-[var(--app-text-muted)] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-1 w-64 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1.5 shadow-xl">
          {options.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => {
                if (!option.active) {
                  option.onSelect();
                  if (isNarrowAgentViewport()) {
                    onCollapse();
                  }
                }
                setOpen(false);
              }}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                option.active ? "bg-[var(--app-surface-hover)]" : "bg-transparent hover:bg-[var(--app-surface-hover)]"
              }`}
            >
              <span className="mt-0.5 text-[var(--app-text-muted)]">{option.icon}</span>
              <span className="min-w-0 flex-1">
                <span data-i18n-ignore="true" className="block text-sm font-semibold text-[var(--app-text)]">{option.label}</span>
                <span data-i18n-ignore="true" className="block truncate text-xs text-[var(--app-text-muted)]">{option.description}</span>
              </span>
              {option.active && <Check size={16} className="mt-1 shrink-0 text-[var(--app-accent)]" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SidebarActionButton({
  collapsed,
  title,
  icon,
  onClick,
  disabled,
}: {
  collapsed: boolean;
  title: string;
  icon: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-disabled={!onClick || undefined}
      disabled={disabled}
      onClick={onClick}
      className={`group relative flex h-10 items-center rounded-lg bg-transparent text-left text-base font-semibold text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] ${
        collapsed
          ? "w-10 justify-center px-0"
          : "w-full gap-3 px-2"
      }`}
      title={onClick ? title : `${title}（即将开放）`}
    >
      {icon}
      <span className={`whitespace-nowrap transition-opacity duration-100 ${collapsed ? "hidden" : "opacity-100"}`}>{title}</span>
      {!onClick && !collapsed && <span className="ml-auto text-xs font-normal text-[#7d7065]">即将开放</span>}
      {collapsed && (
        <span className="pointer-events-none absolute left-12 top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white opacity-0 shadow-lg transition-opacity duration-100 group-hover:opacity-100">
          {title}
        </span>
      )}
    </button>
  );
}

function ConversationMenu({
  conversation,
  onShareConversation,
  shareLabel = "分享",
  onBeginRename,
  onTogglePin,
  onDeleteConversation,
  position,
  onClose,
  triggerRef,
}: {
  conversation: AgentConversationSummary;
  onShareConversation: (conversation: AgentConversationSummary) => void;
  shareLabel?: string;
  onBeginRename: (conversation: AgentConversationSummary) => void;
  onTogglePin: (conversation: AgentConversationSummary) => void;
  onDeleteConversation: (conversation: AgentConversationSummary) => void;
  position: { left: number; top: number; maxHeight: number };
  onClose: () => void;
  triggerRef: React.RefObject<HTMLButtonElement>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useDismissiblePopover(true, ref, onClose, triggerRef);
  return (
    <div ref={ref} role="menu" aria-label="会话操作" style={{ position: "fixed", left: position.left, top: position.top, maxHeight: position.maxHeight }} className="z-[1000] w-44 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10">
      <MenuButton icon={<Share size={16} aria-hidden="true" />} onClick={(event) => {
        event.stopPropagation();
        onClose();
        onShareConversation(conversation);
      }}>
        {shareLabel}
      </MenuButton>
      <MenuButton icon={<Pencil size={16} aria-hidden="true" />} onClick={(event) => {
        event.stopPropagation();
        onClose();
        onBeginRename(conversation);
      }}>
        重命名
      </MenuButton>
      <MenuButton icon={<Pin size={16} aria-hidden="true" className={conversation.pinned ? "" : "rotate-45"} />} onClick={(event) => {
        event.stopPropagation();
        onClose();
        onTogglePin(conversation);
      }}>
        {conversation.pinned ? "取消置顶" : "置顶聊天"}
      </MenuButton>
      <div className="my-1 h-px bg-slate-100" />
      <button
        type="button"
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
          onDeleteConversation(conversation);
        }}
        className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
      >
        <Trash2 size={16} aria-hidden="true" />
        删除
      </button>
    </div>
  );
}

function MenuButton({
  icon,
  onClick,
  children,
}: {
  icon: ReactNode;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className="flex h-9 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
    >
      {icon}
      {children}
    </button>
  );
}
