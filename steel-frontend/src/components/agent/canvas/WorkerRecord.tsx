import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { API_BASE } from "../../../services/api";
import { createClientRequestId } from "../../../services/requestId";
import { selectWorkerContinuation, sendTeamMessage } from "../../../services/agentTeam";
import { activeTaskStatuses, type CanvasTask } from "./projection";
import { fetchCanvasEvents } from "./transport";
import type { CanvasStore } from "./store";
import AnswerRenderer from "../../answer/AnswerRenderer";

type WorkerRecord = {
  run_id: string; task_id: string; session_id: string; revision: number; can_continue: boolean;
  continuation_reason: string; partial: boolean; message_count: number; next_cursor: number | null;
  spec: { role: string; continuation_index?: number }; transcript: Record<string, unknown>[];
};
type ToolPage = { results: { call_key: string; value: unknown }[]; next_cursor: number | null };

export default function WorkerRecordPanel({ task, store, onContinue }: { task: CanvasTask; store: CanvasStore; onContinue?: () => void }) {
  const runId = store.getState().document.runId, live = activeTaskStatuses.has(task.status);
  const recordTaskId = task.continuationTaskId || task.id;
  const endedAt = useStore(store, state => state.document.endedAt);
  const [record, setRecord] = useState<WorkerRecord | null>(null), [open, setOpen] = useState(false);
  const [tools, setTools] = useState<ToolPage | null>(null), [error, setError] = useState("");
  const [loading, setLoading] = useState(false), [note, setNote] = useState(""), [sending, setSending] = useState(false), [notice, setNotice] = useState("");
  const pendingMessage = useRef<{ note: string; id: string } | null>(null);
  const path = `${API_BASE}/api/agent/runs/${encodeURIComponent(runId)}/tasks/${encodeURIComponent(recordTaskId)}/worker`;
  const read = async <T,>(url: string, signal?: AbortSignal): Promise<T> => {
    const response = await fetch(url, { credentials: "include", signal });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.detail || "无法读取 Worker 记录");
    return payload as T;
  };
  useEffect(() => {
    const controller = new AbortController();
    setError(""); setLoading(true);
    void read<WorkerRecord>(path, controller.signal).then(value => { setRecord(value); setTools(null); }).catch(e => {
      if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "无法读取工作记录");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, live, endedAt]);
  const load = async (more = false) => {
    setLoading(true); setError("");
    try {
      const value = await read<WorkerRecord>(`${path}?after=${more ? record?.next_cursor || 0 : 0}`);
      if (more && record && record.revision !== value.revision) {
        setRecord(await read<WorkerRecord>(path)); setTools(null); setNotice("记录已更新，已重新读取最新版本。");
      } else setRecord(previous => ({ ...value, transcript: more ? [...(previous?.transcript || []), ...value.transcript] : value.transcript }));
    } catch (e) { setError(e instanceof Error ? e.message : "无法读取工作记录"); }
    finally { setLoading(false); }
  };
  const loadTools = async () => {
    setLoading(true); setError("");
    try {
      const value = await read<ToolPage>(`${path}/tool-results?after=${tools?.next_cursor || 0}`);
      setTools(previous => ({ ...value, results: [...(previous?.results || []), ...value.results] }));
    } catch (e) { setError(e instanceof Error ? e.message : "无法读取工具结果"); }
    finally { setLoading(false); }
  };
  const send = async () => {
    const text = note.trim(); if (!text || sending) return;
    setSending(true); setError("");
    const pending = pendingMessage.current?.note === text ? pendingMessage.current : { note: text, id: createClientRequestId() };
    pendingMessage.current = pending;
    try {
      await sendTeamMessage(runId, text, recordTaskId, pending.id);
      pendingMessage.current = null; setNote(""); setNotice("已送达此 Worker，将在安全执行边界处理；如正在请示，这条说明将作为本次答复。");
      const replay = await fetchCanvasEvents(runId, store.getState().document.cursor); store.getState().ingest(replay.events);
    } catch (e) { setError(e instanceof Error ? e.message : "指令发送失败"); }
    finally { setSending(false); }
  };
  return <section className="canvas-worker-record" aria-label="Worker 工作记录">
    <h3>Worker 工作记录</h3>
    {record && <p className="canvas-muted">{record.message_count} 条消息{record.partial ? " · 含未完成工作" : ""}{record.spec.continuation_index ? ` · 第 ${record.spec.continuation_index} 次续做` : ""}</p>}
    <div className="canvas-worker-actions"><button type="button" disabled={loading} onClick={() => { setOpen(value => !value); if (!record) void load(); }} aria-expanded={open}>{open ? "收起完整记录" : "查看完整工作记录"}</button>
      <button type="button" disabled={loading} onClick={() => void load()}>刷新记录</button>
      {record?.can_continue && <button type="button" onClick={() => {
        selectWorkerContinuation({ run_id: runId, task_id: recordTaskId, revision: record.revision, role: record.spec.role, sessionId: record.session_id });
        onContinue?.();
      }}>让原 Worker 继续</button>}</div>
    {record && !live && !record.can_continue && <p className="canvas-muted">{record.continuation_reason}</p>}
    {open && record && <div className="canvas-worker-transcript">{record.transcript.map((message, i) => <article key={i}><strong>{({ user: "任务／补充指令", assistant: "Worker", tool: "工具返回" }[String(message.role)] || String(message.role))}{message.name ? ` · ${String(message.name)}` : ""}</strong>
      {typeof message.content === "string" && message.content && (message.role === "tool" ? <pre className="canvas-json">{message.content}</pre> : <AnswerRenderer answer={message.content} literatureResults={[]} streaming={false}/>)}
      {Array.isArray(message.tool_calls) && <details><summary>工具调用</summary><pre className="canvas-json">{JSON.stringify(message.tool_calls, null, 2)}</pre></details>}
    </article>)}{record.next_cursor !== null && <button type="button" disabled={loading} onClick={() => void load(true)}>读取后续工作记录</button>}
      <button type="button" disabled={loading || Boolean(tools && tools.next_cursor === null)} onClick={() => void loadTools()}>{tools ? tools.next_cursor === null ? "已读取全部工具结果" : "继续读取工具结果" : "读取完整工具结果"}</button>
      {tools?.results.map((result, i) => <details key={`${result.call_key}:${i}`}><summary>{result.call_key.split(":")[0]} · 原始结果</summary><pre className="canvas-json">{JSON.stringify(result.value, null, 2)}</pre></details>)}
    </div>}
    {live && <form onSubmit={event => { event.preventDefault(); void send(); }}><label htmlFor={`worker-note-${task.id}`}>向此 Worker 补充说明</label><textarea id={`worker-note-${task.id}`} value={note} maxLength={16000} rows={2} onChange={event => setNote(event.target.value)} placeholder={task.status === "waiting_supervisor" ? "回复本次请示，或让主管在对话中统一决定…" : "说明将在下一次模型决策前读取…"}/><button type="submit" disabled={sending || !note.trim()}>{sending ? "正在发送…" : task.status === "waiting_supervisor" ? "答复此 Worker" : "发送给此 Worker"}</button></form>}
    {loading && <p className="canvas-muted" role="status">正在读取记录…</p>}{notice && <p role="status">{notice}</p>}{error && <p className="canvas-error" role="alert">{error}</p>}
  </section>;
}
