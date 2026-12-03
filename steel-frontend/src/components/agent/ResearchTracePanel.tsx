import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  GitBranch,
  ListChecks,
  ShieldAlert,
} from "lucide-react";
import type { AgentResearchSnapshot } from "../../agent/types";

const AGENT_LABELS: Record<string, string> = {
  literature_evidence: "文献与证据",
  experiment_data: "实验与数据",
  materials_design: "材料设计",
  process_optimization: "工艺优化",
};

const STATUS_LABELS: Record<string, string> = {
  planning: "规划中",
  running: "执行中",
  waiting_input: "等待补充",
  verifying: "验证中",
  replanning: "重规划中",
  completed: "已完成",
  blocked: "已阻塞",
  failed: "失败",
  pending: "待执行",
};

function statusClass(status: string) {
  if (status === "completed") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "blocked" || status === "failed") return "border-red-200 bg-red-50 text-red-700";
  if (status === "waiting_input") return "border-amber-200 bg-amber-50 text-amber-700";
  return "border-sky-200 bg-sky-50 text-sky-700";
}

const TODO_STATUS_LABELS: Record<string, string> = {
  pending: "待办",
  in_progress: "进行中",
  completed: "已完成",
  blocked: "受阻",
};

function todoDotClass(status: string) {
  if (status === "completed") return "bg-emerald-500";
  if (status === "in_progress") return "bg-sky-500";
  if (status === "blocked") return "bg-red-500";
  return "bg-[#c9bbab]";
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(status)}`}>
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function formatCount(value: number) {
  return Number.isFinite(value) ? String(value) : "0";
}

export default function ResearchTracePanel({ snapshot }: { snapshot: AgentResearchSnapshot }) {
  const tasks = snapshot.tasks.length ? snapshot.tasks : snapshot.plan.steps;
  const completedTasks = tasks.filter((task) => task.status === "completed").length;

  return (
    <section
      aria-label="材料科研研究轨迹"
      className="mt-5 overflow-hidden rounded-2xl border border-[#e3d7ca] bg-[#fffaf3] text-[#2b2118] shadow-[0_12px_30px_rgba(72,52,38,0.08)]"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eadfd2] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-[#8a7668]">
            <FlaskConical size={16} className="text-[#cc785c]" />
            材料科研研究轨迹
          </div>
          <h3 className="mt-1 break-words text-base font-semibold">{snapshot.goal.objective}</h3>
          <p className="mt-1 text-sm text-[#7d7065]">{snapshot.goal.material_system}</p>
        </div>
        <StatusPill status={snapshot.status} />
      </header>

      <div className="grid gap-4 px-4 py-4 md:grid-cols-[minmax(0,1.2fr)_minmax(220px,0.8fr)]">
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#6f6258]">
            <GitBranch size={15} />
            研究路线 v{snapshot.plan.version}
          </div>
          <div className="space-y-2">
            {tasks.map((task) => (
              <div
                key={task.task_id}
                className="flex min-w-0 flex-wrap items-start justify-between gap-2 border-b border-[#efe5da] pb-2 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="break-words text-sm font-semibold">
                    {AGENT_LABELS[task.agent_id] ?? task.agent_id}
                  </div>
                  <div className="mt-0.5 break-words text-xs leading-relaxed text-[#8a7668]">{task.objective}</div>
                  {task.error && <div className="mt-1 break-words text-xs text-red-600">{task.error}</div>}
                </div>
                <StatusPill status={task.status} />
              </div>
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-[#f7efe5] px-2 py-2">
              <div className="text-lg font-semibold">{formatCount(completedTasks)}/{formatCount(tasks.length)}</div>
              <div className="text-xs text-[#8a7668]">任务完成</div>
            </div>
            <div className="rounded-lg bg-[#f7efe5] px-2 py-2">
              <div className="text-lg font-semibold">{formatCount(snapshot.evidence.length)}</div>
              <div className="text-xs text-[#8a7668]">证据包</div>
            </div>
            <div className="rounded-lg bg-[#f7efe5] px-2 py-2">
              <div className="text-lg font-semibold">{formatCount(snapshot.replan_count)}</div>
              <div className="text-xs text-[#8a7668]">重规划</div>
            </div>
          </div>

          {snapshot.goal.missing_information.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
                <AlertTriangle size={15} />
                待补充信息
              </div>
              <div className="mt-1 break-words text-xs leading-relaxed text-amber-700">
                {snapshot.goal.missing_information.join("、")}
              </div>
            </div>
          )}

          {snapshot.verification_issues.length > 0 && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
                <ShieldAlert size={15} />
                验证问题
              </div>
              <div className="mt-1 space-y-1">
                {snapshot.verification_issues.map((issue) => (
                  <div key={`${issue.code}-${issue.message}`} className="break-words text-xs leading-relaxed text-red-700">
                    {issue.message || issue.code}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {snapshot.todo && snapshot.todo.items.length > 0 && (
        <div className="border-t border-[#eadfd2] px-4 py-3">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#6f6258]">
            <ListChecks size={15} />
            任务清单
          </div>
          <ol className="space-y-1.5">
            {snapshot.todo.items.map((item) => (
              <li key={item.id} className="flex items-start gap-2 text-sm">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${todoDotClass(item.status)}`} />
                <span
                  className={`min-w-0 break-words ${
                    item.status === "completed" ? "text-[#8a7668] line-through" : "text-[#4a3f35]"
                  }`}
                >
                  {item.content}
                </span>
                <span className="ml-auto shrink-0 text-xs text-[#a08f80]">{TODO_STATUS_LABELS[item.status] ?? item.status}</span>
              </li>
            ))}
          </ol>
          {snapshot.todo.reminder && (
            <div className="mt-2 rounded-lg bg-[#f7efe5] px-3 py-2 text-xs leading-relaxed text-[#7d7065]">
              {snapshot.todo.reminder}
            </div>
          )}
        </div>
      )}

      {(snapshot.decisions.length > 0 || snapshot.next_actions.length > 0 || snapshot.current_action) && (
        <div className="grid gap-4 border-t border-[#eadfd2] px-4 py-3 md:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#6f6258]">
              <ClipboardList size={15} />
              决策记录
            </div>
            {snapshot.decisions.length > 0 ? (
              <div className="space-y-2">
                {snapshot.decisions.map((decision) => (
                  <div key={decision.decision_id} className="break-words text-sm leading-relaxed">
                    <span className="font-semibold">{decision.chosen_option}</span>
                    <span className="text-[#7d7065]">：{decision.rationale}</span>
                    {decision.uncertainty && decision.uncertainty !== "unknown" && (
                      <span className="ml-1 text-xs text-[#a08f80]">不确定性：{decision.uncertainty}</span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-[#8a7668]">尚未形成最终决策。</div>
            )}
          </div>
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-[#6f6258]">
              <CheckCircle2 size={15} />
              当前动作与下一步
            </div>
            <div className="break-words text-sm leading-relaxed text-[#4a3f35]">
              {snapshot.current_action || "等待研究状态更新。"}
            </div>
            {snapshot.next_actions.length > 0 && (
              <div className="mt-1 break-words text-sm leading-relaxed text-[#7d7065]">
                {snapshot.next_actions.join("；")}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
