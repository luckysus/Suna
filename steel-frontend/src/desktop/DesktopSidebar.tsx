import { useCallback, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import { BookOpen, Plus, X } from "lucide-react";
import type { AgentConversationSummary } from "../agent/types";
import AgentHistorySearchDialog from "../components/agent/AgentHistorySearchDialog";
import AgentSidebar from "../components/agent/AgentSidebar";
import { useAppSettings, type AppTheme } from "../context/AppSettingsContext";
import { desktopJson, downloadDesktopFile } from "./api";
import { readDesktopHistory, type useDesktopChat } from "./useDesktopChat";

export type DesktopView = "chat" | "knowledge" | "production" | "members";
export type DesktopSidebarHandle = { expand: () => void };
type SidebarSettings = { display_name: string; collapsed: boolean; theme: AppTheme | null };
type SearchResult = { query: string; items: AgentConversationSummary[]; error?: string };

const settingsPath = "/api/desktop/sidebar/settings";
const membersPath = "/api/agent/members";
const buttonClass = "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--app-border)] px-3 py-2 text-sm hover:bg-[var(--app-surface-hover)] disabled:opacity-50";
const fieldClass = "mt-1 w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-sm";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "桌面服务操作失败，请重试。";
}

export function DesktopSidebar({ chat, view, onView, onOpenModel, sidebarRef }: {
  chat: ReturnType<typeof useDesktopChat>;
  view: DesktopView;
  onView: (view: DesktopView) => void;
  onOpenModel: () => void;
  sidebarRef?: Ref<DesktopSidebarHandle>;
}) {
  const { setTheme } = useAppSettings();
  const [settings, setSettings] = useState<SidebarSettings>({ display_name: "本机用户", collapsed: false, theme: null });
  const [editingSettings, setEditingSettings] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AgentConversationSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [error, setError] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [searchResult, setSearchResult] = useState<SearchResult | null>(null);
  const renaming = useRef(false);
  const collapseRequest = useRef(false);
  const keyword = search.trim();
  const activeSearch = searchResult?.query === keyword ? searchResult : null;
  useImperativeHandle(sidebarRef, () => ({ expand: () => void setCollapsed(false) }));

  useEffect(() => {
    const controller = new AbortController();
    void desktopJson<SidebarSettings>(settingsPath, { signal: controller.signal }).then(saved => {
      if (controller.signal.aborted) return;
      setSettings(saved);
      if (saved.theme) setTheme(saved.theme);
    })
      .catch(failure => { if (!controller.signal.aborted) setError(messageOf(failure)); });
    return () => controller.abort();
  }, [setTheme]);

  useEffect(() => {
    if (!searchOpen || !keyword) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void readDesktopHistory(controller.signal, keyword)
        .then(items => { if (!controller.signal.aborted) setSearchResult({ query: keyword, items }); })
        .catch(failure => {
          if (!controller.signal.aborted) setSearchResult({ query: keyword, items: [], error: messageOf(failure) });
        });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [searchOpen, keyword]);

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setSearch("");
    setSearchResult(null);
  }, []);

  async function saveSettings(change: Partial<SidebarSettings>) {
    const saved = await desktopJson<SidebarSettings>(settingsPath, { method: "PATCH", body: JSON.stringify(change) });
    setSettings(current => ({
      display_name: change.display_name === undefined ? current.display_name : saved.display_name,
      collapsed: change.collapsed === undefined ? current.collapsed : saved.collapsed,
      theme: change.theme === undefined ? current.theme : saved.theme,
    }));
    if (change.theme && saved.theme) setTheme(saved.theme);
  }

  async function setCollapsed(collapsed: boolean) {
    if (collapseRequest.current || settings.collapsed === collapsed) return;
    collapseRequest.current = true;
    try {
      await saveSettings({ collapsed });
      setError("");
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      collapseRequest.current = false;
    }
  }

  function startNew() {
    if (chat.running) return;
    closeSearch();
    onView("chat");
    chat.newConversation();
  }

  function selectConversation(conversation: AgentConversationSummary) {
    if (chat.running) return;
    closeSearch();
    onView("chat");
    void chat.openConversation(conversation.sessionId);
  }

  async function commitRename() {
    if (!renameId || renaming.current) return;
    renaming.current = true;
    try {
      if (title.trim()) {
        await chat.updateConversation(renameId, { title: title.trim() });
        setError("");
      }
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      renaming.current = false;
      setRenameId(null);
    }
  }

  async function togglePin(conversation: AgentConversationSummary) {
    try {
      await chat.updateConversation(conversation.sessionId, { pinned: !conversation.pinned });
      setError("");
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function exportChat(conversation: AgentConversationSummary) {
    const filename = conversation.title.replace(/[<>:"/\\|?*]/g, "_").replace(/[. ]+$/, "") || "聊天记录";
    try {
      await downloadDesktopFile(`/api/agent/conversations/${encodeURIComponent(conversation.sessionId)}/export`, `${filename}.md`);
      setError("");
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await chat.deleteConversation(deleteTarget.sessionId);
      setDeleteTarget(null);
    } catch (failure) {
      setDeleteError(messageOf(failure));
    } finally {
      setDeleting(false);
    }
  }

  return <>
    <AgentSidebar
      isAgentMode={view !== "production"}
      collapsed={settings.collapsed}
      recentChatsOpen={searchOpen}
      navigationLocked={chat.running}
      conversationSyncError={error || chat.historyError}
      historyLoading={chat.historyLoading}
      conversations={chat.conversations}
      filteredConversations={chat.conversations}
      activeSessionId={view === "chat" ? chat.sessionId : ""}
      renamingConversationId={renameId}
      renamingConversationTitle={title}
      conversationMenuId={menuId}
      profileInitial={Array.from(settings.display_name)[0] ?? ""}
      profileUsername={settings.display_name}
      profileAvatarKnown
      setRenamingConversationTitle={setTitle}
      onExpand={() => void setCollapsed(false)}
      onCollapse={() => void setCollapsed(true)}
      onStartNew={startNew}
      onOpenHistorySearch={() => { setSearch(""); setSearchResult(null); setSearchOpen(true); }}
      onToggleRecentChats={() => { setSearch(""); setSearchResult(null); setSearchOpen(open => !open); }}
      onOpenKnowledge={() => onView("knowledge")}
      knowledgeActive={view === "knowledge"}
      onOpenMembers={() => onView("members")}
      membersActive={view === "members"}
      onOpenProduction={() => onView("production")}
      retrievalLabel="生产查询"
      onSelectConversation={selectConversation}
      onCommitRename={() => void commitRename()}
      onCancelRename={() => setRenameId(null)}
      onTogglePin={conversation => void togglePin(conversation)}
      onToggleConversationMenu={conversation => setMenuId(current => current === conversation.sessionId ? null : conversation.sessionId)}
      onShareConversation={conversation => void exportChat(conversation)}
      shareLabel="导出聊天"
      onBeginRename={conversation => { setTitle(conversation.title); setRenameId(conversation.sessionId); }}
      onDeleteConversation={conversation => { setDeleteError(""); setDeleteTarget(conversation); }}
      onOpenProfile={() => setEditingSettings(true)}
      onOpenModel={onOpenModel}
      onSwitchRetrieval={() => onView("production")}
      onSwitchAgent={() => onView("chat")}
    >
      <button type="button" className={buttonClass} onClick={() => onView("knowledge")}><BookOpen size={16} aria-hidden="true" />知识库</button>
    </AgentSidebar>
    <AgentHistorySearchDialog open={searchOpen} search={search} onSearchChange={setSearch}
      conversations={keyword ? activeSearch?.items ?? [] : chat.conversations.slice(0, 20)}
      status={keyword ? activeSearch ? activeSearch.error : "正在搜索聊天…" : undefined}
      onClose={closeSearch} onStartNew={startNew} onSelectConversation={selectConversation} />
    {editingSettings && <LocalSettings initial={settings} onClose={() => setEditingSettings(false)}
      onSave={saveSettings} />}
    {deleteTarget && <SidebarDialog title="删除聊天" onClose={() => { if (!deleting) setDeleteTarget(null); }}>
      <p className="break-words text-sm">确定删除「{deleteTarget.title}」及其消息和附件？此操作无法撤销。</p>
      {deleteError && <p role="alert" className="mt-3 text-sm text-red-600">{deleteError}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" className={buttonClass} disabled={deleting} onClick={() => setDeleteTarget(null)}>取消</button>
        <button type="button" className={`${buttonClass} text-red-600`} disabled={deleting} onClick={() => void confirmDelete()}>
          {deleting ? "正在删除…" : "确认删除"}
        </button>
      </div>
    </SidebarDialog>}
  </>;
}

function SidebarDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return <dialog ref={dialog} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }}
    className="m-auto max-h-[88vh] w-[min(500px,92vw)] overflow-y-auto rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 text-[var(--app-text)] shadow-xl backdrop:bg-black/35">
    <header className="mb-4 flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold">{title}</h2>
      <button type="button" aria-label="关闭" className={buttonClass} onClick={onClose}><X size={16} aria-hidden="true" /></button>
    </header>
    {children}
  </dialog>;
}

function LocalSettings({ initial, onClose, onSave }: {
  initial: SidebarSettings; onClose: () => void; onSave: (change: Partial<SidebarSettings>) => Promise<void>;
}) {
  const { theme } = useAppSettings();
  const [name, setName] = useState(initial.display_name);
  const [nextTheme, setNextTheme] = useState(theme);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave({ display_name: name, theme: nextTheme });
      onClose();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }
  return <SidebarDialog title="系统设置" onClose={() => { if (!busy) onClose(); }}>
    <form className="space-y-4" onSubmit={event => void submit(event)}>
      <label className="block text-sm">显示名称<input className={fieldClass} value={name} required maxLength={40} onChange={event => setName(event.target.value)} /></label>
      <label className="block text-sm">主题模式
        <select className={fieldClass} value={nextTheme} onChange={event => setNextTheme(event.target.value as AppTheme)}>
          <option value="warm-white">暖白</option><option value="charcoal">炭黑</option><option value="warm-orange">暖橙</option>
          <option value="ink-blue">墨蓝</option><option value="system">跟随系统</option>
        </select>
      </label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className={buttonClass}>保存设置</button>
    </form>
  </SidebarDialog>;
}

type MemberInput = { name: string; description: string; role_prompt: string; enabled: boolean };
export type DesktopMember = MemberInput & { id: string; builtin: boolean };

export function useDesktopMembers() {
  const [members, setMembers] = useState<DesktopMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void desktopJson<{ members: DesktopMember[] }>(membersPath, { signal: controller.signal })
      .then(result => setMembers(result.members))
      .catch(failure => { if (!controller.signal.aborted) setError(messageOf(failure)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);
  async function save(data: MemberInput, id?: string) {
    const saved = await desktopJson<DesktopMember>(id ? `${membersPath}/${encodeURIComponent(id)}` : membersPath,
      { method: id ? "PATCH" : "POST", body: JSON.stringify(data) });
    setMembers(current => id ? current.map(member => member.id === id ? saved : member) : [...current, saved]);
  }
  return { members, loading, error, save };
}

export function DesktopMembers({ state, onSelect }: { state: ReturnType<typeof useDesktopMembers>; onSelect: (id: string) => void }) {
  const [editor, setEditor] = useState<{ id?: string; draft: MemberInput } | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || saving) return;
    setSaving(true);
    setError("");
    try {
      await state.save(editor.draft, editor.id);
      setEditor(null);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setSaving(false);
    }
  }

  return <section aria-label="智能体" className="min-h-0 flex-1 overflow-y-auto px-5 py-6 md:px-8">
    <div className="mx-auto max-w-4xl">
      <header className="mb-5 flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">智能体</h1>
        <button type="button" className={buttonClass} disabled={state.loading} onClick={() => {
          setError("");
          setEditor({ draft: { name: "", description: "", role_prompt: "", enabled: false } });
        }}><Plus size={16} aria-hidden="true" />新建智能体</button>
      </header>
      {state.loading && <p role="status" className="text-sm">正在读取智能体…</p>}
      {state.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      <ul className="divide-y divide-[var(--app-border)]">
        {state.members.map(member => (
          <li key={member.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
            <div className="min-w-0 flex-1">
              <h2 className="break-all text-base font-semibold">{member.name}</h2>
              <p className="mt-1 text-sm text-[var(--app-text-muted)]">{member.description}</p>
              {!member.enabled && <p className="mt-1 text-xs text-[var(--app-text-muted)]">未启用</p>}
            </div>
            <button type="button" className={buttonClass} onClick={() => {
              const { name, description, role_prompt, enabled } = member;
              setError("");
              setEditor({ id: member.builtin ? undefined : member.id,
                draft: { name: member.builtin ? `${Array.from(name).slice(0, 75).join("")} · 副本` : name,
                  description, role_prompt, enabled: !member.builtin && enabled } });
            }}>{member.builtin ? "复制" : "编辑"}</button>
            <button type="button" className={buttonClass} disabled={!member.enabled} onClick={() => onSelect(member.id)}>开始聊天</button>
          </li>
        ))}
      </ul>
    </div>
    {editor && <SidebarDialog title={editor.id ? "编辑智能体" : "新建智能体"} onClose={() => { if (!saving) setEditor(null); }}>
      <form className="space-y-4" onSubmit={event => void save(event)}>
        <label className="block text-sm">名称<input className={fieldClass} required maxLength={80} value={editor.draft.name}
          onChange={event => setEditor({ ...editor, draft: { ...editor.draft, name: event.target.value } })} /></label>
        <label className="block text-sm">简介<textarea className={fieldClass} required maxLength={500} rows={2} value={editor.draft.description}
          onChange={event => setEditor({ ...editor, draft: { ...editor.draft, description: event.target.value } })} /></label>
        <label className="block text-sm">角色说明<textarea className={fieldClass} required maxLength={12000} rows={5} value={editor.draft.role_prompt}
          onChange={event => setEditor({ ...editor, draft: { ...editor.draft, role_prompt: event.target.value } })} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={editor.draft.enabled}
          onChange={event => setEditor({ ...editor, draft: { ...editor.draft, enabled: event.target.checked } })} />启用智能体</label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" disabled={saving} className={buttonClass}>{saving ? "正在保存…" : "保存智能体"}</button>
      </form>
    </SidebarDialog>}
  </section>;
}
