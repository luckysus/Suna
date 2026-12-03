import useKnowledgeInteraction from './useKnowledgeInteraction';
import KnowledgeCatalog from "./KnowledgeCatalog";
import KnowledgePopover from "./KnowledgePopover";
import KnowledgeAuxiliaryPanel from "./KnowledgeAuxiliaryPanel";
import { auxiliaryLabels, auxiliaryTabs, knowledgeSettingsGroups } from "./knowledgeNavigation";
import KnowledgeGallery from "./KnowledgeGallery";
import KnowledgePageAssistant from './KnowledgePageAssistant';
import KnowledgeRuntimePanel from './KnowledgeRuntimePanel';
import {useAuth} from '../../context/AuthContext';
import useKnowledgeChanges from './useKnowledgeChanges';
import { emptyGraphLocation } from "./knowledgeGraphLocation";
import type { KnowledgeGraphLocation } from "./knowledgeGraphLocation";
import KnowledgeWiki from "./KnowledgeWiki";
import KnowledgeMcpPublications from "./KnowledgeMcpPublications";
import KnowledgeStorageUsage from "./KnowledgeStorageUsage";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Clock3,
  ChevronRight,
  FolderPlus,
  Gauge,
  Info,
  Layers,
  Menu,
  MoreHorizontal,
  Search,
  Settings,
  Star,
  Users,
} from "lucide-react";
import {
  emptySettings,
  kbPath,
  knowledgeRequest,
  settingsOf,
  type KnowledgeBase,
} from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeSettingsForm, {
  buttonClass,
  inputClass,
  primaryClass,
} from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";
import KnowledgeDocuments from "./KnowledgeDocuments";
import KnowledgeFAQ from "./KnowledgeFAQ";
import KnowledgeGraph from "./KnowledgeGraph";
import useKnowledgeLocation, { readKnowledgeLocation, sanitizeKnowledgeLocation } from "./useKnowledgeLocation";
import { listKnowledgeSpaces, type KnowledgeSpace } from "../../services/knowledgeSpaces";
import { isSteelDesktop } from "../../desktop/api";
import { desktopKnowledgeSettings } from "../../desktop/knowledge";

export default function KnowledgeWorkspace({
  onOpenSidebar,
  onOpenProfileSettings,
}: {
  onOpenSidebar: () => void;
  onOpenProfileSettings?: (tab: "infrastructure") => void;
}) {
  const interactions = useKnowledgeInteraction();
  const {authUser} = useAuth();
  const [runtimeOpen, setRuntimeOpen] = useState(false);
  const [bases, setBases] = useState<KnowledgeBase[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [filter, setFilter] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("kb_filter") || "all";
    } catch {
      return "all";
    }
  });
  const [catalogQuery, setCatalogQuery] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("kb_q") || "";
    } catch {
      return "";
    }
  });
  const [catalogSort, setCatalogSort] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get("kb_sort") || "updated";
    } catch {
      return "updated";
    }
  });
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (filter && filter !== "all") url.searchParams.set("kb_filter", filter);
      else url.searchParams.delete("kb_filter");
      if (catalogQuery.trim()) url.searchParams.set("kb_q", catalogQuery);
      else url.searchParams.delete("kb_q");
      if (catalogSort && catalogSort !== "updated") url.searchParams.set("kb_sort", catalogSort);
      else url.searchParams.delete("kb_sort");
      window.history.replaceState(window.history.state, "", url.toString());
    } catch {
      // Ignore history errors in constrained environments.
    }
  }, [filter, catalogQuery, catalogSort]);
  const [spaces, setSpaces] = useState<KnowledgeSpace[]>([]);
  const [spaceError, setSpaceError] = useState("");
  const [mcpOpen, setMcpOpen] = useState(false);
  const [location, navigate] = useKnowledgeLocation();
  const [basesLoaded, setBasesLoaded] = useState(false);
  const address = sanitizeKnowledgeLocation(location, bases);
  const { kbId: selected, tab } = address;
  const [background, setBackground] = useState({kbId: selected, tab: "content", documentId: null as string | null, pageId: null as string | null, graph: null as KnowledgeGraphLocation | null});
  const [wikiStatus, setWikiStatus] = useState<{running: number; issues: number} | null>(null);
  const current = bases.find((kb) => kb.id === selected);
  // Wiki and graph are derived views of a knowledge base. Keep their entry
  // points visible even before a compilation has produced any derived data.
  const mainTabs = ["content", "wiki", "graph", ...(current?.kind !== "faq" ? ["gallery"] : [])];
  const contentAddress = mainTabs.includes(tab) ? address : background.kbId === selected ? background : {...address, tab: "content", documentId: null, pageId: null};
  const contentTab = contentAddress.tab;
  const setSelected = (kbId: string | null) => navigate({ open: true, kbId, tab: "content", documentId: null, pageId: null });
  const setTab = (nextTab: string) => {
    if (mainTabs.includes(tab)) setBackground({kbId: selected, tab, documentId: address.documentId, pageId: address.pageId, graph: address.graph ?? null});
    navigate({ ...address, tab: nextTab, documentId: null, pageId: null, graph: nextTab === "graph" ? address.graph : null });
  };
  const onDocumentChange = useCallback((documentId: string | null, replace = false) => {
    navigate({ ...location, documentId }, replace);
  }, [location, navigate]);
  const onPageChange = useCallback((pageId: string | null, replace = false) => {
    navigate({ ...location, pageId }, replace);
  }, [location, navigate]);
  // Tab and knowledge-base switches mount a new view in the same scroll container.
  // Without this the previous scrollTop carries over and is clamped to the new,
  // shorter content, which reads as a jump-and-flash.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [selected, contentTab]);
  useEffect(() => {
    if (basesLoaded && location.open) navigate(sanitizeKnowledgeLocation(location, bases), true);
  }, [basesLoaded, bases, location, navigate]);
  useEffect(() => {
    if (!current?.enrichment?.wiki?.enabled) {
      setWikiStatus(null);
      return;
    }
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      try {
        const [stats, transfers] = await Promise.all([
          knowledgeRequest<{issues: number}>(`${kbPath(current.id)}/wiki/stats`),
          knowledgeRequest<{jobs: {mode: string; status: string}[]}>(`${kbPath(current.id)}/transfers`),
        ]);
        if (active) {
          setWikiStatus({
            running: transfers.jobs.filter(job => job.status === "running" && ["wiki_generate", "knowledge_compile"].includes(job.mode)).length,
            issues: stats.issues,
          });
        }
      } catch {
        if (active) setWikiStatus(null);
      } finally {
        if (active) timer = setTimeout(refresh, 5000);
      }
    };
    void refresh();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [current?.enrichment?.wiki?.enabled, current?.id]);
  const [editor, setEditor] = useState<KnowledgeBase | "create" | null>(null),
    [deleting, setDeleting] = useState<KnowledgeBase | null>(null),
    [busy, setBusy] = useState(false);
  const settingsTarget = editor || (current && auxiliaryTabs(current).includes(tab) ? current : null);
  const closeSettings = () => {
    if (busy) return;
    setEditor(null);
    if (current && auxiliaryTabs(current).includes(tab)) navigate({...address, ...contentAddress});
  };
  const [copyJob, setCopyJob] = useState<{id: string; targetId: string; completed: number; total: number; status: string} | null>(null);
  const reload = useCallback(async () => {
    const result = await knowledgeRequest<{ knowledge_bases: KnowledgeBase[] }>(
      "",
    );
    setBases(result.knowledge_bases);
    setBasesLoaded(true);
  }, []);
  useKnowledgeChanges(undefined, async change => {
    try {await reload();if (change.resource === 'knowledge_base' && change.action === 'deleted' && change.knowledge_base_id === selected) setSelected(null);}
    catch (reason) {setError(reason instanceof Error ? reason.message : String(reason));}
  });
  useEffect(() => {
    let active = true;
    knowledgeRequest<{ knowledge_bases: KnowledgeBase[] }>("")
      .then((result) => {
        if (active) {
          setBases(result.knowledge_bases);
          setBasesLoaded(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!basesLoaded) return;
    let active = true;
    listKnowledgeSpaces().then(result => {
      if (active) { setSpaces(result.spaces); setSpaceError(""); }
    }).catch(error => { if (active) setSpaceError(error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  }, [basesLoaded, bases]);
  useEffect(() => {
    if (!copyJob) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const result = await knowledgeRequest<{job: {id: string; target_id: string; completed: number; total: number; status: string}}>(
          `/copy/progress/${encodeURIComponent(copyJob.id)}`,
        );
        if (!active) return;
        const next = {...copyJob, ...result.job, targetId: result.job.target_id || copyJob.targetId};
        setCopyJob(next);
        if (["completed", "failed", "cancelled"].includes(next.status)) {
          await reload();
          if (next.status !== "completed") setError(`知识库复制${next.status === "cancelled" ? "已取消" : "失败"}，请查看任务详情。`);
          return;
        }
        timer = setTimeout(poll, 1500);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [copyJob?.id]);
  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      await reload();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  };
  const mainTabLabels = {content: "文档", wiki: "Wiki", graph: "图谱", gallery: "图片库"} as const;
  const visible = bases
    .filter(
      (kb) =>
        (filter !== "favorites" || kb.favorite) &&
        (filter !== "recent" || kb.last_visited) &&
        (filter !== "mine" || kb.is_mine) &&
        (!filter.startsWith("space:") || kb.shared_spaces.some(space => space.id === filter.slice(6))),
    )
    .filter(kb => {
      const needle = catalogQuery.trim().toLowerCase();
      return !needle || `${kb.name} ${kb.description || ""}`.toLowerCase().includes(needle);
    })
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        (catalogSort === "recent"
          ? (b.last_visited || "").localeCompare(a.last_visited || "")
          : catalogSort === "name"
            ? a.name.localeCompare(b.name, "zh-CN")
            : catalogSort === "count"
              ? (b.kind === "faq" ? b.faq_count : b.document_count) - (a.kind === "faq" ? a.faq_count : a.document_count)
            : (b.updated_at || "").localeCompare(a.updated_at || "")),
    );
  // Admin-only runtime panel lives in the header actions instead of taking a
  // whole row above the header, so the knowledge views keep their full height.
  const runtimeButton = authUser?.role === "admin" ? (
    <button type="button" className={`${buttonClass} shrink-0 p-2`} aria-label="平台任务与模型容量" title="平台任务与模型容量" onClick={() => setRuntimeOpen(true)}>
      <Gauge size={18} aria-hidden="true" />
    </button>
  ) : null;
  return (
    <main
      data-agent-page-root
      aria-label="知识库"
      className="knowledge-workspace flex h-full min-w-0 flex-1 bg-[var(--app-bg)] text-[var(--app-text)]"
    >
      <div ref={scroller} className={`flex min-w-0 flex-1 flex-col ${contentTab === "graph" || contentTab === "wiki" ? "overflow-hidden" : "overflow-y-auto [scrollbar-gutter:stable]"}`}>
        {runtimeOpen && <KnowledgeRuntimePanel onClose={() => setRuntimeOpen(false)}/>}
        {!current ? <>
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-4 sm:px-6 sm:py-5 md:px-8">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <button type="button" aria-label="打开侧栏" onClick={onOpenSidebar} className="cursor-pointer rounded-lg p-2 text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] md:hidden"><Menu size={18} aria-hidden="true" /></button>
              <div>
                <p className="kb-section-label">Workspace</p>
                <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--app-text)]">知识库</h1>
              </div>
            </div>
            <KnowledgeStorageUsage spaceId={filter.startsWith("space:") ? filter.slice(6) : undefined}/>
            <div className="flex flex-wrap items-center gap-2">{runtimeButton}<button type="button" className={buttonClass} onClick={() => setMcpOpen(true)}>MCP 发布管理</button><button type="button" aria-label="新建知识库" title="新建知识库" onClick={() => setEditor("create")} className={primaryClass}>
              <FolderPlus size={16} aria-hidden="true" /> <span className="hidden sm:inline">新建知识库</span>
            </button></div>
          </header>
          <nav aria-label="知识库筛选" className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--app-border)] bg-[var(--app-surface)] px-4 sm:px-6 md:px-8">
            {([ ["all", "全部", Layers], ["favorites", "收藏", Star], ["recent", "最近", Clock3], ["mine", "我创建", Users] ] as const).map(([id, label, Icon]) => (
              <button type="button" key={id} aria-current={filter === id ? "page" : undefined} onClick={() => {setFilter(id); if (id === "recent") setCatalogSort("recent");}} className={`kb-tab inline-flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${filter === id ? "border-[var(--app-border-strong)] font-semibold text-[var(--app-text)]" : "border-transparent font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)]"}`}>
                <Icon size={16} aria-hidden="true" />{label}<span className="kb-count tabular-nums">{id === "all" ? bases.length : id === "favorites" ? bases.filter(kb => kb.favorite).length : id === "recent" ? bases.filter(kb => kb.last_visited).length : bases.filter(kb => kb.is_mine).length}</span>
              </button>
            ))}
          </nav>
        </> : <header className="kb-page-header shrink-0 border-b border-[var(--app-border)] bg-[var(--app-surface)] px-3 sm:px-5 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0 lg:flex-nowrap lg:gap-x-3 lg:py-0.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 py-2 lg:flex-initial lg:py-0">
              <button
                type="button"
                aria-label="打开侧栏"
                onClick={onOpenSidebar}
                className="-ml-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] md:hidden"
              >
                <Menu size={18} aria-hidden="true" />
              </button>
              <nav aria-label="知识库路径" className="kb-breadcrumb flex min-w-0 flex-1 items-center gap-1.5 lg:flex-initial lg:gap-2">
                <button type="button" className="shrink-0 cursor-pointer font-medium underline-offset-4 hover:underline" onClick={() => setSelected(null)}>知识库</button>
                <ChevronRight size={16} aria-hidden="true" className="shrink-0 opacity-60" />
                <label className="min-w-0 flex-1 lg:flex-initial">
                  <span className="sr-only">切换知识库</span>
                  <AppSelect
                    aria-label="切换知识库"
                    className="w-full max-w-[14rem] lg:w-auto lg:max-w-[min(28vw,18rem)]"
                    value={current.id}
                    onChange={setSelected}
                    options={bases.map(kb => ({ value: kb.id, label: kb.name }))}
                    triggerClassName="kb-page-title w-full cursor-pointer justify-start gap-1 truncate border-0 bg-transparent p-0 pr-1 shadow-none hover:bg-transparent rounded-none h-auto min-h-0 py-0 font-semibold lg:w-auto lg:pr-2"
                  />
                </label>
              </nav>
            </div>
            <nav
              className="kb-main-tabs order-3 -mx-3 flex basis-full items-stretch gap-1 overflow-x-auto border-t border-[var(--app-border)] px-3 sm:-mx-5 sm:px-5 lg:order-2 lg:mx-0 lg:min-w-0 lg:flex-1 lg:basis-auto lg:border-t-0 lg:px-0"
              role="tablist"
              aria-label="知识库内容类型"
              onKeyDown={(event) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                const currentIdx = mainTabs.indexOf(contentTab);
                if (currentIdx < 0) return;
                event.preventDefault();
                const nextIdx = event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? mainTabs.length - 1
                    : (currentIdx + (event.key === "ArrowRight" ? 1 : -1) + mainTabs.length) % mainTabs.length;
                const nextTab = mainTabs[nextIdx];
                setTab(nextTab);
                const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                buttons[nextIdx]?.focus();
              }}
            >
              {mainTabs.map(id => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  tabIndex={contentTab === id ? 0 : -1}
                  aria-selected={contentTab === id}
                  aria-current={contentTab === id ? "page" : undefined}
                  onClick={() => setTab(id)}
                  className={`kb-main-tab shrink-0 cursor-pointer border-b-2 px-3 py-2.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] lg:px-3.5 lg:py-3.5 ${
                    contentTab === id
                      ? "border-[var(--app-border-strong)] font-semibold text-[var(--app-text)]"
                      : "border-transparent font-medium text-[var(--app-text-muted)] hover:text-[var(--app-text)]"
                  }`}
                >
                  {mainTabLabels[id as keyof typeof mainTabLabels]}
                  {id === "wiki" && wikiStatus?.running ? ` · ${wikiStatus.running}` : ""}
                </button>
              ))}
            </nav>
            <div className="order-2 flex shrink-0 items-center gap-1 lg:order-3">
              <KnowledgePageAssistant key={current.id} context={{knowledge_base_id: current.id}} title={current.name} compactOnMobile />
              <KnowledgePopover key={`${current.id}-info`}>
                <summary className={`${buttonClass} cursor-pointer list-none max-lg:h-9 max-lg:w-9 max-lg:px-0 lg:p-2`} aria-label="查看知识库信息" title="知识库信息"><Info size={17} aria-hidden="true"/><span className="sr-only">知识库信息</span></summary>
                <div className="absolute right-0 z-30 mt-2 w-64 max-w-[calc(100vw-24px)] rounded-lg border border-slate-200 bg-white p-4 text-base shadow-lg"><p className="text-base font-semibold text-slate-900">{current.name}</p><p className="mt-2 text-sm leading-6 text-slate-500">{current.description || "暂无描述"}</p><dl className="mt-3 grid grid-cols-2 gap-2 text-sm text-slate-500"><div><dt>文档</dt><dd className="font-semibold tabular-nums text-slate-800">{current.document_count}</dd></div><div><dt>分块</dt><dd className="font-semibold tabular-nums text-slate-800">{current.chunk_count}</dd></div></dl></div>
              </KnowledgePopover>
              <KnowledgePopover key={`${current.id}-settings`} closeOnAction>
                <summary className={`${buttonClass} cursor-pointer list-none max-lg:h-9 max-lg:w-9 max-lg:px-0 lg:p-2`} aria-label="知识库设置" title="知识库设置"><Settings size={17} aria-hidden="true"/><span className="sr-only">设置</span></summary>
                <nav aria-label="知识库设置分组" className="absolute right-0 z-30 mt-2 max-h-[70vh] w-56 max-w-[calc(100vw-24px)] overflow-auto overscroll-contain rounded-lg border bg-white p-2 shadow-xl">
                  {current.can_manage && <button type="button" className="block w-full rounded px-3 py-2.5 text-left text-base hover:bg-slate-50" disabled={busy} onClick={() => setEditor(current)}>基础与索引配置</button>}
                  {knowledgeSettingsGroups.map(group => {
                    const tabs = group.tabs.filter(id => auxiliaryTabs(current).includes(id));
                    return tabs.length ? <div key={group.label} className="border-t pt-2"><p className="kb-section-label px-3 py-1.5">{group.label}</p>{tabs.map(id => <button type="button" key={id} className="block w-full rounded px-3 py-2.5 text-left text-base hover:bg-slate-50" onClick={() => setTab(id)}>{auxiliaryLabels[id]}</button>)}</div> : null;
                  })}
                </nav>
              </KnowledgePopover>
              {current.can_manage && <KnowledgePopover key={`${current.id}-actions`} closeOnAction>
                <summary className={`${buttonClass} cursor-pointer list-none max-lg:h-9 max-lg:w-9 max-lg:px-0 lg:p-2`} aria-label="知识库更多操作" title="更多操作"><MoreHorizontal size={17} aria-hidden="true"/><span className="sr-only">知识库更多操作</span></summary>
                <div className="absolute right-0 z-30 mt-2 w-48 max-w-[calc(100vw-24px)] rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                    <button type="button" className="block w-full rounded px-3 py-2.5 text-left text-base hover:bg-slate-50" disabled={busy} onClick={() => void run(async () => {if (!await interactions.confirm(`复制知识库“${current.name}”？原知识库不会被修改。`)) return; const result = await knowledgeRequest<{job: {id: string; target_id: string; completed: number; total: number; status: string}}>("/copy", "POST", {source_id: current.id}); setCopyJob({id: result.job.id, targetId: result.job.target_id, completed: result.job.completed, total: result.job.total, status: result.job.status}); await reload(); setSelected(result.job.target_id);})}>复制知识库</button>
                    <button type="button" className="block w-full rounded px-3 py-2.5 text-left text-base hover:bg-slate-50" disabled={busy} onClick={() => void run(async () => {if (!await interactions.confirm(`仅复制知识库“${current.name}”的配置？文档和索引不会复制。`)) return; const result = await knowledgeRequest<{knowledge_base: KnowledgeBase}>(`${kbPath(current.id)}/duplicate`, "POST"); await reload(); setSelected(result.knowledge_base.id);})}>复制配置</button>
                </div>
              </KnowledgePopover>}
              {runtimeButton}
            </div>
          </div>
        </header>}
        <div className={contentTab === "graph" ? "flex min-h-0 flex-1 flex-col" : contentTab === "wiki" ? "flex min-h-0 flex-1 flex-col px-3 py-3 sm:px-6 sm:py-4 md:px-8" : "min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6 md:px-8 md:py-8"}>
        {mcpOpen && <KnowledgeDialog title="MCP 发布管理" stableHeight onClose={() => setMcpOpen(false)}><KnowledgeMcpPublications/></KnowledgeDialog>}
        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {error}
            <button type="button" className="ml-4 cursor-pointer underline hover:text-red-900" onClick={() => void run(reload)}>
              重试
            </button>
          </div>
        )}
        {current ? (
          contentTab === "wiki" ? (
            <KnowledgeWiki key={current.id} kb={current} {...{ pageId: contentAddress.pageId, onPageChange }} onOpenGraph={page => navigate({...address, tab: "graph", pageId: null, graph: {...emptyGraphLocation(), center: page.slug, selected: page.slug, reader: true}})}/>
          ) : contentTab === "graph" ? (
            <KnowledgeGraph key={current.id} kb={current} wikiIssues={wikiStatus?.issues ?? 0} location={contentAddress.graph ?? emptyGraphLocation()} onLocationChange={graph => {const latest = readKnowledgeLocation(); if (latest.kbId === current.id && latest.tab === "graph") navigate({...latest, graph}); else setBackground(previous => ({...previous, graph}));}} onOpenPage={pageId => navigate({...address, tab: "wiki", pageId, documentId: null, graph: null})}/>
          ) : contentTab === "gallery" ? (
            <KnowledgeGallery key={current.id} kb={current} onOpenDocument={id => navigate({...address, tab: "content", documentId: id, pageId: null, graph: null})}/>
          ) : current.kind === "faq" ? (
            <KnowledgeFAQ key={current.id} kb={current} />
          ) : (
            <KnowledgeDocuments key={current.id} kb={current} {...{ documentId: contentAddress.documentId, onDocumentChange }} />
          )
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="kb-section-label">Catalog</p>
                <p className="mt-1 text-lg font-semibold text-[var(--app-text)]">
                  {filter === "mine"
                    ? "我创建的"
                    : filter === "favorites"
                      ? "我的收藏"
                      : filter === "recent"
                        ? "最近访问"
                        : filter.startsWith("space:")
                          ? spaces.find(space => space.id === filter.slice(6))?.name || "共享空间"
                        : "全部知识库"}
                  <span className="kb-count ml-2 align-middle">
                    ({visible.length})
                  </span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <AppSelect aria-label="知识库空间筛选" className="max-w-44" triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium" value={filter.startsWith("space:") ? filter.slice(6) : ""} onChange={value => setFilter(value ? `space:${value}` : "all")} options={[{ value: "", label: "全部空间" }, ...spaces.map(space => ({ value: space.id, label: space.name }))]}/>
                <label className="relative"><Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--app-text-muted)]" aria-hidden="true" /><span className="sr-only">搜索知识库</span><input name="kb_catalog_query" type="search" autoComplete="off" aria-label="搜索知识库" className={`${inputClass} h-9 w-52 pl-9`} placeholder="搜索…" value={catalogQuery} onChange={event => setCatalogQuery(event.target.value)} /></label>
                <AppSelect aria-label="知识库排序" triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium" value={catalogSort} onChange={setCatalogSort} options={[{ value: "updated", label: "最近更新" }, { value: "recent", label: "最近访问" }, { value: "name", label: "名称顺序" }, { value: "count", label: "内容数量" }]}/>
              </div>
            </div>
            {spaceError && <p role="alert" aria-live="polite" className="mb-3 text-sm text-red-600">空间列表加载失败：{spaceError}<button type="button" className="ml-3 cursor-pointer underline hover:text-red-800" onClick={() => void run(reload)}>重试</button></p>}
            {loading ? (
              <p
                role="status"
                aria-live="polite"
                className="py-16 text-center text-sm text-[var(--app-text-muted)]"
              >
                正在加载知识库…
              </p>
            ) : error ? null : !visible.length ? (
              <div className="py-20 text-center">
                <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)]">
                  <BookOpen size={28} aria-hidden="true" />
                </div>
                <p className="text-base font-semibold text-[var(--app-text)]">暂无知识库</p>
                <p className="mt-1 text-sm text-[var(--app-text-muted)]">创建后即可上传文档并检索</p>
                <button
                  type="button"
                  className={`${primaryClass} mt-5`}
                  onClick={() => setEditor("create")}
                >
                  <FolderPlus size={16} aria-hidden="true" />
                  创建知识库
                </button>
              </div>
            ) : (
              <KnowledgeCatalog
                visible={visible}
                run={run}
                setSelected={setSelected}
                setEditor={setEditor}
                setDeleting={setDeleting}
                spaceName={spaces.find(space => filter === `space:${space.id}`)?.name}
              />
            )}
          </>
        )}
        </div>
      </div>
      {settingsTarget && (
        <KnowledgeDialog
          title={settingsTarget === "create" ? "新建知识库" : "知识库设置"}
          wide
          bare
          onClose={closeSettings}
        >
          <KnowledgeSettingsForm
            key={settingsTarget === "create" ? "create" : settingsTarget.id}
            initial={settingsTarget === "create" ? (isSteelDesktop() ? desktopKnowledgeSettings() : emptySettings()) : settingsOf(settingsTarget)}
            editing={settingsTarget !== "create"}
            knowledgeBaseId={settingsTarget === "create" ? undefined : settingsTarget.id}
            hasFiles={settingsTarget !== "create" && (settingsTarget.document_count > 0 || settingsTarget.faq_count > 0)}
            onCancel={closeSettings}
            knowledgeBase={settingsTarget === "create" ? undefined : settingsTarget}
            initialSection={editor ? "basic" : `aux:${tab}`}
            panels={settingsTarget === "create" ? [] : knowledgeSettingsGroups.flatMap(group => group.tabs.filter(id => auxiliaryTabs(settingsTarget).includes(id)).map(id => ({
              id, label: auxiliaryLabels[id], group: group.label, content: <KnowledgeAuxiliaryPanel kb={settingsTarget} tab={id} onUpdated={reload} onOpenKnowledgeBase={kbId => {setEditor(null);void reload().then(() => setSelected(kbId)).catch(error => setError(error.message));}}/>,
            })))}
            onOpenProfileSettings={onOpenProfileSettings}
            onSave={async (value) => {
              setBusy(true);
              try {
              await knowledgeRequest(
                settingsTarget === "create" ? "" : kbPath(settingsTarget.id),
                settingsTarget === "create" ? "POST" : "PUT",
                value,
              );
              await reload();
              setEditor(null);
              if (current && auxiliaryTabs(current).includes(tab)) navigate({...address, ...contentAddress});
              } finally {setBusy(false);}
            }}
          />
        </KnowledgeDialog>
      )}
      {deleting && (
        <KnowledgeDialog
          title="移除知识库"
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <p className="text-sm leading-6">
            确定移除“{deleting.name}
            ”？它将从列表和检索范围中移除，原始文档仍保留。
          </p>
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {error}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <button
              disabled={busy}
              className={buttonClass}
              onClick={() => setDeleting(null)}
            >
              取消
            </button>
            <button
              disabled={busy}
              className={`${buttonClass} text-red-600`}
              onClick={async () => {
                setBusy(true);
                const ok = await run(() =>
                  knowledgeRequest(kbPath(deleting.id), "DELETE"),
                );
                setBusy(false);
                if (ok) setDeleting(null);
              }}
            >
              确认移除
            </button>
          </div>
        </KnowledgeDialog>
      )}
    {interactions.dialog}</main>
  );
}
