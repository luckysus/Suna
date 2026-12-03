import { useEffect, useRef, useState } from "react";
import { API_BASE } from "../../../services/api";
import { fetchCanvasEvents, type ExecutionState } from "./transport";
import type { CanvasStore } from "./store";

export function useCanvasReplay(store: CanvasStore, enabled = true, onSession?: (id: string) => void) {
  const [error, setError] = useState(""), [loaded, setLoaded] = useState(false);
  const [execution, setExecution] = useState<ExecutionState | null>(null);
  const [retry, setRetry] = useState(0);
  const sessionCallback = useRef(onSession);
  sessionCallback.current = onSession;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>, inFlight = false;
    const poll = async () => {
      if (inFlight || controller.signal.aborted) return;
      clearTimeout(timer); inFlight = true;
      let finished = false;
      try {
        const doc = store.getState().document;
        const result = await fetchCanvasEvents(doc.runId, doc.cursor, controller.signal);
        if (controller.signal.aborted) return;
        store.getState().ingest(result.events);
        setExecution(result.execution); setLoaded(true); setError("");
        if (result.sessionId) sessionCallback.current?.(result.sessionId);
        finished = Boolean(store.getState().document.endedAt && !result.execution?.is_active);
        if (finished) {
          const response = await fetch(`${API_BASE}/api/agent/runs/${encodeURIComponent(doc.runId)}`, { credentials: "include", signal: controller.signal });
          if (!response.ok) throw new Error("正在同步最终结果，请稍后重试");
          const saved = await response.json();
          if (controller.signal.aborted) return;
          finished = saved.execution?.response_ready ?? saved.status !== "running";
          if (saved.execution) setExecution(saved.execution);
          if (finished) {
            store.getState().ingest(saved.agentEvents || []);
            if (typeof saved.answer === "string") store.getState().setAnswer(saved.answer);
          }
        } else if (result.isActive === false && !store.getState().document.endedAt) {
          setError("连接已中断，正在同步后台状态…");
        }
      } catch (error) {
        finished = false;
        if (!controller.signal.aborted) { setLoaded(true); setError(error instanceof Error ? error.message : "无法同步运行状态"); }
      } finally {
        inFlight = false;
        if (!controller.signal.aborted && !finished) timer = setTimeout(() => void poll(), 2000);
      }
    };
    const visible = () => { if (document.visibilityState === "visible") void poll(); };
    const online = () => void poll();
    document.addEventListener("visibilitychange", visible); window.addEventListener("online", online);
    void poll();
    return () => {
      controller.abort(); clearTimeout(timer);
      document.removeEventListener("visibilitychange", visible); window.removeEventListener("online", online);
    };
  }, [store, enabled, retry]);
  return { error, setError, loaded, execution, reconnect: () => setRetry(value => value + 1) };
}
