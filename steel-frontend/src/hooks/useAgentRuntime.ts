import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import {
  AGENT_PROGRESS_ORDER,
  buildAgentProgress,
  initialAgentProgress,
  progressFromWorkflowNode,
  type AgentProgressState,
  type AgentProgressStepKey,
} from "../agent/AgentProgressBar";
import type { AgentEvidence, AgentMessage, AgentMessageContext, AgentPendingConfirmation, AgentQuestionOrigin, AgentResponse, AgentRunEvent, AgentSSEDispatchPayload, AgentWebSource } from "../agent/types";
import { API_BASE } from "../services/api";
import type { AgentChatMode } from "../agent/types";
import { useAppSettings, type AgentFollowUpBehavior } from "../context/AppSettingsContext";
import { agentMessageWaitsForUser, conversationChatMode, revealLatestAgentReply } from "../utils/agentConversationTurns";
import { attachmentReferences, buildAttachmentMessageContext } from "../services/agentAttachments";
import { useAgentAttachments } from "./useAgentAttachments";
import { useAgentMessageCopy } from "./useAgentMessageCopy";
import { useAgentTurnQueue, type QueuedAgentTurn } from "./useAgentTurnQueue";
import { normalizeAgentConversation, resetAgentSessionMemory, sendAgentFeedback } from "../services/agentConversations";
import { createClientRequestId } from "../services/requestId";
import { cancelAgentRun, CONTINUE_WORKER_EVENT, sendTeamMessage, type WorkerContinuation } from "../services/agentTeam";
import { applyTeamInstructionEvents, pendingAgentRun, upsertTeamInstruction } from "../utils/agentTeamMessages";
import type { SearchResponse } from "../types/rag";
import { buildEditedAgentBranch } from "../utils/agentFlow";
import { consumeSsePayloads, isAgentTimelineEvent, scheduleNonVisualTask, shouldFlushAgentEventImmediately } from "../utils/agentSse";
import { agentRunTiming } from "../utils/agentRunDuration";
import { recordAgentRenderDiagnostic } from "../utils/agentRenderDiagnostics";
import type { AttachmentSnapshot } from "../services/agentAttachments";
import { agentRunReplayDelay, isTerminalAgentRunEvent, lastAgentRunEventSeq, mergeAgentRunEvents, recoverAgentRun, watchAgentRunVisibility } from "../utils/agentRunRecovery";
import {
  canCommitAgentRun,
  createAgentRunSessionId,
  type AgentSessionRuntimeSnapshot,
  type AgentSessionRuntimeStore,
  updateAgentSessionRuntimeSnapshot,
} from "../utils/agentRuntimeState";
const STREAM_UI_FLUSH_DELAY_MS = 32;
// shortcut: this coordinator is near 1000 lines; split SSE/feedback handlers when touched again.
type AgentSessionRuntimePatch = Partial<Omit<AgentSessionRuntimeSnapshot, "sessionId" | "updatedAt">>;
type UseAgentRuntimeArgs = {
  agentChatMode?: AgentChatMode;
  selectAgentChatMode?: (mode: AgentChatMode) => void;
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;
  agentSessionId: string;
  selectedMemberId: string;
  setAgentSessionId: Dispatch<SetStateAction<string>>;
  agentMessages: AgentMessage[];
  restoredAttachments?: AttachmentSnapshot | null;
  setAgentMessages: Dispatch<SetStateAction<AgentMessage[]>>;
  agentResponse: AgentResponse | null;
  setAgentResponse: Dispatch<SetStateAction<AgentResponse | null>>;
  agentLoading: boolean;
  setAgentLoading: Dispatch<SetStateAction<boolean>>;
  agentStreaming: boolean;
  setAgentStreaming: Dispatch<SetStateAction<boolean>>;
  setAgentScrollToBottomKey: Dispatch<SetStateAction<number>>;
  activeSessionIdRef: MutableRefObject<string>;
  agentSessionRuntimeRef: MutableRefObject<AgentSessionRuntimeStore>;
  setAgentError: Dispatch<SetStateAction<string>>;
  agentProgress: AgentProgressState;
  setAgentProgress: Dispatch<SetStateAction<AgentProgressState>>;
  setAgentModelMenuOpen: Dispatch<SetStateAction<boolean>>;
  setCopiedAgentMessageIndex: Dispatch<SetStateAction<number | null>>;
  editingAgentMessageIndex: number | null;
  editingAgentMessageText: string;
  cancelEditAgentMessage: () => void;
  persistAgentConversation: (sessionId: string, messages: AgentMessage[], response: AgentResponse | null) => Promise<void> | void;
  removeConversationBySessionId: (sessionId: string) => void;
  abortControllerRef: MutableRefObject<AbortController | null>;
  yieldRp02Min: number;
  yieldRp02Max: number;
  tensileStrengthMin: number;
  tensileStrengthMax: number;
  elongationMin: number;
  elongationMax: number;
  optimizerComposition: Record<string, number>;
  data: SearchResponse | null;
  optimizeMaxiter: string;
  optimizePopsize: string;
  optimizeAlgorithm: string;
  activeLlmConfig: { api_key_configured?: boolean } | null | undefined;
  profileInfo: { llm?: { api_key_configured?: boolean } } | null | undefined;
  currentChatProvider: string;
  currentChatBaseUrl: string;
  currentChatModelName: string;
  currentChatModelProfileId: string;
  currentChatModelHasApiKey: boolean;
};

export function useAgentRuntime({
  agentChatMode = "agent",
  selectAgentChatMode,
  query,
  setQuery,
  agentSessionId,
  selectedMemberId,
  setAgentSessionId,
  agentMessages,
  restoredAttachments,
  setAgentMessages,
  agentResponse,
  setAgentResponse,
  agentLoading,
  setAgentLoading,
  agentStreaming,
  setAgentStreaming,
  setAgentScrollToBottomKey,
  activeSessionIdRef,
  agentSessionRuntimeRef,
  setAgentError,
  agentProgress,
  setAgentProgress,
  setAgentModelMenuOpen,
  setCopiedAgentMessageIndex,
  editingAgentMessageIndex,
  editingAgentMessageText,
  cancelEditAgentMessage,
  persistAgentConversation,
  removeConversationBySessionId,
  abortControllerRef,
  yieldRp02Min,
  yieldRp02Max,
  tensileStrengthMin,
  tensileStrengthMax,
  elongationMin,
  elongationMax,
  optimizerComposition,
  data,
  optimizeMaxiter,
  optimizePopsize,
  optimizeAlgorithm,
  activeLlmConfig,
  profileInfo,
  currentChatProvider,
  currentChatBaseUrl,
  currentChatModelName,
  currentChatModelProfileId,
  currentChatModelHasApiKey,
}: UseAgentRuntimeArgs) {
const { followUpBehavior } = useAppSettings();
const [webSearchEnabled, setWebSearchEnabled] = useState(false);
const [workerContinuation, setWorkerContinuation] = useState<WorkerContinuation | null>(null);
useEffect(() => { if (agentChatMode === "quick") setWorkerContinuation(null); }, [agentChatMode]);
const [teamMessageSending, setTeamMessageSending] = useState(false);
const [teamMessageNotice, setTeamMessageNotice] = useState("");
const queueMessageInFlight = useRef(false);
const queuedWorkerContinuation = useRef<WorkerContinuation | null>(null);
const teamMessageInFlight = useRef(false);
const pendingTeamMessage = useRef<{ runId: string; message: string; key: string } | null>(null);
const liveTeamRun = useRef({ sessionId: "", runId: "", memberId: "" });
const runControls = useRef(new Map<string, { active: () => boolean; stop: () => Promise<void>; instruction: (instruction: NonNullable<AgentMessage["teamInstruction"]>, content: string) => void }>());
const [stoppingSessionId, setStoppingSessionId] = useState("");
const stopRequests = useRef(new Set<string>());
const teamMessagesEnabled = agentChatMode === "agent" && !(liveTeamRun.current.sessionId === agentSessionId ? liveTeamRun.current.memberId : selectedMemberId);
useEffect(() => {
  const select = (event: Event) => {
    const worker = (event as CustomEvent<WorkerContinuation>).detail;
    if (!worker) return;
    if (worker.sessionId !== activeSessionIdRef.current) { queuedWorkerContinuation.current = worker; return; }
    if (agentLoading || agentStreaming || selectedMemberId) {
      setAgentError("请等待当前运行结束，并切回自动协作后继续原 Worker。"); return;
    }
    selectAgentChatMode?.("agent");
    setWorkerContinuation(worker); setTeamMessageNotice("");
  };
  window.addEventListener(CONTINUE_WORKER_EVENT, select);
  return () => window.removeEventListener(CONTINUE_WORKER_EVENT, select);
}, [activeSessionIdRef, agentLoading, agentStreaming, selectedMemberId, selectAgentChatMode]);
useEffect(() => {
  const queued = queuedWorkerContinuation.current;
  setWorkerContinuation(queued?.sessionId === agentSessionId && !selectedMemberId ? queued : null);
  queuedWorkerContinuation.current = null;
  setTeamMessageNotice("");
}, [agentSessionId, selectedMemberId]);
const agentAttachmentController = useAgentAttachments(agentSessionId, setAgentSessionId, activeSessionIdRef, agentMessages, restoredAttachments);
const copyAgentMessage = useAgentMessageCopy(setCopiedAgentMessageIndex);
const toggleWebSearch = useCallback(() => setWebSearchEnabled(value => !value), []);
const pendingRunId = pendingAgentRun(agentMessages);
const requestContext = useMemo(() => ({
  composition: optimizerComposition, standard_records: data?.advice_standard_records ?? [],
  maxiter: optimizeMaxiter, popsize: optimizePopsize, algorithm: optimizeAlgorithm,
  llm_config: { provider: currentChatProvider, base_url: currentChatBaseUrl, model_name: currentChatModelName,
    profile_id: currentChatModelProfileId || undefined, has_api_key: currentChatModelHasApiKey },
  web_search: webSearchEnabled,
}), [optimizerComposition, data?.advice_standard_records, optimizeMaxiter, optimizePopsize, optimizeAlgorithm,
  currentChatProvider, currentChatBaseUrl, currentChatModelName, currentChatModelProfileId,
  currentChatModelHasApiKey, webSearchEnabled]);
const acceptQueuedConversation = useCallback((conversation: import("../agent/types").AgentConversation) => {
  if (activeSessionIdRef.current !== conversation.sessionId) return;
  const previous = agentSessionRuntimeRef.current.get(conversation.sessionId)?.messages ?? agentMessages;
  const messages = revealLatestAgentReply(conversation.messages, previous);
  updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, conversation.sessionId, {
    messages, response: conversation.response, loading: false, streaming: false, controller: null,
  });
  setAgentMessages(messages); setAgentResponse(conversation.response);
  setAgentScrollToBottomKey(value => value + 1);
}, [activeSessionIdRef, agentMessages, agentSessionRuntimeRef, setAgentMessages, setAgentResponse, setAgentScrollToBottomKey]);
const latestRunId = [...agentMessages].reverse().find(message => message.role === "assistant")?.runId || agentResponse?.run_id || "";
const turnQueue = useAgentTurnQueue(agentSessionId, agentLoading || agentStreaming || Boolean(pendingRunId),
  latestRunId, acceptQueuedConversation, setAgentError);
const queueAgentTurn = useCallback(async (nextMessage?: string, questionOrigin?: AgentQuestionOrigin) => {
  const sessionId = activeSessionIdRef.current;
  const message = (nextMessage ?? query).trim();
  if (queueMessageInFlight.current || !sessionId || !agentAttachmentController.canSend() || (!message && !agentAttachmentController.drafts.length)) return;
  queueMessageInFlight.current = true;
  const attachments = agentAttachmentController.ready();
  const context = buildAttachmentMessageContext(attachments, webSearchEnabled);
  setQuery(previous => previous.trim() === message ? "" : previous);
  const accepted = await turnQueue.enqueue({ session_id: sessionId, message: message || "已附加上下文",
    chat_mode: agentChatMode, member_id: agentChatMode === "agent" ? selectedMemberId || null : null,
    ...(agentChatMode === "agent" && workerContinuation ? { continue_worker: {
      run_id: workerContinuation.run_id, task_id: workerContinuation.task_id, revision: workerContinuation.revision } } : {}),
    context: requestContext, attachments: attachmentReferences(context),
    ...(questionOrigin ? { question_origin: questionOrigin } : {}),
  }, createClientRequestId);
  queueMessageInFlight.current = false;
  if (accepted && activeSessionIdRef.current === sessionId) {
    setQuery(previous => previous.trim() === message ? "" : previous);
    agentAttachmentController.consume(attachments); setWorkerContinuation(null);
  } else if (!accepted && activeSessionIdRef.current === sessionId) {
    setQuery(previous => previous || message);
  }
}, [query, agentChatMode, selectedMemberId, workerContinuation, requestContext, agentAttachmentController,
  turnQueue.enqueue, webSearchEnabled]);
const steerQueuedTurn = useCallback(async (item: QueuedAgentTurn) => {
  const sessionId = activeSessionIdRef.current;
  const runId = liveTeamRun.current.sessionId === sessionId && liveTeamRun.current.runId || pendingRunId;
  if (!runId) { setAgentError("本轮已经结束，这条消息将继续按队列执行。"); return; }
  const receipt = await turnQueue.mutate(item, "steer", { run_id: runId });
  if (!receipt) return;
  const instruction = { run_id: receipt.run_id, message_id: receipt.message_id,
    client_request_id: `queue-steer:${item.queue_id}`, status: "received" as const,
    seq: receipt.instruction_seq, timestamp: receipt.instruction_timestamp };
  const control = runControls.current.get(sessionId);
  if (control) control.instruction(instruction, item.message);
  else {
    const snapshot = agentSessionRuntimeRef.current.get(sessionId);
    const messages = upsertTeamInstruction(snapshot?.messages ?? agentMessages, instruction, item.message);
    updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, { messages });
    if (activeSessionIdRef.current === sessionId) setAgentMessages(messages);
    void persistAgentConversation(sessionId, messages, snapshot?.response ?? null);
  }
}, [turnQueue.mutate, pendingRunId, agentMessages, agentSessionRuntimeRef, persistAgentConversation, setAgentMessages]);
useEffect(() => {
  const sessionId = agentSessionId;
  if (!sessionId || !pendingRunId || runControls.current.has(sessionId)) return;
  const controller = new AbortController();
  const requestId = `replay:${pendingRunId}`;
  let messages = agentSessionRuntimeRef.current.get(sessionId)?.messages ?? agentMessages;
  updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, { requestId });
  let cursor = lastAgentRunEventSeq(messages.find(message => message.runId === pendingRunId)?.agentEvents || []);
  const publish = (next: AgentMessage[], response: AgentResponse | null = null) => {
    if (agentSessionRuntimeRef.current.get(sessionId)?.requestId !== requestId) return;
    messages = next;
    updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, {
      messages, response, loading: !response, streaming: !response, controller: response ? null : controller,
    });
    if (activeSessionIdRef.current === sessionId) {
      setAgentMessages(messages); setAgentLoading(!response); setAgentStreaming(!response);
      if (response) { setAgentResponse(response); setAgentProgress(previous => ({ ...previous, active: false, statusText: response.status === "cancelled" ? "已停止" : "运行已结束" })); }
    }
    if (response) void persistAgentConversation(sessionId, messages, response);
  };
  const controls = {
    active: () => pendingAgentRun(messages) === pendingRunId,
    instruction: (instruction: NonNullable<AgentMessage["teamInstruction"]>, content: string) => {
      publish(upsertTeamInstruction(messages, instruction, content));
      void persistAgentConversation(sessionId, messages, null);
    },
    stop: async () => { await cancelAgentRun(pendingRunId); },
  };
  runControls.current.set(sessionId, controls);
  publish(messages);
  const applyReplay = (incoming: AgentRunEvent[], response: AgentResponse | null = null) => {
    const next = [...applyTeamInstructionEvents(messages, incoming)];
    const index = next.findIndex(message => message.role === "assistant" && (message.runId === pendingRunId
      || message.response?.run_id === pendingRunId || message.agentEvents?.some(event => event.run_id === pendingRunId)));
    if (index >= 0) {
      const current = next[index];
      const events = mergeAgentRunEvents(current.agentEvents || [], [...incoming, ...(response?.agentEvents || [])]);
      next[index] = response ? { ...current, content: response.answer || response.follow_up_questions.join("\n"), response,
        answerReveal: current.answerReveal ?? { text: current.content },
        agentEvents: events, runEndedAt: agentRunTiming({ ...current, response }).end || Date.now() }
        : { ...current, agentEvents: events };
    }
    publish(next, response);
  };
  recordAgentRenderDiagnostic("replay_started", { runId: pendingRunId, sessionId });
  const waitingTimer = window.setTimeout(() => {
    if (!controller.signal.aborted) recordAgentRenderDiagnostic("replay_waiting", { runId: pendingRunId,
      eventCount: messages.find(message => message.runId === pendingRunId)?.agentEvents?.length || 0 });
  }, 5000);
  const observe = async () => {
    let inactivePolls = 0;
    try {
      while (!controller.signal.aborted) {
        const started = performance.now();
        const result = await recoverAgentRun({ apiBase: API_BASE, runId: pendingRunId, afterSeq: cursor,
          maxAttempts: 1, signal: controller.signal, onEvents: (incoming, timing) => {
            if (controller.signal.aborted) return;
            window.clearTimeout(waitingTimer);
            applyReplay(incoming);
            recordAgentRenderDiagnostic("replay_events_received", { runId: pendingRunId, eventCount: incoming.length,
              requestId: timing?.requestId, fetchMs: timing?.fetchMs, readMs: timing?.readMs,
              durationMs: Math.round(performance.now()-started) });
          } });
        if (controller.signal.aborted) return;
        cursor = result.lastSeq;
        if (result.response) applyReplay([], result.response);
        recordAgentRenderDiagnostic("replay_poll_finished", { runId: pendingRunId, active: result.active,
          responseReady: Boolean(result.response), eventCount: result.events.length,
          durationMs: Math.round(performance.now()-started) });
        if (result.response) return;
        if (result.active === false && !result.hasMore) {
          inactivePolls += 1;
          if (inactivePolls >= 5) {
            if (activeSessionIdRef.current === sessionId) {
              setAgentError(result.error || "运行已结束，但最终结果未能恢复"); setAgentLoading(false); setAgentStreaming(false);
              setAgentProgress(previous => ({ ...previous, active: false, statusText: "" }));
            }
            return;
          }
        } else {
          inactivePolls = 0;
        }
        if (activeSessionIdRef.current === sessionId) setAgentProgress(previous => {
          const statusText = result.active === false ? "运行已结束，正在同步最终结果…" : "正在同步后台运行…";
          return previous.statusText === statusText ? previous : { ...previous, statusText };
        });
        await new Promise(resolve => setTimeout(resolve, agentRunReplayDelay(result, document.visibilityState === "visible")));
      }
    } catch (error) {
      if (!controller.signal.aborted) recordAgentRenderDiagnostic("replay_failed", { runId: pendingRunId });
      if (!controller.signal.aborted && activeSessionIdRef.current === sessionId) setAgentError(error instanceof Error ? error.message : "同步运行失败");
    } finally {
      window.clearTimeout(waitingTimer);
      if (runControls.current.get(sessionId) === controls) {
        runControls.current.delete(sessionId);
        stopRequests.current.delete(sessionId);
        setStoppingSessionId(previous => previous === sessionId ? "" : previous);
      }
    }
  };
  void observe();
  return () => { controller.abort(); window.clearTimeout(waitingTimer); if (runControls.current.get(sessionId) === controls) runControls.current.delete(sessionId); };
}, [agentSessionId, pendingRunId]);
const runAgent = useCallback(async (message: string, baseMessages?: AgentMessage[], options?: { resetSessionMemory?: boolean; userContext?: AgentMessageContext; questionOrigin?: AgentQuestionOrigin }) => {
  const trimmed = message.trim();
  if (!agentAttachmentController.canSend()) {setAgentError("请等待附件处理完成，或移除未就绪的附件后发送。"); return;}
  const outgoingAttachments = agentAttachmentController.ready();
  if (!trimmed && outgoingAttachments.length === 0) return;
  const requestId = createClientRequestId();
  const answerReveal = { text: "" };
  const runSessionId = createAgentRunSessionId(activeSessionIdRef.current || agentSessionId, requestId);
  const clientRunStartedAt = Date.now();
  const runBaseMessages = baseMessages ?? agentMessages;
  const previousAnswer = [...runBaseMessages].reverse().find(item => item.role === "assistant");
  const runMode = agentChatMode === "agent" && workerContinuation ? "agent" : agentMessageWaitsForUser(previousAnswer)
    ? conversationChatMode(runBaseMessages, previousAnswer?.response) : agentChatMode;
  const generatedContext = buildAttachmentMessageContext(outgoingAttachments, webSearchEnabled);
  const userContext = options?.userContext
    ? {
        ...options.userContext,
        ...generatedContext,
        files: [...(options.userContext.files ?? []), ...(generatedContext?.files ?? [])],
        images: [...(options.userContext.images ?? []), ...(generatedContext?.images ?? [])],
        tags: [...new Set([...(options.userContext.tags ?? []), ...(generatedContext?.tags ?? [])])],
      }
    : generatedContext;
  const userMessage = trimmed || userContext
    ? {
      role: "user" as const,
      content: trimmed || (userContext?.images?.length ? `上传了 ${userContext.images.length} 张图片` : "已附加上下文"),
      context: userContext,
      chatMode: runMode,
    }
    : null;
  let runMessages: AgentMessage[] = userMessage ? [...runBaseMessages, userMessage] : [...runBaseMessages];
  let committedSessionId = runSessionId;
  const ownsSnapshot = () => agentSessionRuntimeRef.current.get(runSessionId)?.requestId === requestId;
  const isCurrentRun = () => canCommitAgentRun(activeSessionIdRef.current, runSessionId) && ownsSnapshot();
  const commitActive = (callback: () => void) => {
    if (isCurrentRun()) callback();
  };
  activeSessionIdRef.current = runSessionId;
  const needsInitialSessionPublish = agentSessionId !== runSessionId;
  let initialSessionReady: Promise<void> = Promise.resolve();
  const controller = new AbortController();
  abortControllerRef.current = controller;
  updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, runSessionId, { requestId });
  const initialRunProgress = buildAgentProgress("analysis", "正在分析问题...", "direct");
  let runProgress = initialRunProgress;
  const syncRun = (patch: AgentSessionRuntimePatch) => {
    if (!ownsSnapshot()) return;
    updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, runSessionId, patch);
  };
  const setRunProgress = (next: AgentProgressState | ((previous: AgentProgressState) => AgentProgressState)) => {
    runProgress = typeof next === "function" ? next(runProgress) : next;
    syncRun({ progress: runProgress });
    commitActive(() => setAgentProgress(runProgress));
  };
  syncRun({
    messages: runMessages,
    response: null,
    progress: runProgress,
    loading: true,
    streaming: true,
    error: "",
    controller,
  });
  commitActive(() => {
    setAgentScrollToBottomKey(value => value + 1);
    setAgentLoading(true);
    setAgentStreaming(true);
    setAgentError("");
    setAgentResponse(null);
    setAgentProgress(runProgress);
  });
  const requestBody = {
    chat_mode: runMode,
    member_id: runMode === "agent" ? selectedMemberId || null : null,
    ...(runMode === "agent" && workerContinuation ? { continue_worker: { run_id: workerContinuation.run_id, task_id: workerContinuation.task_id, revision: workerContinuation.revision } } : {}),
    client_request_id: requestId,
    session_id: runSessionId,
    message: userMessage?.content || trimmed || "继续执行已确认动作",
    ...(previousAnswer?.response?.status === "needs_input" && previousAnswer.response.input_action_id
      ? { reply_to_action_id: previousAnswer.response.input_action_id } : {}),
    ...(options?.questionOrigin ? { question_origin: options.questionOrigin } : {}),
    ...(userContext?.pageContext ? {page_context: userContext.pageContext} : {}),
    context: { ...requestContext, reset_session_memory: options?.resetSessionMemory ?? false },
    attachments: attachmentReferences(userContext),
  };
  setWorkerContinuation(null); setTeamMessageNotice("");
  liveTeamRun.current = { sessionId: runSessionId, runId: "", memberId: selectedMemberId };
  if (outgoingAttachments.length > 0) {
    agentAttachmentController.consume(outgoingAttachments);
  }
  if (userMessage) {
    // Mount the assistant renderer before the first SSE payload. This keeps a
    // fast final-only response on the streaming path instead of mounting it
    // for the first time with the complete answer.
    const persistedMessages = runMessages;
    runMessages = [...runMessages, { role: "assistant", content: "", runStartedAt: clientRunStartedAt }];
    setAgentMessages(runMessages);
    syncRun({ messages: runMessages });
    // Do not let attachment polling reach a brand-new session before its
    // conversation row has been committed. The Agent stream can start now;
    // only the React session switch waits for this initial save.
    initialSessionReady = Promise.resolve()
      .then(() => persistAgentConversation(runSessionId, persistedMessages, null))
      .catch(() => undefined);
    if (needsInitialSessionPublish) {
      initialSessionReady = initialSessionReady.then(
        () => commitActive(() => setAgentSessionId(runSessionId)),
      );
    }
  } else if (needsInitialSessionPublish) {
    setAgentSessionId(runSessionId);
  }
  let latestStreamAgentEvents: AgentRunEvent[] = [];
  let activeRunId = "";
  let terminalRunObserved = false;
  let finalResponseObserved = false;
  let interactionAlreadySettled = false;
  const restoreSettledInteraction = async () => {
    const response = await fetch(`${API_BASE}/api/agent/conversations/${encodeURIComponent(runSessionId)}`, { credentials: "include", signal: controller.signal });
    if (!response.ok) throw new Error("该问题已有生效的回答，请刷新当前会话查看。");
    const conversation = normalizeAgentConversation(await response.json());
    if (conversation && isCurrentRun()) {
      acceptQueuedConversation(conversation);
      setTeamMessageNotice("该问题已采用先前提交的回答，已同步当前任务。");
      setAgentProgress(previous => ({ ...previous, active: false, statusText: "" }));
    }
  };
  let lastEventSeq = 0;
  let resolveRunId: (id: string) => void = () => {};
  const runIdReady = new Promise<string>(resolve => { resolveRunId = resolve; });
  const saveInstructions = (next: AgentMessage[]) => {
    if (!ownsSnapshot()) return;
    if (next === runMessages) return;
    runMessages = next;
    syncRun({ messages: next });
    commitActive(() => setAgentMessages(next));
    void persistAgentConversation(runSessionId, next, agentSessionRuntimeRef.current.get(runSessionId)?.response ?? null);
  };
  const controls = {
    active: () => !finalResponseObserved,
    instruction: (instruction: NonNullable<AgentMessage["teamInstruction"]>, content: string) => {
      saveInstructions(upsertTeamInstruction(runMessages, instruction, content));
    },
    stop: async () => {
      const id = activeRunId || await runIdReady;
      if (!id || finalResponseObserved) return;
      await cancelAgentRun(id);
      const replay = await recoverAgentRun({ apiBase: API_BASE, runId: id, afterSeq: lastEventSeq,
        signal: controller.signal, maxAttempts: 1, onEvents: appendRecoveredEvents });
      if (replay.response) appendFinalResponse(replay.response);
    },
  };
  runControls.current.set(runSessionId, controls);
  let hasReceivedStreamPayload = false;
  let removeVisibilityWatcher: (() => void) | null = null;
  const appendFinalResponse = (json: AgentResponse) => {
    if (controller.signal.aborted) return;
    recordAgentRenderDiagnostic("final_received", { runId: json.run_id, sessionId: json.session_id,
      answerChars: json.answer?.length ?? 0, alreadyCommitted: finalResponseObserved });
    if (finalResponseObserved) return;
    const responseEventMap = new Map<string, AgentRunEvent>();
    for (const event of [...(json.agentEvents ?? []), ...latestStreamAgentEvents]) {
      if (!isAgentTimelineEvent(event)) continue;
      if (event?.event_id) responseEventMap.set(event.event_id, event);
    }
    const finalSessionId = json.session_id || runSessionId;
    const responseWithEvents = {
      ...json,
      agentEvents: [...responseEventMap.values()].sort((left, right) => left.seq - right.seq),
    };
    runMessages = applyTeamInstructionEvents(runMessages, responseWithEvents.agentEvents);
    const streamingLast = runMessages[runMessages.length - 1];
    const carriedWebSources = streamingLast?.role === "assistant" ? streamingLast.webSources : undefined;
    const timing = agentRunTiming({ role: "assistant", content: "", response: responseWithEvents });
    const nextMessages = [...runMessages];
      const finalMessage = {
        role: "assistant" as const,
        runId: json.run_id,
        content: responseWithEvents.answer || responseWithEvents.follow_up_questions.join("\n"),
        answerReveal,
        response: responseWithEvents,
        webSources: carriedWebSources,
        agentEvents: responseWithEvents.agentEvents,
        runStartedAt: timing.start || clientRunStartedAt,
        runEndedAt: timing.end || Date.now(),
      };
      if (nextMessages[nextMessages.length - 1]?.role === "assistant") {
        nextMessages[nextMessages.length - 1] = finalMessage;
      } else {
        nextMessages.push(finalMessage);
      }
    runMessages = nextMessages;
    finalResponseObserved = true;
    // Usage is settled before the final event; let quota widgets refetch now.
    window.dispatchEvent(new Event("steel-agent:platform-usage-changed"));
    terminalRunObserved = true;
    recordAgentRenderDiagnostic("final_committed", { runId: json.run_id,
      answerChars: finalMessage.content.length, messageCount: nextMessages.length, currentRun: isCurrentRun() });
    runProgress = {
      ...runProgress,
      active: false,
      completed: AGENT_PROGRESS_ORDER,
      current: "answer",
      statusText: responseWithEvents.status === "completed" ? "已完成" : responseWithEvents.status === "cancelled" ? "已停止" : "运行失败",
    };
    syncRun({
      messages: nextMessages,
      response: responseWithEvents,
      progress: runProgress,
      loading: false,
      streaming: false,
      controller: null,
    });
    persistAgentConversation(finalSessionId, nextMessages, responseWithEvents);
    committedSessionId = finalSessionId;
    stopRequests.current.delete(runSessionId);
    setStoppingSessionId(previous => previous === runSessionId ? "" : previous);
    const publishFinalSession = !needsInitialSessionPublish || finalSessionId !== runSessionId;
    commitActive(() => {
      activeSessionIdRef.current = finalSessionId;
      setAgentResponse(responseWithEvents);
      if (publishFinalSession) setAgentSessionId(finalSessionId);
      setAgentMessages(nextMessages);
      setAgentProgress(runProgress);
      // Clear loading here: finally's commitActive can no-op after session_id remaps.
      setAgentLoading(false);
      setAgentStreaming(false);
    });
  };
  const appendRecoveredEvents = (events: AgentRunEvent[]) => {
    if (!ownsSnapshot()) return;
    saveInstructions(applyTeamInstructionEvents(runMessages, events));
    lastEventSeq = lastAgentRunEventSeq(events, lastEventSeq);
    const timelineEvents = events.filter(isAgentTimelineEvent);
    if (!timelineEvents.length) return;
    if (timelineEvents.some(isTerminalAgentRunEvent)) terminalRunObserved = true;
    latestStreamAgentEvents = mergeAgentRunEvents(latestStreamAgentEvents, timelineEvents);
    const nextMessages = [...runMessages];
    const lastMessage = nextMessages[nextMessages.length - 1];
    if (lastMessage?.role === "assistant") {
      nextMessages[nextMessages.length - 1] = {
        ...lastMessage,
        agentEvents: latestStreamAgentEvents,
      };
    } else {
      nextMessages.push({
        role: "assistant",
        content: "",
        agentEvents: latestStreamAgentEvents,
      });
    }
    runMessages = nextMessages;
    syncRun({ messages: nextMessages });
    commitActive(() => setAgentMessages(nextMessages));
  };
  try {
    const streamResp = await fetch(`${API_BASE}/api/agent/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    if (!streamResp.ok) {
      const failure = await streamResp.json().catch(() => null);
      if (failure?.detail?.interaction_receipt) { await restoreSettledInteraction(); return; }
      throw new Error(typeof failure?.detail === "string" ? failure.detail : "智能体请求未能开始，请重试。");
    }
    if (!streamResp.body) throw new Error("未收到智能体响应内容，请重试。");
    const reader = streamResp.body.getReader();
    let streamedAnswer = "";
    let hasAgentMessage = false;
    let finalResponse: AgentResponse | null = null;
    let pendingAnswerText = "";
    let streamEvidence: AgentEvidence[] = [];
    let streamWebSources: AgentWebSource[] = [];
    let streamFlushCancel: (() => void) | null = null;
    let agentEventsDirty = false;
    let answerDirty = false;
    let answerTextComplete = false;
    let streamAgentEvents: AgentRunEvent[] = [];
    const streamAgentEventIds = new Set<string>();
    let answerProgressShown = false;
    const markAnswerStarted = () => {
      if (answerProgressShown) return;
      answerProgressShown = true;
      setRunProgress(prev => buildAgentProgress("answer", "正在流式生成回答...", prev.mode));
    };
    const upsertStreamAgentMessage = (patch: Partial<Omit<AgentMessage, "role">>) => {
      // Once the server has committed the final response, a queued UI flush
      // or a late metadata event must not replace its answer with the older
      // streaming snapshot.
      if (finalResponseObserved && Object.prototype.hasOwnProperty.call(patch, "content")) return;
      const nextMessages = [...runMessages];
      const last = nextMessages[nextMessages.length - 1];
      const existingAgent = last?.role === "assistant" ? last : undefined;
      const shared = {
        answerReveal,
        streamEvidence,
        webSources: streamWebSources.length ? streamWebSources : existingAgent?.webSources,
        agentEvents: existingAgent?.agentEvents ?? streamAgentEvents,
      };
      if (!existingAgent) {
        nextMessages.push({ role: "assistant" as const, content: "", ...shared, ...patch });
        hasAgentMessage = true;
      } else {
        nextMessages[nextMessages.length - 1] = { ...existingAgent, ...shared, ...patch };
        hasAgentMessage = true;
      }
      runMessages = nextMessages;
      syncRun({ messages: nextMessages });
      commitActive(() => setAgentMessages(nextMessages));
    };
    const flushStreamUi = () => {
      streamFlushCancel = null;
      if (!agentEventsDirty && !answerDirty) return;
      const shouldFlushEvents = agentEventsDirty;
      const shouldFlushAnswer = answerDirty;
      agentEventsDirty = false;
      answerDirty = false;
      const patch: Partial<Omit<AgentMessage, "role">> = {};
      if (shouldFlushEvents) patch.agentEvents = latestStreamAgentEvents;
      if (shouldFlushAnswer) {
        patch.content = pendingAnswerText;
        patch.answerTextComplete = answerTextComplete;
      }
      upsertStreamAgentMessage(patch);
    };
    const scheduleStreamUiFlush = (force = false) => {
      if (force) {
        streamFlushCancel?.();
        streamFlushCancel = null;
        flushStreamUi();
        return;
      }
      if (streamFlushCancel === null) {
        streamFlushCancel = scheduleNonVisualTask(flushStreamUi, STREAM_UI_FLUSH_DELAY_MS);
      }
    };
    const replayVisibleRun = async (runId: string, afterSeq: number) => {
      if (controller.signal.aborted || terminalRunObserved) return;
      const recovered = await recoverAgentRun({
        apiBase: API_BASE,
        runId,
        afterSeq,
        signal: controller.signal,
        maxAttempts: 1,
        pollDelaysMs: [0],
        onEvents: appendRecoveredEvents,
      });
      lastEventSeq = Math.max(lastEventSeq, recovered.lastSeq);
      if (recovered.response && !finalResponse) {
        finalResponse = recovered.response;
        appendFinalResponse(recovered.response);
      }
    };
    removeVisibilityWatcher = watchAgentRunVisibility({
      getRunId: () => terminalRunObserved ? "" : activeRunId,
      getAfterSeq: () => lastEventSeq,
      onVisible: () => scheduleStreamUiFlush(true),
      recover: replayVisibleRun,
      onRecoveryError: error => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        console.warn("页面重新可见后恢复智能体事件失败", error);
      },
    });
    const appendDelta = (delta: string, replace = false) => {
      if ((!delta && !replace) || finalResponseObserved) return;
      streamedAnswer = replace ? delta : streamedAnswer + delta;
      pendingAnswerText = streamedAnswer;
      answerTextComplete = false;
      answerDirty = true;
      markAnswerStarted();
      scheduleStreamUiFlush(replace);
    };
    const appendAgentEvent = (event: AgentRunEvent) => {
      if (!event?.event_id) return;
      if (streamAgentEventIds.has(event.event_id)) return;
      streamAgentEventIds.add(event.event_id);
      if (!isAgentTimelineEvent(event)) return;
      const startsVisibleStep = (event.phase === "reasoning" || event.phase === "assistant_message")
        && event.actor_id === "supervisor" && !latestStreamAgentEvents.some(previous => previous.phase === event.phase
          && previous.actor_id === event.actor_id && previous.task_id === event.task_id && previous.turn_id === event.turn_id);
      streamAgentEvents = mergeAgentRunEvents(latestStreamAgentEvents, [event]);
      latestStreamAgentEvents = streamAgentEvents;
      if (event.phase !== "answer_delta") agentEventsDirty = true;
      scheduleStreamUiFlush(startsVisibleStep || event.status === "completed" && ["reasoning", "assistant_message"].includes(event.phase)
        || ["user_instruction", "team_instruction_received", "turn_started"].includes(event.phase)
        || shouldFlushAgentEventImmediately(event.phase));
    };
    const handlePayload = (payload: AgentSSEDispatchPayload) => {
      if (payload?.type && payload.type !== "heartbeat") {
        hasReceivedStreamPayload = true;
      }
      if (payload.type === "started") {
        const runId = String(payload.run_id || "").trim();
        if (runId) { activeRunId = runId; resolveRunId(runId); liveTeamRun.current = { sessionId: runSessionId, runId, memberId: selectedMemberId }; }
        if (runId) upsertStreamAgentMessage({ runId });
        setRunProgress(prev => ({ ...prev, active: false, mode: "direct", statusText: "" }));
      }
      if (payload.type === "heartbeat") {
        return;
      }
      if (payload.type === "tool_progress") {
        setRunProgress(prev => buildAgentProgress("retrieval", payload.message || "工具执行中...", prev.mode));
        return;
      }
      if (payload.type === "direct_stream") {
        setRunProgress(prev => ({ ...prev, active: false, mode: "direct", statusText: "" }));
      }
      if (payload.type === "stream_fallback") {
        // 直答流中断，后端正在以完整工作流重跑；不提示的话界面会静默卡住。
        setRunProgress(buildAgentProgress("intent", "直答流中断，正在转入完整工作流...", "workflow"));
        return;
      }
      if (payload.type === "workflow" && payload.workflow) {
        commitActive(() => {
          setAgentResponse(prev => prev ? { ...prev, workflow: payload.workflow } : prev);
        });
        setRunProgress(buildAgentProgress("intent", "已进入智能体工作流...", "workflow"));
      }
      if (payload.type === "workflow_progress") {
        const step = AGENT_PROGRESS_ORDER.includes(payload.step) ? payload.step as AgentProgressStepKey : "organize";
        setRunProgress(buildAgentProgress(step, payload.message || "正在推进智能体工作流...", "workflow"));
      }
      if (payload.type === "node_completed" && payload.node) {
        const next = progressFromWorkflowNode(String(payload.node.type || ""));
        setRunProgress(buildAgentProgress(next.step, payload.node.outputs_summary || next.text, "workflow"));
      }
      if (payload.type === "plan") {
        setRunProgress(buildAgentProgress("intent", "已生成执行计划...", "workflow"));
      }
      if (payload.type === "agent_event" && payload.event) {
        const event = payload.event as AgentRunEvent;
        if (event.run_id) { activeRunId = event.run_id; resolveRunId(activeRunId); liveTeamRun.current = { sessionId: runSessionId, runId: event.run_id, memberId: selectedMemberId }; }
        if (event.run_id && runMessages[runMessages.length - 1]?.runId !== event.run_id) upsertStreamAgentMessage({ runId: event.run_id });
        saveInstructions(applyTeamInstructionEvents(runMessages, [event]));
        lastEventSeq = Math.max(lastEventSeq, Number(event.seq) || 0);
        appendAgentEvent(event);
        if (isTerminalAgentRunEvent(event)) {
          terminalRunObserved = true;
          runProgress = {
            ...runProgress,
            active: false,
            statusText: event.status === "needs_confirmation" ? "等待用户确认" : event.status === "completed" ? "已完成" : "运行已结束",
          };
          // The runtime event closes the reasoning/tool timeline. The answer
          // stream can still emit answer_delta events before the final payload,
          // so keep the answer renderer in streaming mode until final arrives.
          syncRun({ progress: runProgress });
          commitActive(() => {
            setAgentProgress(runProgress);
          });
        }
      }
      if (payload.type === "evidence") {
        streamEvidence = Array.isArray(payload.evidence) ? payload.evidence : [];
        const count = streamEvidence.length;
        if (hasAgentMessage) {
          upsertStreamAgentMessage({ streamEvidence });
        }
        setRunProgress(buildAgentProgress("organize", count ? `已整理 ${count} 条证据，正在生成回答...` : "未检索到证据，正在整理回答边界...", "workflow"));
      }
      if (payload.type === "web_sources") {
        streamWebSources = Array.isArray(payload.sources) ? payload.sources : [];
        if (hasAgentMessage) {
          upsertStreamAgentMessage({ webSources: streamWebSources.length ? streamWebSources : undefined });
        }
        setRunProgress(prev => buildAgentProgress("retrieval", `已搜索 ${streamWebSources.length} 个网页，正在生成回答...`, prev.mode));
        return;
      }
      if (payload.type === "answer_delta") {
        appendDelta(String(payload.delta || ""), payload.replace === true);
      }
      if (payload.type === "answer_done" && !finalResponseObserved) {
        answerTextComplete = true;
        answerDirty = true;
        scheduleStreamUiFlush(true);
        setRunProgress(prev => buildAgentProgress("answer", "回答生成完成，正在收尾...", prev.mode));
      }
      if (payload.type === "event_gap" && activeRunId) {
        void replayVisibleRun(activeRunId, lastEventSeq).catch(() => {});
      }
      if (payload.type === "interaction_settled") interactionAlreadySettled = true;
      if (payload.type === "final" && payload.response && !finalResponse) {
        scheduleStreamUiFlush(true);
        finalResponse = {
          ...(payload.response as AgentResponse),
          trace_id: String(payload.trace_id || (payload.response as AgentResponse).trace_id || "") || null,
        };
        if (finalResponse.run_id) activeRunId = finalResponse.run_id;
        appendFinalResponse(finalResponse);
      }
    };
    await consumeSsePayloads(reader, handlePayload);
    scheduleStreamUiFlush(true);
    if (interactionAlreadySettled) {
      await restoreSettledInteraction();
      return;
    }
    if (!finalResponse) throw new Error("智能体流式响应没有返回最终结果。");
  } catch (err: any) {
    recordAgentRenderDiagnostic("stream_error", { runId: activeRunId, error: err?.name || "Error",
      finalReceived: finalResponseObserved, lastEventSeq });
    if (err?.name === "AbortError") {
      runProgress = { ...runProgress, active: false, statusText: "连接已断开，后台状态待同步" };
      syncRun({ progress: runProgress, loading: false, streaming: false, controller: null });
      commitActive(() => {
        setAgentProgress(runProgress);
        setAgentLoading(false);
        setAgentStreaming(false);
      });
      return;
    }
    if (activeRunId) {
      try {
        setRunProgress(previous => ({ ...previous, statusText: "连接已中断，正在同步后台运行…" }));
        let recovered = await recoverAgentRun({
          apiBase: API_BASE,
          runId: activeRunId,
          afterSeq: lastEventSeq,
          signal: controller.signal,
          onEvents: appendRecoveredEvents,
        });
        while (!recovered.response && recovered.active !== false && !controller.signal.aborted) {
          await new Promise(resolve => setTimeout(resolve, agentRunReplayDelay(recovered, document.visibilityState === "visible")));
          recovered = await recoverAgentRun({ apiBase: API_BASE, runId: activeRunId,
            afterSeq: lastEventSeq, signal: controller.signal, maxAttempts: 1, onEvents: appendRecoveredEvents });
        }
        lastEventSeq = Math.max(lastEventSeq, recovered.lastSeq);
        if (recovered.response) {
          appendFinalResponse(recovered.response);
          return;
        }
        if (recovered.events.length) {
          const recoveryError = recovered.error || "已恢复执行事件，但服务器尚未保存最终响应，请稍后重试。";
          runProgress = { ...runProgress, active: false, statusText: "已恢复执行事件，最终响应未保存" };
          syncRun({ progress: runProgress, error: recoveryError, loading: false, streaming: false, controller: null });
          commitActive(() => {
            setAgentError(recoveryError);
            setAgentProgress(runProgress);
          });
          return;
        }
      } catch (recoveryErr: any) {
        if (recoveryErr?.name === "AbortError") throw recoveryErr;
        console.warn("恢复智能体运行失败", recoveryErr);
      }
    }
    if (hasReceivedStreamPayload) {
      const streamError = err.message || String(err);
      runProgress = { ...runProgress, active: false, statusText: "流式连接已中断，已保留已收到的内容" };
      const last = runMessages[runMessages.length - 1];
      if (last?.role === "assistant" && !last.runEndedAt) {
        const closed = [...runMessages];
        closed[closed.length - 1] = { ...last, runEndedAt: Date.now() };
        runMessages = closed;
        syncRun({ messages: closed, progress: runProgress, error: streamError, loading: false, streaming: false, controller: null });
        persistAgentConversation(runSessionId, closed, null);
        commitActive(() => {
          setAgentMessages(closed);
          setAgentError(streamError);
          setAgentProgress(runProgress);
        });
        return;
      }
      syncRun({ progress: runProgress, error: streamError, loading: false, streaming: false, controller: null });
      commitActive(() => {
        setAgentError(streamError);
        setAgentProgress(runProgress);
      });
      return;
    }
    try {
      const resp = await fetch(`${API_BASE}/api/agent/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
      if (!resp.ok) {
        const failure = await resp.json().catch(() => null);
        if (failure?.detail?.interaction_receipt) { await restoreSettledInteraction(); return; }
        throw new Error(typeof failure?.detail === "string" ? failure.detail : "智能体请求未能开始，请重试。");
      }
      appendFinalResponse(await resp.json() as AgentResponse);
    } catch (fallbackErr: any) {
      const fallbackError = fallbackErr.message || err.message || String(fallbackErr);
      runProgress = { ...runProgress, active: false, statusText: "回答失败" };
      syncRun({ progress: runProgress, error: fallbackError, loading: false, streaming: false, controller: null });
      commitActive(() => {
        setAgentError(fallbackError);
        setAgentProgress(runProgress);
      });
    }
  } finally {
    resolveRunId("");
    if (runControls.current.get(runSessionId) === controls) {
      runControls.current.delete(runSessionId);
      stopRequests.current.delete(runSessionId);
      setStoppingSessionId(previous => previous === runSessionId ? "" : previous);
    }
    removeVisibilityWatcher?.();
    removeVisibilityWatcher = null;
    syncRun({ loading: false, streaming: false, controller: null });
    const ownsController = abortControllerRef.current === controller;
    if (ownsController) abortControllerRef.current = null;
    const finishUiState = () => {
      if (!ownsSnapshot()) return;
      const activeId = activeSessionIdRef.current;
      // Clear only if this run still owns the visible session (including server
      // session_id remaps). Avoid clearing loading for a different conversation.
      if (ownsController || activeId === runSessionId || activeId === committedSessionId) {
        setAgentLoading(false);
        setAgentStreaming(false);
      }
    };
    finishUiState();
  }
}, [agentChatMode, workerContinuation, selectedMemberId, agentSessionId, agentMessages, requestContext, acceptQueuedConversation, activeLlmConfig?.api_key_configured, profileInfo?.llm?.api_key_configured, webSearchEnabled, agentAttachmentController, agentSessionRuntimeRef, persistAgentConversation, setAgentScrollToBottomKey]);
const handleAgentSubmit = useCallback(async (nextMessage?: string, questionOrigin?: AgentQuestionOrigin, followUpOverride?: AgentFollowUpBehavior) => {
  if (turnQueue.sending) return;
  const message = (nextMessage ?? query).trim();
  const active = agentLoading || agentStreaming || runControls.current.get(activeSessionIdRef.current)?.active() || Boolean(pendingAgentRun(agentMessages));
  const queued = turnQueue.items.some(item => ["queued", "running", "sending"].includes(item.status));
  const waiting = agentMessageWaitsForUser([...agentMessages].reverse().find(item => item.role === "assistant"));
  if (!waiting && (active ? (followUpOverride ?? followUpBehavior) === "queue" : queued)) {
    await queueAgentTurn(nextMessage, questionOrigin);
    return;
  }
  if (active) {
    if (!message || teamMessageInFlight.current) return;
    if (!teamMessagesEnabled) { setAgentError("当前模式不支持运行中补充，请等待完成或停止后发送下一轮问题。"); return; }
    const sessionId = activeSessionIdRef.current;
    const latest = [...agentMessages].reverse().find(item => item.role === "assistant");
    const runId = liveTeamRun.current.sessionId === sessionId && liveTeamRun.current.runId
      || latest?.runId || latest?.agentEvents?.[latest.agentEvents.length - 1]?.run_id || latest?.response?.run_id;
    if (!runId) { setAgentError("运行尚在启动，请稍后发送补充指令。"); return; }
    if (agentAttachmentController.drafts.length) { setAgentError("运行中的补充指令仅支持文字，请在下一轮发送附件。"); return; }
    teamMessageInFlight.current = true; setTeamMessageSending(true); setAgentError("");
    const previous = pendingTeamMessage.current;
    const pending = previous && previous.runId === runId && previous.message === message ? previous : { runId, message, key: createClientRequestId() };
    pendingTeamMessage.current = pending;
    const afterSeq = lastAgentRunEventSeq(latest?.agentEvents || []);
    const updateInstruction = (instruction: NonNullable<AgentMessage["teamInstruction"]>) => {
      const current = runControls.current.get(sessionId);
      if (current) current.instruction(instruction, message);
      else {
        const snapshot = agentSessionRuntimeRef.current.get(sessionId);
        const messages = upsertTeamInstruction(snapshot?.messages ?? agentMessages, instruction, message);
        updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, { messages });
        if (activeSessionIdRef.current === sessionId) setAgentMessages(messages);
        void persistAgentConversation(sessionId, messages, snapshot?.response ?? null);
      }
    };
    const sending = { run_id: runId, message_id: `pending-${pending.key}`, client_request_id: pending.key,
      status: "sending" as const, after_seq: afterSeq, timestamp: new Date().toISOString() };
    updateInstruction(sending);
    setQuery(previousQuery => previousQuery.trim() === message ? "" : previousQuery);
    setTeamMessageNotice("");
    setAgentScrollToBottomKey(value => value + 1);
    try {
      const receipt = await sendTeamMessage(runId, message, undefined, pending.key);
      const instruction = { run_id: runId, message_id: receipt.message_id, status: "received" as const,
        client_request_id: pending.key, seq: receipt.instruction_seq, timestamp: receipt.instruction_timestamp, after_seq: afterSeq };
      updateInstruction(instruction);
      pendingTeamMessage.current = null;
    } catch (error) {
      const confirmed = agentSessionRuntimeRef.current.get(sessionId)?.messages.find(item =>
        item.teamInstruction?.run_id === runId && item.teamInstruction.client_request_id === pending.key
        && ["received", "read"].includes(item.teamInstruction.status));
      if (confirmed) {
        pendingTeamMessage.current = null;
        return;
      }
      updateInstruction({ ...sending, status: "failed", timestamp: undefined });
      if (activeSessionIdRef.current === sessionId) {
        setQuery(previousQuery => previousQuery || message);
        setAgentError(error instanceof Error ? error.message : "补充指令发送失败");
      }
    } finally { teamMessageInFlight.current = false; setTeamMessageSending(false); }
    return;
  }
  if (!message && agentAttachmentController.drafts.length === 0) return;
  if (!agentAttachmentController.canSend()) {setAgentError("请等待附件处理完成，或移除未就绪的附件后发送。"); return;}
  setAgentModelMenuOpen(false);
  setQuery("");
  await runAgent(message, undefined, { questionOrigin });
}, [agentLoading, agentStreaming, agentMessages, query, agentAttachmentController, runAgent, teamMessagesEnabled, turnQueue.sending, turnQueue.items, followUpBehavior, queueAgentTurn]);
const stopAgentRun = useCallback(async () => {
  const sessionId = activeSessionIdRef.current;
  if (stopRequests.current.has(sessionId)) return;
  stopRequests.current.add(sessionId);
  setStoppingSessionId(sessionId); setAgentError("");
  setAgentProgress(previous => ({ ...previous, statusText: "正在停止，等待后台确认…" }));
  try {
    const control = runControls.current.get(sessionId);
    if (control) await control.stop();
    else {
      const latest = [...agentMessages].reverse().find(message => message.role === "assistant");
      const runId = latest?.runId || latest?.response?.run_id || latest?.agentEvents?.[latest.agentEvents.length - 1]?.run_id;
      if (!runId) throw new Error("尚未取得运行信息，请稍后重试停止");
      await cancelAgentRun(runId);
    }
  } catch (error) {
    if (activeSessionIdRef.current === sessionId) setAgentError(error instanceof Error ? error.message : "停止请求失败，请重试");
    setStoppingSessionId(previous => previous === sessionId ? "" : previous);
    stopRequests.current.delete(sessionId);
  } finally {
    const response = agentSessionRuntimeRef.current.get(sessionId)?.response;
    if (!runControls.current.has(sessionId) || response && response.status !== "running") {
      stopRequests.current.delete(sessionId);
      setStoppingSessionId(previous => previous === sessionId ? "" : previous);
    }
  }
}, [agentMessages]);
const submitEditedAgentMessage = useCallback(async () => {
  if (editingAgentMessageIndex === null || agentLoading) return;
  const branch = buildEditedAgentBranch(agentMessages, editingAgentMessageIndex, editingAgentMessageText);
  if (!branch?.content) return;
  cancelEditAgentMessage();
  setAgentResponse(null);
  setAgentProgress(initialAgentProgress);
  await runAgent(branch.content, branch.baseMessages, { resetSessionMemory: true, userContext: branch.context });
}, [agentLoading, agentMessages, cancelEditAgentMessage, editingAgentMessageIndex, editingAgentMessageText, runAgent]);
const confirmRequests = useRef(new Set<string>());
const confirmAgentAction = useCallback(async (item: AgentPendingConfirmation, approved: boolean) => {
  const sessionId = agentSessionId;
  const isActive = () => canCommitAgentRun(activeSessionIdRef.current, sessionId);
  if (!isActive() || confirmRequests.current.has(sessionId)) return;
  const requestId = createClientRequestId();
  const ownsSnapshot = () => agentSessionRuntimeRef.current.get(sessionId)?.requestId === requestId;
  confirmRequests.current.add(sessionId);
  updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, {
    requestId, messages: agentMessages, response: agentResponse, loading: true, error: "",
  });
  setAgentLoading(true);
  setAgentError("");
  try {
    const resp = await fetch(`${API_BASE}/api/agent/confirm`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, action_id: item.action_id, approved }),
    });
    if (!resp.ok) throw new Error(await resp.text());
    let json = await resp.json();
    while (json.status === "interaction_processing" && ownsSnapshot()) {
      if (isActive()) {
        setTeamMessageNotice(json.interaction_receipt?.decision?.approved ? "批准决定已生效，正在执行。" : "拒绝决定已生效，正在结算。");
      }
      await new Promise(resolve => window.setTimeout(resolve, 1000));
      if (!ownsSnapshot()) return;
      const settled = await fetch(`${API_BASE}/api/agent/sessions/${encodeURIComponent(sessionId)}/interactions/${encodeURIComponent(item.action_id)}`,
        { credentials: "include" });
      if (!settled.ok) throw new Error("交互决定同步失败，请刷新后重试");
      json = await settled.json();
    }
    const snapshot = agentSessionRuntimeRef.current.get(sessionId);
    if (snapshot?.requestId !== requestId) return;
    if (json.status === "interaction_failed") {
      throw new Error("交互决定已记录，后续执行中断，请查看任务状态。");
    }
    let next: AgentResponse = json;
    let notice = "";
    if (["cancelled", "completed"].includes(json.status) && !json.run_id) {
      if (!snapshot.response) return;
      const remaining = snapshot.response.pending_confirmations.filter(action => action.action_id !== item.action_id);
      const status = remaining.length ? "needs_confirmation" : json.status;
      notice = json.status === "completed" ? "已完成此操作。" : "已拒绝此操作。";
      next = { ...snapshot.response,
        status, execution_status: status, execution: null,
        answer: remaining.length ? snapshot.response.answer : notice,
        pending_confirmations: remaining,
        interaction_receipt: json.interaction_receipt };
    }
    if (!next.run_id || typeof next.answer !== "string" || (next.session_id && next.session_id !== sessionId)) {
      throw new Error("审批结果与当前会话不匹配，请刷新后重试。");
    }
    const index = snapshot.messages.findIndex(message => message.role === "assistant" && (message.runId || message.response?.run_id) === next.run_id);
    const previous = snapshot.messages[index];
    const nextMessage: AgentMessage = { role: "assistant", content: next.answer || (next.follow_up_questions || []).join("\n"),
      response: next, runId: next.run_id, answerReveal: previous?.answerReveal ?? { text: previous?.content ?? "" },
      ...(next.agentEvents ? { agentEvents: next.agentEvents } : {}) };
    const nextMessages = index < 0 ? [...snapshot.messages, nextMessage]
      : snapshot.messages.map((message, i) => i === index ? { ...message, ...nextMessage } : message);
    updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, { messages: nextMessages, response: next });
    if (isActive()) {
      setAgentResponse(next);
      setAgentMessages(nextMessages);
      setTeamMessageNotice(notice);
    }
    void persistAgentConversation(sessionId, nextMessages, next);
  } catch (error) {
    if (ownsSnapshot()) {
      const message = error instanceof Error ? error.message : String(error);
      updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, { error: message });
      if (isActive()) setAgentError(message);
    }
  } finally {
    confirmRequests.current.delete(sessionId);
    if (ownsSnapshot()) {
      updateAgentSessionRuntimeSnapshot(agentSessionRuntimeRef.current, sessionId, { loading: false });
      if (isActive()) setAgentLoading(false);
    }
  }
}, [activeSessionIdRef, agentMessages, agentResponse, agentSessionId, agentSessionRuntimeRef,
  persistAgentConversation, setAgentError, setAgentLoading, setAgentMessages, setAgentResponse]);

const handleAgentFeedback = useCallback(async (messageIndex: number, rating: "up" | "down", reason?: string, messageId?: string, traceId?: string) => {
  const message = agentMessages[messageIndex];
  const stableId = messageId || message?.runId || `${agentSessionId}-${messageIndex}`;
  return sendAgentFeedback(agentSessionId, stableId, rating, message?.content || "", reason, traceId).catch(() => false);
}, [agentMessages, agentSessionId]);

const clearAgentMemory = useCallback(async () => {
  if (!agentSessionId) return;
  await fetch(`${API_BASE}/api/agent/sessions/${agentSessionId}/memory`, { method: "DELETE" }).catch(() => {});
  removeConversationBySessionId(agentSessionId);
  setAgentSessionId("");
  setAgentResponse(null);
  setAgentMessages([]);
  setAgentProgress(initialAgentProgress);
}, [agentSessionId, removeConversationBySessionId, setAgentMessages, setAgentProgress, setAgentResponse, setAgentSessionId]);

  return {
    runAgent,
    handleAgentSubmit,
    stopAgentRun,
    agentStopping: stoppingSessionId === agentSessionId && Boolean(agentSessionId),
    copyAgentMessage,
    submitEditedAgentMessage,
    confirmAgentAction,
    handleAgentFeedback,
    clearAgentMemory,
    webSearchEnabled,
    toggleWebSearch,
    agentAttachmentController,
    workerContinuation,
    clearWorkerContinuation: () => setWorkerContinuation(null),
    teamMessageSending,
    teamMessageNotice,
    teamMessagesEnabled,
    queuedTurns: turnQueue.items,
    queueSending: turnQueue.sending,
    queueActingId: turnQueue.actingId,
    steerQueuedTurn,
    editQueuedTurn: (item: QueuedAgentTurn, message: string) => turnQueue.mutate(item, "edit", { message }),
    openQueuedSideChat: (item: QueuedAgentTurn) => turnQueue.mutate(item, "side-chat"),
    sideChatContext: requestContext,
    cancelQueuedTurn: turnQueue.cancel,
  };
}
