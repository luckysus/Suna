import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { ArrowDown, ArrowLeft, Brain, CheckCheck, ChevronRight, FileText, MessageSquare, PenLine, Square, Wrench, X } from "lucide-react";
import type { CanvasStore } from "./store";
import { activeTaskStatuses, objectValue, safeCanvasData, statusLabels, taskDisplayStatus, taskElapsed, taskQualityLabel } from "./projection";
import { displayToolName } from "../../../utils/agentTimeline";
import { API_BASE } from "../../../services/api";
import { redirectTask } from "../../../services/agentTeam";
import { cancelCanvasTask, fetchCanvasEvents } from "./transport";
import TaskDependencies from "./TaskDependencies";
import WorkerRecordPanel from "./WorkerRecord";
import { useFollowLatestScroll } from "../../../hooks/useAgentScroll";
import AnswerRenderer from "../../answer/AnswerRenderer";
import { readableTaskValue, taskConclusion, taskProcessRows, taskResources, type TaskProcessRow } from "./detail";
import { stripInternalAgentBlocks } from "../../../agent/agentRunDisplay";
import { taskToolCount } from "./scene";
import DetailList, { type DetailItem } from "./DetailList";
import VerificationScope from "../VerificationScope";

function Markdown({ text }: { text: string }) { return <div className="canvas-markdown"><AnswerRenderer answer={stripInternalAgentBlocks(text)} literatureResults={[]} streaming={false} /></div>; }
const labels: Record<string, string> = { user_query: "用户提问", context_refs: "上下文引用", knowledge_base_ids: "授权知识库", upstream_results: "上游结果", input_hints: "任务输入", summary: "摘要", answer: "回答", outputs: "结果", success: "成功", error: "错误", evidence_refs: "来源引用", arguments: "参数", material: "材料", steel_grade: "钢种", targets: "目标", constraints: "约束", items: "条目", evidence: "文献证据", literature_results: "文献结果", search_status: "检索状态", limitations: "局限与缺口", candidates: "候选方案", variables: "变量", recommendations: "建议", conclusion: "结论" };
function ReadableData({ value, depth = 0 }: { value: unknown; depth?: number }) {
  if (value === null || value === undefined || value === "") return <span className="canvas-muted">未记录</span>;
  if (typeof value === "string") return <Markdown text={value} />;
  if (typeof value !== "object") return <span>{typeof value === "boolean" ? value ? "是" : "否" : String(value)}</span>;
  if (depth > 4) return <details><summary>展开数据</summary><pre className="canvas-json">{JSON.stringify(safeCanvasData(value), null, 2)}</pre></details>;
  if (Array.isArray(value)) return value.length ? <ul className="canvas-data-list">{value.slice(0, 100).map((item, i) => <li key={i}><ReadableData value={item} depth={depth + 1} /></li>)}</ul> : <span className="canvas-muted">无</span>;
  const entries = Object.entries(objectValue(safeCanvasData(value)));
  return entries.length ? <dl className="canvas-data">{entries.map(([key, item]) => <div key={key}><dt>{labels[key] || key}</dt><dd><ReadableData value={item} depth={depth + 1} /></dd></div>)}</dl> : <span className="canvas-muted">无</span>;
}
const processStatus = (status: string) => statusLabels[status as keyof typeof statusLabels] || ({ needs_confirmation: "等待确认", pending: "待执行", error: "失败", timeout: "超时" }[status]) || status;
const fileStatus: Record<string, string> = { accepted: "已验收", rejected: "拒收", missing: "缺失" };
const ProcessRow = memo(function ProcessRow({ row }: { row: TaskProcessRow }) {
  const icon = row.kind === "thinking" ? <Brain size={14} /> : row.kind === "tool" ? <Wrench size={14} /> : row.kind === "verification" ? <CheckCheck size={14} /> : <MessageSquare size={14} />;
  const heading = <><span className="canvas-process-icon">{icon}</span><strong>{row.kind === "tool" ? displayToolName(row.toolName) : row.title}</strong><span className="canvas-process-status" data-status={row.status}>{processStatus(row.status)}{row.elapsed !== null ? ` · ${(row.elapsed / 1000).toFixed(1)}秒` : ""}</span>{["tool", "thinking"].includes(row.kind) && <ChevronRight size={12} className="canvas-process-chevron" />}</>;
  return <article className="canvas-process-row" data-process-kind={row.kind}>
    {row.kind === "tool" || row.kind === "thinking" ? <details><summary className="canvas-process-title">{heading}</summary><div className="canvas-process-body">
      {row.kind === "thinking" ? <Markdown text={row.text} /> : <>
        {row.permission && <p className="canvas-muted">权限：{row.permission === "confirm" ? "操作需用户确认" : row.permission === "auto" ? "按本次授权执行" : row.permission}</p>}
        {row.input !== null && <details><summary>调用参数</summary><ReadableData value={safeCanvasData(row.input)} /></details>}
        {row.output !== null && <details><summary>返回结果</summary><ReadableData value={safeCanvasData(readableTaskValue(row.output))} /></details>}
        <details><summary>原始调用数据</summary><pre className="canvas-json">{JSON.stringify(safeCanvasData({ arguments: row.input, result: readableTaskValue(row.output) }), null, 2)}</pre></details>
      </>}
    </div></details> : <><div className="canvas-process-title">{heading}</div>{row.text && <ReadableData value={safeCanvasData(readableTaskValue(row.text))} />}</>}
    {row.kind === "tool" && row.text && <p className={`canvas-tool-summary ${["failed", "blocked", "error"].includes(row.status) ? "canvas-error" : "canvas-muted"}`}>{row.text}</p>}
  </article>;
});

export default function TaskDetail({ store, docked = false }: { store: CanvasStore; docked?: boolean }) {
  const selectedId = useStore(store, state => state.selectedId);
  const input = selectedId.startsWith("input:");
  const task = useStore(store, state => state.document.tasks[input ? state.document.order.find(id => !state.document.tasks[id].parentId) || "" : state.selectedId]);
  const answer = useStore(store, state => state.answer);
  const [error, setError] = useState(""), [stopping, setStopping] = useState(false), [contextOpen, setContextOpen] = useState(false);
  const [redirectOpen, setRedirectOpen] = useState(false), [redirectDraft, setRedirectDraft] = useState("");
  const [redirecting, setRedirecting] = useState(false), [redirectNotice, setRedirectNotice] = useState("");
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  const [, tick] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null), contextButton = useRef<HTMLButtonElement>(null), contextClose = useRef<HTMLButtonElement>(null);
  const live = Boolean(task && !input && !task.sourceRunId && activeTaskStatuses.has(task.status));
  const scroll = useFollowLatestScroll({ enabled: true, resetKey: selectedId, contentVersion: task, followOnReset: live });
  const bindScroll = useCallback((node: HTMLDivElement | null) => { scroll.containerRef(node); setScrollParent(node); }, [scroll.containerRef]);
  const rows = useMemo(() => task && !input ? taskProcessRows(task) : [], [task, input]);
  const resources = useMemo(() => task && !input ? taskResources(task) : [], [task, input]);
  useEffect(() => {
    setError(""); setStopping(false); setContextOpen(false);
    setRedirectOpen(false); setRedirectDraft(""); setRedirecting(false); setRedirectNotice("");
    const before = document.activeElement as HTMLElement | null; closeRef.current?.focus({ preventScroll: true });
    return () => { if (before?.isConnected) before.focus({ preventScroll: true }); };
  }, [selectedId]);
  useEffect(() => {
    if (contextOpen) contextClose.current?.focus({ preventScroll: true });
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector(".canvas-context-menu")) return;
      event.preventDefault(); event.stopImmediatePropagation();
      if (contextOpen) { setContextOpen(false); contextButton.current?.focus({ preventScroll: true }); }
      else store.getState().select("");
    };
    document.addEventListener("keydown", close, true); return () => document.removeEventListener("keydown", close, true);
  }, [contextOpen, store]);
  useEffect(() => { if (!live) return; const timer = setInterval(() => tick(value => value + 1), 1000); return () => clearInterval(timer); }, [live]);
  if (!task) return null;
  const displayStatus = taskDisplayStatus(task);
  const actionTaskId = task.continuationTaskId || task.id;
  const captain = !task.parentId && !input, name = input ? "用户输入" : captain ? "主智能体汇总" : task.name;
  const canStop = !input && !task.sourceRunId && task.modern && Boolean(task.parentId) && (live || task.status === "awaiting_confirmation");
  const canRedirect = !input && !task.sourceRunId && task.modern && Boolean(task.parentId) && live;
  const redirectReady = ["running", "cancelling", "waiting_supervisor"].includes(task.status);
  const openRedirect = () => {
    setError("");
    setRedirectNotice("");
    setRedirectDraft(`请按以下方向调整「${task.name}」的产出：`);
    setRedirectOpen(true);
  };
  const submitRedirect = async () => {
    const message = redirectDraft.trim();
    if (!message || redirecting) return;
    setRedirecting(true); setError("");
    const runId = store.getState().document.runId;
    try {
      await redirectTask(runId, actionTaskId, message);
      setRedirectOpen(false);
      setRedirectNotice("已交给引擎：这位队员将带着新要求重做。");
      const replay = await fetchCanvasEvents(runId, store.getState().document.cursor);
      store.getState().ingest(replay.events);
    } catch (e) { setError(e instanceof Error ? e.message : "改方向请求提交失败"); }
    finally { setRedirecting(false); }
  };
  const stop = async () => {
    if (stopping) return;
    setStopping(true); setError("");
    try {
      await cancelCanvasTask(store, actionTaskId);
    } catch (e) { setError(e instanceof Error ? e.message : "停止任务失败"); }
    finally { setStopping(false); }
  };
  const conclusion = captain && answer || taskConclusion(task);
  const validation = objectValue(task.result.validation_results);
  const acceptance = objectValue(validation.delivery_quality || validation.runtime_facts);
  const dimensions = Object.fromEntries(Object.entries(objectValue(acceptance.dimensions)).map(([key, value]) => [key, String(value)]));
  const files = objectValue(acceptance.checks).files;
  const fileChecks = Array.isArray(files) ? files.map(objectValue).filter(file => typeof file.path === "string") : [];
  const question = String(task.input.user_query || "此历史记录未保存完整提问。");
  const items: DetailItem[] = [{ id: `${selectedId}:head`, estimate: 160, content: <>
    <div className="canvas-detail-identity"><strong>{input ? "任务发起" : task.name}</strong>{!input && <button type="button" ref={contextButton} aria-haspopup="dialog" aria-expanded={contextOpen} onClick={() => setContextOpen(true)}><FileText size={13} />上下文</button>}
      {canRedirect && <button type="button" className="canvas-redirect-toggle" title={redirectReady ? "调整这个成员的执行方向" : "成员尚未开工，暂不能改方向"} aria-label="改方向" onClick={openRedirect} disabled={!redirectReady || redirecting}><PenLine size={13} /></button>}
      {canStop && <button type="button" className="canvas-stop" title="仅停止此任务；依赖它的任务会阻塞" aria-label="停止此任务" onClick={() => void stop()} disabled={stopping || task.status === "cancelling"}><Square size={13} /></button>}
    </div>
    {canRedirect && redirectOpen && <form className="canvas-redirect" onSubmit={event => { event.preventDefault(); void submitRedirect(); }}>
      <label htmlFor={`redirect-${task.id}`}>改方向</label>
      <textarea id={`redirect-${task.id}`} value={redirectDraft} onChange={event => setRedirectDraft(event.target.value)} rows={3} maxLength={16000} autoFocus />
      <div><button type="submit" disabled={redirecting || !redirectDraft.trim()}>{redirecting ? "提交中…" : "提交给主管"}</button><button type="button" onClick={() => setRedirectOpen(false)} disabled={redirecting}>取消</button></div>
    </form>}
    {redirectNotice && <p className="canvas-muted" role="status">{redirectNotice}</p>}
    {task.sourceRunId && <p className="canvas-muted">来自原团队计划的历史任务</p>}
    <section><h3>{input ? "完整提问" : "任务目标"}</h3><Markdown text={input ? question : task.objective || "此历史记录未保存任务目标。"} /></section>
    {!input && <VerificationScope dimensions={dimensions} />}
    {!input && fileChecks.length > 0 && <section><h3>文件验收</h3><ul className="canvas-resources">
      {fileChecks.map(file => <li key={String(file.path)}><FileText size={13} /><div>
        <span>{fileStatus[String(file.status)] || "未核验"}</span><p>{String(file.path)}</p>
        {typeof file.message === "string" && <p className="canvas-muted">{file.message}</p>}
      </div></li>)}
    </ul></section>}
    {!input && <TaskDependencies key={task.id} store={store} taskId={task.id} />}
    {!input && !task.sourceRunId && task.parentId && task.modern && task.memberId !== "verification_agent" && <WorkerRecordPanel key={`worker:${task.id}`} task={task} store={store} onContinue={() => store.getState().select("")} />}
    {!input && task.result.error ? <section className="canvas-error"><h3>错误</h3><p>{String(task.result.error)}</p></section> : null}
    {!input && rows.length > 0 && <h3 className="canvas-process-heading">执行过程</h3>}
  </> }];
  rows.forEach(row => items.push({ id: row.id, estimate: row.kind === "tool" ? 86 : 112, content: <ProcessRow row={row} /> }));
  items.push({ id: `${selectedId}:foot`, estimate: 220, content: <>
    {!input && <section className="canvas-conclusion"><h3>{captain ? "最终回答" : "结论"}</h3>{conclusion ? <ReadableData value={safeCanvasData(conclusion)} /> : <p className="canvas-muted">{live ? "任务仍在执行，结果将在这里显示。" : "此任务未保存结论。"}</p>}</section>}
    {!input && Object.keys(objectValue(task.result.outputs)).length > 0 && <details className="canvas-result-data"><summary>结构化结果</summary><ReadableData value={safeCanvasData(task.result.outputs)} /></details>}
    {resources.length > 0 && <section><h3>来源与产物 <span className="canvas-muted">{resources.length}</span></h3><ul className="canvas-resources">{resources.map(item => <li key={item.href || item.value}><FileText size={13} /><div><span>{item.label}</span>{item.href ? <a href={item.href} target="_blank" rel="noopener noreferrer">{item.value}</a> : <p>{item.value}</p>}</div></li>)}</ul></section>}
    {input && Array.isArray(task.input.context_refs) && task.input.context_refs.length > 0 && <section><h3>上下文引用</h3><ReadableData value={task.input.context_refs} /></section>}
    {!input && <section className="canvas-run-resources"><h3>执行信息</h3><dl><dt>模型</dt><dd>{task.model.model_name ? String(task.model.model_name) : "此记录未保存模型名称"}</dd><dt>模型策略</dt><dd>{task.model.policy === "fixed" ? "成员固定模型" : "跟随当前会话"}</dd><dt>工具调用</dt><dd>{taskToolCount(task)} 次</dd>{task.startedAt && <><dt>耗时</dt><dd>{taskElapsed(task)}</dd></>}{task.tools.length > 0 && <><dt>可用工具</dt><dd>{task.tools.map(displayToolName).join("、")}</dd></>}</dl></section>}
    {canStop && <p className="canvas-muted">停止此任务后，依赖它的任务会阻塞；已提交的外部操作可能继续执行。</p>}
    {!task.modern && <p className="canvas-muted">旧记录按已有事件还原，未保存的内容无法补回。</p>}
  </> });
  return <aside className={`canvas-detail ${docked ? "is-docked" : "is-floating"}`} aria-label={`${name}任务详情`}>
    <header><div><strong>{name}</strong><span data-status={displayStatus}>{input ? "完整提问" : `${statusLabels[displayStatus]}${task.qualityStatus !== "not_evaluated" || task.status === "completed" ? ` · ${taskQualityLabel(task)}` : ""}${task.startedAt ? ` · ${taskElapsed(task)}` : ""}`}</span></div><button type="button" ref={closeRef} onClick={() => store.getState().select("")} aria-label="关闭任务详情"><X size={18} /></button></header>
    <div className="canvas-detail-scroll-shell"><div className="canvas-detail-scroll" ref={bindScroll} role="region" aria-label="运行详情" tabIndex={0} onKeyDown={event => { if (event.key === "End") { event.preventDefault(); scroll.followLatest(); } }}><DetailList items={items} parent={scrollParent} live={live} /></div>
      {!scroll.isFollowingLatest && <button type="button" className="canvas-follow" onClick={scroll.followLatest} aria-label="回到最新事件"><ArrowDown size={16} /></button>}
    </div>
    {error && <div className="canvas-detail-error canvas-error" role="alert">{error}</div>}
    {contextOpen && <div className="canvas-context-reader" role="dialog" aria-label="收到的上下文"><header><button type="button" ref={contextClose} onClick={() => { setContextOpen(false); contextButton.current?.focus({ preventScroll: true }); }} aria-label="返回执行详情"><ArrowLeft size={15} /></button><strong>收到的上下文</strong></header><div className="canvas-context-content"><ReadableData value={safeCanvasData(task.input)} /><details><summary>原始上下文数据</summary><pre className="canvas-json">{JSON.stringify(safeCanvasData(task.input), null, 2)}</pre></details></div></div>}
  </aside>;
}
