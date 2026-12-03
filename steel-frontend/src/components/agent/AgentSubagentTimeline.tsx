import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  Bot,
  CheckCircle2,
  CircleDashed,
  Clock3,
  ExternalLink,
  FileOutput,
  GitBranch,
  LoaderCircle,
  MessageSquareText,
  PanelRightClose,
  RotateCw,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";
import type { AgentRunEvent } from "../../agent/types";
import { useFollowLatestScroll } from "../../hooks/useAgentScroll";
import { displayToolName, reduceAgentEvents } from "../../utils/agentTimeline";

type AgentSubagentTimelineProps = {
  events: AgentRunEvent[];
  className?: string;
};

type TaskSummary = {
  taskId: string;
  actorName: string;
  events: AgentRunEvent[];
  rawEventCount: number;
  status: string;
  startedAt: string;
  endedAt?: string;
  latest: AgentRunEvent;
};

const TERMINAL_STATUSES = new Set(["completed", "failed", "blocked", "cancelled", "needs_clarification"]);

function statusLabel(status: string) {
  if (status === "completed") return "已完成";
  if (status === "failed") return "失败";
  if (status === "blocked") return "已阻塞";
  if (status === "needs_clarification") return "待补充";
  if (status === "cancelled") return "已取消";
  if (status === "queued") return "已排队";
  return "正在处理";
}

function statusClass(status: string) {
  if (status === "completed") return "text-emerald-700";
  if (status === "failed" || status === "blocked") return "text-red-700";
  if (status === "needs_clarification") return "text-amber-700";
  return "text-sky-700";
}

function StatusIcon({ status, size = 14 }: { status: string; size?: number }) {
  if (status === "completed") return <CheckCircle2 size={size} />;
  if (status === "failed" || status === "blocked") return <AlertCircle size={size} />;
  if (status === "needs_clarification") return <MessageSquareText size={size} />;
  if (status === "running" || status === "in_progress") {
    return <LoaderCircle size={size} className="animate-spin" />;
  }
  return <CircleDashed size={size} />;
}

function phaseIcon(phase: string) {
  if (phase.includes("tool")) return <Wrench size={14} />;
  if (phase.includes("verification")) return <ShieldCheck size={14} />;
  if (phase.includes("synthesis") || phase.includes("answer")) return <FileOutput size={14} />;
  if (phase.includes("delegation") || phase.includes("agent")) return <Bot size={14} />;
  if (phase.includes("reasoning")) return <MessageSquareText size={14} />;
  return <GitBranch size={14} />;
}

function isSupervisorEvent(event: Pick<AgentRunEvent, "actor_type" | "actor_id" | "actor_name">) {
  return event.actor_type === "supervisor" || event.actor_id === "supervisor" || event.actor_name === "主智能体";
}

function isSubagentEvent(event: AgentRunEvent) {
  return (event.actor_type === "agent" || event.actor_type === "subagent") && !isSupervisorEvent(event);
}

function toTime(value: string | undefined) {
  if (!value) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function durationText(startedAt: string, endedAt: string | undefined, now: number) {
  const start = toTime(startedAt);
  if (!start) return "";
  const end = endedAt ? toTime(endedAt) : now;
  const duration = Math.max(0, end - start);
  if (duration < 1000) return "<1 秒";
  if (duration < 60000) return `${Math.round(duration / 1000)} 秒`;
  return `${Math.floor(duration / 60000)} 分 ${Math.round((duration % 60000) / 1000)} 秒`;
}

function compactPayload(payload: Record<string, unknown> | undefined) {
  if (!payload) return "";
  const blocked = /key|token|secret|password|prompt|credential/i;
  const entries = Object.entries(payload)
    .filter(([key, value]) => !blocked.test(key) && value !== null && value !== undefined && value !== "")
    .slice(0, 5)
    .map(([key, value]) => {
      const rendered = typeof value === "string" ? value : JSON.stringify(value);
      return `${key}: ${String(rendered).slice(0, 180)}`;
    });
  return entries.join("；");
}

function buildTaskSummaries(events: AgentRunEvent[]) {
  const grouped = new Map<string, AgentRunEvent[]>();
  for (const event of events) {
    if (!event.task_id) continue;
    const current = grouped.get(event.task_id) ?? [];
    current.push(event);
    grouped.set(event.task_id, current);
  }

  return [...grouped.entries()]
    .map(([taskId, taskEvents]): TaskSummary | null => {
      const ordered = [...taskEvents].sort((a, b) => a.seq - b.seq);
      const subagentEvent = ordered.find(isSubagentEvent);
      if (!subagentEvent) return null;
      const latest = ordered[ordered.length - 1];
      const displayEvents = reduceAgentEvents(ordered);
      const terminal = [...ordered].reverse().find(event => (
        isSubagentEvent(event)
        && TERMINAL_STATUSES.has(event.status)
        && (event.phase === "agent_synthesis" || event.phase === "run_completed" || event.phase === "error")
      ));
      const status = terminal?.status
        ?? (latest.status === "failed" || latest.status === "blocked" || latest.status === "needs_clarification" ? latest.status : "running");
      return {
        taskId,
        actorName: subagentEvent.actor_name || ordered[0].actor_name || "子智能体",
        events: displayEvents,
        rawEventCount: ordered.length,
        status,
        startedAt: ordered[0].timestamp,
        endedAt: terminal?.timestamp,
        latest,
      };
    })
    .filter((task): task is TaskSummary => Boolean(task))
    .sort((a, b) => a.events[0].seq - b.events[0].seq);
}

function eventDetail(event: AgentRunEvent) {
  const detail = event.detail?.trim();
  const payload = compactPayload(event.payload_summary);
  if (detail && payload && !detail.includes(payload)) return `${detail}；${payload}`;
  return detail || payload || event.title;
}

export default function AgentSubagentTimeline({ events, className = "" }: AgentSubagentTimelineProps) {
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const tasks = useMemo(() => buildTaskSummaries(events), [events]);
  const activeTask = tasks.find(task => task.taskId === activeTaskId) ?? null;
  const detailScroll = useFollowLatestScroll({
    enabled: Boolean(activeTask),
    resetKey: activeTask?.taskId ?? null,
    contentVersion: activeTask?.events ?? null,
  });

  const hasActiveTask = tasks.some(task => !task.endedAt && !TERMINAL_STATUSES.has(task.status));
  useEffect(() => {
    if (!hasActiveTask) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveTask]);

  useEffect(() => {
    if (!activeTaskId) return;
    if (!activeTask) setActiveTaskId(null);
  }, [activeTask, activeTaskId]);

  useEffect(() => {
    if (!activeTaskId) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveTaskId(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [activeTaskId]);

  if (!tasks.length) return null;

  return (
    <>
      <div className={`mt-3 border-t border-[#ece8e3] pt-3 ${className}`}>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#8b8b8b]">
          <Bot size={13} />
          子智能体任务
        </div>
        <div className="space-y-2">
          {tasks.map(task => (
            <button
              key={task.taskId}
              type="button"
              onClick={() => setActiveTaskId(task.taskId)}
              className="flex w-full min-w-0 items-start gap-3 rounded-lg border border-[#eadfd2] bg-[#fffaf3] px-3 py-2.5 text-left transition-colors hover:border-[#cc785c]/50 hover:bg-[#f7efe5]"
              data-agent-subagent-task={task.taskId}
              title={`查看 ${task.actorName} 的完整执行详情`}
            >
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#f0e5da] text-[#cc785c]">
                <Bot size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="truncate text-sm font-semibold text-[#4a3f35]">{task.actorName}</span>
                  <span className={`inline-flex items-center gap-1 text-xs font-medium ${statusClass(task.status)}`}>
                    <StatusIcon status={task.status} size={12} />
                    {statusLabel(task.status)}
                  </span>
                </span>
                <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-[#8b8b8b]">
                  <Clock3 size={12} />
                  {durationText(task.startedAt, task.endedAt, now)}
                  <span className="truncate">· {eventDetail(task.latest)}</span>
                </span>
              </span>
              <ExternalLink size={14} className="mt-1 shrink-0 text-[#a89684]" />
            </button>
          ))}
        </div>
      </div>

      {activeTask ? (
        <div className="fixed inset-0 z-50" role="presentation">
          <button
            type="button"
            aria-label="关闭子智能体详情"
            onClick={() => setActiveTaskId(null)}
            className="absolute inset-0 cursor-default bg-black/20"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`${activeTask.actorName}执行详情`}
            className="absolute right-0 top-0 flex h-full w-[min(520px,100vw)] flex-col border-l border-[#e3d7ca] bg-[#fffaf3] text-[#2b2118] shadow-2xl max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:h-[min(88vh,760px)] max-md:w-full max-md:rounded-t-2xl max-md:border-l-0 max-md:border-t"
          >
            <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#eadfd2] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-base font-semibold">
                  <Bot size={18} className="text-[#cc785c]" />
                  <span className="truncate">{activeTask.actorName}</span>
                </div>
                <div className={`mt-1 flex items-center gap-1.5 text-xs font-medium ${statusClass(activeTask.status)}`}>
                  <StatusIcon status={activeTask.status} size={13} />
                  {statusLabel(activeTask.status)}
                  <span className="text-[#a89684]">·</span>
                  <Clock3 size={12} />
                  {durationText(activeTask.startedAt, activeTask.endedAt, now)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTaskId(null)}
                aria-label="关闭子智能体详情"
                title="关闭"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#8b8b8b] transition-colors hover:bg-[#f7efe5] hover:text-[#2b2118]"
              >
                <X size={18} />
              </button>
            </header>
            <div className="relative min-h-0 flex-1">
              <div ref={detailScroll.containerRef} className="h-full overflow-y-auto px-5 py-4">
                <div className="relative space-y-3">
                {activeTask.events.map(event => (
                  <div key={event.event_id} className="relative flex gap-3">
                    <div className="relative flex w-5 shrink-0 justify-center">
                      <span className="z-10 mt-1 flex h-5 w-5 items-center justify-center rounded-full border border-[#eadfd2] bg-[#fffaf3] text-[#cc785c]">
                        {phaseIcon(event.phase)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 border-b border-[#f0ede9] pb-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-semibold text-[#4a3f35]">{event.title || event.phase}</span>
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${statusClass(event.status)}`}>
                          <StatusIcon status={event.status} size={12} />
                          {statusLabel(event.status)}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#a89684]">
                        {event.actor_name}
                        {event.tool_name ? ` · ${displayToolName(event.tool_name)}` : ""}
                        {event.timestamp ? ` · ${new Date(event.timestamp).toLocaleTimeString()}` : ""}
                      </div>
                      <div className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-[#6f6258]">
                        {eventDetail(event)}
                      </div>
                      {event.reasoning_channel ? (
                        <div className="mt-2 rounded-md bg-[#f7efe5] px-2.5 py-2 text-xs text-[#8b6f5c]">
                          思考通道：{event.reasoning_channel}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
                </div>
              </div>
              {!detailScroll.isFollowingLatest && !activeTask.endedAt && !TERMINAL_STATUSES.has(activeTask.status) ? (
                <button
                  type="button"
                  onClick={detailScroll.followLatest}
                  className="group absolute bottom-4 left-1/2 z-10 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full bg-[#fffaf3] text-[#6f6258] shadow-lg ring-1 ring-[#e3d7ca] transition-colors hover:bg-[#f7efe5] hover:text-[#2b2118]"
                  aria-label="回到最新内容"
                  title="回到最新内容"
                >
                  <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full border border-transparent border-r-[#cc785c]/45 border-t-[#cc785c] animate-spin" />
                  <ArrowDown size={18} className="relative" />
                </button>
              ) : null}
            </div>
            <footer className="flex shrink-0 items-center gap-2 border-t border-[#eadfd2] px-5 py-3 text-xs text-[#8b8b8b]">
              <RotateCw size={13} />
              <span>共 {activeTask.rawEventCount} 个真实事件</span>
              <span className="ml-auto font-mono">{activeTask.taskId}</span>
              <PanelRightClose size={14} />
            </footer>
          </aside>
        </div>
      ) : null}
    </>
  );
}
