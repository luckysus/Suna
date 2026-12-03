import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { WikiGraphEdge } from "../services/knowledgeGraphApi";
import {
  fitTransform,
  identityTransform,
  layoutNodes,
  initialTransform,
  zoomToward,
  zoomTransform,
  DEFAULT_VIEWPORT_SIZE,
  type ViewTransform,
  type ViewportSize,
} from "../utils/wikiGraphLayout";
import { limitGraph, type GraphSnapshot, type PositionedNode } from "../utils/wikiGraphModel";
import { graphGroups, graphRegions, type GraphRegion } from "../utils/wikiGraphRegions";
import { placementsFromGraph, stepGraphLayout, type ForceLink, type ForcePlacement } from "../utils/wikiGraphForce";

export type GraphSurfaceHandlers = {
  onPointerDown: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerMove: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerUp: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<SVGSVGElement>) => void;
  onLostPointerCapture: (event: ReactPointerEvent<SVGSVGElement>) => void;
};

export type WikiGraphViewport = {
  nodes: PositionedNode[];
  edges: WikiGraphEdge[];
  bySlug: Map<string, PositionedNode>;
  view: ViewTransform;
  regions: GraphRegion[];
  activeRegion: string | null;
  layingOut: boolean;
  focusRegion: (key: string) => void;
  exitRegion: () => void;
  /** 因 SVG 硬上限被丢弃的节点数。 */
  dropped: number;
  svgRef: RefObject<SVGSVGElement>;
  zoom: (factor: number) => void;
  fit: () => void;
  focus: (slug: string, drawerOpen?: boolean) => void;
  surface: GraphSurfaceHandlers;
  beginNodeDrag: (slug: string, event: ReactPointerEvent<SVGGElement>) => void;
};

type Frame = {nodes: PositionedNode[]; edges: WikiGraphEdge[]; dropped: number};

const emptyFrame = (): Frame => ({nodes: [], edges: [], dropped: 0});

const undirectedLinks = (edges: WikiGraphEdge[]): ForceLink[] => {
  const pairs = new Map<string, ForceLink>();
  for (const edge of edges) {
    if (edge.source === edge.target) continue;
    const [source, target] = [edge.source, edge.target].sort();
    pairs.set(`${source}\u0000${target}`, {source, target});
  }
  return [...pairs.values()];
};

/**
 * 冷启动用 layoutNodes 铺位；之后常驻 d3 力导向。
 * 拖拽 pin、bloom 锚点出生、滚轮跟手缩放。
 */
export function useWikiGraphViewport(snapshot: GraphSnapshot | null, size: ViewportSize = DEFAULT_VIEWPORT_SIZE): WikiGraphViewport {
  const [frame, setFrame] = useState<Frame>(emptyFrame);
  const [view, setView] = useState<ViewTransform>(identityTransform);
  const [pulse, setPulse] = useState(0);
  const [activeRegion, setActiveRegion] = useState<string | null>(null);
  const [layingOut, setLayingOut] = useState(false);
  const regionReturnView = useRef<ViewTransform | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const positions = useRef<PositionedNode[]>([]);
  const drag = useRef<{x: number; y: number; node?: PositionedNode} | null>(null);
  const pointers = useRef(new Map<number, {x: number; y: number}>());
  const pinch = useRef<{distance: number; mid: {x: number; y: number}} | null>(null);
  const viewAnimation = useRef<number | null>(null);
  const viewRef = useRef(view);
  const pinned = useRef(new Set<string>());
  const simRaf = useRef<number | null>(null);
  const simAlpha = useRef(0);
  const simLinks = useRef<ForceLink[]>([]);
  const simPlacements = useRef<Map<string, ForcePlacement>>(new Map());
  const edgesRef = useRef<WikiGraphEdge[]>([]);
  const tickPaint = useRef(0);
  // The layout effect must not re-run when the panel resizes, so it reads the
  // latest size through a ref; the size effect below only re-fits the camera.
  const sizeRef = useRef(size);
  const activeRegionRef = useRef(activeRegion);
  const resized = useRef(false);
  // An explicit focus/zoom must win over the automatic camera fit: the cold
  // layout keeps yielding for ~2s after the first nodes paint, and re-fitting
  // when it finally settles would yank the camera away from the clicked node.
  const manualView = useRef(false);
  const lastFocus = useRef<{slug: string; drawerOpen: boolean} | null>(null);
  sizeRef.current = size;
  activeRegionRef.current = activeRegion;
  viewRef.current = view;
  positions.current = frame.nodes;
  edgesRef.current = frame.edges;

  const stopSim = useCallback(() => {
    if (simRaf.current !== null) cancelAnimationFrame(simRaf.current);
    simRaf.current = null;
    simAlpha.current = 0;
  }, []);

  const paint = useCallback(() => {
    setPulse(value => value + 1);
  }, []);

  const startLiveSim = useCallback((nodes: PositionedNode[], edges: WikiGraphEdge[], alpha = 0.45) => {
    stopSim();
    if (!nodes.length) return;
    for (const node of nodes) {
      if (pinned.current.has(node.slug)) {
        node.fx = node.x;
        node.fy = node.y;
      } else {
        node.fx = undefined;
        node.fy = undefined;
      }
      (node as PositionedNode & {vx?: number; vy?: number}).vx ??= 0;
      (node as PositionedNode & {vx?: number; vy?: number}).vy ??= 0;
    }
    simLinks.current = undirectedLinks(edges);
    simPlacements.current = placementsFromGraph(nodes, simLinks.current, new Set());
    simAlpha.current = alpha;
    tickPaint.current = 0;
    positions.current = nodes;
    const tick = () => {
      if (simAlpha.current < 0.012) {
        simRaf.current = null;
        return;
      }
      stepGraphLayout(positions.current, simLinks.current, simPlacements.current, simAlpha.current, pinned.current);
      simAlpha.current *= 0.972;
      tickPaint.current += 1;
      if (tickPaint.current % 2 === 0) paint();
      simRaf.current = requestAnimationFrame(tick);
    };
    simRaf.current = requestAnimationFrame(tick);
  }, [paint, stopSim]);

  const animateView = useCallback((target: ViewTransform, duration = 420) => {
    if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
    const start = viewRef.current;
    const startedAt = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setView(progress === 1 ? target : {
        x: start.x + (target.x - start.x) * eased,
        y: start.y + (target.y - start.y) * eased,
        scale: start.scale + (target.scale - start.scale) * eased,
      });
      if (progress < 1) {
        viewAnimation.current = requestAnimationFrame(tick);
      } else {
        viewAnimation.current = null;
      }
    };
    viewAnimation.current = requestAnimationFrame(tick);
  }, []);

  const centerOn = useCallback((slug: string, drawerOpen: boolean) => {
    const node = positions.current.find(item => item.slug === slug);
    if (!node) return;
    animateView({
      ...viewRef.current,
      // With the reader open, center the node in the part of the canvas left of
      // the 480px drawer, exactly like WeKnora's flyTo(..., -240). Cap the
      // shift on narrow screens so the node cannot leave the canvas.
      x: sizeRef.current.width / 2 - (drawerOpen ? Math.min(240, sizeRef.current.width * 0.25) : 0) - (node.x ?? 0) * viewRef.current.scale,
      y: sizeRef.current.height / 2 - (node.y ?? 0) * viewRef.current.scale,
    }, 420);
  }, [animateView]);

  useEffect(() => () => {
    if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
    stopSim();
  }, [stopSim]);

  // 滚轮以光标为锚点缩放（原生监听以便 preventDefault）。
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const spot = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const factor = event.deltaY < 0 ? 1.08 : 0.92;
      setView(old => zoomToward(old, factor, spot.x, spot.y));
    };
    svg.addEventListener("wheel", onWheel, {passive: false});
    return () => svg.removeEventListener("wheel", onWheel);
  });

  useEffect(() => {
    setActiveRegion(null);
    regionReturnView.current = null;
    if (!snapshot) {
      if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
      stopSim();
      pinned.current.clear();
      setFrame(emptyFrame());
      setLayingOut(false);
      setView(identityTransform());
      return;
    }

    // bloom / 扩邻居：不重跑冷布局，新点出生在锚点旁并重启力导向。
    // 上游 mergeBloomGraph 已按代际 LRU 裁切，这里勿再按度数 limitGraph，否则会冲掉淘汰策略。
    if (snapshot.preserve && positions.current.length) {
      const slugs = new Set(snapshot.nodes.map(node => node.slug));
      const bloomEdges = snapshot.edges.filter(edge => slugs.has(edge.source) && slugs.has(edge.target));
      const previous = new Map(positions.current.map(node => [node.slug, node]));
      const freshBySlug = new Map(snapshot.nodes.map(node => [node.slug, node]));
      const nextNodes: PositionedNode[] = [];
      for (const node of positions.current) {
        if (!slugs.has(node.slug)) {
          pinned.current.delete(node.slug);
          continue;
        }
        const fresh = freshBySlug.get(node.slug);
        nextNodes.push(fresh ? Object.assign(node, fresh) : node);
      }
      const present = new Set(nextNodes.map(node => node.slug));
      const anchor = previous.get(snapshot.anchorSlug || "")
        || nextNodes.find(node => node.slug === snapshot.meta.center)
        || nextNodes[0];
      for (const raw of snapshot.nodes) {
        if (present.has(raw.slug)) continue;
        const angle = Math.random() * Math.PI * 2;
        const distance = 36 + Math.random() * 48;
        nextNodes.push({
          ...raw,
          x: (anchor?.x ?? sizeRef.current.width / 2) + Math.cos(angle) * distance,
          y: (anchor?.y ?? sizeRef.current.height / 2) + Math.sin(angle) * distance,
          vx: Math.cos(angle) * 2,
          vy: Math.sin(angle) * 2,
        });
      }
      const dropped = Math.max(0, (snapshot.meta.total || nextNodes.length) - nextNodes.length);
      setFrame({nodes: nextNodes, edges: bloomEdges, dropped});
      setLayingOut(false);
      startLiveSim(nextNodes, bloomEdges, 0.7);
      return () => {};
    }

    // A fresh cold layout owns the camera until the user interacts with it.
    manualView.current = false;
    lastFocus.current = null;
    const bounded = limitGraph(snapshot.nodes, snapshot.edges);
    pinned.current.clear();
    stopSim();
    const previous = new Map(positions.current.map(node => [node.slug, node]));
    const layout = layoutNodes(bounded.nodes, bounded.edges, previous, false, sizeRef.current);
    setLayingOut(true);
    let pending: number;
    let cameraSeeded = false;
    const step = () => {
      const start = performance.now();
      let next = layout.next();
      let progress: PositionedNode[] | undefined;
      while (!next.done && performance.now() - start < 8) {
        progress = next.value;
        next = layout.next();
      }
      if (!next.done) {
        const nodes = next.value.length ? next.value : progress;
        if (nodes?.length) {
          setFrame({nodes, edges: bounded.edges, dropped: bounded.dropped});
          if (!cameraSeeded) {
            cameraSeeded = true;
            setView(initialTransform(nodes, sizeRef.current));
          }
        }
        pending = requestAnimationFrame(step);
        return;
      }
      setFrame({nodes: next.value, edges: bounded.edges, dropped: bounded.dropped});
      setLayingOut(false);
      startLiveSim(next.value, bounded.edges, 0.55);
      // Re-center on the node the user picked while nodes were still moving;
      // otherwise fit the fresh graph. Never override a manual camera.
      if (manualView.current) {
        if (lastFocus.current) centerOn(lastFocus.current.slug, lastFocus.current.drawerOpen);
      } else {
        animateView(initialTransform(next.value, sizeRef.current), 460);
      }
    };
    pending = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(pending);
      layout.return([]);
    };
  }, [animateView, centerOn, snapshot, startLiveSim, stopSim]);

  // The canvas is measured after mount. Fit once with the real size so the
  // viewBox and the camera agree on every pixel, then re-fit only on resizes.
  useEffect(() => {
    if (!positions.current.length || activeRegionRef.current || manualView.current) return;
    animateView(fitTransform(positions.current, 220, sizeRef.current), resized.current ? 300 : 0);
    resized.current = true;
  }, [size.width, size.height, animateView]);

  const bySlug = useMemo(() => new Map(frame.nodes.map(node => [node.slug, node])), [frame.nodes, pulse]);
  const groups = useMemo(() => graphGroups(frame.nodes, frame.edges), [frame, pulse]);
  const regions = useMemo(() => graphRegions(frame.nodes, frame.edges, groups), [frame, groups, pulse]);
  const exitRegion = useCallback(() => {
    if (regionReturnView.current) animateView(regionReturnView.current, 500);
    regionReturnView.current = null;
    setActiveRegion(null);
  }, [animateView]);
  const focusRegion = useCallback((key: string) => {
    if (activeRegion === key) {exitRegion(); return;}
    const region = regions.find(item => item.key === key);
    if (!region) return;
    manualView.current = true;
    lastFocus.current = null;
    if (!regionReturnView.current) regionReturnView.current = {...viewRef.current};
    setActiveRegion(key);
    const selected = new Set(region.slugs);
    animateView(fitTransform(positions.current.filter(node => selected.has(node.slug)), 220, sizeRef.current), 500);
  }, [activeRegion, regions, animateView, exitRegion]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {if (event.key === "Escape" && activeRegion) exitRegion();};
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeRegion, exitRegion]);

  const point = useCallback((clientX: number, clientY: number) => {
    const matrix = svgRef.current?.getScreenCTM();
    return matrix ? new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse()) : new DOMPoint();
  }, []);

  const zoom = useCallback((factor: number) => {
    if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
    setView(old => zoomTransform(old, factor, sizeRef.current));
  }, []);
  const fit = useCallback(() => {
    setActiveRegion(null); regionReturnView.current = null;
    manualView.current = true;
    lastFocus.current = null;
    animateView(fitTransform(positions.current, 220, sizeRef.current), 460);
  }, [animateView]);
  const focus = useCallback((slug: string, drawerOpen = true) => {
    manualView.current = true;
    lastFocus.current = {slug, drawerOpen};
    centerOn(slug, drawerOpen);
  }, [centerOn]);

  const endDrag = useCallback(() => {
    const node = drag.current?.node;
    if (node) {
      node.fx = node.x;
      node.fy = node.y;
      pinned.current.add(node.slug);
      // Cool the custom sim after a pin (WeKnora alphaTarget(0) equivalent).
      simAlpha.current = Math.min(simAlpha.current, 0.08);
    }
    drag.current = null;
  }, []);

  const surface = useMemo<GraphSurfaceHandlers>(() => ({
    onPointerDown: event => {
      if (event.button !== 0) return;
      if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
      const spot = point(event.clientX, event.clientY);
      pointers.current.set(event.pointerId, {x: spot.x, y: spot.y});
      if (pointers.current.size === 2) {
        // Second finger: switch from panning to pinch, anchored on the midpoint.
        const [a, b] = [...pointers.current.values()];
        pinch.current = {distance: Math.hypot(b.x - a.x, b.y - a.y) || 1, mid: {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}};
        drag.current = null;
      } else if (pointers.current.size === 1) {
        drag.current = {x: spot.x, y: spot.y};
      }
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: event => {
      const spot = point(event.clientX, event.clientY);
      if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, {x: spot.x, y: spot.y});
      if (pinch.current && pointers.current.size >= 2) {
        const [a, b] = [...pointers.current.values()];
        const distance = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const mid = {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2};
        const previous = pinch.current;
        const factor = distance / Math.max(0.001, previous.distance);
        setView(old => {
          const zoomed = zoomToward(old, factor, mid.x, mid.y);
          // Carry the two-finger midpoint so pinch also pans.
          return {...zoomed, x: zoomed.x + (mid.x - previous.mid.x), y: zoomed.y + (mid.y - previous.mid.y)};
        });
        pinch.current = {distance, mid};
        return;
      }
      const current = drag.current;
      if (!current) return;
      if (current.node) {
        const x = (spot.x - viewRef.current.x) / viewRef.current.scale;
        const y = (spot.y - viewRef.current.y) / viewRef.current.scale;
        current.node.x = x;
        current.node.y = y;
        current.node.fx = x;
        current.node.fy = y;
        current.node.vx = 0;
        current.node.vy = 0;
        paint();
      } else {
        setView(old => ({...old, x: old.x + spot.x - current.x, y: old.y + spot.y - current.y}));
      }
      drag.current = {...current, x: spot.x, y: spot.y};
    },
    onPointerUp: event => {
      pointers.current.delete(event.pointerId);
      if (pointers.current.size < 2) pinch.current = null;
      endDrag();
      // Lifting one finger after a pinch leaves the other free to pan.
      const remaining = pointers.current.size === 1 ? [...pointers.current.values()][0] : null;
      drag.current = remaining ? {...remaining} : null;
    },
    onPointerCancel: event => {
      pointers.current.delete(event.pointerId);
      if (pointers.current.size < 2) pinch.current = null;
      drag.current = null;
      endDrag();
    },
    onLostPointerCapture: event => {
      pointers.current.delete(event.pointerId);
      if (pointers.current.size < 2) pinch.current = null;
      drag.current = null;
      endDrag();
    },
  }), [point, paint, endDrag]);

  const beginNodeDrag = useCallback((slug: string, event: ReactPointerEvent<SVGGElement>) => {
    if (event.button !== 0) return;
    if (viewAnimation.current !== null) cancelAnimationFrame(viewAnimation.current);
    event.stopPropagation();
    const node = positions.current.find(item => item.slug === slug);
    if (!node) return;
    pinned.current.add(slug);
    node.fx = node.x;
    node.fy = node.y;
    // Reheat WeKnora-style force while dragging a node.
    if (simRaf.current === null && positions.current.length) {
      startLiveSim(positions.current, edgesRef.current, 0.28);
    } else {
      simAlpha.current = Math.max(simAlpha.current, 0.28);
    }
    const spot = point(event.clientX, event.clientY);
    drag.current = {x: spot.x, y: spot.y, node};
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [point, startLiveSim]);

  return {
    nodes: frame.nodes,
    edges: frame.edges,
    bySlug,
    view,
    regions,
    activeRegion,
    layingOut,
    focusRegion,
    exitRegion,
    dropped: frame.dropped,
    svgRef,
    zoom,
    fit,
    focus,
    surface,
    beginNodeDrag,
  };
}
