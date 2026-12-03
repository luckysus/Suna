import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { BookOpen, Sparkles, X } from "lucide-react";
import { initialAgentProgress } from "../agent/AgentProgressBar";
import AgentAnswerRenderer from "../components/agent/AgentAnswerRenderer";
import AgentChatPanel from "../components/agent/AgentChatPanel";
import KnowledgeUploadTaskCenter from "../components/knowledge/KnowledgeUploadTaskCenter";
import useKnowledgeLocation from "../components/knowledge/useKnowledgeLocation";
import { AppSettingsProvider } from "../context/AppSettingsContext";
import { AuthProvider } from "../context/AuthContext";
import { useAgentScroll } from "../hooks/useAgentScroll";
import { useAgentAttachments } from "../hooks/useAgentAttachments";
import { desktopDocumentTypes, desktopSourceLabel, type ChatModel, type DesktopSource, type ModelInput } from "./api";
import { DesktopSourcePreview } from "./DesktopKnowledge";
import DesktopProduction from "./DesktopProduction";
import { DesktopMembers, DesktopSidebar, useDesktopMembers, type DesktopSidebarHandle, type DesktopView } from "./DesktopSidebar";
import { useDesktopChat } from "./useDesktopChat";

const KnowledgeWorkspace = lazy(() => import("../components/knowledge/KnowledgeWorkspace"));

export default function DesktopApp() {
  return <AuthProvider><AppSettingsProvider><DesktopWorkspace /></AppSettingsProvider></AuthProvider>;
}

function DesktopWorkspace() {
  const chat = useDesktopChat();
  const memberState = useDesktopMembers();
  const attachments = useAgentAttachments(chat.sessionId, chat.selectSession, chat.activeSession, chat.messages);
  const [showModel, setShowModel] = useState(false);
  const [lastView, setLastView] = useState<Exclude<DesktopView, "knowledge">>("chat");
  const [knowledgeLocation, navigateKnowledge] = useKnowledgeLocation();
  const view = knowledgeLocation.open ? "knowledge" : lastView;
  const sidebar = useRef<DesktopSidebarHandle>(null);
  const setView = (next: DesktopView) => {
    if (next !== "knowledge") setLastView(next);
    if ((next === "knowledge") !== knowledgeLocation.open) {
      navigateKnowledge({ open: next === "knowledge", kbId: null, documentId: null, pageId: null, tab: "content" });
    }
  };
  const [useKnowledge, setUseKnowledge] = useState(false);
  const [source, setSource] = useState<DesktopSource | null>(null);
  const currentMember = memberState.members.find(member => member.id === chat.selectedMemberId);
  const scroll = useAgentScroll({
    isAgentMode: true,
    agentMessages: chat.messages,
    agentLoading: chat.running,
    agentStreaming: chat.running,
    agentProgress: initialAgentProgress,
    agentScrollToBottomKey: chat.scrollKey,
  });

  return (
    <main className="flex h-[100dvh] overflow-hidden bg-[var(--app-bg)] font-sans text-[var(--app-text)]">
      <DesktopSidebar chat={chat} view={view} onView={setView} onOpenModel={() => setShowModel(true)} sidebarRef={sidebar} />
      <div className="flex min-w-0 flex-1 flex-col [--agent-turn-gutter:clamp(18px,7vw,140px)]">
        {view === "knowledge" && <Suspense fallback={<p role="status" className="p-6">正在加载知识库…</p>}>
          <KnowledgeWorkspace onOpenSidebar={() => sidebar.current?.expand()} />
        </Suspense>}
        {view === "production" && <DesktopProduction />}
        {view === "members" && <DesktopMembers state={memberState} onSelect={id => {
          chat.newConversation(id);
          setView("chat");
        }} />}
        {view === "chat" && <AgentChatPanel
          historyLoading={chat.historyLoading}
          onOpenModelSettings={() => setShowModel(true)}
          attachmentController={attachments}
          attachmentAccept={desktopDocumentTypes}
          composerTools={
            <>
              <button type="button" aria-pressed={useKnowledge} disabled={chat.running || chat.historyLoading}
                onClick={() => setUseKnowledge(current => !current)}
                title="开启后，本轮将使用本地知识库中的匹配片段"
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--app-border)] px-2.5 text-sm hover:bg-[var(--app-surface-hover)] aria-pressed:bg-[var(--app-surface-muted)] aria-pressed:font-semibold disabled:opacity-50">
                <BookOpen size={15} aria-hidden="true" />使用知识库
              </button>
              {chat.selectedMemberId && (
                <button type="button" aria-label="取消选择智能体" disabled={chat.running || chat.historyLoading}
                  onClick={() => chat.setSelectedMemberId("")}
                  className="flex h-9 min-w-0 max-w-36 items-center gap-1.5 rounded-full border border-[var(--app-border)] px-2.5 text-sm hover:bg-[var(--app-surface-hover)] disabled:opacity-50">
                  <Sparkles size={15} className="shrink-0" aria-hidden="true" /><span className="truncate">{currentMember?.name ?? "智能体"}</span><X size={14} className="shrink-0" aria-hidden="true" />
                </button>
              )}
            </>
          }
          messagesRef={scroll.agentMessagesRef}
          messagesEndRef={scroll.agentMessagesEndRef}
          isFollowingLatest={scroll.agentIsFollowingLatest}
          onFollowLatest={scroll.followAgentMessagesToLatest}
          onPauseFollowLatest={scroll.pauseAgentMessagesFollowing}
          messages={chat.messages}
          loading={chat.running}
          streaming={chat.running}
          error={chat.error}
          progress={initialAgentProgress}
          response={null}
          sessionId={chat.sessionId}
          query={chat.query}
          activeModelDisplayName={chat.model?.model || "配置对话模型"}
          setQuery={chat.setQuery}
          onSubmit={chat.model
            ? value => chat.submit(value, attachments.ready(), useKnowledge)
            : () => setShowModel(true)}
          onStop={chat.stop}
          stopping={chat.stopping}
          renderAnswer={(message, streaming) => (
            <>
              <AgentAnswerRenderer message={message} streaming={streaming} sessionId={chat.sessionId}
                answerOnly onOpenDesktopSource={setSource} />
              {message.response?.desktop_sources?.length ? (
                <div className="mt-3 flex flex-wrap gap-1.5" aria-label="引用来源">
                  {message.response.desktop_sources.map(item => (
                    <button key={item.chunk_id} type="button" onClick={() => setSource(item)}
                      className="max-w-full truncate rounded-full border border-[var(--app-border)] px-2.5 py-1 text-xs text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)]"
                      title={`${item.file_name} · ${desktopSourceLabel(item)}`}>
                      {item.file_name} · {desktopSourceLabel(item)}
                    </button>
                  ))}
                </div>
              ) : null}
              {message.executionStatus === "cancelled" && <p role="status" className="text-sm text-[var(--app-text-muted)]">已停止</p>}
              {message.executionStatus === "interrupted" && <p role="status" className="text-sm text-[var(--app-text-muted)]">上次退出时回答尚未完成。</p>}
              {message.executionStatus === "failed" && <p role="status" className="text-sm text-[var(--app-text-muted)]">此轮回答未完成。</p>}
            </>
          )}
        />}
      </div>
      {showModel && <ModelDialog current={chat.model} onSave={chat.saveModel} onClose={() => setShowModel(false)} />}
      {source && <DesktopSourcePreview key={source.chunk_id} source={source} onClose={() => setSource(null)} />}
      <KnowledgeUploadTaskCenter />
    </main>
  );
}

function ModelDialog({ current, onSave, onClose }: {
  current: ChatModel | null;
  onSave: (model: ModelInput) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [baseUrl, setBaseUrl] = useState(current?.base_url ?? "https://api.openai.com/v1");
  const [name, setName] = useState(current?.model || "");
  const [key, setKey] = useState("");
  const [clearKey, setClearKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const retainsKey = current?.has_key && current.base_url === baseUrl.trim().replace(/\/+$/, "");
  const field = "w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2 text-[var(--app-text)]";

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await onSave({ base_url: baseUrl, model: name, api_key: key || undefined, clear_key: clearKey });
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : "模型配置保存失败。");
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="model-title" onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
      className="m-auto w-[min(440px,90vw)] rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] p-5 text-[var(--app-text)] shadow-xl backdrop:bg-black/35">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="model-title" className="text-lg font-semibold">配置对话模型</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label="关闭模型配置" className="rounded-lg p-2 hover:bg-[var(--app-surface-hover)]"><X size={17} /></button>
        </div>
        <label className="block space-y-1 text-sm">
          <span>服务地址</span>
          <input type="url" required maxLength={2048} className={field} value={baseUrl} onChange={event => setBaseUrl(event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span>模型名称</span>
          <input required maxLength={256} className={field} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span>API 密钥</span>
          <input type="password" autoComplete="off" maxLength={2048} className={field} value={key}
            placeholder={retainsKey ? "已保存，留空沿用" : "按服务要求填写"} disabled={clearKey}
            onChange={event => setKey(event.target.value)} />
        </label>
        {retainsKey && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={clearKey} onChange={event => { setClearKey(event.target.checked); setKey(""); }} />
          清除已保存的密钥
        </label>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="rounded-xl bg-[var(--app-accent)] px-4 py-2 text-sm font-semibold text-[var(--app-bg)] disabled:opacity-50">{saving ? "正在保存…" : "保存配置"}</button>
        </div>
      </form>
    </dialog>
  );
}
