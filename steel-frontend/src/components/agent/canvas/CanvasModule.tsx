import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { ChevronDown, ChevronRight, Expand, GitBranch, LoaderCircle } from "lucide-react";
import type { AgentRunEvent } from "../../../agent/types";
import { useAuth } from "../../../context/AuthContext";
import { canvasPreferences, createCanvasStore, type CanvasStore } from "./store";
import { activeTaskStatuses, projectCanvas, taskElapsed } from "./projection";
import { canvasScene, estimateCanvasBounds, fitInlineCanvas } from "./scene";
import { useCanvasReplay } from "./useCanvasReplay";
import { CanvasVideoStatus } from "./CanvasVideoButton";
import { createCanvasVideoExportStore, type CanvasVideoExportStore } from "./videoExportStore";
import { AgentReplayTime } from "../replay/ReplayTime";
import "./canvas.css";

const CanvasGraph = lazy(() => import("./CanvasGraph"));
const TaskDetail = lazy(() => import("./TaskDetail"));
const CanvasWorkspace = lazy(() => import("./CanvasWorkspace"));
type CanvasHub = { getStore: (runId: string) => CanvasStore; retain: (store: CanvasStore) => () => void; open: (runId: string, sessionId?: string) => void; close: () => void };
const Hub = createContext<(CanvasHub & { activeRunId: string; videoExport: CanvasVideoExportStore }) | null>(null);
const readRoute = () => new URLSearchParams(window.location.search).get("canvas_run") || "";
export function AgentCanvasProvider({ children }: { children: ReactNode }) {
  const { authUser, isAuthenticated } = useAuth();
  return <CanvasScope key={authUser?.username || "guest"} authenticated={isAuthenticated}>{children}</CanvasScope>;
}
function CanvasScope({ children, authenticated }: { children: ReactNode; authenticated: boolean }) {
  const stores = useRef(new Map<string, { store: CanvasStore; leases: number }>());
  const [runId, setRunId] = useState(readRoute);
  const [videoExport] = useState(createCanvasVideoExportStore);
  const session = useRef(new URLSearchParams(window.location.search).get("canvas_session") || "");
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const handler = () => { session.current = new URLSearchParams(window.location.search).get("canvas_session") || ""; setRunId(readRoute()); }; window.addEventListener("popstate", handler);
    return () => window.removeEventListener("popstate", handler);
  }, []);
  useEffect(() => {
    if (authenticated) return videoExport.getState().observe();
  }, [authenticated, videoExport]);
  const hub = useMemo<CanvasHub>(() => ({
    getStore: id => {
      let entry = stores.current.get(id);
      if (!entry) { entry = { store: createCanvasStore(id), leases: 0 }; stores.current.set(id, entry); }
      return entry.store;
    },
    retain: store => {
      const id = store.getState().document.runId;
      const entry = stores.current.get(id) || { store, leases: 0 };
      entry.leases++; stores.current.set(id, entry);
      return () => { entry.leases--; if (entry.leases === 0 && stores.current.get(id) === entry) stores.current.delete(id); };
    },
    open: (id, sessionId = "") => {
      previousFocus.current = document.activeElement as HTMLElement | null; session.current = sessionId;
      const url = new URL(window.location.href); url.searchParams.set("canvas_run", id);
      if (sessionId) url.searchParams.set("canvas_session", sessionId); else url.searchParams.delete("canvas_session");
      if (readRoute()) window.history.replaceState(window.history.state, "", url);
      else window.history.pushState({ ...window.history.state, agentCanvas: true }, "", url);
      setRunId(id);
    },
    close: () => {
      const url = new URL(window.location.href); url.searchParams.delete("canvas_run"); url.searchParams.delete("canvas_session");
      window.history.replaceState({ ...window.history.state, agentCanvas: false }, "", url); setRunId("");
      if (session.current) window.dispatchEvent(new CustomEvent("agent-canvas-return", { detail: { sessionId: session.current } }));
      setTimeout(() => previousFocus.current?.isConnected && previousFocus.current.focus({ preventScroll: true }), 0);
    },
  }), []);
  const value = useMemo(() => ({ ...hub, activeRunId: runId, videoExport }), [hub, runId, videoExport]);
  return <Hub.Provider value={value}>
    {children}
    {authenticated && (runId
      ? <Suspense fallback={<div className="canvas-workspace canvas-loading">正在打开画布…</div>}>
        <WorkspaceHost key={runId} runId={runId} videoExport={videoExport} onSession={id => { session.current ||= id; }} />
      </Suspense>
      : <CanvasVideoStatus videoExport={videoExport} />)}
  </Hub.Provider>;
}
export function useCanvasHub() { return useContext(Hub); }
function WorkspaceHost({ runId, videoExport, onSession }: { runId: string; videoExport: CanvasVideoExportStore; onSession: (id: string) => void }) {
  const hub = useCanvasHub()!;
  const { getStore, retain } = hub;
  const store = useMemo(() => getStore(runId), [getStore, runId]);
  useEffect(() => retain(store), [retain, store]);
  return <CanvasWorkspace store={store} videoExport={videoExport} onClose={hub.close} onSession={onSession} />;
}

export function CanvasStatusStrip({ store, onOpen }: { store: CanvasStore; onOpen?: () => void }) {
  const doc = useStore(store, state => state.document), collapsed = useStore(store, state => state.collapsed);
  const replayTime = useContext(AgentReplayTime);
  const [, tick] = useState(0);
  const tasks = doc.order.map(id => doc.tasks[id]).filter(task => task.parentId);
  const waitingForApproval = doc.runStatus === "needs_confirmation";
  const active = !waitingForApproval && tasks.some(task => !task.sourceRunId && activeTaskStatuses.has(task.status));
  const needsClock = active && replayTime === null;
  useEffect(() => { if (!needsClock) return; const timer = setInterval(() => tick(v => v + 1), 1000); return () => clearInterval(timer); }, [needsClock]);
  const completed = tasks.filter(task => task.status === "completed").length;
  const pending = waitingForApproval || tasks.some(task => task.status === "awaiting_confirmation");
  const failed = tasks.some(task => ["failed", "blocked", "cancelled", "interrupted"].includes(task.status));
  const label = doc.runStatus === "cancelled" ? "已取消" : doc.runStatus === "interrupted" ? "运行等待恢复" : pending ? "等待确认" : tasks.some(task => task.status === "waiting_supervisor") ? "成员正在请示" : active ? "协作中" : failed ? "部分任务未完成" : "协作完成";
  return <div className="canvas-status-strip">
    <button type="button" onClick={() => store.getState().collapse()} aria-expanded={!collapsed} aria-label={collapsed ? "展开多智能体画布" : "收起多智能体画布"}>{collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}<GitBranch size={15} /><strong>多智能体</strong></button>
    <span className="canvas-strip-state">{active && <LoaderCircle size={12} className="animate-spin" />}{label}</span>
    <span>{completed}/{tasks.length}</span><time>{taskElapsed({ startedAt: doc.startedAt, endedAt: doc.endedAt }, replayTime ?? undefined)}</time>
    {onOpen && <button type="button" className="canvas-open" onClick={onOpen} title="在画布打开" aria-label="在画布打开"><Expand size={14} /><span>在画布打开</span></button>}
  </div>;
}
function InlineCanvas({ events, sessionId, answer = "" }: { events: AgentRunEvent[]; sessionId?: string; answer?: string }) {
  const historical = useContext(AgentReplayTime) !== null;
  const liveHub = useCanvasHub();
  const hub = historical ? null : liveHub;
  const getStore = hub?.getStore, retain = hub?.retain;
  const runId = events[0]?.run_id || "";
  const store = useMemo(() => getStore?.(runId) || createCanvasStore(runId), [getStore, runId]);
  const doc = useStore(store, state => state.document);
  const hasChildren = doc.order.some(id => Boolean(doc.tasks[id].parentId));
  const replay = useCanvasReplay(store, !historical && Boolean(runId) && hasChildren
    && !(doc.endedAt && answer) && hub?.activeRunId !== runId);
  const collapsed = useStore(store, state => state.collapsed), selected = useStore(store, state => state.selectedId);
  const container = useRef<HTMLElement>(null);
  const [activated, setActivated] = useState(historical);
  const layout = useStore(canvasPreferences, state => state.layout);
  const fallback = useMemo(() => { const box = estimateCanvasBounds(canvasScene(doc), layout); return fitInlineCanvas(box.width, box.height, 718).height; }, [doc.topology, layout]);
  const [height, setHeight] = useState<number | null>(null);
  const measure = useCallback((value: number) => setHeight(value), []);
  useEffect(() => retain?.(store), [retain, store]);
  useLayoutEffect(() => {
    if (historical) store.setState({ document: projectCanvas(events, store.getState().document), answer });
  }, [historical, store, events, answer]);
  useEffect(() => { if (!historical) store.getState().ingest(events); }, [historical, store, events]);
  useEffect(() => { if (!historical && answer) store.getState().setAnswer(answer); }, [historical, store, answer]);
  useEffect(() => {
    if (!hasChildren || activated || !container.current) return;
    // Scroll restoration and layout changes must not discard an initialized preview.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setActivated(true); observer.disconnect();
    }, { rootMargin: "160px" });
    observer.observe(container.current); return () => observer.disconnect();
  }, [hasChildren, activated]);
  if (!hasChildren) return null;
  return <section ref={container} className="agent-canvas-inline" aria-label="多智能体画布">
    {replay.error && <div className="canvas-recovery-error" role="status">{replay.error}<button type="button" onClick={replay.reconnect}>重新连接</button></div>}
    <CanvasStatusStrip store={store} onOpen={hub ? () => hub.open(runId, sessionId) : undefined} />
    {!collapsed && <div className="canvas-inline-stage" style={{ height: height ?? fallback }} aria-hidden={!activated}>{activated && <Suspense fallback={<div className="canvas-loading">正在加载画布…</div>}><CanvasGraph store={store} onMeasure={measure} /></Suspense>}</div>}
    {selected && !historical && !hub?.activeRunId && <Suspense fallback={null}><TaskDetail store={store} /></Suspense>}
  </section>;
}
export default function AgentCanvas({ events, sessionId, finalAnswer }: { events: AgentRunEvent[]; sessionId?: string; finalAnswer?: string }) {
  const groups = useMemo(() => {
    const runs = new Map<string, AgentRunEvent[]>();
    for (const event of events) { const group = runs.get(event.run_id) || []; group.push(event); runs.set(event.run_id, group); }
    return [...runs.entries()];
  }, [events]);
  return <>{groups.map(([id, runEvents], index) => <InlineCanvas key={id} events={runEvents} sessionId={sessionId} answer={index === groups.length - 1 ? finalAnswer : undefined} />)}</>;
}
