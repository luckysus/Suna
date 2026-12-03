import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getViewportForBounds, Background, Position, ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow, type NodeMouseHandler, type OnMoveStart, type OnMoveEnd, type Viewport } from "@xyflow/react";
import { useStore } from "zustand";
import { GitBranch, GitFork, LoaderCircle, Pencil, RotateCcw, Unlink, Workflow } from "lucide-react";
import { canvasPreferences, type CanvasStore } from "./store";
import { layoutCanvas, type LayoutResult } from "./layout";
import { canvasScene, failedBranchTaskIds, fitInlineCanvas, FRAME_PADDING, graphNeighborhood, NODE_HEIGHT, NODE_WIDTH, type CanvasLayout, type CanvasScene } from "./scene";
import CanvasNode, { type TaskNode } from "./CanvasNode";
import CanvasEdge, { type TaskEdge } from "./CanvasEdge";
import CanvasMenu, { type CanvasMenuTarget } from "./CanvasMenu";
import CanvasPeek, { type PeekTarget } from "./CanvasPeek";
import { CanvasPaint } from "./paint";
import { canConnectDependency, canEditDependencies } from "./dependencies";
import { updateTaskDependencies } from "./transport";
import { AgentReplayTime } from "../replay/ReplayTime";
import "@xyflow/react/dist/style.css";
import "./canvas.css";

const nodeTypes = { task: CanvasNode }, edgeTypes = { taskEdge: CanvasEdge };
const proOptions = { hideAttribution: true };
const viewports = new WeakMap<CanvasStore, { viewport: Viewport; key: string; width: number; height: number }>();
export type PlacedScene = { scene: CanvasScene; direction: CanvasLayout; box: LayoutResult };
type Props = { store: CanvasStore; interactive?: boolean; showSummary?: boolean; onMeasure?: (height: number) => void;
  playback?: { placed: PlacedScene; now: number; showDataFlow: boolean; viewport: Viewport } };

function Flow({ store, interactive = false, showSummary = true, onMeasure, playback }: Props) {
  const replaying = Boolean(playback);
  const historicalTime = useContext(AgentReplayTime);
  const topology = useStore(store, state => state.document.topology);
  const direction = useStore(canvasPreferences, state => state.layout);
  const showDataFlow = useStore(canvasPreferences, state => state.showDataFlow);
  const selected = useStore(store, state => state.selectedId);
  const editableKey = useStore(store, state => state.document.order.filter(id => canEditDependencies(state.document, state.document.tasks[id])).join("|"));
  const [editing, setEditing] = useState(false), [saving, setSaving] = useState(false), [editError, setEditError] = useState("");
  const [showFailed, setShowFailed] = useState(false);
  const failedKey = useStore(store, state => JSON.stringify([...failedBranchTaskIds(state.document)]));
  const failedIds = useMemo<Set<string>>(() => new Set(JSON.parse(failedKey)), [failedKey]);
  const failedVisible = showFailed || editing || failedIds.has(selected);
  const [selectedEdge, setSelectedEdge] = useState<{ source: string; target: string } | null>(null);
  const hasDataFlow = useStore(store, state => state.document.order.some(id => Object.keys(state.document.tasks[id].input.upstream_results || {}).length > 0));
  const scene = useMemo(() => canvasScene(store.getState().document,
    failedVisible ? new Set() : failedIds, showSummary), [store, topology, failedVisible, failedIds, showSummary]);
  const [laidOut, setPlaced] = useState<PlacedScene | null>(null), [error, setError] = useState("");
  const placed = playback?.placed ?? laidOut;
  const [retry, setRetry] = useState(0), [width, setWidth] = useState(718);
  const [viewHeight, setViewHeight] = useState(0);
  const [menu, setMenu] = useState<CanvasMenuTarget | null>(null), [hovered, setHovered] = useState<PeekTarget | null>(null), [peek, setPeek] = useState<PeekTarget | null>(null);
  const host = useRef<HTMLDivElement>(null), fitted = useRef(false);
  const demoMode = interactive && historicalTime !== null && !replaying;
  const [demoViewport, setDemoViewport] = useState<Viewport | undefined>(undefined);
  const demoCurrentView = useRef<Viewport | null>(null);
  const demoPrevPlaced = useRef<PlacedScene | null>(null);
  const { fitView, setViewport, setCenter, viewportInitialized } = useReactFlow<TaskNode, TaskEdge>();
  const initialized = useNodesInitialized();
  const motion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300;
  const fit = useCallback(() => { void fitView({ padding: .2, duration: fitted.current ? motion() : 0 }); }, [fitView]);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(() => {
    if (replaying) return;
    let cancelled = false; setError("");
    layoutCanvas(scene, direction, interactive ? "view" : "width").then(box => {
      if (!cancelled) setPlaced({ scene, direction, box });
    }).catch(e => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [scene, direction, interactive, retry, replaying]);
  useEffect(() => {
    if (replaying || !host.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width;
      if (next > 0) setWidth(current => Math.abs(next - current) > 1 ? next : current);
      if (interactive) setViewHeight(current => Math.abs(entry.contentRect.height - current) > 1 ? entry.contentRect.height : current);
    });
    observer.observe(host.current); return () => observer.disconnect();
  }, [interactive, replaying]);
  const inline = useMemo(() => fitInlineCanvas(placed?.box.width || 718, placed?.box.height || 180, width), [placed, width]);
  useEffect(() => { if (!interactive && placed) onMeasure?.(inline.height); }, [interactive, placed, inline.height, onMeasure]);
  useLayoutEffect(() => {
    if (!demoMode || !placed) return;
    const w = Math.max(1, host.current?.clientWidth || width);
    const h = Math.max(1, host.current?.clientHeight || viewHeight || 540);
    const bounds = {
      x: FRAME_PADDING,
      y: FRAME_PADDING,
      width: Math.max(1, placed.box.width - FRAME_PADDING * 2),
      height: Math.max(1, placed.box.height - FRAME_PADDING * 2),
    };
    const target = getViewportForBounds(bounds, w, h, 0.1, 1.35, 0.12);
    const inPreview = Boolean(host.current?.closest(".agent-demo-preview"));
    const paused = Boolean(host.current?.closest("[data-replay-paused='true']"));
    const prev = demoPrevPlaced.current;
    const cur = demoCurrentView.current;
    demoPrevPlaced.current = placed;

    if (!cur || !prev || !inPreview || paused || motion() === 0) {
      demoCurrentView.current = target;
      setDemoViewport(target);
      return;
    }

    // Align onto the existing input anchor before paint so newly added workers sprout
    // directly out from it instead of jumping in from the bottom-right corner.
    const anchorId = placed.scene.inputId;
    const oldAnchor = prev.box.positions[anchorId];
    const newAnchor = placed.box.positions[anchorId];
    const aligned: Viewport = oldAnchor && newAnchor
      ? {
          x: cur.x + (oldAnchor.x - newAnchor.x) * cur.zoom,
          y: cur.y + (oldAnchor.y - newAnchor.y) * cur.zoom,
          zoom: cur.zoom,
        }
      : cur;

    demoCurrentView.current = aligned;
    setDemoViewport(aligned);

    let raf = 0;
    const duration = 260;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / duration);
      const weight = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      const next: Viewport = {
        x: aligned.x + (target.x - aligned.x) * weight,
        y: aligned.y + (target.y - aligned.y) * weight,
        zoom: aligned.zoom + (target.zoom - aligned.zoom) * weight,
      };
      demoCurrentView.current = next;
      setDemoViewport(next);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [demoMode, placed, width, viewHeight]);
  useEffect(() => {
    if (replaying || demoMode || !placed || !initialized || !viewportInitialized) return;
    if (!interactive) {
      void setViewport({ x: inline.x, y: inline.y, zoom: inline.zoom }); return;
    }
    const key = `${placed.direction}:${placed.scene.key}`;
    // A dock/column resize settles before fitting; content-only updates never enter here.
    const timer = setTimeout(() => {
      const saved = viewports.get(store), size = host.current;
      if (!fitted.current && saved?.key === key && size && Math.abs(saved.width - size.clientWidth) < 2 && Math.abs(saved.height - size.clientHeight) < 2) void setViewport(saved.viewport);
      else fit();
      fitted.current = true;
    }, fitted.current ? 160 : 0);
    return () => clearTimeout(timer);
  }, [placed, initialized, viewportInitialized, width, viewHeight, interactive, inline, store, setViewport, fit, replaying, demoMode]);
  useEffect(() => {
    setPeek(null);
    if (!hovered || menu) return;
    const timer = setTimeout(() => setPeek(hovered), 350);
    return () => clearTimeout(timer);
  }, [hovered, menu]);
  useEffect(() => {
    if (!interactive || !placed) return;
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key.toLowerCase() !== "f" || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement)?.closest("input,textarea,select,[contenteditable=true],.canvas-context-menu")) return;
      event.preventDefault(); fit();
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [interactive, placed, fit]);
  const nodes = useMemo<TaskNode[]>(() => (placed?.scene.nodes || []).map(node => ({
    id: node.id, type: "task", position: placed!.box.positions[node.id], data: { store, taskId: node.taskId, kind: node.kind, vertical: placed!.direction === "tree" },
    width: NODE_WIDTH, height: NODE_HEIGHT, selected: node.id === selected,
    measured: { width: NODE_WIDTH, height: NODE_HEIGHT },
    connectable: editing && !saving && node.kind === "member",
    sourcePosition: placed!.direction === "tree" ? Position.Bottom : Position.Right,
    targetPosition: placed!.direction === "tree" ? Position.Top : Position.Left,
    ariaLabel: `${node.kind === "input" ? "用户输入" : node.kind === "captain" ? "主智能体汇总" : store.getState().document.tasks[node.taskId]?.name}，按回车查看详情`,
  })), [placed, store, selected, editing, saving, editableKey]);
  const edges = useMemo<TaskEdge[]>(() => {
    const links = placed?.scene.edges || [];
    return links.map(edge => {
      const outgoing = links.filter(link => link.source === edge.source), incoming = links.filter(link => link.target === edge.target);
      const editable = editing && edge.kind === "dependency" && canEditDependencies(store.getState().document, store.getState().document.tasks[edge.target]);
      const chosen = Boolean(editing && selectedEdge?.source === edge.source && selectedEdge.target === edge.target);
      return { ...edge, type: "taskEdge", selectable: editable, focusable: editable, reconnectable: editable && chosen ? "source" : false,
        selected: chosen, zIndex: chosen ? 1000 : 0,
        data: { store, kind: edge.kind, vertical: placed!.direction === "tree", sourcePort: outgoing.indexOf(edge), sources: outgoing.length, targetPort: incoming.indexOf(edge), targets: incoming.length, route: placed!.box.edgeRoutes?.[edge.id] },
        ariaLabel: edge.kind === "dependency" ? "任务依赖" : edge.kind === "delegation" ? "任务委派" : edge.kind === "input" ? "提问输入" : "结果汇总" };
    });
  }, [placed, store, editing, editableKey, selectedEdge]);
  const changeDependencies = async (target: string, source: string, previousSource?: string, remove = false) => {
    if (saving) return;
    const doc = store.getState().document, task = doc.tasks[target];
    if (!canEditDependencies(doc, task) || (!remove && !canConnectDependency(doc, source, target))) { setEditError("只能修改尚未开始的同组任务，且不能形成循环依赖。"); return; }
    const deps = task.dependsOn.filter(id => id !== previousSource && (!remove || id !== source));
    if (!remove && !deps.includes(source)) deps.push(source);
    setSaving(true); setEditError("");
    try { await updateTaskDependencies(store, task, deps); setSelectedEdge(null); }
    catch (e) { setEditError(e instanceof Error ? e.message : "依赖修改失败"); }
    finally { setSaving(false); }
  };
  const related = useMemo(() => hovered && placed ? graphNeighborhood(placed.scene, hovered.node.id) : null, [hovered, placed]);
  const paintedDataFlow = playback?.showDataFlow ?? showDataFlow, now = playback?.now ?? historicalTime ?? undefined;
  const paint = useMemo(() => ({ related, showDataFlow: paintedDataFlow, focusedId: selected, scene: placed?.scene || null, now }),
    [related, paintedDataFlow, selected, placed, now]);
  const hover = useCallback((id: string, element: Element) => {
    const node = placed?.scene.nodes.find(item => item.id === id);
    if (node) setHovered({ node, rect: element.getBoundingClientRect() });
  }, [placed]);
  const openMenu = useCallback((x: number, y: number, id = "") => {
    setHovered(null); setMenu({ x, y, id, kind: placed?.scene.nodes.find(node => node.id === id)?.kind });
  }, [placed]);
  const onNodeClick = useCallback<NodeMouseHandler<TaskNode>>((_event, node) => { setHovered(null); store.getState().select(node.id); }, [store]);
  const onNodeEnter = useCallback<NodeMouseHandler<TaskNode>>((event, node) => hover(node.id, event.currentTarget), [hover]);
  const onNodeLeave = useCallback(() => setHovered(null), []);
  const onNodeMenu = useCallback<NodeMouseHandler<TaskNode>>((event, node) => { if (interactive) { event.preventDefault(); openMenu(event.clientX, event.clientY, node.id); } }, [interactive, openMenu]);
  const onPaneMenu = useCallback((event: { preventDefault: () => void; clientX: number; clientY: number }) => { if (interactive) { event.preventDefault(); openMenu(event.clientX, event.clientY); } }, [interactive, openMenu]);
  const onMoveStart = useCallback<OnMoveStart>(event => { if (event) { setHovered(null); setMenu(null); } }, []);
  const onMoveEnd = useCallback<OnMoveEnd>((_event, viewport) => {
    if (interactive && placed && host.current) viewports.set(store, { viewport, key: `${placed.direction}:${placed.scene.key}`, width: host.current.clientWidth, height: host.current.clientHeight });
  }, [interactive, placed, store]);
  return <CanvasPaint.Provider value={paint}><div ref={host} className={`canvas-flow ${interactive ? "is-interactive" : ""}`} style={interactive || replaying ? undefined : { height: inline.height }} tabIndex={interactive ? 0 : -1}
    data-replay-graph-pending={historicalTime !== null && (!placed || placed.scene.key !== scene.key || !initialized || !viewportInitialized || (demoMode && !demoViewport)) ? "true" : undefined}
    aria-label={interactive ? "多智能体画布，F 适应画布，右键打开菜单" : "多智能体执行预览"}
    onFocusCapture={event => {
      const node = (event.target as HTMLElement).closest(".react-flow__node");
      if (node) hover(node.getAttribute("data-id") || "", node);
    }} onBlurCapture={event => { if (!(event.relatedTarget as HTMLElement | null)?.closest(".react-flow__node")) setHovered(null); }}
    onKeyDown={event => {
      const target = event.target as HTMLElement, node = target.closest<HTMLElement>(".react-flow__node");
      if (target.closest("input,textarea,select,[contenteditable=true]") || event.ctrlKey || event.metaKey || event.altKey) return;
      if (editing && selectedEdge && ["Delete", "Backspace"].includes(event.key)) { event.preventDefault(); void changeDependencies(selectedEdge.target, selectedEdge.source, undefined, true); }
      if (node && ["Enter", " "].includes(event.key)) { event.preventDefault(); setHovered(null); store.getState().select(node.dataset.id || ""); }
      if (interactive && (event.key === "ContextMenu" || event.shiftKey && event.key === "F10")) {
        event.preventDefault(); const rect = (node || host.current!).getBoundingClientRect(); openMenu(rect.x + rect.width / 2, rect.y + Math.min(rect.height / 2, 100), node?.dataset.id);
      }
      if (event.key === "Escape" && hovered) { event.preventDefault(); event.stopPropagation(); setHovered(null); }
    }}>
    <ReactFlow<TaskNode, TaskEdge> id={replaying ? "canvas-video-replay" : undefined} nodes={nodes} edges={edges}
      nodeTypes={nodeTypes} edgeTypes={edgeTypes} proOptions={proOptions} viewport={playback?.viewport ?? (demoMode ? demoViewport : undefined)}
      onNodeClick={onNodeClick} onNodeMouseEnter={onNodeEnter} onNodeMouseLeave={onNodeLeave}
      onNodeContextMenu={onNodeMenu} onPaneContextMenu={onPaneMenu} onMoveStart={onMoveStart} onMoveEnd={onMoveEnd}
      nodesDraggable={false} nodesConnectable={editing && !saving} edgesReconnectable={editing && !saving} deleteKeyCode={null}
      onConnect={connection => { if (connection.source && connection.target) void changeDependencies(connection.target, connection.source); }}
      isValidConnection={connection => Boolean(connection.source && connection.target && canConnectDependency(store.getState().document, connection.source, connection.target))}
      onReconnect={(edge, connection) => { if (connection.target === edge.target && connection.source) void changeDependencies(edge.target, connection.source, edge.source); }}
      onEdgeClick={(_event, edge) => { if (editing && edge.data?.kind === "dependency") setSelectedEdge({ source: edge.source, target: edge.target }); }}
      panOnDrag={interactive && !demoMode} zoomOnScroll={interactive && !demoMode} zoomOnPinch={interactive && !demoMode} zoomOnDoubleClick={false}
      preventScrolling={interactive} selectionOnDrag={false} minZoom={interactive ? .05 : .01} maxZoom={2}
      onlyRenderVisibleElements={interactive} elementsSelectable={historicalTime === null} disableKeyboardA11y={historicalTime !== null}
      ariaLabelConfig={{ "node.a11yDescription.default": editing ? "拖动连接点修改依赖，也可打开详情勾选上游任务。" : "按回车打开详情，Shift F10 打开节点菜单。" }}>
      <Background color="var(--app-border)" gap={24} size={1} />
    </ReactFlow>
    {!replaying && failedIds.size > 0 && <button type="button" className="canvas-history-toggle" aria-pressed={failedVisible} disabled={editing}
      onClick={() => { setShowFailed(!failedVisible); if (failedVisible && failedIds.has(selected)) store.getState().select(""); }}>
      {failedVisible ? "收起" : "展开"}失败分支（{failedIds.size}）</button>}
    {interactive && <div className="canvas-graph-toolbar" role="group" aria-label="画布布局" onContextMenu={event => event.stopPropagation()}>
      <button type="button" title={editableKey ? "编辑尚未开始任务的依赖" : "当前没有可修改依赖的任务"} aria-label="编辑任务依赖" aria-pressed={editing} disabled={!editableKey && !editing || saving} onClick={() => { setEditing(value => !value); setSelectedEdge(null); setEditError(""); }}><Pencil size={14} /></button>
      {editing && selectedEdge && <button type="button" aria-label="移除所选依赖" title="移除所选依赖" disabled={saving} onClick={() => void changeDependencies(selectedEdge.target, selectedEdge.source, undefined, true)}><Unlink size={14} /></button>}
      {hasDataFlow && <button type="button" title="显示实际传入的上游结果" aria-label="显示数据流" aria-pressed={showDataFlow} onClick={() => canvasPreferences.setState({ showDataFlow: !showDataFlow })}><GitBranch size={14} /></button>}
      <button type="button" title="左右流" aria-label="左右流" aria-pressed={direction === "horizontal"} onClick={() => canvasPreferences.setState({ layout: "horizontal" })}><Workflow size={14} /></button>
      <button type="button" title="树形布局" aria-label="树形布局" aria-pressed={direction === "tree"} onClick={() => canvasPreferences.setState({ layout: "tree" })}><GitFork size={14} /></button>
    </div>}
    {editing && <div className="canvas-edit-notice" role="status">{saving ? "正在保存依赖…" : "拖动连接点添加依赖；选中依赖线后可拖动起点替换或删除，也可在详情中修改。"}</div>}
    {editError && <div className="canvas-edit-error" role="alert">{editError}<button type="button" onClick={() => setEditError("")}>关闭</button></div>}
    {menu && <CanvasMenu target={menu} close={closeMenu} select={() => store.getState().select(menu.id)} center={() => {
      const point = placed?.box.positions[menu.id]; if (point) void setCenter(point.x + NODE_WIDTH / 2, point.y + NODE_HEIGHT / 2, { zoom: 1.2, duration: motion() });
    }} fit={fit} />}
    {peek && !menu && <CanvasPeek store={store} target={peek} />}
    {error && <div className="canvas-layout-error" role="alert">{error}<button type="button" onClick={() => setRetry(value => value + 1)}><RotateCcw size={14} />重试布局</button></div>}
    {!placed && !error && <div className="canvas-loading"><LoaderCircle size={18} className="animate-spin" />正在排列任务</div>}
  </div></CanvasPaint.Provider>;
}
export default function CanvasGraph(props: Props) { return <ReactFlowProvider><Flow {...props} /></ReactFlowProvider>; }
