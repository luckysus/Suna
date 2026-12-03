import AgentCanvas from "./canvas/CanvasModule";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Atom,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  FileOutput,
  GitBranch,
  LoaderCircle,
  MessageSquareText,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { AgentRunEvent } from "../../agent/types";
import AnswerRenderer from "../answer/AnswerRenderer";
import {
  isPublicAgentEvent,
  partitionAgentTimelineAtCanvas,
  reconcileAgentTimelineSnapshot,
  visibleAgentTraceSteps,
  type AgentTraceStep,
  type AgentTimelineSnapshot,
} from "../../utils/agentTimeline";

type AgentTimelineProps = {
  agentEvents: AgentRunEvent[];
  finalAnswerVisible?: boolean;
  finalAnswer?: string;
  sessionId?: string;
  renderInstruction?: (messageId: string) => React.ReactNode;
};

const terminal = new Set(["completed", "failed", "blocked", "cancelled", "timeout", "error", "needs_clarification"]);

function statusLabel(status: string) {
  if (status === "completed") return "已完成";
  if (status === "failed") return "失败";
  if (status === "timeout") return "超时";
  if (status === "error") return "失败";
  if (status === "blocked") return "已阻塞";
  if (status === "needs_clarification") return "待补充";
  return "进行中";
}

function phaseIcon(phase: string) {
  if (phase.includes("tool")) return <Wrench size={14} aria-hidden="true" />;
  if (phase.includes("verification")) return <ShieldCheck size={14} aria-hidden="true" />;
  if (phase.includes("synthesis") || phase.includes("answer")) return <FileOutput size={14} aria-hidden="true" />;
  if (phase.includes("reasoning") || phase.includes("message")) return <MessageSquareText size={14} aria-hidden="true" />;
  if (phase.includes("agent") || phase.includes("delegation")) return <Bot size={14} aria-hidden="true" />;
  return <GitBranch size={14} aria-hidden="true" />;
}

import WikiReferences from "./WikiReferences";

function statusIcon(status: string) {
  if (status === "completed") return <CheckCircle2 size={13} aria-hidden="true" />;
  if (["failed", "blocked", "timeout", "error"].includes(status)) return <AlertCircle size={13} aria-hidden="true" />;
  if (status === "running") return <LoaderCircle size={13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" />;
  return <CircleDashed size={13} aria-hidden="true" />;
}

function statusClass(status: string) {
  if (status === "completed") return "text-emerald-700";
  if (["failed", "blocked", "timeout", "error"].includes(status)) return "text-red-700";
  if (status === "needs_clarification") return "text-amber-700";
  return "text-sky-700";
}

function stepStatusLabel(step: { label: string; phase: string; status: string }) {
  if (step.label === "Thought" || step.phase === "reasoning") {
    return step.status === "completed" ? "已思考" : "正在思考";
  }
  return statusLabel(step.status);
}

function shouldShowStepStatus(step: { label: string; phase: string; status: string }) {
  if (step.status === "failed" || step.status === "blocked" || step.status === "needs_clarification") return true;
  return step.label.startsWith("子智能体") || step.label === "校验" || step.label === "Thought";
}

function sameStep(left: AgentTraceStep, right: AgentTraceStep) {
  return left.id === right.id
    && left.label === right.label
    && left.title === right.title
    && left.detail === right.detail
    && left.status === right.status
    && left.phase === right.phase
    && left.wikiReferences === right.wikiReferences
    && left.thoughtStatusLabel === right.thoughtStatusLabel;
}

const ThoughtStep = memo(function ThoughtStep({ step }: { step: AgentTraceStep }) {
  const completed = Boolean(step.thoughtCompleted) || terminal.has(step.status);
  const [open, setOpen] = useState(() => !completed);

  useEffect(() => {
    if (Boolean(step.thoughtCompleted) || terminal.has(step.status)) setOpen(false);
  }, [step.thoughtCompleted, step.status]);

  const statusText = step.thoughtStatusLabel
    || (step.status === "completed" ? "已思考" : "正在思考");

  return (
    <div className="min-w-0 rounded-md px-1 py-1.5">
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-[17px]">
          <button
            type="button"
            onClick={() => setOpen(value => !value)}
            className={`inline-flex items-center gap-1 rounded-sm px-1 py-0.5 text-[17px] transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] ${statusClass(step.status)}`}
            aria-expanded={open}
            aria-label={open ? "收起本轮思考" : "展开本轮思考"}
          >
            <Atom size={14} className="text-[#cc785c]" aria-hidden="true" />
            <span>{statusText}</span>
            {open ? <ChevronDown size={14} className="text-[#a89684]" aria-hidden="true" /> : <ChevronRight size={14} className="text-[#a89684]" aria-hidden="true" />}
          </button>
        </div>
        {open ? (
          <div className="mt-1 whitespace-pre-wrap break-words text-[17px] leading-relaxed text-slate-700">{step.detail}</div>
        ) : null}
      </div>
    </div>
  );
}, (prev, next) => sameStep(prev.step, next.step));

const TraceStepRow = memo(function TraceStepRow({ step }: { step: AgentTraceStep }) {
  const isToolState = Boolean(step.toolCallKey);
  const isToolRunning = isToolState && step.status === "running";
  return (
    <div className="flex min-w-0 gap-2.5 rounded-md px-1 py-1.5">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#eadfd2] bg-[#fffaf3] text-[#cc785c]">
        {phaseIcon(step.phase)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[17px]">
          <span className={`font-semibold ${isToolRunning ? "agent-tool-active-label" : "text-[#6f6258]"}`}>{step.label}</span>
          {!isToolState && step.title && step.title !== step.label ? <span className={`font-medium ${isToolRunning ? "agent-tool-active-label" : "text-[#4a3f35]"}`}>{step.title}</span> : null}
          {shouldShowStepStatus(step) ? (
            <span className={`inline-flex items-center gap-1 ${statusClass(step.status)}`}>
              {statusIcon(step.status)}
              {stepStatusLabel(step)}
            </span>
          ) : null}
        </div>
        {!isToolState && <div className="mt-1 whitespace-pre-wrap break-words text-[17px] leading-relaxed text-slate-700">{step.detail}</div>}
        {!!step.wikiReferences?.length && <WikiReferences references={step.wikiReferences}/>}
      </div>
    </div>
  );
}, (prev, next) => sameStep(prev.step, next.step));

const AssistantContentStep = memo(function AssistantContentStep({ step }: { step: AgentTraceStep }) {
  return (
    <div className="ai-markdown-body px-1 py-1.5 break-words text-[17px] leading-relaxed text-slate-700">
      <AnswerRenderer answer={step.detail} literatureResults={[]} streaming={step.status === "running"} />
    </div>
  );
}, (prev, next) => sameStep(prev.step, next.step));

const AgentTimeline = memo(function AgentTimeline({ agentEvents, sessionId, finalAnswer, finalAnswerVisible = Boolean(finalAnswer?.trim()), renderInstruction }: AgentTimelineProps) {
  const liveSnapshotRef = useRef<AgentTimelineSnapshot | null>(null);
  const publicEvents = useMemo(() => agentEvents.filter(isPublicAgentEvent), [agentEvents]);
  const snapshot = useMemo(() => {
    const next = reconcileAgentTimelineSnapshot(liveSnapshotRef.current, publicEvents);
    liveSnapshotRef.current = next;
    return next;
  }, [publicEvents]);
  const visibleSteps = useMemo(
    () => visibleAgentTraceSteps(publicEvents, snapshot.traceSteps, finalAnswerVisible),
    [publicEvents, snapshot.traceSteps, finalAnswerVisible],
  );
  const canvasTimeline = useMemo(
    () => partitionAgentTimelineAtCanvas(publicEvents, visibleSteps),
    [publicEvents, visibleSteps],
  );
  const renderStep = (step: AgentTraceStep) => (
    step.instructionId ? <div key={step.id} data-agent-instruction={step.instructionId} className="py-3">
      {renderInstruction?.(step.instructionId) ?? <div className="flex justify-end"><div className="max-w-[76%] rounded-2xl rounded-tr-md bg-[#4f382a] px-4 py-3 text-base leading-relaxed text-white whitespace-pre-wrap break-words">{step.detail}</div></div>}
    </div> : step.label === "Thought" ? <ThoughtStep key={step.id} step={step} />
      : step.phase === "assistant_message" ? <AssistantContentStep key={step.id} step={step} />
        : <TraceStepRow key={step.id} step={step} />
  );
  return <>
    <div className="space-y-2" data-agent-timeline-before-canvas>
      {canvasTimeline.before.map(renderStep)}
    </div>
    <AgentCanvas events={publicEvents} sessionId={sessionId} finalAnswer={finalAnswer} />
    {canvasTimeline.after.length ? (
      <div className="mt-3 space-y-2" data-agent-timeline-after-canvas>
        {canvasTimeline.after.map(renderStep)}
      </div>
    ) : null}
  </>;
});

export default AgentTimeline;
