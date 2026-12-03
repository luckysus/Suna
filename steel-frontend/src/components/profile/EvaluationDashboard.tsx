import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Database,
  FileText,
  Gauge,
  Loader2,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Square,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  EvaluationAnswer,
  EvaluationCase,
  EvaluationDashboardState,
} from "../../types/evaluation";
import AppSelect from "../ui/AppSelect";

type DashboardProps = { dashboard: EvaluationDashboardState };
type MetricKind = "ratio" | "milliseconds" | "tokens" | "cost";
type RecordValue = Record<string, unknown>;

const STATUS_META: Record<string, { label: string; tone: string; icon: LucideIcon }> = {
  queued: { label: "排队中", tone: "border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]", icon: Clock3 },
  running: { label: "运行中", tone: "border border-[var(--app-border)] bg-[var(--app-surface-hover)] text-[var(--app-text)]", icon: Loader2 },
  completed: { label: "已完成", tone: "border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-accent)]", icon: CheckCircle2 },
  completed_with_errors: { label: "已完成（含错误）", tone: "border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]", icon: AlertCircle },
  failed: { label: "执行失败", tone: "border border-rose-400/40 bg-[var(--app-surface-muted)] text-rose-300", icon: XCircle },
  cancelled: { label: "已取消", tone: "border border-[var(--app-border)] bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]", icon: Square },
};

const COMMON_METRICS: Array<{ key: string; label: string; kind?: MetricKind; hint?: string }> = [
  { key: "answer_point_coverage", label: "关键要点覆盖", hint: "逐项匹配标准答案中的要点" },
  { key: "citation_coverage", label: "引用覆盖率", hint: "覆盖题目要求的来源" },
  { key: "citation_precision", label: "引用准确率", hint: "回答中的引用能否对应证据" },
  { key: "context_precision", label: "上下文精确率", hint: "提供的证据中有多少相关" },
  { key: "context_recall", label: "上下文召回率", hint: "标准证据被回答覆盖的比例" },
  { key: "answer_faithfulness", label: "回答忠实度", hint: "声明能被证据支持的比例" },
  { key: "latency_ms", label: "响应延迟", kind: "milliseconds" },
  { key: "input_tokens", label: "输入 Token", kind: "tokens" },
  { key: "output_tokens", label: "输出 Token", kind: "tokens" },
  { key: "estimated_cost", label: "估算成本", kind: "cost" },
];

function asRecord(value: unknown): RecordValue {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as RecordValue
    : {};
}

function asNumber(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function metric(source: unknown, key: string): number | null {
  return asNumber(asRecord(source)[key]);
}

function listValue(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map(item => String(item ?? "").trim()).filter(Boolean)
    : [];
}

function formatMetric(value: unknown, kind: MetricKind = "ratio", unavailableLabel = "不可计算"): string {
  const number = asNumber(value);
  if (number === null) return unavailableLabel;
  if (kind === "ratio") return `${(number * 100).toFixed(1)}%`;
  if (kind === "milliseconds") return `${Math.round(number)} ms`;
  if (kind === "tokens") return Math.round(number).toLocaleString("zh-CN");
  return number.toFixed(4);
}

function formatDelta(value: unknown, kind: MetricKind = "ratio", unavailableLabel = "不可计算"): string {
  const number = asNumber(value);
  if (number === null) return unavailableLabel;
  if (kind === "ratio") return `${number > 0 ? "+" : ""}${(number * 100).toFixed(1)}%`;
  if (kind === "milliseconds") return `${number > 0 ? "+" : ""}${Math.round(number)} ms`;
  if (kind === "tokens") return `${number > 0 ? "+" : ""}${Math.round(number).toLocaleString("zh-CN")}`;
  return `${number > 0 ? "+" : ""}${number.toFixed(4)}`;
}

function formatDate(value: string | null): string {
  if (!value) return "未记录";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "未记录" : date.toLocaleString("zh-CN", { hour12: false });
}

function statusMeta(status: string) {
  return STATUS_META[status] ?? { label: status || "未知", tone: "bg-slate-100 text-slate-600", icon: CircleHelp };
}

function StatusBadge({ status }: { status: string }) {
  const meta = statusMeta(status);
  const Icon = meta.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.tone}`}>
      <Icon size={14} className={status === "running" ? "animate-spin" : undefined} />
      {meta.label}
    </span>
  );
}

function MetricPair({
  label,
  baseline,
  rag,
  delta,
  kind = "ratio",
  hint,
  baselineUnavailableLabel = "不可计算",
  ragUnavailableLabel = "不可计算",
  deltaUnavailableLabel = "不可计算",
}: {
  label: string;
  baseline: unknown;
  rag: unknown;
  delta: unknown;
  kind?: MetricKind;
  hint?: string;
  baselineUnavailableLabel?: string;
  ragUnavailableLabel?: string;
  deltaUnavailableLabel?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        {hint && <span className="text-right text-[11px] leading-tight text-slate-400">{hint}</span>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div className="min-w-0">
          <div className="text-slate-400">非 RAG</div>
          <div className="mt-1 break-words text-base font-bold text-slate-700">{formatMetric(baseline, kind, baselineUnavailableLabel)}</div>
        </div>
        <div className="min-w-0">
          <div className="text-blue-500">RAG</div>
          <div className="mt-1 break-words text-base font-bold text-blue-700">{formatMetric(rag, kind, ragUnavailableLabel)}</div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-400">差值</div>
          <div className={`mt-1 break-words text-base font-bold ${asNumber(delta) === null ? "text-[var(--app-text-muted)]" : asNumber(delta)! >= 0 ? "text-[var(--app-accent)]" : "text-rose-300"}`}>
            {formatDelta(delta, kind, deltaUnavailableLabel)}
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusSummary({ run }: { run: NonNullable<EvaluationDashboardState["selectedRun"]> }) {
  const total = Math.max(0, run.progress_total);
  const current = Math.min(total, Math.max(0, run.progress_current));
  const progress = total ? Math.round((current / total) * 100) : 0;
  const baseline = asRecord(run.baseline_config);
  const rag = asRecord(run.rag_config);
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold text-slate-900"><Activity size={18} className="text-blue-600" />当前运行</h3>
          <p className="mt-1 text-xs text-slate-500">{run.progress_label || `${current}/${total}`}</p>
        </div>
        <StatusBadge status={run.status} />
      </div>
      <div>
        <div className="flex items-center justify-between text-xs text-slate-500"><span>题目进度</span><span>{current}/{total || "-"}（{progress}%）</span></div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--app-border)]" role="progressbar" aria-valuemin={0} aria-valuemax={total || 1} aria-valuenow={current}>
          <div className="h-full rounded-full bg-[var(--app-accent)] transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="grid gap-2 text-xs sm:grid-cols-2">
        <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-slate-400">题集</span><div className="mt-1 font-semibold text-slate-700">{run.dataset_key} · v{run.dataset_version}</div></div>
        <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-slate-400">创建时间</span><div className="mt-1 font-semibold text-slate-700">{formatDate(run.created_at)}</div></div>
        <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-slate-400">非 RAG 模型</span><div className="mt-1 break-all font-semibold text-slate-700">{String(baseline.provider || "未记录")} / {String(baseline.model_name || "未记录")}</div></div>
        <div className="rounded-lg bg-slate-50 px-3 py-2"><span className="text-slate-400">RAG 模型</span><div className="mt-1 break-all font-semibold text-slate-700">{String(rag.provider || "未记录")} / {String(rag.model_name || "未记录")}</div></div>
      </div>
      {run.error_message && <div role="alert" className="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">{run.error_message}</div>}
      {run.status === "completed_with_errors" && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">部分题目或模型臂执行失败，汇总只对实际得到的指标求平均。</div>}
    </section>
  );
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name?: string; value?: unknown; color?: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-semibold text-slate-700">{label}</div>
      {payload.map(item => <div key={item.name} className="flex items-center gap-2 text-slate-500"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />{item.name}：{formatMetric(item.value)}</div>)}
    </div>
  );
}

function answerAccuracy(cases: EvaluationCase[], arm: "baseline" | "rag"): number | null {
  const values = cases
    .map(item => item.answers[arm])
    .filter((answer): answer is EvaluationAnswer => Boolean(answer && answer.status === "completed"))
    .map(answer => metric(answer.metrics, "answer_point_coverage"))
    .filter((value): value is number => value !== null);
  return values.length ? values.filter(value => value >= 1).length / values.length : null;
}

function unsupportedClaimRate(summary: unknown): number | null {
  const faithfulness = metric(summary, "answer_faithfulness");
  return faithfulness === null ? null : Math.max(0, 1 - faithfulness);
}

function EvidenceSources({ sources }: { sources: EvaluationCase["evidence_sources"] }) {
  return (
    <div className="space-y-2">
      {sources.map(source => (
        <div key={source.source_id} className="border-l-2 border-slate-200 pl-3 text-xs leading-relaxed">
          <div className="font-semibold text-slate-700">{source.title}</div>
          <div className="text-slate-500">{source.identifier} · {source.locator}</div>
          {source.supports.length > 0 && <div className="mt-1 text-slate-400">支持：{source.supports.join("；")}</div>}
        </div>
      ))}
    </div>
  );
}

function AnswerPoints({ expected, answer }: { expected: string[]; answer: EvaluationAnswer | null }) {
  const found = listValue(asRecord(answer?.metrics).found_answer_points);
  const missing = listValue(asRecord(answer?.metrics).missing_answer_points);
  const canEvaluate = Boolean(answer && answer.status === "completed");
  return (
    <div className="space-y-1.5">
      {expected.map(point => {
        const covered = found.includes(point);
        const absent = missing.includes(point);
        const Icon = !canEvaluate ? CircleHelp : covered ? CheckCircle2 : XCircle;
        const label = !canEvaluate ? "不可计算" : covered && !absent ? "已覆盖" : "未覆盖";
        return <div key={point} className="flex items-start gap-2 text-xs leading-relaxed"><Icon size={14} className={`mt-0.5 shrink-0 ${!canEvaluate ? "text-[var(--app-border)]" : covered && !absent ? "text-[var(--app-accent)]" : "text-rose-300"}`} /><span className="min-w-0 text-slate-600">{point}<span className="ml-1 text-slate-400">（{label}）</span></span></div>;
      })}
    </div>
  );
}

function AnswerColumn({ arm, answer, expected }: { arm: "baseline" | "rag"; answer: EvaluationAnswer | null; expected: string[] }) {
  const metrics = asRecord(answer?.metrics);
  const evidence = answer?.evidence ?? [];
  const retrieval = answer?.retrieval_results ?? [];
  const isBaseline = arm === "baseline";
  return (
    <div className="min-w-0 space-y-3 border-t border-slate-200 pt-3 lg:border-t-0 lg:pt-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h5 className={`text-sm font-bold ${isBaseline ? "text-slate-700" : "text-blue-700"}`}>{isBaseline ? "非 RAG 基线" : "RAG"}</h5>
        {answer ? <StatusBadge status={answer.status} /> : <span className="text-xs text-slate-400">等待结果</span>}
      </div>
      {answer?.error_message && <div role="alert" className="break-words rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700">{answer.error_message}</div>}
      <div className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">{answer?.answer || (isBaseline ? "基线尚未返回答案" : "RAG 尚未返回答案")}</div>
      <div>
        <div className="mb-2 text-xs font-semibold text-slate-500">关键要点覆盖</div>
        <AnswerPoints expected={expected} answer={answer} />
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div><span className="text-slate-400">要点覆盖</span><div className="mt-1 font-semibold text-slate-700">{formatMetric(metrics.answer_point_coverage)}</div></div>
        <div><span className="text-slate-400">回答忠实度</span><div className="mt-1 font-semibold text-slate-700">{formatMetric(metrics.answer_faithfulness)}</div></div>
      </div>
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><ShieldCheck size={14} />回答引用</div>
        {answer?.citations?.length ? <div className="flex flex-wrap gap-1.5">{answer.citations.map(citation => <span key={citation} className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600">{citation}</span>)}</div> : <span className="text-xs text-slate-400">{isBaseline ? "基线不注入项目证据" : "未提供引用"}</span>}
      </div>
      {!isBaseline && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Search size={14} />检索证据（{evidence.length}）</div>
          {evidence.length ? <div className="space-y-2">{evidence.slice(0, 5).map((item, index) => {
            const record = asRecord(item);
            const title = String(record.title || record.source_label || record.paper_name || `结果 ${index + 1}`);
            const content = String(record.content || "").trim();
            return <div key={`${title}-${index}`} className="border-l-2 border-blue-200 pl-3 text-xs leading-relaxed"><div className="font-semibold text-slate-600">{index + 1}. {title}</div>{content && <div className="mt-1 line-clamp-3 text-slate-400">{content}</div>}</div>;
          })}</div> : <span className="text-xs text-slate-400">没有返回检索证据</span>}
          {retrieval.length > 5 && <div className="mt-1 text-xs text-slate-400">其余 {retrieval.length - 5} 条结果保存在运行记录中。</div>}
        </div>
      )}
    </div>
  );
}

function CaseComparison({ item }: { item: EvaluationCase }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0"><div className="text-xs font-semibold text-slate-400">#{item.case_order} · {item.id}</div><h4 className="mt-1 break-words text-base font-bold leading-relaxed text-slate-900">{item.question}</h4></div>
        <div className="flex shrink-0 items-center gap-1.5 text-xs"><span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">{item.slice}</span><span className="rounded-full bg-slate-100 px-2 py-1 text-slate-600">{item.difficulty}</span></div>
      </div>
      <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
        <div><div className="mb-1 text-xs font-semibold text-slate-500">标准答案</div><div className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{item.reference_answer}</div></div>
        <div><div className="mb-2 text-xs font-semibold text-slate-500">标准关键要点</div><AnswerPoints expected={item.expected_answer_points} answer={null} /></div>
        <div className="grid gap-4 lg:grid-cols-2 lg:divide-x lg:divide-slate-200">
          <AnswerColumn arm="baseline" answer={item.answers.baseline} expected={item.expected_answer_points} />
          <AnswerColumn arm="rag" answer={item.answers.rag} expected={item.expected_answer_points} />
        </div>
        <div className="border-t border-slate-100 pt-3"><div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-500"><FileText size={14} />证据来源</div><EvidenceSources sources={item.evidence_sources} /></div>
      </div>
    </article>
  );
}

function RunHistory({ dashboard }: DashboardProps) {
  if (!dashboard.runs.length) return <div className="rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-400">暂无历史评测</div>;
  return (
    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
      {dashboard.runs.slice(0, 8).map(run => (
        <button key={run.run_id} type="button" onClick={() => void dashboard.selectRun(run.run_id)} className={`flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500 ${dashboard.selectedRun?.run_id === run.run_id ? "bg-blue-50/60" : ""}`}>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-700">{run.dataset_key} · v{run.dataset_version}</span><span className="mt-0.5 block text-xs text-slate-400">{formatDate(run.created_at)} · {run.progress_label || `${run.progress_current}/${run.progress_total}`}</span></span>
          <StatusBadge status={run.status} />
        </button>
      ))}
    </div>
  );
}

export default function EvaluationDashboard({ dashboard }: DashboardProps) {
  const [selectedDataset, setSelectedDataset] = useState("wear_resistant_steel");
  const [maxCases, setMaxCases] = useState("");
  const dataset = dashboard.datasets.find(item => item.dataset_key === selectedDataset) ?? dashboard.datasets[0];
  const summary = asRecord(dashboard.selectedRun?.summary_metrics);
  const baseline = asRecord(summary.baseline);
  const rag = asRecord(summary.rag);
  const delta = asRecord(summary.delta);
  const slices = asRecord(summary.slices);
  const retrieval = asRecord(rag.retrieval);
  const retrievalUnavailableLabel = retrieval.label_mode === "unlabeled" ? "未标注" : "不可计算";
  const hasActiveRun = dashboard.runs.some(run => run.status === "queued" || run.status === "running");
  const selectedRunIsActive = Boolean(dashboard.selectedRun && (dashboard.selectedRun.status === "queued" || dashboard.selectedRun.status === "running"));

  useEffect(() => {
    if (dashboard.datasets.length && !dashboard.datasets.some(item => item.dataset_key === selectedDataset)) {
      setSelectedDataset(dashboard.datasets[0].dataset_key);
    }
  }, [dashboard.datasets, selectedDataset]);

  const selectedCases = useMemo(() => {
    if (dashboard.selectedSlice === "all") return dashboard.cases;
    return dashboard.cases.filter(item => item.slice === dashboard.selectedSlice);
  }, [dashboard.cases, dashboard.selectedSlice]);
  const sliceNames = Object.keys(slices);
  const chartData = [
    { metric: "回答正确率", baseline: answerAccuracy(dashboard.cases, "baseline"), rag: answerAccuracy(dashboard.cases, "rag") },
    { metric: "要点覆盖", baseline: metric(baseline, "answer_point_coverage"), rag: metric(rag, "answer_point_coverage") },
    { metric: "引用覆盖", baseline: metric(baseline, "citation_coverage"), rag: metric(rag, "citation_coverage") },
  ];
  const sliceChartData = sliceNames.map(name => {
    const item = asRecord(slices[name]);
    return { name, baseline: metric(asRecord(item.baseline), "answer_point_coverage"), rag: metric(asRecord(item.rag), "answer_point_coverage") };
  });
  const canStart = Boolean(dataset) && !dashboard.starting && !hasActiveRun;

  const handleStart = () => {
    const parsed = maxCases.trim() ? Number(maxCases) : null;
    const bounded = parsed !== null && Number.isFinite(parsed) ? Math.min(100, Math.max(1, Math.floor(parsed))) : undefined;
    void dashboard.startRun({
      dataset_key: dataset?.dataset_key || selectedDataset,
      dataset_version: dataset?.version,
      ...(bounded ? { max_cases: bounded } : {}),
      enable_ragas: false,
    });
  };

  return (
    <div className="space-y-5">
      <section className="space-y-4 border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3"><Gauge size={21} className="mt-0.5 shrink-0 text-blue-600" /><div><h2 className="text-lg font-bold text-slate-900">RAG 对比实验</h2><p className="mt-1 text-xs leading-relaxed text-slate-500">使用同一模型成对比较非 RAG 基线与 RAG 回答，结果会保存在管理员评测历史中。</p></div></div>
          <button type="button" onClick={() => void dashboard.refresh()} disabled={dashboard.loading} title="刷新评测数据" aria-label="刷新评测数据" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"><RefreshCw size={16} className={dashboard.loading ? "animate-spin" : undefined} /></button>
        </div>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-end">
          <label className="block text-sm font-semibold text-slate-700">评测题集<AppSelect className="mt-1.5 w-full" triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50" value={selectedDataset} onChange={setSelectedDataset} disabled={!dashboard.datasets.length || dashboard.starting} options={dashboard.datasets.length ? dashboard.datasets.map(item => ({ value: item.dataset_key, label: `${item.dataset_key} · v${item.version}` })) : [{ value: "wear_resistant_steel", label: "耐磨钢内置题集" }]} /></label>
          <label className="block text-sm font-semibold text-slate-700">题数上限<input type="number" min={1} max={100} value={maxCases} onChange={event => setMaxCases(event.target.value)} placeholder={dataset ? `全部 ${dataset.case_count}` : "全部"} disabled={dashboard.starting} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50" /></label>
          <button type="button" onClick={handleStart} disabled={!canStart} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[var(--app-accent)] px-4 text-sm font-semibold text-[var(--app-bg)] transition-opacity hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-[var(--app-border)] focus:ring-offset-2 focus:ring-offset-[var(--app-bg)] disabled:cursor-not-allowed disabled:opacity-50"><Play size={16} />{dashboard.starting ? "创建中…" : hasActiveRun ? "已有评测运行中" : "开始评测"}</button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs"><span className="text-slate-500">{dataset?.description || "内置耐磨钢问答题集"} · {dataset?.case_count ?? 0} 道题 · {dataset?.slices?.length ?? 0} 个领域切片</span><label className="inline-flex items-center gap-2 text-slate-400"><input type="checkbox" checked={false} disabled className="h-4 w-4 rounded border-slate-300" />RAGAS <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-500">未启用</span></label></div>
      </section>

      {dashboard.error && <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-relaxed text-red-700"><AlertCircle size={17} className="mt-0.5 shrink-0" />{dashboard.error}</div>}

      <section className="space-y-3"><div className="flex items-center justify-between gap-2"><h3 className="text-base font-bold text-slate-900">最近运行</h3>{dashboard.loading && <Loader2 size={16} className="animate-spin text-blue-500" />}</div><RunHistory dashboard={dashboard} /></section>

      {dashboard.selectedRun ? (
        <>
          <StatusSummary run={dashboard.selectedRun} />
          {selectedRunIsActive && <button type="button" onClick={() => void dashboard.cancelRun(dashboard.selectedRun!.run_id)} disabled={dashboard.cancelling} className="inline-flex h-9 items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-500 disabled:cursor-not-allowed disabled:opacity-50"><Square size={15} />{dashboard.cancelling ? "取消中…" : "取消评测"}</button>}

          <section className="space-y-3"><div><h3 className="text-base font-bold text-slate-900">回答质量总览</h3><p className="mt-1 text-xs text-slate-500">差值均按 RAG 减去非 RAG 计算；“回答正确率”表示已完成题目中完整覆盖关键要点的比例。</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><MetricPair label="回答正确率" baseline={answerAccuracy(dashboard.cases, "baseline")} rag={answerAccuracy(dashboard.cases, "rag")} delta={answerAccuracy(dashboard.cases, "rag") !== null && answerAccuracy(dashboard.cases, "baseline") !== null ? answerAccuracy(dashboard.cases, "rag")! - answerAccuracy(dashboard.cases, "baseline")! : null} hint="完整覆盖要点" />{COMMON_METRICS.map(item => <MetricPair key={item.key} label={item.label} baseline={metric(baseline, item.key)} rag={metric(rag, item.key)} delta={metric(delta, item.key)} kind={item.kind} hint={item.hint} />)}<MetricPair label="无依据声明" baseline={unsupportedClaimRate(baseline)} rag={unsupportedClaimRate(rag)} delta={unsupportedClaimRate(rag) !== null && unsupportedClaimRate(baseline) !== null ? unsupportedClaimRate(rag)! - unsupportedClaimRate(baseline)! : null} hint="由回答忠实度反推" /></div></section>

          <section className="space-y-3"><div className="flex items-center gap-2"><Search size={18} className="text-[var(--app-accent)]" /><div><h3 className="text-base font-bold text-slate-900">检索评测</h3><p className="mt-1 text-xs text-slate-500">只对 RAG 臂计算；题集没有本地相关性标签时显示未标注，不把它当作 0 分。</p></div></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"><MetricPair label="Recall" baseline={null} rag={retrieval.recall_at && metric(retrieval.recall_at, "5")} delta={null} hint="Recall@5" ragUnavailableLabel={retrievalUnavailableLabel} baselineUnavailableLabel="不适用" deltaUnavailableLabel="不适用" /><MetricPair label="MRR" baseline={null} rag={metric(retrieval, "mrr")} delta={null} ragUnavailableLabel={retrievalUnavailableLabel} baselineUnavailableLabel="不适用" deltaUnavailableLabel="不适用" /><MetricPair label="NDCG" baseline={null} rag={retrieval.ndcg_at && metric(retrieval.ndcg_at, "5")} delta={null} hint="NDCG@5" ragUnavailableLabel={retrievalUnavailableLabel} baselineUnavailableLabel="不适用" deltaUnavailableLabel="不适用" /><MetricPair label="must-recall" baseline={null} rag={metric(retrieval.must_recall, "coverage")} delta={null} hint="覆盖率" baselineUnavailableLabel="不适用" deltaUnavailableLabel="不适用" /><MetricPair label="provenance" baseline={null} rag={metric(retrieval.provenance, "coverage")} delta={null} hint="来源可追溯率" baselineUnavailableLabel="不适用" deltaUnavailableLabel="不适用" /><MetricPair label="RAGAS" baseline={null} rag={null} delta={null} hint="未启用" baselineUnavailableLabel="不适用" ragUnavailableLabel="未启用" deltaUnavailableLabel="不适用" /></div></section>

          <section className="space-y-3"><div><h3 className="text-base font-bold text-slate-900">成对趋势</h3><p className="mt-1 text-xs text-slate-500">图表仅展示可计算指标，具体题目仍以逐题证据为准。</p></div><div className="grid gap-4 xl:grid-cols-2"><div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3"><div className="mb-2 text-sm font-semibold text-slate-700">总体回答指标</div><div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData} margin={{ top: 10, right: 8, bottom: 8, left: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" /><XAxis dataKey="metric" tick={{ fontSize: 11, fill: "var(--app-text-muted)" }} /><YAxis domain={[0, 1]} tickFormatter={(value: number) => `${Math.round(value * 100)}%`} tick={{ fontSize: 11, fill: "var(--app-text-muted)" }} /><Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="baseline" name="非 RAG" fill="#71717a" radius={[3, 3, 0, 0]} /><Bar dataKey="rag" name="RAG" fill="#d4d4d8" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></div><div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3"><div className="mb-2 text-sm font-semibold text-slate-700">领域切片要点覆盖</div>{sliceChartData.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={sliceChartData} margin={{ top: 10, right: 8, bottom: 34, left: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="var(--app-border)" /><XAxis dataKey="name" interval={0} angle={-25} textAnchor="end" height={55} tick={{ fontSize: 10, fill: "var(--app-text-muted)" }} /><YAxis domain={[0, 1]} tickFormatter={(value: number) => `${Math.round(value * 100)}%`} tick={{ fontSize: 11, fill: "var(--app-text-muted)" }} /><Tooltip content={<ChartTooltip />} /><Legend wrapperStyle={{ fontSize: 12 }} /><Bar dataKey="baseline" name="非 RAG" fill="#71717a" radius={[3, 3, 0, 0]} /><Bar dataKey="rag" name="RAG" fill="#d4d4d8" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div> : <div className="flex h-64 items-center justify-center text-sm text-slate-400">暂无切片指标</div>}</div></div></section>

          <section className="space-y-3"><div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="text-base font-bold text-slate-900">领域切片与逐题对比</h3><p className="mt-1 text-xs text-slate-500">切换切片后，下面的题目和证据同步过滤。</p></div><div className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-1" role="tablist" aria-label="评测领域切片"><button type="button" role="tab" aria-selected={dashboard.selectedSlice === "all"} onClick={() => dashboard.selectSlice("all")} className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold ${dashboard.selectedSlice === "all" ? "bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>全部</button>{sliceNames.map(name => <button key={name} type="button" role="tab" aria-selected={dashboard.selectedSlice === name} onClick={() => dashboard.selectSlice(name)} className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-semibold ${dashboard.selectedSlice === name ? "bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{name}</button>)}</div></div>{selectedCases.length ? <div className="space-y-4">{selectedCases.map(item => <CaseComparison key={item.case_id || item.id} item={item} />)}</div> : <div className="rounded-lg border border-dashed border-slate-200 px-3 py-8 text-center text-sm text-slate-400">{dashboard.loading ? "正在加载逐题结果…" : "当前切片暂无逐题结果"}</div>}</section>
        </>
      ) : (
        <section className="flex min-h-56 flex-col items-center justify-center border-t border-slate-200 text-center"><Database size={28} className="text-slate-300" /><p className="mt-3 text-sm font-semibold text-slate-600">尚未选择评测运行</p><p className="mt-1 text-xs text-slate-400">选择题集后开始一轮对比实验，完成后在这里查看 RAG 与非 RAG 的差异。</p></section>
      )}
    </div>
  );
}
