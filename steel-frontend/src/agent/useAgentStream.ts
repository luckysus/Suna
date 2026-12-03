import { useCallback, useRef, useState } from "react";
import type { AgentProgressStepKey } from "./AgentProgressBar";
import { AGENT_PROGRESS_ORDER, buildAgentProgress, progressFromWorkflowNode } from "./AgentProgressBar";
import type { ActiveTool, AgentMessage, AgentPageContext, AgentQuestionOrigin, AgentResponse, AgentSSEPayload, ToolProgressEvent } from "./types";
import { createClientRequestId } from "../services/requestId";
import {emitKnowledgeChanges} from '../services/knowledgeChanges';
import { parseSsePayloads, scheduleNonVisualTask, yieldToBrowser } from "../utils/agentSse";
import { isTerminalAgentRunEvent } from "../utils/agentRunRecovery";

export interface AgentStreamCallbacks {
  onProgressChange: (updater: (prev: ReturnType<typeof buildAgentProgress>) => ReturnType<typeof buildAgentProgress>) => void;
  onResponseChange: (updater: (prev: AgentResponse | null) => AgentResponse | null) => void;
  onMessagesChange: (updater: (prev: AgentMessage[]) => AgentMessage[]) => void;
  onLoadingChange: (loading: boolean) => void;
  onSessionIdChange: (sessionId: string) => void;
  onError: (error: string) => void;
  onFinalResponse: (response: AgentResponse) => void;
}

export interface AgentStreamRequest {
  client_request_id?: string;
  session_id?: string;
  message: string;
  context: Record<string, unknown>;
  question_origin?: AgentQuestionOrigin;
  page_context?: AgentPageContext;
  assistant?: {page_access: boolean; model_id: string | null; mode: 'read_only' | 'confirm' | 'auto_write'};
  resume_action_id?: string;
  resume_approved?: boolean;
}

export interface UseAgentStreamReturn {
  sendStream: (apiBase: string, requestBody: AgentStreamRequest, baseMessages?: AgentMessage[], userMessage?: AgentMessage | null) => Promise<void>;
  abortStream: () => void;
  isAborted: () => boolean;
  /** P0-3: 取消当前运行（调用后端取消接口 + 中断 SSE） */
  cancelRun: () => Promise<void>;
  /** 是否正在流式传输 */
  isStreaming: boolean;
  /** P0-1: 当前活跃工具状态 */
  activeTool: ActiveTool | null;
  /** P1-1: 当前重试次数 */
  retryCount: number;
}

/** P1-1: 最大重试次数 */
const MAX_RETRIES = 3;
/** P1-1: 指数退避延迟（毫秒） */
const RETRY_DELAYS = [500, 1500, 4000];

/**
 * P1-1: 判断错误是否可重试
 * 网络错误、502、503、504、超时均视为可重试
 */
function isRetryableError(error: unknown): boolean {
  // 中止错误不可重试
  if (error instanceof DOMException && error.name === "AbortError") return false;
  if (error instanceof Error && error.name === "AbortError") return false;
  // TypeError 通常是网络错误（Failed to fetch）
  if (error instanceof TypeError) return true;
  if (error instanceof Error) {
    const status = (error as unknown as { status?: number }).status;
    if (status === 502 || status === 503 || status === 504) return true;
    const msg = error.message.toLowerCase();
    if (msg.includes("timeout") || msg.includes("timed out")) return true;
    if (msg.includes("network") || msg.includes("failed to fetch")) return true;
    if (msg.includes("load failed")) return true;
  }
  return false;
}

/**
 * Custom hook encapsulating the SSE streaming logic for the agent chat.
 * Handles fetch + ReadableStream parsing, SSE event splitting, and event type dispatching.
 */
export function useAgentStream(callbacks: AgentStreamCallbacks): UseAgentStreamReturn {
  const abortControllerRef = useRef<AbortController | null>(null);
  /** P0-3: 当前运行的 run_id */
  const currentRunIdRef = useRef<string | null>(null);
  /** P0-3: 记录 apiBase 供 cancelRun 使用 */
  const apiBaseRef = useRef<string>("");

  // P0-1: 工具进度展示
  const [activeTool, setActiveTool] = useState<ActiveTool | null>(null);
  // P1-1: 重试计数
  const [retryCount, setRetryCount] = useState(0);
  // 流式状态
  const [isStreaming, setIsStreaming] = useState(false);

  const abortStream = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const isAborted = useCallback(() => {
    return abortControllerRef.current?.signal.aborted ?? false;
  }, []);

  // P0-3: 取消当前运行
  const cancelRun = useCallback(async () => {
    const runId = currentRunIdRef.current;
    const apiBase = apiBaseRef.current;
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setActiveTool(null);
    if (runId) {
      try {
        await fetch(`${apiBase}/api/agent/runs/${runId}/cancel`, { method: "POST" });
      } catch (e) {
        console.error("Cancel failed:", e);
      }
    }
  }, []);

  const sendStream = useCallback(async (
    apiBase: string,
    requestBody: AgentStreamRequest,
    baseMessages?: AgentMessage[],
    userMessage?: AgentMessage | null,
  ) => {
    const requestWithId: AgentStreamRequest = requestBody.client_request_id
      ? requestBody
      : { ...requestBody, client_request_id: createClientRequestId() };
    const controller = new AbortController();
    abortControllerRef.current = controller;
    currentRunIdRef.current = null;
    apiBaseRef.current = apiBase;

    // 重置状态
    setIsStreaming(true);
    setActiveTool(null);
    setRetryCount(0);

    callbacks.onLoadingChange(true);
    callbacks.onError("");
    callbacks.onResponseChange(() => null);
    callbacks.onProgressChange(() => buildAgentProgress("analysis", "正在分析问题...", "direct"));

    if (userMessage) {
      callbacks.onMessagesChange(prev => [...(baseMessages ?? prev), userMessage]);
    }
    let hasReceivedStreamPayload = false;
    let answerProgressShown = false;
    let finalResponseCommitted = false;
    const answerReveal = { text: "" };

    const appendFinalResponse = (json: AgentResponse) => {
      if (finalResponseCommitted || controller.signal.aborted) return;
      finalResponseCommitted = true;
      json = {
        ...json,
        client_request_id: json.client_request_id || requestWithId.client_request_id || null,
      };
      callbacks.onResponseChange(() => json);
      callbacks.onSessionIdChange(json.session_id);
      callbacks.onMessagesChange(prev => {
        const workingMessages = baseMessages && userMessage ? [...baseMessages, userMessage] : prev;
        const nextMessages = [...workingMessages];
        const finalMessage: AgentMessage = {
          role: "assistant",
          content: json.answer || json.follow_up_questions.join("\n"),
          answerReveal,
          response: json,
        };
        if (nextMessages[nextMessages.length - 1]?.role === "assistant") {
          nextMessages[nextMessages.length - 1] = finalMessage;
        } else {
          nextMessages.push(finalMessage);
        }
        return nextMessages;
      });
      callbacks.onFinalResponse(json);
      for (const call of json.tool_calls || []) if (call.status === 'completed') emitKnowledgeChanges(call.call_id, call.metadata?.knowledge_changes);
    };

    /**
     * 内部流式处理函数（可重试）
     * 每次调用都会重新发起 fetch + SSE 读取
     */
    const streamMessage = async (): Promise<void> => {
      const streamResp = await fetch(`${apiBase}/api/agent/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestWithId),
        signal: controller.signal,
      });
      if (!streamResp.ok || !streamResp.body) {
        const err = new Error(await streamResp.text());
        (err as unknown as { status?: number }).status = streamResp.status;
        throw err;
      }

      const reader = streamResp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedAnswer = "";
      let hasAgentMessage = false;
      let finalResponse: AgentResponse | null = null;
      let pendingAnswerText = "";
      let answerTextComplete = false;
      let answerCancel: (() => void) | null = null;

      const flushPendingAnswer = () => {
        if (finalResponseCommitted) {
          pendingAnswerText = "";
          answerCancel = null;
          return;
        }
        answerCancel = null;
        if (!pendingAnswerText && !hasAgentMessage) return;
        const textPatch = { content: pendingAnswerText, answerTextComplete, answerReveal };
        callbacks.onMessagesChange(prev => {
          const nextMessages = [...prev];
          // 如果最后一条已经是 agent 消息（包括重试残留），直接替换内容
          if (nextMessages[nextMessages.length - 1]?.role === "assistant") {
            nextMessages[nextMessages.length - 1] = { ...nextMessages[nextMessages.length - 1], ...textPatch };
            hasAgentMessage = true;
          } else {
            nextMessages.push({ role: "assistant", ...textPatch });
            hasAgentMessage = true;
          }
          return nextMessages;
        });
      };

      const markAnswerStarted = () => {
        if (answerProgressShown) return;
        answerProgressShown = true;
        callbacks.onLoadingChange(false);
        callbacks.onProgressChange(prev => buildAgentProgress("answer", "正在流式生成回答...", prev.mode));
      };

      const appendDelta = (delta: string, replace = false) => {
        if ((!delta && !replace) || finalResponseCommitted) return;
        streamedAnswer = replace ? delta : streamedAnswer + delta;
        pendingAnswerText = streamedAnswer;
        answerTextComplete = false;
        markAnswerStarted();
        if (answerCancel === null) {
          answerCancel = scheduleNonVisualTask(flushPendingAnswer);
        }
      };

      const handlePayload = (payload: AgentSSEPayload) => {
        if (payload?.type && payload.type !== "heartbeat") {
          hasReceivedStreamPayload = true;
        }
        if (payload.type === "started") {
          // P0-3: 记录当前 run_id
          const runId = payload.run_id as string | undefined;
          if (runId) currentRunIdRef.current = runId;
          callbacks.onProgressChange(() => ({ ...buildAgentProgress("analysis", "", "direct"), active: false, statusText: "" }));
        }
        if (payload.type === "heartbeat") return;
        // The final snapshot contains the complete result; this surface does not render the event timeline.
        if (payload.type === "event_gap") return;
        if (payload.type === "interaction_settled") {
          throw new Error(String(payload.message || "该问题已有生效的回答，请刷新当前会话查看。"));
        }
        if (payload.type === "agent_event" && payload.event) {
          const event = payload.event as import("./types").AgentRunEvent;
          if (event.status === 'completed') emitKnowledgeChanges(String(event.payload_summary?.knowledge_change_id || ''), event.payload_summary?.knowledge_changes);
          if (isTerminalAgentRunEvent(event)) {
            setActiveTool(null);
            callbacks.onLoadingChange(false);
            callbacks.onProgressChange(prev => ({
              ...prev,
              active: false,
              statusText: event.status === "needs_confirmation" ? "等待用户确认" : event.status === "completed" ? "已完成" : "运行已结束",
            }));
          }
          return;
        }
        if (payload.type === "tool_progress") {
          // P0-1: 工具进度展示
          const toolEvent = payload as unknown as ToolProgressEvent;
          const toolStatus = toolEvent.status;
          const toolName = toolEvent.tool_name;
          const toolElapsed = toolEvent.elapsed;
          const toolMessage = toolEvent.message;

          if (toolStatus === "started") {
            setActiveTool({ name: toolName, status: toolStatus, elapsed: toolElapsed });
          } else if (toolStatus === "running") {
            setActiveTool(prev => prev
              ? { ...prev, status: toolStatus, elapsed: toolElapsed }
              : { name: toolName, status: toolStatus, elapsed: toolElapsed });
          } else if (toolStatus === "completed" || toolStatus === "error") {
            setActiveTool(null);
          }

          callbacks.onProgressChange(() => buildAgentProgress("retrieval", toolMessage || "工具执行中...", "workflow"));
          return;
        }
        if (payload.type === "direct_stream") {
          callbacks.onProgressChange(prev => ({ ...prev, active: false, mode: "direct" as const, statusText: "" }));
        }
        if (payload.type === "workflow" && payload.workflow) {
          callbacks.onResponseChange(prev => prev ? { ...prev, workflow: payload.workflow as AgentResponse["workflow"] } : prev);
          callbacks.onProgressChange(() => buildAgentProgress("intent", "已进入智能体工作流...", "workflow"));
        }
        if (payload.type === "workflow_progress") {
          const step = (AGENT_PROGRESS_ORDER as readonly string[]).includes(payload.step as string)
            ? (payload.step as AgentProgressStepKey)
            : "organize";
          callbacks.onProgressChange(() => buildAgentProgress(step, (payload.message as string) || "正在推进智能体工作流...", "workflow"));
        }
        if (payload.type === "node_completed" && payload.node) {
          const node = payload.node as { type?: string; outputs_summary?: string };
          const next = progressFromWorkflowNode(String(node.type || ""));
          callbacks.onProgressChange(() => buildAgentProgress(next.step, node.outputs_summary || next.text, "workflow"));
        }
        if (payload.type === "plan") {
          callbacks.onProgressChange(() => buildAgentProgress("intent", "已生成执行计划...", "workflow"));
        }
        if (payload.type === "evidence") {
          const count = Array.isArray(payload.evidence) ? payload.evidence.length : 0;
          callbacks.onProgressChange(() => buildAgentProgress("organize", count ? `已整理 ${count} 条证据，正在生成回答...` : "未检索到证据，正在整理回答边界...", "workflow"));
        }
        if (payload.type === "answer_delta") {
          if (finalResponseCommitted) return;
          appendDelta(String(payload.delta || ""), payload.replace === true);
        }
        if (payload.type === "answer_done" && !finalResponseCommitted) {
          answerTextComplete = true;
          answerCancel?.();
          flushPendingAnswer();
          callbacks.onProgressChange(() => buildAgentProgress("answer", "回答生成完成，正在收尾...", "workflow"));
        }
        if (payload.type === "final" && payload.response) {
          finalResponse = {
            ...(payload.response as AgentResponse),
            trace_id: String(payload.trace_id || (payload.response as AgentResponse).trace_id || "") || null,
            client_request_id: (payload.response as AgentResponse).client_request_id || requestWithId.client_request_id || null,
          };
          // P0-3: 记录最终 run_id
          if (finalResponse.run_id) currentRunIdRef.current = finalResponse.run_id;
          appendFinalResponse(finalResponse);
          callbacks.onProgressChange(prev => ({
            ...prev,
            active: false,
            completed: AGENT_PROGRESS_ORDER,
            current: "answer" as AgentProgressStepKey,
            statusText: finalResponse?.status === "completed" ? "已完成" : "运行失败",
          }));
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parsed = parseSsePayloads(buffer);
        buffer = parsed.remainder;
        for (const [index, payload] of parsed.payloads.entries()) {
          handlePayload(payload as AgentSSEPayload);
          if (index < parsed.payloads.length - 1) await yieldToBrowser();
        }
      }
      buffer += decoder.decode();
      const trailing = parseSsePayloads(buffer, true);
      for (const [index, payload] of trailing.payloads.entries()) {
        handlePayload(payload as AgentSSEPayload);
        if (index < trailing.payloads.length - 1) await yieldToBrowser();
      }
      if (!finalResponse) throw new Error("智能体流式响应没有返回最终结果。");
    };

    /**
     * P1-1: 指数退避重试
     * 在可重试错误下自动重试，最多 MAX_RETRIES 次
     */
    const streamWithRetry = async (retries = 0): Promise<void> => {
      try {
        await streamMessage();
      } catch (error) {
        // 中止错误不重试，直接抛出
        const isAbort = (error instanceof DOMException && error.name === "AbortError") ||
                        (error instanceof Error && error.name === "AbortError");
        if (isAbort) throw error;

        if (hasReceivedStreamPayload) {
          throw error;
        }

        if (retries < MAX_RETRIES && isRetryableError(error)) {
          setRetryCount(retries + 1);
          callbacks.onProgressChange(prev => ({
            ...prev,
            statusText: `正在重试...（第 ${retries + 1} 次）`,
          }));
          await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[retries]));
          return streamWithRetry(retries + 1);
        }
        throw error;
      }
    };

    /**
     * Fallback: 非流式接口
     */
    const fallbackChat = async (): Promise<void> => {
      const resp = await fetch(`${apiBase}/api/agent/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestWithId),
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error(await resp.text());
      appendFinalResponse(await resp.json() as AgentResponse);
    };

    try {
      await streamWithRetry();
    } catch (err: any) {
      // 中止错误直接返回
      if (err?.name === "AbortError") {
        callbacks.onProgressChange(prev => ({ ...prev, active: false }));
        return;
      }
      if (hasReceivedStreamPayload) {
        callbacks.onError(err.message || String(err));
        callbacks.onProgressChange(prev => ({ ...prev, active: false, statusText: "流式连接已中断，已保留已收到的内容" }));
        return;
      }
      // 只有完全没有收到 SSE 载荷时才尝试 fallback
      try {
        await fallbackChat();
      } catch (fallbackErr: any) {
        callbacks.onError(fallbackErr.message || err.message || String(fallbackErr));
        callbacks.onProgressChange(prev => ({ ...prev, active: false }));
      }
    } finally {
      setIsStreaming(false);
      setActiveTool(null);
      callbacks.onLoadingChange(false);
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
    }
  }, [callbacks]);

  return { sendStream, abortStream, isAborted, cancelRun, isStreaming, activeTool, retryCount };
}
