import { Fragment, lazy, memo, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, Copy, GitBranch, Globe, Settings2, Sparkles, Square, X } from "lucide-react";
import { type AgentProgressState } from "../../agent/AgentProgressBar";
import type { AgentMessage, AgentPendingConfirmation, AgentQuestionOrigin, AgentResponse } from "../../agent/types";
import type { AgentAttachmentController } from "../../hooks/useAgentAttachments";
import { AgentAttachmentButton, AgentAttachmentDrafts, AgentAttachmentFileInput, useAttachmentFileDrop, useDocumentFileDropGuard } from "./AgentAttachmentComposer";
import AgentComposerToolsMenu from "./AgentComposerToolsMenu";
import AgentAttachmentPreview, { type AttachmentPreviewItem } from "./AgentAttachmentPreview";
import { useSpeechToText } from "../../hooks/useSpeechToText";
import AgentConfirmDialog from "../../agent/AgentConfirmDialog";
import AgentFeedback from "../../agent/AgentFeedback";
import AgentRecommendationCard from "../../agent/AgentRecommendationCard";
import AgentTurnNavigator from "./AgentTurnNavigator.tsx";
import AgentStarterQuestions from "./AgentStarterQuestions.tsx";
import AgentSuggestedQuestions from "./AgentSuggestedQuestions.tsx";
import AgentFollowUpForm from "./AgentFollowUpForm";
import AgentUserMessage from "./AgentUserMessage.tsx";
import { hasRenderableAgentTimeline } from "../../utils/agentTimeline";
import { agentTurnDuration, formatAgentRunDurationParts } from "../../utils/agentRunDuration";
import { agentMessageWaitsForUser, buildAgentConversationTurns } from "../../utils/agentConversationTurns";
import { useAppSettings, type AgentFollowUpBehavior } from "../../context/AppSettingsContext";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";
import type { LLMModelInfo } from "../../types/llm";
import { contextCacheUsage, latestContextUsage } from "../../utils/agentContextUsage";
import AgentContextIndicator from "./AgentContextIndicator";
import { VoiceDictationBar } from "./VoiceDictationBar";
import { ComposerMicIcon } from "./ComposerMicIcon";
import AgentMemberSelector, { AgentMemberSelectionNotice } from "./AgentMemberSelector";
import { BrandLogo } from "../BrandLogo";
import type { AgentMembersState } from "../../hooks/useAgentMembers";
import type { WorkerContinuation } from "../../services/agentTeam";
import { agentMessageRunId, pendingAgentRun } from "../../utils/agentTeamMessages";
import type { AgentChatMode } from "../../agent/types";
import AppSelect from "../ui/AppSelect";
import type { QueuedAgentTurn } from "../../hooks/useAgentTurnQueue";
import AgentQueuedMessages from "./AgentQueuedMessages";
import AgentSideChat, { type SideChatReference } from "./AgentSideChat";
import AgentMemoryDetails from "./AgentMemoryDetails";
import AgentReplyMenu from "./AgentReplyMenu";
import AgentRequestInfoPopover from "./AgentRequestInfoPopover";

const AgentConversationReplay = lazy(() => import("./replay/AgentConversationReplay"));

interface AgentChatPanelProps {
  onOpenModelSettings?: () => void;
  historyLoading?: boolean;
  chatMode?: AgentChatMode;
  onSelectChatMode?: (mode: AgentChatMode) => void;
  workerContinuation?: WorkerContinuation | null;
  onClearWorkerContinuation?: () => void;
  teamMessageSending?: boolean;
  teamMessageNotice?: string;
  teamMessagesEnabled?: boolean;
  queuedTurns?: QueuedAgentTurn[];
  queueSending?: boolean;
  onCancelQueuedTurn?: (queueId: string) => void;
  queueActingId?: string;
  onSteerQueuedTurn?: (item: QueuedAgentTurn) => void;
  onEditQueuedTurn?: (item: QueuedAgentTurn, message: string) => Promise<unknown>;
  onOpenQueuedSideChat?: (item: QueuedAgentTurn) => Promise<{ session_id: string; context_message_count: number } | null>;
  sideChatContext?: Record<string, unknown>;
  memberState?: AgentMembersState;
  selectedMemberId?: string;
  onSelectMember?: (memberId: string) => void;
  messagesRef: RefObject<HTMLDivElement>;
  messagesEndRef: RefObject<HTMLDivElement>;
  isFollowingLatest: boolean;
  onFollowLatest: () => void;
  onPauseFollowLatest?: () => void;
  messages: AgentMessage[];
  loading: boolean;
  streaming: boolean;
  error: string;
  progress: AgentProgressState;
  response: AgentResponse | null;
  sessionId: string;
  query: string;
  editingMessageIndex?: number | null;
  editingMessageText?: string;
  copiedMessageIndex?: number | null;
  modelMenuOpen?: boolean;
  availableChatModels?: LLMModelInfo[];
  currentChatModelName?: string;
  currentChatModelId?: string;
  activeModelDisplayName: string;
  webSearchEnabled?: boolean;
  onToggleWebSearch?: () => void;
  attachmentController?: AgentAttachmentController;
  attachmentAccept?: string;
  composerTools?: React.ReactNode;
  setQuery: (value: string) => void;
  setEditingMessageText?: (value: string) => void;
  setModelMenuOpen?: (updater: boolean | ((open: boolean) => boolean)) => void;
  onCancelEdit?: () => void;
  onSubmitEditedMessage?: () => void;
  onCopyMessage?: (content: string, index: number) => void;
  onBeginEditMessage?: (content: string, index: number) => void;
  onForkMessage?: (index: number) => void;
  onOpenOptimizer?: () => void;
  onFeedback?: (messageIndex: number, rating: "up" | "down", reason?: string, messageId?: string, traceId?: string) => Promise<boolean>;
  onConfirmAction?: (item: AgentPendingConfirmation, approved: boolean) => void;
  onSubmit: (value?: string, origin?: AgentQuestionOrigin, followUpOverride?: AgentFollowUpBehavior) => void | Promise<void>;
  onStop: () => void;
  stopping?: boolean;
  onSwitchModel?: (modelId: string) => void;
  renderAnswer: (message: AgentMessage, streaming: boolean, instructions?: AgentMessage[], renderInstruction?: (messageId: string) => React.ReactNode) => React.ReactNode;
}

function hasVisibleTrace(events: AgentMessage["agentEvents"]) {
  return Boolean(events?.length && hasRenderableAgentTimeline(events));
}

function agentMessageHasVisibleOutput(message?: AgentMessage) {
  if (!message || message.role !== "assistant") return false;
  if (message.content.trim()) return true;
  if (hasVisibleTrace(message.agentEvents)) return true;
  return Boolean(message.webSources?.length || message.streamEvidence?.length || message.response?.answer?.trim());
}

export default function AgentChatPanel({
  onOpenModelSettings,
  historyLoading = false, chatMode = "agent", onSelectChatMode,
  workerContinuation, onClearWorkerContinuation, teamMessageSending = false, teamMessageNotice = "", teamMessagesEnabled,
  queuedTurns = [], queueSending = false, onCancelQueuedTurn,
  queueActingId = "", onSteerQueuedTurn, onEditQueuedTurn, onOpenQueuedSideChat, sideChatContext = {},
  memberState, selectedMemberId = "", onSelectMember,
  messagesRef,
  messagesEndRef,
  isFollowingLatest,
  onFollowLatest,
  onPauseFollowLatest,
  messages,
  loading,
  streaming,
  error,
  progress,
  response,
  sessionId,
  query,
  editingMessageIndex,
  editingMessageText,
  copiedMessageIndex,
  modelMenuOpen = false,
  availableChatModels = [],
  currentChatModelName = "",
  currentChatModelId = "",
  activeModelDisplayName,
  webSearchEnabled = false,
  onToggleWebSearch,
  attachmentController,
  attachmentAccept,
  composerTools,
  setQuery,
  setEditingMessageText,
  setModelMenuOpen,
  onCancelEdit,
  onSubmitEditedMessage,
  onCopyMessage,
  onBeginEditMessage,
  onForkMessage,
  onOpenOptimizer,
  onFeedback,
  onConfirmAction,
  onSubmit,
  onStop,
  stopping = false,
  onSwitchModel,
  renderAnswer,
}: AgentChatPanelProps) {
  const desktopChatOnly = Boolean(onOpenModelSettings);
  const { language, showFollowUpSuggestions, followUpBehavior } = useAppSettings();
  const turns = useMemo(() => buildAgentConversationTurns(messages), [messages]);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const modelButtonRef = useRef<HTMLButtonElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);
  const modelMenuPosition = usePopoverPosition(modelMenuOpen, modelButtonRef, 360);
  const composerBoxRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const lastComposerSubmitAt = useRef(-Infinity);
  const submittedComposerRectRef = useRef<DOMRect | null>(null);
  const attachmentsLocked = historyLoading || loading || streaming;
  const attachmentDrop = useAttachmentFileDrop(attachmentController, attachmentsLocked || !attachmentController);
  const [attachmentPreview, setAttachmentPreview] = useState<AttachmentPreviewItem | null>(null);
  const [sideChat, setSideChat] = useState<SideChatReference | null>(null);
  const [replayIndex, setReplayIndex] = useState<number | null>(null);
  useDocumentFileDropGuard();
  useDismissiblePopover(modelMenuOpen, modelMenuRef, () => setModelMenuOpen?.(false), modelButtonRef);
  useEffect(() => {
    setAttachmentPreview(null);
    setReplayIndex(null);
    try {
      const saved = window.localStorage.getItem(`agent.sideChat:${sessionId}`);
      const reference = saved ? JSON.parse(saved) : null;
      setSideChat(reference && typeof reference.sessionId === "string" && Number.isInteger(reference.contextMessageCount) ? reference : null);
    } catch { setSideChat(null); }
  }, [sessionId]);
  const closeSideChat = () => {
    setSideChat(null);
    try { window.localStorage.removeItem(`agent.sideChat:${sessionId}`); } catch { /* The panel still closes. */ }
  };
  const sideChatSession = useRef(sessionId);
  sideChatSession.current = sessionId;
  const openSideChat = async (item: QueuedAgentTurn) => {
    const result = await onOpenQueuedSideChat?.(item);
    if (!result) return;
    const reference = { sessionId: result.session_id, contextMessageCount: result.context_message_count };
    try { window.localStorage.setItem(`agent.sideChat:${item.session_id}`, JSON.stringify(reference)); } catch { /* This opening still works. */ }
    if (sideChatSession.current === item.session_id) setSideChat(reference);
  };
  useEffect(() => {
    if (!workerContinuation) return;
    const frame = requestAnimationFrame(() => composerInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [workerContinuation]);
  const selectedModel = availableChatModels.find(model => model.id === currentChatModelId);
  const selectedMember = memberState?.members.find(member => member.id === selectedMemberId);
  const memberUnavailable = chatMode === "agent" && Boolean(selectedMemberId && memberState && (!selectedMember || selectedMember.status !== "enabled" || selectedMember.availability?.status === "blocked"));
  const running = loading || streaming || Boolean(pendingAgentRun(messages));
  const modeLocked = historyLoading || running || Boolean(pendingAgentRun(messages)) || agentMessageWaitsForUser([...messages].reverse().find(message => message.role === "assistant"));
  const queueEnabled = !desktopChatOnly && followUpBehavior === "queue";
  const canSteer = !desktopChatOnly && (teamMessagesEnabled ?? (chatMode === "agent" && !selectedMemberId));
  const sendingInstruction = running && !queueEnabled && canSteer;
  const canSendDuringRun = queueEnabled || canSteer;
  const hasDraftText = Boolean(query.trim());
  const showStopButton = stopping || (running && (!canSendDuringRun || !hasDraftText));
  const contextUsage = latestContextUsage(messages);
  const cacheUsage = contextCacheUsage(messages);

  // 语音听写：录音开始前记录当前输入作为基线，识别文本覆盖式追加在其后。
  const dictationSnapshotRef = useRef("");
  const submitAfterDictationRef = useRef(false);
  const handleSubmitRef = useRef<(value?: string, origin?: AgentQuestionOrigin) => void | Promise<void>>(
    () => undefined,
  );
  const speech = useSpeechToText({
    enabled: !desktopChatOnly,
    onText: (text) => setQuery(dictationSnapshotRef.current + text),
    onFinal: (text) => {
      setQuery(dictationSnapshotRef.current + text);
      if (submitAfterDictationRef.current) {
        submitAfterDictationRef.current = false;
        void handleSubmitRef.current();
      }
    },
  });
  const [hasScrollableContent, setHasScrollableContent] = useState(false);
  useLayoutEffect(() => {
    const element = messagesRef.current;
    if (!element) {
      setHasScrollableContent(false);
      return;
    }
    const update = () => setHasScrollableContent(element.scrollHeight > element.clientHeight + 4);
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(element);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [messages.length, loading, streaming]);
  const isEmptyConversation = messages.length === 0 && !historyLoading && !loading && !error;
  const conversationRunIds = new Set(messages.map(agentMessageRunId));
  const visibleQueuedTurns = queuedTurns.filter(item =>
    ["sending", "queued", "running", "failed"].includes(item.status)
    && (!item.run_id || !conversationRunIds.has(item.run_id)),
  );

  const handleSubmit = (value?: string, origin?: AgentQuestionOrigin, followUpOverride?: AgentFollowUpBehavior) => {
    if (historyLoading || stopping || teamMessageSending || queueSending) return;
    if (running && !canSendDuringRun && followUpOverride !== "queue") return;
    if (memberUnavailable || (attachmentController && !attachmentController.canSend())) return;
    if ((value ?? query).trim() || (attachmentController?.drafts.length ?? 0) > 0) {
      lastComposerSubmitAt.current = performance.now();
      // Measure at submission: recommendations and resizing can move the idle composer.
      if (isEmptyConversation) submittedComposerRectRef.current = composerBoxRef.current?.getBoundingClientRect() ?? null;
    }
    return onSubmit(value, origin, followUpOverride);
  };
  handleSubmitRef.current = handleSubmit;

  useLayoutEffect(() => {
    const composer = composerBoxRef.current;
    const previousRect = submittedComposerRectRef.current;
    submittedComposerRectRef.current = null;
    if (!composer || isEmptyConversation || !previousRect || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const translateY = previousRect.top - composer.getBoundingClientRect().top;
    if (Math.abs(translateY) <= 1) return;
    const animation = composer.animate(
      [{ transform: `translateY(${translateY}px)` }, { transform: "none" }],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "both" },
    );
    animation.onfinish = () => animation.cancel();
    return () => animation.cancel();
  }, [isEmptyConversation]);
  const beginVoiceInput = () => {
    const base = query.replace(/\s+$/, "");
    dictationSnapshotRef.current = base ? `${base} ` : "";
    void speech.start();
  };

  const cancelVoiceInput = () => {
    speech.cancel();
    setQuery(dictationSnapshotRef.current.replace(/\s+$/, ""));
  };

  const finishVoiceInput = () => {
    speech.stop();
  };

  const handleComposerStop = (event: MouseEvent<HTMLButtonElement>) => {
    // Clearing the draft can put Stop under the next click in a Send click sequence.
    if (stopping || event.detail > 1 || performance.now() - lastComposerSubmitAt.current < 500) return;
    onStop();
  };

  const handleComposerSend = () => {
    if (speech.recording) {
      submitAfterDictationRef.current = true;
      speech.stop();
      return;
    }
    if (stopping || teamMessageSending || queueSending || (running && (!canSendDuringRun || !hasDraftText))) return;
    void handleSubmit();
  };


  const previewOpen = Boolean(attachmentPreview) && !attachmentPreview?.mime?.startsWith("image/");
  const renderUserMessage = (message: AgentMessage, index: number) => (
    <AgentUserMessage key={index} message={message} sessionId={sessionId} index={index} loading={loading}
      editingMessageIndex={editingMessageIndex} editingMessageText={editingMessageText} copiedMessageIndex={copiedMessageIndex}
      setEditingMessageText={setEditingMessageText} onCancelEdit={onCancelEdit} onSubmitEditedMessage={onSubmitEditedMessage}
      onCopyMessage={onCopyMessage} onBeginEditMessage={onBeginEditMessage} onForkMessage={onForkMessage} onPreviewAttachment={setAttachmentPreview} readOnly={desktopChatOnly} />
  );

  return (
    <section className={`relative flex min-h-0 flex-1 overflow-hidden bg-[var(--app-bg)] max-md:[--agent-turn-gutter:0px] ${
      previewOpen
        ? "[--agent-turn-gutter:12px]"
        : "[--agent-turn-gutter:clamp(88px,10vw,220px)]"
    }`}>
      <div className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden transition-[flex-basis,width] duration-200 ${isEmptyConversation ? "agent-empty-conversation" : ""}`}>
      <div className={`h-full min-h-0 ${isEmptyConversation ? "flex flex-col items-center justify-center gap-6 px-0" : "flex flex-col"}`}>
        <div className={`relative ${isEmptyConversation ? "w-full max-w-[960px] flex-none" : "flex-1 min-h-0"}`}>
          <div ref={messagesRef} className={`h-full overflow-y-auto overflow-x-hidden pt-5 max-md:px-3 ${
            isEmptyConversation ? "overflow-visible px-0 pt-0" : previewOpen ? "px-3" : "px-6"
          }`}>
            <div className={`grid min-h-full ${
              isEmptyConversation || previewOpen
                ? "grid-cols-1"
                : "grid-cols-[var(--agent-turn-gutter)_minmax(0,1fr)_var(--agent-turn-gutter)] max-md:grid-cols-1"
            }`}>
            <div className={`${isEmptyConversation || previewOpen ? "col-start-1" : "col-start-2 max-md:col-start-1"} min-w-0 space-y-3`}>
          {isEmptyConversation && (
            <div className="flex min-h-[190px] flex-col items-center justify-center text-center">
              <div className="agent-brand-mark mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--app-border-strong)] bg-[var(--app-text)] text-[var(--app-bg)] shadow-sm">
                <BrandLogo size={40} />
              </div>
              <h3 className="mb-1 text-lg font-semibold text-[var(--app-text)]">{language === "en" ? "Hi, I’m Steel Agent" : "Hi，我是钢铁智能体"}</h3>
              {!desktopChatOnly && <AgentStarterQuestions
                active={isEmptyConversation}
                disabled={loading || streaming}
                onSubmit={handleSubmit}
              />}
            </div>
          )}

          {historyLoading && <div role="status" className="flex min-h-24 items-center justify-center text-sm text-[var(--app-text-muted)]">正在恢复会话…</div>}
          {turns.map(turn => {
            const assistants = turn.filter(({ message }) => message.role === "assistant");
            const first = assistants[0];
            const last = assistants[assistants.length - 1];
            const active = turn[turn.length - 1].index === messages.length - 1 && (loading || streaming);
            const waiting = !active && agentMessageWaitsForUser(last?.message);
            return (
              <div key={turn[0].index} data-agent-task-turn={turn[0].index}>
                {turn.map(({ message, index }) => message.role === "user" ? (
                  message.teamInstruction && messages.some(item => item.role === "assistant" && agentMessageRunId(item) === message.teamInstruction?.run_id)
                    ? null : <Fragment key={index}>{renderUserMessage(message, index)}</Fragment>
                ) : (
                  <Fragment key={index}>
                    {index === first?.index && <AgentTurnTimer messages={assistants.map(item => item.message)} active={active} waiting={waiting} />}
                    <AgentMessageBlock
                      message={message}
                      index={index}
                      messagesLength={messages.length}
                      streaming={index === messages.length - 1 && streaming}
                      loading={index === messages.length - 1 && loading}
                      sessionId={sessionId}
                      onOpenOptimizer={onOpenOptimizer}
                      onFeedback={onFeedback}
                      onForkMessage={onForkMessage}
                      onReplay={setReplayIndex}
                      onSubmit={onSubmit}
                      submitDisabled={loading || streaming}
                      showFollowUpSuggestions={showFollowUpSuggestions}
                      showActions={!desktopChatOnly && index === last?.index && !waiting && !active}
                      instructions={messages.filter(item => item.role === "user" && item.teamInstruction?.run_id === agentMessageRunId(message))}
                      renderAnswer={(answer, live, instructions) => renderAnswer(answer, live, instructions,
                        messageId => {
                          const position = messages.findIndex(item => item.teamInstruction?.message_id === messageId && item.teamInstruction.run_id === agentMessageRunId(message));
                          return position >= 0 ? renderUserMessage(messages[position], position) : null;
                        })}
                    />
                  </Fragment>
                ))}
              </div>
            );
          })}

          {error && (
            <div role="alert" aria-live="polite" className="rounded-xl border border-red-200 bg-red-50 p-4 text-base text-red-600 shadow-sm">
              <AlertCircle size={16} className="inline mr-1.5 -mt-0.5" aria-hidden="true" />
              {error}
            </div>
          )}

          {response?.follow_up_questions?.length ? (
            <AgentFollowUpForm key={`${response.run_id}:${JSON.stringify(response.follow_up_questions)}`}
              questions={response.follow_up_questions} onSubmit={handleSubmit}
              disabled={running || stopping || memberUnavailable || attachmentController?.canSend() === false} />
          ) : null}

          {response?.recommendations?.length ? (
            <div>
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-slate-500">
                <Sparkles size={16} />
                推荐方案
              </div>
              <div className="grid gap-3 xl:grid-cols-2">
                {response.recommendations.map((item, index) => (
                  <AgentRecommendationCard key={`${item.title}-${index}`} item={item} />
                ))}
              </div>
            </div>
          ) : null}

          {onConfirmAction && response?.pending_confirmations?.length ? (
            <AgentConfirmDialog
              confirmations={response.pending_confirmations}
              onConfirm={onConfirmAction}
            />
          ) : null}

                <div ref={messagesEndRef} className="h-px" />
              </div>
            </div>
          </div>
          {!isFollowingLatest && hasScrollableContent && (loading || streaming) ? (
            <button
              type="button"
              onClick={onFollowLatest}
              className="group absolute bottom-4 left-1/2 z-10 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] shadow-sm transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
              aria-label="回到最新内容"
              title="回到最新内容"
            >
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full border border-transparent border-r-[#cc785c]/45 border-t-[#cc785c] animate-spin motion-reduce:animate-none" />
              <ArrowDown size={18} className="relative" aria-hidden="true" />
            </button>
          ) : null}
          {!previewOpen ? (
            <AgentTurnNavigator
              messages={messages}
              scrollContainerRef={messagesRef}
              onNavigate={onPauseFollowLatest}
            />
          ) : null}
        </div>

        <div className={`agent-composer-dock shrink-0 ${
          isEmptyConversation
            ? "w-full px-6 py-0 max-md:px-3"
            : `border-t border-[var(--app-border)] bg-[var(--app-bg)] py-3 max-md:px-3 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] ${previewOpen ? "px-3" : "px-6"}`
        }`}>
          <div className={`grid max-md:grid-cols-1 ${
            isEmptyConversation || !previewOpen
              ? "grid-cols-[var(--agent-turn-gutter)_minmax(0,1fr)_var(--agent-turn-gutter)]"
              : "grid-cols-1"
          }`}>
            <div className={`${isEmptyConversation || !previewOpen ? "col-start-2 max-md:col-start-1" : "col-start-1"} min-w-0`}>
              <AgentQueuedMessages key={sessionId} items={visibleQueuedTurns} actingId={queueActingId}
                canSteer={running && canSteer} onSteer={onSteerQueuedTurn}
                onCancel={onCancelQueuedTurn} onEdit={onEditQueuedTurn} onSideChat={item => void openSideChat(item)}/>
              <div
                ref={composerBoxRef}
                {...attachmentDrop.dropHandlers}
                className={`agent-composer relative z-10 rounded-2xl border bg-transparent p-2 transition-[border-color,box-shadow,background-color] duration-200 focus-within:border-[var(--app-accent)] focus-within:ring-2 focus-within:ring-[var(--app-border)] ${
                  attachmentDrop.dragging
                    ? "border-[var(--app-accent)] bg-[var(--app-surface-muted)] ring-2 ring-[var(--app-border)]"
                    : "border-[var(--app-border)]"
                }`}
              >
            {attachmentDrop.dragging ? (
              <div
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-[var(--app-accent)] bg-[var(--app-surface)]/90 px-4 text-sm font-medium text-[var(--app-text)]"
                aria-hidden="true"
              >
                {language === "en" ? "Drop files to attach" : "松开以上传附件"}
              </div>
            ) : null}
            {attachmentController && <>
              <AgentAttachmentDrafts controller={attachmentController} sessionId={sessionId} disabled={attachmentsLocked} onPreview={setAttachmentPreview}/>
              <AgentAttachmentFileInput controller={attachmentController} inputRef={attachmentInputRef} accept={attachmentAccept} />
            </>}
            {workerContinuation && <div className="mx-3 flex items-center gap-2 text-sm text-[var(--app-text-muted)]" role="status"><GitBranch size={14}/>继续原 Worker：{workerContinuation.role}<button type="button" onClick={onClearWorkerContinuation} aria-label="取消继续原 Worker"><X size={14}/></button></div>}
            {teamMessageNotice && <p className="mx-3 text-xs text-[var(--app-text-muted)]" role="status">{teamMessageNotice}</p>}
            <textarea
              ref={composerInputRef}
              name="agent_prompt"
              aria-label={language === "en" ? "Ask a question or set a goal" : "输入问题或目标"}
              value={query}
              placeholder={desktopChatOnly ? "输入问题或目标…" : running && queueEnabled ? "发送后排队，当前任务结束后执行…" : sendingInstruction ? "向本轮主管补充指令…" : workerContinuation ? `让${workerContinuation.role}接着原工作记录继续…` : language === "en" ? "Enter a question or goal, or drop files here…" : "输入问题或目标，也可拖入附件…"}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  if (event.repeat) return;
                  const override = running && event.ctrlKey ? (queueEnabled ? "steer" : "queue") : undefined;
                  void handleSubmit(undefined, undefined, override);
                }
              }}
              onPaste={(event) => {
                const files = event.clipboardData?.files;
                if (files && files.length > 0) {
                  event.preventDefault();
                  if (!loading && !streaming) void attachmentController?.upload(files);
                }
              }}
              rows={2}
              readOnly={speech.recording}
              className={`max-h-32 min-h-[44px] w-full resize-none bg-transparent px-3 py-2 text-base leading-relaxed text-[var(--app-text)] outline-none placeholder:text-[var(--app-text-muted)] ${
                speech.recording ? "cursor-default" : ""
              }`}
            />
            <div className="mt-1 flex items-center justify-between gap-2 max-lg:flex-nowrap">
              {speech.recording ? (
                <>
                  <VoiceDictationBar
                    voicePeak={speech.voicePeak}
                    onCancel={cancelVoiceInput}
                    onStop={finishVoiceInput}
                    disabled={loading || streaming}
                  />
                  <button
                    type="button"
                    onClick={handleComposerSend}
                    className="agent-send-button flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm transition-[transform,opacity] duration-150 hover:-translate-y-0.5 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                    aria-label="发送"
                  >
                    <ArrowUp size={20} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                </>
              ) : (
                <>
              {desktopChatOnly && attachmentController && (
                <AgentAttachmentButton controller={attachmentController} disabled={attachmentsLocked}
                  onPick={() => attachmentInputRef.current?.click()} title="添加本地文档，也可拖入输入框" />
              )}
              {composerTools}
              {attachmentController && onToggleWebSearch && <>
              <AgentComposerToolsMenu
                attachmentsLocked={attachmentsLocked}
                onPickAttachment={() => attachmentInputRef.current?.click()}
                webSearchEnabled={webSearchEnabled}
                webSearchDisabled={loading || streaming}
                onToggleWebSearch={onToggleWebSearch}
                chatMode={chatMode}
                onSelectChatMode={onSelectChatMode}
                modeLocked={modeLocked}
                memberState={memberState}
                selectedMemberId={selectedMemberId}
                onSelectMember={onSelectMember}
              />
              <div className="hidden min-w-0 max-w-full items-center gap-2 lg:flex">
              <AgentAttachmentButton
                controller={attachmentController}
                disabled={attachmentsLocked}
                onPick={() => attachmentInputRef.current?.click()}
              />
              <button
                type="button"
                onClick={onToggleWebSearch}
                disabled={loading || streaming}
                aria-label="智能搜索"
                aria-pressed={webSearchEnabled}
                title="开启后，本轮可以联网查证"
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 max-xl:px-2.5 ${
                  webSearchEnabled
                    ? "border-[var(--app-accent)] bg-[var(--app-surface-muted)] text-[var(--app-text)]"
                    : "border-[var(--app-border)] bg-transparent text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)]"
                }`}
              >
                <Globe size={16} aria-hidden="true" />
                <span className="hidden xl:inline">智能搜索</span>
              </button>
              <AppSelect aria-label="问答模式" placement="top" value={chatMode}
                onChange={mode => onSelectChatMode?.(mode as AgentChatMode)} disabled={modeLocked || !onSelectChatMode}
                options={[{value:"quick",label:"快速问答"},{value:"agent",label:"智能推理"}]}
                className="w-max max-w-full"
                menuMinWidth={112}
                triggerClassName="h-9 rounded-full border-[var(--app-border)] bg-transparent py-0 text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)]" />
              {chatMode === "agent" && memberState && onSelectMember && <AgentMemberSelector state={memberState} value={selectedMemberId} onChange={onSelectMember} compact disabled={modeLocked}/>}
            </div>
              </>}
            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1 sm:gap-2 lg:flex-initial">
                {!desktopChatOnly && <AgentContextIndicator key={`${sessionId}:${currentChatModelId}`} usage={contextUsage} capacity={selectedModel?.context_window?.effective_tokens} cacheUsage={cacheUsage} locale={language === "en" ? "en-US" : "zh-CN"} />}
                {modelMenuOpen && createPortal(
                  <div
                    ref={modelMenuRef}
                    role="menu"
                    aria-label="选择对话模型"
                    style={modelMenuPosition}
                    className="fixed z-[100] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] py-2 text-[var(--app-text)] shadow-2xl"
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    <div className="max-h-[320px] overflow-y-auto overscroll-contain px-1.5">
                      {availableChatModels.map((model) => {
                        const modelId = model.id;
                        const modelName = model.name || model.id;
                        const active = modelId === currentChatModelId;
                        const isPlatformModel = modelId.startsWith("platform-");
                        return (
                          <button
                            key={modelId}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              setModelMenuOpen?.(false);
                              onSwitchModel?.(modelId);
                            }}
                            className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
                              active ? "bg-[var(--app-surface-muted)] text-[var(--app-text)]" : "hover:bg-[var(--app-surface-hover)]"
                            }`}
                          >
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-[var(--app-text)]">
                              {active && <Check size={16} strokeWidth={2.4} aria-hidden="true" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block break-all text-sm font-semibold leading-snug">{modelName}</span>
                              {isPlatformModel && (
                                <span className="mt-0.5 block text-[11px] text-[var(--app-text-muted)]">
                                  平台提供 · 按个人授权额度计量
                                </span>
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>, document.body
                )}
                <button
                  ref={modelButtonRef}
                  type="button"
                  onClick={onOpenModelSettings ?? (() => setModelMenuOpen?.((open) => !open))}
                  aria-haspopup={desktopChatOnly ? "dialog" : "menu"}
                  aria-expanded={modelMenuOpen}
                  disabled={loading || streaming}
                  title={desktopChatOnly ? "配置对话模型" : "切换当前对话模型"}
                  className="flex h-10 min-w-0 items-center justify-end gap-1.5 rounded-lg bg-transparent px-1 text-sm font-medium text-[var(--app-text-muted)] transition-colors hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span className="max-w-[280px] truncate text-right max-xl:max-w-[160px] max-sm:max-w-full">{activeModelDisplayName}</span>
                  <ChevronDown size={15} aria-hidden="true" className={`shrink-0 transition-transform duration-150 motion-reduce:transition-none ${modelMenuOpen ? "rotate-180" : ""}`} />
                </button>
                {!desktopChatOnly && !speech.recording && (
                  <button
                    type="button"
                    onClick={beginVoiceInput}
                    disabled={loading || streaming || speech.available === false}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:cursor-not-allowed disabled:opacity-40 ${
                      speech.error ? "text-red-600" : ""
                    }`}
                    aria-label={language === "en" ? "Voice input" : "语音输入"}
                  >
                    <ComposerMicIcon />
                  </button>
                )}
                {showStopButton ? (
                  <button key="stop" type="button" onClick={handleComposerStop} disabled={stopping}
                    aria-label={stopping ? "正在停止" : "停止整轮运行"} title={stopping ? "正在等待后台停止" : "停止整轮运行"}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--app-border)] text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] disabled:opacity-40">
                    <Square size={15} fill="currentColor" aria-hidden="true" />
                  </button>
                ) : (
                  <button key="send" type="button" onClick={handleComposerSend}
                    disabled={historyLoading || teamMessageSending || queueSending || memberUnavailable
                      || (!hasDraftText && !attachmentController?.drafts.length) || attachmentController?.canSend() === false}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-sm transition-[transform,opacity,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${
                      running
                        ? "border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]"
                        : "agent-send-button bg-[var(--app-accent)] text-[var(--app-bg)] hover:-translate-y-0.5 hover:opacity-90"
                    }`}
                    aria-label="发送"
                    title={running ? queueEnabled ? "发送并排队" : "向本轮主管发送补充指令" : `发送，当前模型：${activeModelDisplayName}`}>
                    <ArrowUp size={20} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                )}
              </div>
                </>
              )}
            </div>
              </div>
              {chatMode === "agent" && memberState && <AgentMemberSelectionNotice state={memberState} value={selectedMemberId}/>}
            </div>
          </div>
        </div>
      </div>
      </div>
      {attachmentPreview ? (
        <AgentAttachmentPreview
          key={sessionId + attachmentPreview.id}
          item={attachmentPreview}
          sessionId={sessionId}
          onClose={() => setAttachmentPreview(null)}
        />
      ) : null}
      {sideChat && createPortal(<AgentSideChat key={sideChat.sessionId} reference={sideChat} context={sideChatContext} onClose={closeSideChat}/>, document.body)}
      {replayIndex !== null && <Suspense fallback={null}>
        <AgentConversationReplay selection={{ index: replayIndex, messages, sessionId }} onClose={() => setReplayIndex(null)} />
      </Suspense>}
    </section>
  );
}

function AgentTurnTimer({ messages, active, waiting }: { messages: AgentMessage[]; active: boolean; waiting: boolean }) {
  const mountedAt = useRef(Date.now());
  const [clock, setClock] = useState(Date.now());
  const timing = agentTurnDuration(messages, active ? clock : undefined, mountedAt.current);
  const duration = formatAgentRunDurationParts(timing.duration);
  const label = active ? "正在处理" : waiting ? "等待回答" : "用时";

  useEffect(() => {
    if (!active) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  if (!timing.hasTiming && !waiting) return null;
  return (
    <div className="px-2 pt-4 text-[17px] leading-relaxed text-[#8c8985]" aria-live="polite" data-agent-turn-timing>
      <span aria-hidden={timing.hasTiming || undefined}>{label} </span>
      {timing.hasTiming && <span aria-label={`${label} ${duration.label}`}>
        <span className="inline-flex items-baseline whitespace-nowrap">
          {duration.parts.map(part => (
            <span key={part.label} className="inline-flex items-baseline">
              <span className="inline-grid shrink-0 place-items-center tabular-nums" style={{ width: `${part.valueWidthCh}ch` }} aria-hidden="true">{part.value}</span>
              <span aria-hidden="true">{part.label}</span>
            </span>
          ))}
        </span>
      </span>}
    </div>
  );
}

const AgentMessageBlock = memo(function AgentMessageBlock({
  message,
  index,
  messagesLength,
  streaming,
  loading,
  sessionId,
  onOpenOptimizer,
  onFeedback,
  onSubmit,
  submitDisabled,
  onForkMessage,
  onReplay,
  showFollowUpSuggestions,
  showActions,
  instructions,
  renderAnswer,
}: {
  message: AgentMessage;
  index: number;
  messagesLength: number;
  streaming: boolean;
  loading: boolean;
  sessionId: string;
  onOpenOptimizer?: () => void;
  onFeedback?: (messageIndex: number, rating: "up" | "down", reason?: string, messageId?: string, traceId?: string) => Promise<boolean>;
  onSubmit: (value?: string, origin?: AgentQuestionOrigin) => void | Promise<void>;
  onForkMessage?: (index: number) => void;
  onReplay: (index: number) => void;
  submitDisabled: boolean;
  showFollowUpSuggestions: boolean;
  showActions: boolean;
  instructions: AgentMessage[];
  renderAnswer: (message: AgentMessage, streaming: boolean, instructions: AgentMessage[]) => React.ReactNode;
}) {
  const hiddenPlaceholder = (loading || streaming) && !agentMessageHasVisibleOutput(message);
  const runId = agentMessageRunId(message);
  const feedbackMessageId = runId || `${sessionId || "session"}-${index}`;
  return (
    <>
      <div className="px-2 py-4">
        <div className={`${hiddenPlaceholder ? "h-0 overflow-hidden " : ""}ai-markdown-body w-full text-[17px] leading-relaxed text-slate-700`}>
          {renderAnswer(message, streaming, instructions)}
        </div>
        {showActions && showFollowUpSuggestions && message.response && !loading && !streaming ? (
          <AgentSuggestedQuestions
            runId={message.response.run_id}
            sessionId={message.response.session_id}
            disabled={submitDisabled}
            onSubmit={onSubmit}
          />
        ) : null}
        {message.action?.type === "process_optimization" && !(index === messagesLength - 1 && streaming) && (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={onOpenOptimizer}
              className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-base font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"
            >
              <Settings2 className="h-5 w-5" />
              {message.action.label || "工艺寻优"}
            </button>
          </div>
        )}
        {showActions && !loading && !streaming && (
          <div className="mt-1 flex h-8 items-center gap-1">
            <button
              type="button"
              onClick={() => onForkMessage?.(index)}
              title="从此回答创建分支"
              aria-label="从此回答创建分支"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <GitBranch size={16} strokeWidth={2} />
            </button>
            {onFeedback && <AgentFeedback
              key={`feedback:${sessionId}:${feedbackMessageId}`}
              onFeedback={(rating, reason) => onFeedback(index, rating, reason, feedbackMessageId, message.response?.trace_id ?? undefined)}
            />}
            {runId ? <AgentRequestInfoPopover key={`request-info:${sessionId}:${runId}`} runId={runId} sessionId={sessionId} response={message.response} /> : null}
            <AgentMemoryDetails events={message.agentEvents || message.response?.agentEvents || []}/>
            <AgentReplyMenu onReplay={() => onReplay(index)} />
          </div>
        )}
      </div>
    </>
  );
}, (prev, next) => (
  prev.message === next.message
  && prev.instructions.length === next.instructions.length
  && prev.instructions.every((instruction, index) => instruction === next.instructions[index])
  && prev.index === next.index
  && prev.messagesLength === next.messagesLength
  && prev.streaming === next.streaming
  && prev.loading === next.loading
  && prev.submitDisabled === next.submitDisabled
  && prev.onForkMessage === next.onForkMessage
  && prev.onReplay === next.onReplay
  && prev.showFollowUpSuggestions === next.showFollowUpSuggestions
  && prev.showActions === next.showActions
  && prev.sessionId === next.sessionId
));
