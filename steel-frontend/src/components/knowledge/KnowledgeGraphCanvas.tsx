import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { GraphSourceMode } from "../../services/knowledgeGraphApi";
import type { WikiGraphViewport } from "../../hooks/useWikiGraphViewport";
import {
  edgeKey,
  edgeStroke,
  edgeWidth,
  folderColor,
  isFolderNode,
  nodeColor,
  nodeRadius,
  type PositionedNode,
} from "../../utils/wikiGraphModel";
import { type ViewportSize } from "../../utils/wikiGraphLayout";
import { wikiTypes } from "./KnowledgeWikiEditor";
import { regionOutline, visibleLabels } from "../../utils/wikiGraphRegions";
import { landmarkTitle } from "../../utils/wikiGraphAnchors";

/* Theme tokens — follow light/dark without copper leftovers. */
const ACCENT = "var(--app-accent)";
const ACCENT_SOFT = "var(--app-border)";
/* Idle edges stay quiet; focus edges punch through — matches WeKnora contrast. */
const EDGE_IDLE = "color-mix(in srgb, var(--app-border-strong) 55%, transparent)";
const EDGE_FOCUS = "var(--app-accent)";
const LABEL = "var(--app-text)";
const LABEL_MUTED = "var(--app-text-muted)";
const CANVAS_STROKE = "var(--app-surface)";
const CANVAS_HIGHLIGHT = "var(--app-text-muted)";
const CLUSTER_FILL = "var(--app-surface-muted)";

const label = (node: PositionedNode, mode: GraphSourceMode) =>
  isFolderNode(node)
    ? `${node.title}（${node.page_count} 页）`
    : `${node.title} · ${mode === "wiki" ? wikiTypes[node.page_type as keyof typeof wikiTypes] || node.page_type : node.page_type}`;

const shortTitle = (title: string) => (title.length > 18 ? `${title.slice(0, 18)}…` : title);

/** Straight edge trimmed to the node boundaries, as WeKnora draws them. */
function edgeSegment(
  from: PositionedNode, to: PositionedNode, margin: number,
) {
  const x1 = from.x ?? 0, y1 = from.y ?? 0, x2 = to.x ?? 0, y2 = to.y ?? 0;
  const distance = Math.hypot(x2 - x1, y2 - y1) || 1;
  const ux = (x2 - x1) / distance;
  const uy = (y2 - y1) / distance;
  const start = nodeRadius(from) + margin;
  const end = nodeRadius(to) + margin;
  return {
    x1: x1 + ux * start,
    y1: y1 + uy * start,
    x2: x2 - ux * end,
    y2: y2 - uy * end,
  };
}

export default function KnowledgeGraphCanvas({
  viewport, mode, kind, graphMode, centerSlug, arrows, dimmed, selectedSlug, onSelect, onOpen, onLoadNeighbors, onActivate, onFocusRegion, busy, size,
}: {
  viewport: WikiGraphViewport;
  size: ViewportSize;
  mode: GraphSourceMode;
  kind: "page" | "folder";
  graphMode?: "overview" | "ego";
  centerSlug?: string;
  arrows: boolean;
  /** 返回 true 表示该节点不在当前搜索命中集合里，需要淡化。 */
  dimmed: (node: PositionedNode) => boolean;
  selectedSlug: string | null;
  onSelect: (node: PositionedNode) => void;
  onOpen: (node: PositionedNode) => void;
  onLoadNeighbors?: (node: PositionedNode) => void;
  onActivate: (node: PositionedNode) => void;
  onFocusRegion: (key: string) => void;
  busy: boolean;
}) {
  const marker = useId().replace(/:/g, "");
  const {nodes, edges, bySlug, view, surface, beginNodeDrag, focus} = viewport;
  const [hoveredSlug, setHoveredSlug] = useState<string | null>(null);
  const pendingClick = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverLeave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointer = useRef<{x: number; y: number; dragged: boolean} | null>(null);
  const sceneRef = useRef<SVGGElement>(null);
  const adjacencyRef = useRef(new Map<string, Set<string>>());
  const dimmedRef = useRef(dimmed);
  dimmedRef.current = dimmed;
  const nodeCountRef = useRef(nodes.length);
  useEffect(() => {
    if (nodeCountRef.current !== nodes.length) {
      nodeCountRef.current = nodes.length;
      setHoveredSlug(null);
    }
    return () => {
      if (pendingClick.current) clearTimeout(pendingClick.current);
      if (hoverLeave.current) clearTimeout(hoverLeave.current);
      pendingClick.current = null;
      hoverLeave.current = null;
    };
  }, [nodes.length]);
  const displayEdges = useMemo(() => {
    const grouped = new Map<string, {edge: typeof edges[number]; bidirectional: boolean}>();
    edges.forEach(edge => {
      const forward = `${edge.source}\u0000${edge.target}`;
      const reverse = `${edge.target}\u0000${edge.source}`;
      const key = edge.source < edge.target ? forward : reverse;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {edge, bidirectional: false});
      } else if (existing.edge.source === edge.target && existing.edge.target === edge.source) {
        existing.bidirectional = true;
      }
    });
    return [...grouped.values()];
  }, [edges]);
  const adjacency = useMemo(() => {
    const result = new Map<string, Set<string>>();
    nodes.forEach(node => result.set(node.slug, new Set()));
    displayEdges.forEach(({edge}) => {
      result.get(edge.source)?.add(edge.target);
      result.get(edge.target)?.add(edge.source);
    });
    return result;
  }, [nodes, displayEdges]);
  adjacencyRef.current = adjacency;
  const focusSlug = hoveredSlug || selectedSlug;
  const neighbors = focusSlug ? adjacency.get(focusSlug) || new Set<string>() : new Set<string>();
  const labelSlugs = visibleLabels(nodes, view.scale, selectedSlug || hoveredSlug, neighbors);
  // Region hover: hovering the contour (or any node inside it) highlights the
  // whole group. Focus dims every other contour, and their first caption turns
  // into a pill so groups can be switched directly from the canvas.
  const [hoveredRegion, setHoveredRegion] = useState<string | null>(null);
  const activeRegionKey = viewport.activeRegion;
  const regionBySlug = useMemo(() => {
    const map = new Map<string, string>();
    viewport.regions.forEach(region => {
      if (region.kind === "linked") region.slugs.forEach(slug => map.set(slug, region.key));
    });
    return map;
  }, [viewport.regions]);
  const highlightedRegion = hoveredRegion || (hoveredSlug ? regionBySlug.get(hoveredSlug) ?? null : null);
  // Anchor captions replace the anchor's own label; outside a focus every
  // group keeps one caption at any zoom so it stays a switch target.
  const captionedSlugs = useMemo(() => {
    const set = new Set<string>();
    if (!(mode === "wiki" && kind === "page" && graphMode === "overview")) return set;
    for (const region of viewport.regions) {
      if (region.kind !== "linked" || region.slugs.length < 5) continue;
      if (activeRegionKey && region.key !== activeRegionKey) set.add(region.anchors[0]);
      else if (view.scale < 1.2) region.anchors.forEach(slug => set.add(slug));
    }
    return set;
  }, [mode, kind, graphMode, view.scale, viewport.regions, activeRegionKey]);
  const activeRegion = viewport.regions.find(region => region.key === viewport.activeRegion);
  const focusedMembers = activeRegion ? new Set(activeRegion.slugs) : null;
  const focusedMembersRef = useRef(focusedMembers);
  focusedMembersRef.current = focusedMembers;
  const outlines = useMemo(() => new Map(viewport.regions.filter(region => region.kind === "linked").map(region => [region.key,
    regionOutline(region.slugs.map(slug => bySlug.get(slug)!).filter(Boolean), view.scale)])), [viewport.regions, bySlug, view.scale]);

  // 悬停/选中高亮直接改 DOM opacity，避免为高亮整树 React 重算。
  const paintHighlight = (focus: string | null) => {
    const root = sceneRef.current;
    if (!root) return;
    const neighborSet = focus ? adjacencyRef.current.get(focus) : null;
    const members = focusedMembersRef.current;
    root.querySelectorAll<SVGGElement>("[data-node]").forEach(element => {
      const slug = element.dataset.node || "";
      const nodeDimmed = element.dataset.dimmed === "1";
      if (members && !members.has(slug)) {
        element.style.opacity = "0.1";
        return;
      }
      if (nodeDimmed) {
        element.style.opacity = "0.25";
        return;
      }
      if (!focus || slug === focus || neighborSet?.has(slug)) {
        element.style.opacity = "1";
        return;
      }
      element.style.opacity = "0.22";
    });
    root.querySelectorAll<SVGPathElement>("[data-edge]").forEach(element => {
      const source = element.dataset.source || "";
      const target = element.dataset.target || "";
      if (members && (!members.has(source) || !members.has(target))) {
        element.style.strokeOpacity = "0.05";
        element.setAttribute("stroke", EDGE_IDLE);
        return;
      }
      const linked = Boolean(focus && (source === focus || target === focus));
      element.style.strokeOpacity = !focus ? "0.35" : linked ? "1" : "0.08";
      if (element.dataset.status === "active" || !element.dataset.status) {
        element.setAttribute("stroke", linked ? EDGE_FOCUS : EDGE_IDLE);
        element.setAttribute("stroke-width", linked
          ? String(Number(element.dataset.baseWidth || "1.4") + 1.4)
          : element.dataset.baseWidth || "1.4");
      }
    });
  };

  useLayoutEffect(() => {
    paintHighlight(focusSlug);
  });

  const enterHover = (slug: string) => {
    if (hoverLeave.current) {
      clearTimeout(hoverLeave.current);
      hoverLeave.current = null;
    }
    setHoveredSlug(slug);
    paintHighlight(slug || selectedSlug);
  };
  const leaveHover = (slug: string) => {
    if (hoverLeave.current) clearTimeout(hoverLeave.current);
    hoverLeave.current = setTimeout(() => {
      hoverLeave.current = null;
      setHoveredSlug(old => {
        const next = old === slug ? null : old;
        paintHighlight(next || selectedSlug);
        return next;
      });
    }, 60);
  };

  return <svg ref={viewport.svgRef} viewBox={`0 0 ${size.width} ${size.height}`}
    className="h-full w-full touch-none select-none"
    aria-label={kind === "folder" ? "Wiki目录与跨目录链接" : "Wiki节点与关系"} {...surface}>
    <defs>
      <marker id={`${marker}-end`} viewBox="0 -5 10 10" refX="10" refY="0" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M0,-4.5L9,0L0,4.5" fill={EDGE_IDLE}/>
      </marker>
      <marker id={`${marker}-start`} viewBox="0 -5 10 10" refX="0" refY="0" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M9,-4.5L0,0L9,4.5" fill={EDGE_IDLE}/>
      </marker>
      <marker id={`${marker}-end-hot`} viewBox="0 -5 10 10" refX="10" refY="0" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M0,-4.5L9,0L0,4.5" fill={EDGE_FOCUS}/>
      </marker>
      <marker id={`${marker}-start-hot`} viewBox="0 -5 10 10" refX="0" refY="0" markerWidth="7" markerHeight="7" orient="auto">
        <path d="M9,-4.5L0,0L9,4.5" fill={EDGE_FOCUS}/>
      </marker>
    </defs>
    <g ref={sceneRef} transform={`translate(${view.x},${view.y}) scale(${view.scale})`}>
      {mode === "wiki" && kind === "page" && graphMode === "overview" && viewport.regions.map(region => {
        const outsideFocus = Boolean(activeRegionKey && region.key !== activeRegionKey);
        const highlighted = highlightedRegion === region.key;
        const showCaptions = region.kind === "linked" && region.slugs.length >= 5 && (outsideFocus || view.scale < 1.2);
        const anchors = outsideFocus ? region.anchors.slice(0, 1) : region.anchors;
        return <g key={region.key}>
        {region.kind === "linked" ? <path d={outlines.get(region.key)} className="graph-cluster-outline" fill={CLUSTER_FILL}
          fillOpacity={highlighted ? 0.8 : outsideFocus ? 0.3 : 0.45} opacity={outsideFocus ? 0.55 : 1}
          stroke={highlighted ? "var(--app-border-strong)" : "transparent"} strokeOpacity={highlighted ? 0.8 : 0}
          strokeWidth={1} vectorEffect="non-scaling-stroke"
          pointerEvents="visiblePainted"
          onPointerEnter={() => setHoveredRegion(region.key)}
          onPointerLeave={() => setHoveredRegion(current => current === region.key ? null : current)}/> : <rect x={region.left} y={region.top} width={region.right - region.left} height={region.bottom - region.top}
          rx={24} fill={CLUSTER_FILL} fillOpacity={0.35}
          stroke="var(--app-border)" strokeWidth={1} vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
        {region.kind === "linked" ? showCaptions && anchors.map(slug => {
          const page = bySlug.get(slug)!, title = landmarkTitle(page.title);
          const text = title.length > 20 ? title.slice(0, 20) + "…" : title;
          const textY = (page.y ?? 0) + nodeRadius(page) + 18 / view.scale;
          const pillWidth = (Math.min(text.length, 20) * 13 + 24) / view.scale;
          return <g key={slug} role="button" tabIndex={0} aria-label={`聚焦分组 ${title}`} className="cursor-pointer"
          onPointerDown={event => event.stopPropagation()}
          onPointerEnter={() => setHoveredRegion(region.key)}
          onPointerLeave={() => setHoveredRegion(current => current === region.key ? null : current)}
          onClick={event => {event.stopPropagation(); if (!busy) onFocusRegion(region.key);}}
          onKeyDown={event => {if (event.key === "Enter" || event.key === " ") {event.preventDefault(); event.stopPropagation(); if (!busy) onFocusRegion(region.key);}}}>
          <title>{region.title} · {region.slugs.length} 个页面</title>
          {/* WeKnora: pill always for outside-focus switch targets; halo stroke on caption text. */}
          {outsideFocus && <rect x={(page.x ?? 0) - pillWidth / 2} y={textY - 17 / view.scale} width={pillWidth} height={24 / view.scale}
            rx={12 / view.scale} fill="var(--app-surface)" stroke="var(--app-border)" strokeWidth={1 / view.scale}/>}
          <text x={page.x} y={textY} textAnchor="middle"
            fontSize={13 / view.scale} fontWeight={outsideFocus ? 500 : 600}
            fill={outsideFocus ? LABEL_MUTED : LABEL}
            stroke={CANVAS_STROKE} strokeWidth={4 / view.scale} strokeLinejoin="round" paintOrder="stroke">
            {text}
          </text>
        </g>;}) : <text x={region.left + 20} y={region.top + 25} fontSize={Math.min(28, 12 / view.scale)} fill={LABEL_MUTED}>
          {region.title} · {region.slugs.length}
        </text>}
      </g>;})}
      {displayEdges.map(({edge, bidirectional}) => {
        const from = bySlug.get(edge.source);
        const to = bySlug.get(edge.target);
        if (!from || !to) return null;
        const segment = edgeSegment(from, to, arrows ? 4 : 0);
        const status = edge.link_status && edge.link_status !== "active" ? edge.link_status : "active";
        const width = edgeWidth(edge);
        return <line key={edgeKey(edge)} {...segment}
          data-edge={`${edge.source}\u0000${edge.target}`}
          data-source={edge.source}
          data-target={edge.target}
          data-status={status}
          data-base-width={String(width)}
          stroke={status === "broken" || status === "redirect" ? edgeStroke(edge) : EDGE_IDLE}
          strokeWidth={width}
          strokeOpacity={0.35}
          strokeLinecap="round"
          pointerEvents="none"
          markerEnd={arrows ? `url(#${marker}-end)` : undefined}
          markerStart={arrows && bidirectional ? `url(#${marker}-start)` : undefined}>
          <title>{edge.edge_count !== undefined
            ? `${from.title} → ${to.title}：${edge.edge_count} 条跨目录链接`
            : `${from.title} → ${to.title}${edge.link_label ? `（${edge.link_label}）` : ""}${status !== "active" ? ` · ${status === "broken" ? "断链" : "重定向"}` : ""}`}</title>
        </line>;
      })}
      {nodes.map((node, index) => {
        const radius = nodeRadius(node);
        const fill = isFolderNode(node)
          ? folderColor(node.slug, index)
          : nodeColor(node.page_type, index);
        const isFocus = focusSlug === node.slug;
        const showLabel = (node.slug === selectedSlug || node.slug === hoveredSlug || labelSlugs.has(node.slug)) && !captionedSlugs.has(node.slug);
        const selected = selectedSlug === node.slug;
        const hovered = hoveredSlug === node.slug;
        return <g key={node.id} role="button" tabIndex={0}
          data-node={node.slug}
          data-dimmed={dimmed(node) ? "1" : "0"}
          aria-label={`${kind === "folder" ? "打开目录" : "聚焦"} ${node.title}`}
          aria-pressed={selected}
          className="cursor-pointer focus:outline-none"
          onPointerEnter={() => enterHover(node.slug)}
          onPointerLeave={() => leaveHover(node.slug)}
          onPointerDown={event => {
            if (event.button !== 0) return;
            pointer.current = {x: event.clientX, y: event.clientY, dragged: false};
            beginNodeDrag(node.slug, event);
          }}
          onPointerMove={event => {
            const start = pointer.current;
            if (start && event.buttons === 1 && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) start.dragged = true;
          }}
          onClick={event => {
            if (pointer.current?.dragged) {
              if (pendingClick.current) clearTimeout(pendingClick.current);
              pendingClick.current = null;
              return;
            }
            if (event.shiftKey && onLoadNeighbors && !isFolderNode(node)) {
              if (pendingClick.current) clearTimeout(pendingClick.current);
              pendingClick.current = null;
              onSelect(node);
              focus(node.slug, false);
              onLoadNeighbors(node);
              return;
            }
            if (pendingClick.current) clearTimeout(pendingClick.current);
            pendingClick.current = setTimeout(() => {
              pendingClick.current = null;
              onSelect(node);
              if (!busy) onOpen(node);
              else focus(node.slug, false);
            }, 180);
          }}
          onDoubleClick={() => {
            if (pendingClick.current) clearTimeout(pendingClick.current);
            pendingClick.current = null;
            if (!busy) onActivate(node);
          }}
          onKeyDown={event => {
            if ((event.key === "Enter" || event.key === " ") && !busy) {
              event.preventDefault();
              onSelect(node);
              if (event.key === "Enter") onActivate(node);
              else onOpen(node);
            }
          }}>
          <title>{label(node, mode)}</title>
          {(selected || hovered) && <circle cx={node.x} cy={node.y}
            r={radius + 7} fill={ACCENT} fillOpacity={hovered ? 0.12 : 0.08} pointerEvents="none"/>}
          {(selected || hovered) && <circle cx={node.x} cy={node.y}
            r={radius + 5.5} fill="none" stroke={ACCENT} strokeWidth={selected ? 2.4 : 1.8}
            strokeOpacity={0.95} pointerEvents="none"/>}
          {graphMode === "ego" && centerSlug === node.slug && <circle cx={node.x} cy={node.y}
            r={radius + 8.5} fill="none" stroke={ACCENT_SOFT} strokeWidth="2.2" strokeDasharray="4 3" pointerEvents="none">
            <title>当前局部图中心</title>
          </circle>}
          {node.neighbors_truncated && !isFolderNode(node) &&
            <circle cx={node.x} cy={node.y}
              r={radius + 11} fill="none" stroke={CANVAS_HIGHLIGHT} strokeWidth="1.5" strokeDasharray="3 3"
              pointerEvents="none"><title>还有未显示的邻居</title></circle>}
          {node.familiar && <circle cx={node.x} cy={node.y} r={radius + 8} fill="none"
            stroke="#0052d9" strokeWidth="2" strokeOpacity="0.85" pointerEvents="none"/>}
          <circle cx={node.x} cy={node.y} r={radius}
            fill={fill}
            stroke={CANVAS_STROKE}
            strokeWidth={1.5}
          />
          {node.neighbors_truncated && onLoadNeighbors && !isFolderNode(node) && hovered &&
            <g role="button" tabIndex={0} aria-label={`加载 ${node.title} 的更多邻居`} transform={`translate(${(node.x ?? 0) + radius + 6},${(node.y ?? 0) - radius - 6})`}
              onPointerDown={event => event.stopPropagation()}
              onClick={event => {event.stopPropagation(); onLoadNeighbors(node);}}
              onKeyDown={event => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault(); event.stopPropagation(); onLoadNeighbors(node);
                }
              }}>
              <circle r="10" fill={CANVAS_STROKE} stroke={ACCENT} strokeWidth="1.6"/>
              <path d="M0 -4V4M-4 0H4" stroke={ACCENT} strokeWidth="1.6" strokeLinecap="round"/>
            </g>}
          {node.neighbors_truncated && <circle cx={(node.x ?? 0) + radius * 0.72} cy={(node.y ?? 0) - radius * 0.72}
            r={4} fill={CANVAS_HIGHLIGHT} stroke={CANVAS_STROKE} strokeWidth="1.5">
            <title>邻居已截断，可在详情中加载更多</title>
          </circle>}
          <text x={node.x} y={(node.y ?? 0) + radius + 15} textAnchor="middle"
            fontSize={Math.min(18, Math.max(11, 11 / view.scale))}
            fill={isFocus ? LABEL : LABEL_MUTED}
            fontWeight={isFocus ? 600 : 500}
            stroke={CANVAS_STROKE} strokeWidth={showLabel ? 3.5 / Math.max(view.scale, 0.6) : 0}
            paintOrder="stroke"
            opacity={showLabel ? 1 : 0}
            style={{ transition: "opacity 140ms ease" }}>
            {shortTitle(node.title)}{isFolderNode(node) ? ` (${node.page_count})` : ""}
          </text>
        </g>;
      })}
    </g>
  </svg>;
}
