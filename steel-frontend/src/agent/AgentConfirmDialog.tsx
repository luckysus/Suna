import { useState } from "react";
import { AlertTriangle, Clock, Cpu, ListChecks } from "lucide-react";
import type { AgentPendingConfirmation } from "./types";

/**
 * P1-3: 高风险操作确认弹窗
 * - danger 级别：红色主题 + "此操作无法撤销" + 需输入 "confirm" 才能执行
 * - confirm 级别：黄色主题 + 简单确认按钮
 * - 显示预估耗时和资源占用（从 arguments 中读取）
 */
interface AgentConfirmDialogProps {
  confirmations: AgentPendingConfirmation[];
  onConfirm: (item: AgentPendingConfirmation, approved: boolean) => void;
}

/** 从 arguments 中安全读取字符串字段 */
function readArg(item: AgentPendingConfirmation, keys: string[]): string | undefined {
  for (const key of keys) {
    const v = item.arguments?.[key];
    if (typeof v === "string" && v.trim()) return v;
    if (typeof v === "number") return String(v);
  }
  return undefined;
}

/** 单条确认卡片 */
function ConfirmCard({
  item,
  onConfirm,
}: {
  item: AgentPendingConfirmation;
  onConfirm: (item: AgentPendingConfirmation, approved: boolean) => void;
}) {
  const isDanger = item.permission === "danger";
  // danger 级别需要用户输入 "confirm" 才能解锁执行按钮
  const [confirmText, setConfirmText] = useState("");
  const dangerUnlocked = !isDanger || confirmText.trim().toLowerCase() === "confirm";

  // 预估耗时 / 资源占用
  const estimatedTime =
    readArg(item, ["estimated_time", "estimated_duration", "duration", "time"]) ?? undefined;
  const resourceUsage =
    readArg(item, ["resource_usage", "resource", "cost", "resources"]) ?? undefined;

  return (
    <div
      className={`rounded-lg border p-3 ${
        isDanger ? "border-red-300 bg-white" : "border-amber-200 bg-white"
      }`}
    >
      <div className="flex items-center gap-2">
        {isDanger && <AlertTriangle size={16} className="text-red-600" aria-hidden="true" />}
        <div className="font-semibold text-slate-900">{item.title}</div>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
            isDanger ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"
          }`}
        >
          {isDanger ? "高风险" : "需确认"}
        </span>
      </div>

      {(item.warning || isDanger) && (
        <p
          className={`mt-1 text-sm leading-relaxed ${
            isDanger ? "text-red-700" : "text-amber-700"
          }`}
        >
          {item.warning}
          {isDanger && !item.warning ? "此操作无法撤销，请谨慎确认。" : ""}
          {isDanger && item.warning ? " 此操作无法撤销。" : ""}
        </p>
      )}

      {/* 预估耗时与资源占用 */}
      {(estimatedTime || resourceUsage) && (
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
          {estimatedTime && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock size={13} aria-hidden="true" /> 预估耗时：{estimatedTime}
            </span>
          )}
          {resourceUsage && (
            <span className="inline-flex items-center gap-1">
              <Cpu size={13} aria-hidden="true" /> 资源占用：{resourceUsage}
            </span>
          )}
        </div>
      )}

      {/* danger 级别：输入确认词 */}
      {isDanger && (
        <div className="mt-3">
          <label htmlFor={`confirm-input-${item.action_id}`} className="block text-xs font-medium text-red-700">
            请输入 <code className="rounded bg-red-50 px-1 py-0.5 font-mono text-red-700">confirm</code> 以确认执行
          </label>
          <input
            id={`confirm-input-${item.action_id}`}
            name="confirm_text"
            autoComplete="off"
            spellCheck={false}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="confirm…"
            className="mt-1 w-full rounded-md border border-red-200 bg-white px-2 py-1.5 text-sm outline-none focus-visible:border-red-400 focus-visible:ring-2 focus-visible:ring-red-200"
          />
        </div>
      )}

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onConfirm(item, true)}
          disabled={!dangerUnlocked}
          className={`rounded-md px-3 py-1.5 text-base font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${
            isDanger ? "bg-red-600 hover:bg-red-700 focus-visible:ring-red-500" : "bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500"
          }`}
        >
          确认执行
        </button>
        <button
          type="button"
          onClick={() => onConfirm(item, false)}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-base text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          取消
        </button>
      </div>
    </div>
  );
}

/** 计划级审批卡片：展示拟执行的多步计划，批准后再执行 */
function PlanApprovalCard({
  item,
  onConfirm,
}: {
  item: AgentPendingConfirmation;
  onConfirm: (item: AgentPendingConfirmation, approved: boolean) => void;
}) {
  const steps = item.plan_steps ?? [];
  return (
    <div className="rounded-lg border border-indigo-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <ListChecks size={16} className="text-indigo-600" aria-hidden="true" />
        <div className="font-semibold text-slate-900">{item.title || "执行计划审批"}</div>
        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-700">计划审批</span>
      </div>
      {item.warning && (
        <p className="mt-1 text-sm leading-relaxed text-indigo-700">{item.warning}</p>
      )}
      {steps.length > 0 ? (
        <ol className="mt-2 space-y-1.5">
          {steps.map((step, index) => (
            <li key={index} className="flex gap-2 rounded-md bg-indigo-50/60 px-2.5 py-1.5 text-sm text-slate-700">
              <span className="font-mono text-xs text-indigo-500">{index + 1}.</span>
              <span>
                <span className="font-medium text-slate-900">{step.title || step.tool_name || "步骤"}</span>
                {step.description ? <span className="text-slate-500">：{step.description}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-sm text-slate-400">智能体未给出可预览的步骤，批准后将按需执行。</p>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onConfirm(item, true)}
          className="rounded-md bg-indigo-600 px-3 py-1.5 text-base font-semibold text-white transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          批准并执行
        </button>
        <button
          type="button"
          onClick={() => onConfirm(item, false)}
          className="rounded-md border border-slate-200 px-3 py-1.5 text-base text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          取消
        </button>
      </div>
    </div>
  );
}

const AgentConfirmDialog = ({ confirmations, onConfirm }: AgentConfirmDialogProps) => {
  if (!confirmations.length) return null;

  // 是否存在 danger 级别，决定整体容器主题
  const hasDanger = confirmations.some((c) => c.permission === "danger");

  return (
    <div
      className={`rounded-xl border p-4 shadow-sm ${
        hasDanger ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"
      }`}
    >
      <div
        className={`mb-3 flex items-center gap-2 text-base font-semibold ${
          hasDanger ? "text-red-800" : "text-amber-800"
        }`}
      >
        {hasDanger && <AlertTriangle size={16} aria-hidden="true" />}
        需要确认的操作
      </div>
      <div className="space-y-2">
        {confirmations.map((item) =>
          item.permission === "plan" ? (
            <PlanApprovalCard key={item.action_id} item={item} onConfirm={onConfirm} />
          ) : (
            <ConfirmCard key={item.action_id} item={item} onConfirm={onConfirm} />
          )
        )}
      </div>
    </div>
  );
};

export default AgentConfirmDialog;
