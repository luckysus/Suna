import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { DEFAULT_VIEWPORT_SIZE, type ViewportSize } from "../../utils/wikiGraphLayout";
import {
  documentPreviewPath,
  requestGraph,
  type GraphDirection,
  type GraphSourceMode,
} from "../../services/knowledgeGraphApi";
import { kbPath, knowledgeRequest, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import { requestMessage } from "../../utils/graphRequestCache";
import { isFolderNode, type GraphNodeData, type PositionedNode } from "../../utils/wikiGraphModel";
import { useWikiGraphData } from "../../hooks/useWikiGraphData";
import { useWikiGraphSearch } from "../../hooks/useWikiGraphSearch";
import { useWikiGraphViewport } from "../../hooks/useWikiGraphViewport";
import { wikiTypes } from "./KnowledgeWikiEditor";
import KnowledgeWikiDrawer from "./KnowledgeWikiDrawer";
import AppSelect from "../ui/AppSelect";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeParsedDocument from "./KnowledgeParsedDocument";
import KnowledgeGraphCanvas from "./KnowledgeGraphCanvas";
import {
  KnowledgeGraphControls,
  KnowledgeGraphLegend,
  type GraphStatusCard,
} from "./KnowledgeGraphControls";
import {
  KnowledgeGraphEntitySources,
  KnowledgeGraphNodeDetails,
} from "./KnowledgeGraphDetails";
import { buttonClass } from "./KnowledgeSettingsForm";
import { emptyGraphLocation, type KnowledgeGraphLocation } from "./knowledgeGraphLocation";
import { isSteelDesktop } from "../../desktop/api";

type WikiIssue = {id: string; page_id: string; title: string; message: string; issue_type?: string; status: string};

export default function KnowledgeGraph({kb, onOpenPage, location, onLocationChange, wikiIssues = 0}: {kb: KnowledgeBase; onOpenPage?: (id: string) => void; location?: KnowledgeGraphLocation; onLocationChange?: (value: KnowledgeGraphLocation) => void; wikiIssues?: number}) {
  const [localAddress, setLocalAddress] = useState(emptyGraphLocation);
  const graphAddress = location ?? localAddress;
  const addressRef = useRef(graphAddress);
  addressRef.current = graphAddress;
  const updateAddress = (patch: Partial<KnowledgeGraphLocation>) => {
    const next = {...addressRef.current, ...patch};
    addressRef.current = next;
    if (onLocationChange) onLocationChange(next); else setLocalAddress(next);
  };
  const {source: mode, view: viewMode, depth, direction, center, folder, selected: selectedAddress} = graphAddress;
  const selectedSlug = selectedAddress || null;
  const setDepth = (value: number) => updateAddress({depth: value, selected: "", reader: false});
  const setDirection = (value: GraphDirection) => updateAddress({direction: value, selected: "", reader: false});
  const setCenter = (value: string) => updateAddress({center: value});
  const setSelectedSlug = (value: string | null) => updateAddress({selected: value || ""});
  const [revision, setRevision] = useState(0);
  const [buildJob, setBuildJob] = useState<string | null>(null);
  const [buildBusy, setBuildBusy] = useState(false);
  const [buildMessage, setBuildMessage] = useState("");
  const [buildError, setBuildError] = useState("");
  useEffect(() => {
    if (!buildJob) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const result = await knowledgeRequest<{ jobs: { id: string; status: string; error_message?: string; completed: number; total: number }[] }>(`${kbPath(kb.id)}/transfers`);
        if (!active) return;
        const job = result.jobs.find(job => job.id === buildJob);
        if (!job) throw new Error("没有找到图谱抽取任务。");
        setBuildMessage(`已抽取 ${job.completed} / ${job.total} 份文档`);
        if (job.status === "running") { timer = setTimeout(load, 1200); return; }
        if (job.status === "failed") setBuildError(job.error_message || "部分图谱抽取失败。");
        setBuildJob(null); setRevision(value => value + 1);
      } catch (error) {
        if (active) { setBuildJob(null); setBuildError(error instanceof Error ? error.message : String(error)); }
      }
    };
    void load();
    return () => {active = false; if (timer) clearTimeout(timer);};
  }, [kb.id, buildJob]);
  const [query, setQuery] = useState("");
  const [searchOffset, setSearchOffset] = useState(0);
  const [reading, setReading] = useState<string | null>(null);
  const [sourceDocument, setSourceDocument] = useState<{id: string; title: string; content: string} | null>(null);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [issues, setIssues] = useState<WikiIssue[]>([]);
  const [issuesBusy, setIssuesBusy] = useState(false);
  const [arrows, setArrows] = useState(true);
  const [showUnlinked, setShowUnlinked] = useState(true);
  const [wikiTypesSelected, setWikiTypesSelected] = useState<string[]>(Object.keys(wikiTypes));

  const entityTypeOptions = useMemo(
    () => (kb.enrichment?.graph?.entity_types || []).map(item => item.name).filter(Boolean),
    [kb.enrichment?.graph?.entity_types],
  );
  const [entityTypesSelected, setEntityTypesSelected] = useState<string[]>(entityTypeOptions);
  const types = mode === "wiki" ? wikiTypesSelected : entityTypesSelected;
  const typeOptions = mode === "wiki" ? Object.keys(wikiTypes) : entityTypeOptions;

  const data = useWikiGraphData({
    kbId: kb.id, mode, viewMode, center, depth, direction, types, folder, revision,
  });
  const unlinked = useMemo(() => {
    const endpoints = new Set(data.snapshot?.edges.flatMap(edge => [edge.source, edge.target]));
    return new Set(data.snapshot?.nodes.filter(node => node.link_count === 0 && !endpoints.has(node.slug)).map(node => node.slug));
  }, [data.snapshot]);
  const displaySnapshot = useMemo(() => !showUnlinked && mode === 'wiki' && viewMode === 'page' && data.snapshot
    ? {...data.snapshot, nodes: data.snapshot.nodes.filter(node => !unlinked.has(node.slug))} : data.snapshot,
  [showUnlinked, mode, viewMode, data.snapshot, unlinked]);
  // The SVG viewBox matches the measured panel, so the graph fills the canvas
  // exactly instead of letterboxing inside a fixed 1000x650 box.
  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<ViewportSize>(DEFAULT_VIEWPORT_SIZE);
  useLayoutEffect(() => {
    const element = canvasRef.current;
    if (!element) return;
    const update = () => {
      const width = element.clientWidth, height = element.clientHeight;
      if (!width || !height) return;
      setSize(previous => previous.width === width && previous.height === height ? previous : {width, height});
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const viewport = useWikiGraphViewport(displaySnapshot, size);
  // F fits; +/− zoom; Esc exits region first, then ego (WeKnora-style unwind).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        viewport.fit();
        return;
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        viewport.zoom(1.2);
        return;
      }
      if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        viewport.zoom(1 / 1.2);
        return;
      }
      if (event.key !== "Escape") return;
      if (viewport.activeRegion) return; // region Esc handled in viewport hook
      if (center || graphAddress.reader || selectedSlug) {
        event.preventDefault();
        updateAddress({center: "", selected: "", reader: false});
        setReading(null);
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewport.fit, viewport.zoom, viewport.activeRegion, center, graphAddress.reader, selectedSlug]);
  const busy = data.busy || viewport.layingOut;
  const kind = data.snapshot?.kind ?? "page";
  const graphMode = data.snapshot?.meta.mode === "ego" ? "ego" : "overview";
  const centerSlug = data.snapshot?.meta.center || "";
  const remoteSearch = (mode === "wiki" && viewMode === "page") || mode === "entity";
  useEffect(() => setShowUnlinked(true), [center, kb.id, mode]);
  const search = useWikiGraphSearch({
    kbId: kb.id,
    query,
    types: mode === "wiki" ? wikiTypesSelected : entityTypesSelected,
    offset: searchOffset,
    enabled: remoteSearch,
    mode,
    direction,
  });


  const selected = selectedSlug ? viewport.bySlug.get(selectedSlug) ?? null : null;
  // Keep the selected node on the open side drawer instead of re-centering the
  // whole graph. This mirrors WeKnora's "canvas left, reader right" workflow.
  // Never key this on viewport.bySlug: it changes on every force-sim tick and
  // would restart the camera animation ~30x/s (visible left-right flicker).
  useEffect(() => {
    const openReader = Boolean(graphAddress.reader && selected && (
      (mode === "wiki" && viewMode === "page") || mode === "entity"
    ));
    setReading(openReader ? selected!.id : null);
    if (selected && graphAddress.reader) viewport.focus(selected.slug, true);
  }, [selected?.id, selectedSlug, mode, viewMode, graphAddress.reader]);
  const matches = useMemo(() => {
    if (!query.trim()) return [];
    if (remoteSearch) return search.results;
    const needle = query.toLowerCase();
    return viewport.nodes.filter(node => `${node.title} ${node.page_type}`.toLowerCase().includes(needle));
  }, [query, remoteSearch, search.results, viewport.nodes]);
  const matchedSlugs = useMemo(() => new Set(matches.map(node => node.slug)), [matches]);
  const error = data.error || search.error;

  const resetForMode = (next: GraphSourceMode) => {
    updateAddress({...emptyGraphLocation(), source: next});
    setQuery("");
    setSearchOffset(0);
    setReading(null);
  };

  const toFolderView = () => {
    updateAddress({view: "folder", folder: null, center: "", selected: "", reader: false});
    setQuery("");
    setSearchOffset(0);
  };

  const familiarCount = useMemo(() => data.snapshot?.nodes.filter(node => node.familiar).length ?? 0, [data.snapshot]);
  const statusCard = useMemo<GraphStatusCard | null>(() => {
    if (!data.snapshot) return null;
    if (graphMode === "ego") {
      const center = viewport.bySlug.get(centerSlug);
      return {
        mode: "ego",
        primary: center?.title || centerSlug || "当前页面",
        secondary: [center ? wikiTypes[center.page_type as keyof typeof wikiTypes] ?? center.page_type : "", `相关 ${Math.max(0, viewport.nodes.length - 1)} 个节点`].filter(Boolean).join(" · "),
      };
    }
    const hidden = !showUnlinked ? unlinked.size : 0;
    const truncated = Boolean(data.snapshot.meta.truncated);
    const dropped = viewport.dropped;
    const indexStale = Boolean(data.snapshot.meta.indexed_revision_stale);
    return {
      mode: "overview",
      primary: kind === "folder"
        ? `${viewport.nodes.length} / ${data.folderMeta?.folder_count ?? 0} 个目录`
        : `${viewport.nodes.length} / ${data.snapshot.meta.total ?? 0} 个节点`,
      secondary: hidden > 0 ? `已隐藏 ${hidden} 个无链接页面`
        : truncated ? "结果已按上限截断，可缩小类型范围"
          : dropped > 0 ? `已隐藏 ${dropped} 个低连接节点`
            : indexStale ? "链接索引回填中，结果可能不完整"
              : "已展示全部节点",
      action: (truncated || dropped > 0) && mode === "wiki" && viewMode === "page"
        ? {label: "切换到目录级视图", onClick: toFolderView} : undefined,
    };
  }, [data.snapshot, data.folderMeta, viewport.nodes.length, viewport.dropped, graphMode, centerSlug, showUnlinked, unlinked.size, kind, mode, viewMode]);

  const enterFolder = (node: PositionedNode) => {
    updateAddress({folder: {id: node.slug, name: node.title, path: node.folder_path ?? ""}, view: "page", center: "", selected: "", reader: false});
    setQuery("");
    setSearchOffset(0);
  };

  const openNode = (node: GraphNodeData) => {
    const canRead = !isFolderNode(node) && ((mode === "wiki" && viewMode === "page") || mode === "entity");
    updateAddress({selected: node.slug, reader: canRead});
    if (canRead) {
      setReading(node.id);
      viewport.focus(node.slug, true);
    }
  };

  const selectSearchResult = (node: GraphNodeData) => {
    if (kind === "folder") {
      enterFolder(node as PositionedNode);
    } else {
      updateAddress({selected: node.slug, center: node.slug, reader: mode === "wiki" || mode === "entity"});
      setReading(node.id);
      viewport.focus(node.slug, true);
    }
    setQuery("");
  };

  const openFirstSearchResult = () => {
    const first = matches[0];
    if (!first || busy) return;
    selectSearchResult(first);
  };

  const activate = (node: PositionedNode) => {
    if (isFolderNode(node)) enterFolder(node);
    else {
      updateAddress({selected: node.slug, center: node.slug, reader: true});
      setReading(node.id);
      viewport.focus(node.slug, true);
    }
  };

  const returnOverview = () => {
    updateAddress({center: "", selected: "", reader: false});
    setQuery("");
    setReading(null);
  };

  const focusRegion = (key: string) => {
    setSelectedSlug(null);
    setReading(null);
    viewport.focusRegion(key);
  };

  const previewDocument = (documentId: string, title: string) => {
    void requestGraph<{content: string}>(documentPreviewPath(kb.id, documentId))
      .then(result => setSourceDocument({id: documentId, title, content: result.content}))
      .catch(reason => data.setError(requestMessage(reason)));
  };

  const openIssues = () => {
    setIssuesOpen(true);
    setIssuesBusy(true);
    knowledgeRequest<{issues: WikiIssue[]}>(`${kbPath(kb.id)}/wiki-issues?include_ignored=true`)
      .then(result => setIssues(result.issues.filter(issue => issue.status === "open")))
      .catch(reason => data.setError(requestMessage(reason)))
      .finally(() => setIssuesBusy(false));
  };

  const toggleType = (type: string, checked: boolean) => {
    const update = (current: string[]) =>
      checked ? [...new Set([...current, type])] : current.filter(item => item !== type);
    if (mode === "wiki") setWikiTypesSelected(update(wikiTypesSelected));
    else setEntityTypesSelected(update(entityTypesSelected));
    if (!checked && selected?.page_type === type) {setSelectedSlug(null);setReading(null);}
  };

  const frontierCount = useMemo(() => {
    if (mode !== "wiki" || viewMode !== "page" || graphMode !== "ego" || !data.snapshot) return 0;
    const visibleNeighbors = new Map<string, Set<string>>();
    const addNeighbor = (slug: string, neighborSlug: string) => {
      const neighbors = visibleNeighbors.get(slug) ?? new Set<string>();
      neighbors.add(neighborSlug);
      visibleNeighbors.set(slug, neighbors);
    };
    data.snapshot.edges.forEach(edge => {
      if (edge.source !== edge.target) {
        if (direction !== "in") addNeighbor(edge.source, edge.target);
        if (direction !== "out") addNeighbor(edge.target, edge.source);
      }
    });
    return data.snapshot.nodes.filter(node => node.page_type !== "index" &&
      node.slug !== centerSlug && (node.neighbor_count ?? 0) > (visibleNeighbors.get(node.slug)?.size ?? 0)).length;
  }, [data.snapshot, mode, viewMode, graphMode, centerSlug, direction]);

  const visibleNeighborCount = useMemo(() => {
    if (!selected) return 0;
    const neighbors = new Set<string>();
    viewport.edges.forEach(edge => {
      if (direction !== "in" && edge.source === selected.slug && edge.target !== selected.slug) neighbors.add(edge.target);
      if (direction !== "out" && edge.target === selected.slug && edge.source !== selected.slug) neighbors.add(edge.source);
    });
    return neighbors.size;
  }, [selected, viewport.edges, direction]);

  return <section className="relative flex min-h-0 flex-1 flex-col" aria-label="知识图谱">
    <div className="absolute left-3 top-3 z-20 max-w-[calc(100%-1.5rem)]">
      <KnowledgeGraphControls mode={mode} onModeChange={resetForMode} viewMode={viewMode}
        onViewModeChange={next => {
          if (next === "folder") toFolderView();
          else {
            updateAddress({view: "page", folder: null, center: "", selected: "", reader: false});setQuery("");setSearchOffset(0);setReading(null);
          }
        }}
        depth={depth} onDepthChange={setDepth} direction={direction} onDirectionChange={setDirection}
        query={query} onQueryChange={value => {setQuery(value); setSearchOffset(0);}}
        onQueryEnter={openFirstSearchResult}
        busy={busy} onRefresh={() => setRevision(value => value + 1)}
        center={(mode === "wiki" && viewMode === "page" && graphMode === "ego") || (mode === "entity" && center) ? (centerSlug || center) : ""}
        onClearCenter={returnOverview}
        folder={folder} onClearFolder={toFolderView} issuesCount={wikiIssues} onOpenIssues={openIssues}
        onZoomIn={() => viewport.zoom(1.2)} onZoomOut={() => viewport.zoom(1 / 1.2)}/>
      {isSteelDesktop() && mode === "entity" && kb.can_write && <div className="mt-2 flex flex-wrap items-center gap-2">
        <button className={buttonClass} type="button" disabled={buildBusy || Boolean(buildJob) || !kb.enrichment?.graph.enabled} onClick={async () => {
          setBuildBusy(true); setBuildError(""); setBuildMessage("");
          try {
            const result = await knowledgeRequest<{ job: { id: string } | null }>(`${kbPath(kb.id)}/entity-graph`, "POST");
            if (result.job) setBuildJob(result.job.id);
            else { setBuildMessage("实体图谱已是最新"); setRevision(value => value + 1); }
          } catch (error) { setBuildError(error instanceof Error ? error.message : String(error)); }
          finally { setBuildBusy(false); }
        }}>抽取实体与关系</button>
        {!kb.enrichment?.graph.enabled && <span className="text-xs">在知识库图谱设置中启用实体关系提取。</span>}
        {buildMessage && <span role="status" className="text-xs">{buildMessage}</span>}
        {buildError && <span role="alert" className="text-xs text-red-700">{buildError}</span>}
      </div>}
      {query && <div id="wiki-graph-search-results" role="listbox"
        className="absolute left-0 top-full z-30 mt-1.5 max-h-[min(50vh,24rem)] w-[min(42rem,calc(100vw-2rem))] overflow-auto rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] text-sm shadow-xl">
        {matches.map(node => <button key={node.id} type="button" role="option" disabled={busy}
          className="block min-h-9 w-full px-3.5 py-2.5 text-left text-[var(--app-text)] transition hover:bg-[var(--app-surface-muted)] disabled:opacity-50"
          onClick={() => selectSearchResult(node)}>{node.title}</button>)}
        {search.searching ? <p role="status" className="p-3.5 text-[var(--app-text-muted)]">正在搜索全库…</p>
          : !matches.length && <p className="p-3.5 text-[var(--app-text-muted)]">没有匹配{kind === "folder" ? "目录" : mode === "entity" ? "实体" : "页面"}</p>}
        {remoteSearch && <div className="flex gap-2 border-t border-[var(--app-border)] p-2">
          {searchOffset > 0 && <button type="button" className={buttonClass + " min-h-8"}
            onClick={() => setSearchOffset(value => Math.max(0, value - 20))}>上一页</button>}
          {search.nextOffset !== null && <button type="button" className={buttonClass + " min-h-8"}
            onClick={() => setSearchOffset(search.nextOffset!)}>下一页</button>}
        </div>}
      </div>}
    </div>
    {error && <p role="alert" className="absolute left-1/2 top-3 z-30 max-w-[min(42rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl border border-red-200 bg-red-50/95 px-3 py-2 text-sm text-red-700 shadow-lg">{error}</p>}
    {selected && kind === "folder" && <div className="absolute left-3 bottom-14 z-20 max-h-[60%] w-80 overflow-auto">
      <KnowledgeGraphNodeDetails node={selected} mode={mode} kind={kind} busy={busy}
        neighbor={data.neighbors[selected.slug]}
        onExpand={() => setCenter(selected.slug)}
        onFocus={() => setCenter(selected.slug)}
        onRead={() => {setReading(selected.id);viewport.focus(selected.slug, false);}}
        onEnterFolder={() => enterFolder(selected)}
        onLoadNeighbors={() => data.loadNeighbors(selected.slug)}
        onClose={() => setSelectedSlug(null)}/>
    </div>}
    {reading && mode === "wiki" && viewMode === "page" && <KnowledgeWikiDrawer kb={kb} pageId={reading} node={selected ?? undefined}
      neighbor={selected ? data.neighbors[selected.slug] : undefined} visibleNeighborCount={visibleNeighborCount}
      busy={busy} graphMode={graphMode} centerSlug={centerSlug}
      onExpand={selected ? () => setCenter(selected.slug) : undefined}
      onLoadNeighbors={selected ? () => data.loadNeighbors(selected.slug) : undefined}
      onClose={() => {setReading(null);updateAddress({selected: "", reader: false});}} onOpenPage={onOpenPage}
      onSelectPage={(id, slug, pageType) => {
        if (pageType && !wikiTypesSelected.includes(pageType)) {
          setWikiTypesSelected(current => [...new Set([...current, pageType])]);
        }
        updateAddress({selected: slug, center: slug, reader: true});
        setReading(id);
      }}/>}
    {reading && mode === "entity" && selected && <KnowledgeDialog title={selected.title} drawer drawerWidth={480}
      onClose={() => {setReading(null);updateAddress({selected: "", reader: false});}}>
      <div className="space-y-3 p-4">
        <KnowledgeGraphNodeDetails node={selected} mode={mode} kind={kind} busy={busy}
          neighbor={data.neighbors[selected.slug]}
          onExpand={() => setCenter(selected.slug)}
          onFocus={() => setCenter(selected.slug)}
          onRead={() => undefined}
          onEnterFolder={() => undefined}
          onLoadNeighbors={() => data.loadNeighbors(selected.slug)}
          onClose={() => {setReading(null);updateAddress({selected: "", reader: false});}}/>
        {selected.sources ? <KnowledgeGraphEntitySources kbId={kb.id} node={selected} edges={viewport.edges}
          bySlug={viewport.bySlug} onPreview={previewDocument} onClose={() => undefined}/> : null}
      </div>
    </KnowledgeDialog>}
    {sourceDocument && <KnowledgeDialog title={sourceDocument.title} wide onClose={() => setSourceDocument(null)}>
      <KnowledgeParsedDocument content={sourceDocument.content} path={`${kbPath(kb.id)}/documents/${sourceDocument.id}`}/>
    </KnowledgeDialog>}
    {issuesOpen && <KnowledgeDialog title="待处理 Wiki 问题" drawer drawerWidth={480} onClose={() => setIssuesOpen(false)}>
      <div className="space-y-2 p-4 text-sm">
        {issuesBusy ? <p className="text-[var(--app-text-muted)]">正在加载…</p>
          : !issues.length ? <p className="text-[var(--app-text-muted)]">没有待处理问题。</p>
            : issues.map(issue => <div key={issue.id} className="rounded-xl border border-[var(--app-border)] p-3">
              <p className="font-medium text-[var(--app-text)]">{issue.title}</p>
              <p className="mt-1 leading-6 text-[var(--app-text-muted)]">{issue.message}</p>
              {onOpenPage ? <button type="button" className="mt-2 text-sm text-[var(--app-accent)] underline" onClick={() => {setIssuesOpen(false); onOpenPage(issue.page_id);}}>查看页面</button> : null}
            </div>)}
      </div>
    </KnowledgeDialog>}
    <div ref={canvasRef} className="relative min-h-0 flex-1 overflow-hidden bg-[var(--app-bg)]">
      {onLocationChange && <button type="button" className={`absolute bottom-4 right-3 z-10 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)]/95 px-3 py-1.5 text-xs font-medium text-[var(--app-text)] shadow-sm transition hover:bg-[var(--app-surface-muted)] ${reading ? "lg:right-[calc(480px+0.75rem)]" : ""}`} onClick={() => void navigator.clipboard.writeText(window.location.href).catch(() => data.setError("链接复制失败，请复制浏览器地址栏"))}>复制图谱链接</button>}
      <KnowledgeGraphLegend mode={mode} viewMode={viewMode} types={typeOptions} activeTypes={types}
        unlinkedCount={mode === 'wiki' && viewMode === 'page' ? unlinked.size : 0} showUnlinked={showUnlinked}
        onToggleUnlinked={() => {
          if (showUnlinked && selectedSlug && unlinked.has(selectedSlug)) {setSelectedSlug(null); setReading(null);}
          setShowUnlinked(value => !value);
        }}
        onToggleType={toggleType} arrows={arrows} onToggleArrows={() => setArrows(value => !value)}
        onFit={viewport.fit}
        onZoomIn={() => viewport.zoom(1.2)} onZoomOut={() => viewport.zoom(1 / 1.2)}
        frontierCount={graphMode === "ego" ? frontierCount : 0}
        onGrowFrontier={() => void data.growFrontier()} busy={busy}
        familiarCount={familiarCount} drawerOpen={Boolean(reading)} statusCard={statusCard}/>
      <KnowledgeGraphCanvas viewport={viewport} mode={mode} kind={kind}
        graphMode={graphMode} centerSlug={centerSlug} arrows={arrows}
        busy={busy} selectedSlug={selectedSlug} size={size}
        dimmed={node => Boolean(query) && !matchedSlugs.has(node.slug)}
        onSelect={node => {updateAddress({selected: node.slug, reader: false});setReading(null);}} onOpen={openNode}
        onLoadNeighbors={graphMode === "ego" ? node => data.loadNeighbors(node.slug) : undefined}
        onActivate={activate} onFocusRegion={focusRegion}/>
      {viewport.activeRegion && <div className={`absolute bottom-4 left-1/2 z-10 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)]/95 p-2.5 text-xs text-[var(--app-text)] shadow-lg backdrop-blur-sm ${reading ? "lg:left-[calc(50%-240px)]" : ""}`}>
        <AppSelect aria-label="切换图谱分组" className="max-w-60" triggerClassName="rounded-lg bg-transparent px-1 outline-none" value={viewport.activeRegion}
          onChange={focusRegion} options={viewport.regions.filter(region => region.kind === "linked").map(region => ({ value: region.key, label: `${region.title} · ${region.slugs.length}` }))} />
        <button type="button" className={buttonClass} onClick={viewport.exitRegion}>返回原视角 <kbd className="rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1">Esc</kbd></button>
      </div>}
      <p className="pointer-events-none absolute bottom-4 left-3 z-10 text-xs text-[var(--app-text-muted)]">拖拽空白处移动 · 滚轮缩放</p>
      {!viewport.nodes.length && <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 text-sm text-[var(--app-text-muted)]">
        {busy ? <LoaderCircle size={22} className="animate-spin"/> : null}
        {busy ? <p>正在加载图谱…</p> : !error ? <p>
          {mode === "wiki"
            ? viewMode === "folder" ? "暂无 Wiki 目录数据"
              : types.length ? (folder ? `目录“${folder.name}”下暂无符合条件的 Wiki 页面` : "暂无符合条件的 Wiki 页面")
                : "请选择至少一种页面类型"
            : "暂无符合条件的实体关系"}
        </p> : null}
      </div>}
    </div>
  </section>;
}
