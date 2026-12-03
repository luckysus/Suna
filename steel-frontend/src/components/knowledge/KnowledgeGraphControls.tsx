import type { GraphDirection, GraphSourceMode, GraphViewMode } from "../../services/knowledgeGraphApi";
import AppSelect from "../ui/AppSelect";
import { AlertCircle, Focus, HelpCircle, Maximize2, Minus, Network, Plus, RefreshCw } from "lucide-react";
import { nodeColor } from "../../utils/wikiGraphModel";
import type { WikiFolderFocus } from "../../hooks/useWikiGraphData";
import { wikiTypes } from "./KnowledgeWikiEditor";

const chip = "inline-flex h-9 min-w-9 items-center justify-center rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 text-sm font-medium text-[var(--app-text)] transition hover:bg-[var(--app-surface-muted)] disabled:opacity-50";
const chipActive = "inline-flex h-9 min-w-9 items-center justify-center rounded-xl border border-[var(--app-accent)] bg-[var(--app-surface-muted)] px-3 text-sm font-semibold text-[var(--app-text)] shadow-sm";
const field = "h-9 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 text-sm text-[var(--app-text)] outline-none transition focus:border-[var(--app-accent)] focus:ring-4 focus:ring-[var(--app-accent)]/15";
const pick = (active: boolean) => (active ? chipActive : chip);

const directions: { value: GraphDirection; label: string; hint: string }[] = [
  { value: "both", label: "全部", hint: "入边与出边" },
  { value: "out", label: "出边", hint: "只看本页指向的页面" },
  { value: "in", label: "入边", hint: "只看指向本页的页面" },
];

const helpRows: { action: string; desc: string }[] = [
  { action: "单击", desc: "选中并阅读页面" },
  { action: "双击 / Enter", desc: "进入局部图" },
  { action: "空格", desc: "打开阅读器" },
  { action: "Shift + 单击", desc: "加载更多邻居" },
  { action: "拖动节点", desc: "固定节点位置" },
  { action: "拖动空白处", desc: "平移画布" },
  { action: "滚轮 / 双指", desc: "缩放" },
  { action: "F", desc: "适应屏幕" },
  { action: "+ / −", desc: "缩放" },
  { action: "Esc", desc: "退出区域 / 局部图" },
];

export function KnowledgeGraphControls({
  mode, onModeChange, viewMode, onViewModeChange, depth, onDepthChange,
  direction, onDirectionChange, query, onQueryChange, busy, onRefresh,
  center, onClearCenter, folder, onClearFolder, onQueryEnter,
  issuesCount = 0, onOpenIssues, onZoomIn, onZoomOut,
}: {
  mode: GraphSourceMode;
  onModeChange: (value: GraphSourceMode) => void;
  viewMode: GraphViewMode;
  onViewModeChange: (value: GraphViewMode) => void;
  depth: number;
  onDepthChange: (value: number) => void;
  direction: GraphDirection;
  onDirectionChange: (value: GraphDirection) => void;
  query: string;
  onQueryChange: (value: string) => void;
  busy: boolean;
  onRefresh: () => void;
  center: string;
  onClearCenter: () => void;
  folder: WikiFolderFocus | null;
  onClearFolder: () => void;
  onQueryEnter?: () => void;
  issuesCount?: number;
  onOpenIssues?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
}) {
  const isWiki = mode === "wiki";
  const pageView = isWiki && viewMode === "page";
  const showDepth = pageView || mode === "entity";
  const showDirection = pageView || mode === "entity";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)]/95 p-2.5 shadow-lg backdrop-blur-sm">
      {center ? <button type="button" className={chip} onClick={onClearCenter}>返回全库概览</button> : null}
      <AppSelect aria-label="图谱类型" className="w-44" triggerClassName={field} value={mode}
        onChange={value => onModeChange(value as GraphSourceMode)}
        options={[{ value: "wiki", label: "Wiki链接图谱" }, { value: "entity", label: "文档实体关系图谱" }]}/>
      {isWiki ? (
        <AppSelect aria-label="图谱视图层级" triggerClassName={field} value={viewMode}
          onChange={value => onViewModeChange(value as GraphViewMode)}
          options={[{ value: "page", label: "页面级视图" }, { value: "folder", label: "目录级视图" }]}/>
      ) : null}
      {showDepth ? (
        <div className="flex items-center gap-1.5" role="group" aria-label="展开跳数">
          <span className="px-1 text-xs font-medium text-[var(--app-text-muted)]">跳数</span>
          {[1, 2, 3].map(value => (
            <button key={value} type="button" className={pick(depth === value)}
              aria-pressed={depth === value} title={`展开 ${value} 跳邻居`}
              onClick={() => onDepthChange(value)}>{value}</button>
          ))}
        </div>
      ) : null}
      {showDirection ? (
        <div className="flex items-center gap-1.5" role="group" aria-label="链接方向">
          <span className="px-1 text-xs font-medium text-[var(--app-text-muted)]">方向</span>
          {directions.map(item => (
            <button key={item.value} type="button" className={pick(direction === item.value)}
              aria-pressed={direction === item.value} title={item.hint}
              onClick={() => onDirectionChange(item.value)}>{item.label}</button>
          ))}
        </div>
      ) : null}
      <input role="combobox" aria-expanded={Boolean(query)} aria-controls="wiki-graph-search-results"
        aria-label={isWiki ? "搜索Wiki图谱" : "搜索实体图谱"} className={`${field} !w-64 max-w-full`}
        placeholder={viewMode === "folder" ? "筛选目录..." : isWiki ? "搜索 Wiki 页面..." : "搜索实体..."}
        maxLength={500} value={query} onChange={event => onQueryChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); onQueryEnter?.(); }
          if (event.key === "Escape" && query) { event.preventDefault(); onQueryChange(""); }
        }} />
      {onZoomIn || onZoomOut ? (
        <div className="flex items-center gap-1" role="group" aria-label="缩放">
          {onZoomOut ? <button type="button" className={chip} aria-label="缩小" title="缩小" onClick={onZoomOut}><Minus size={14} /></button> : null}
          {onZoomIn ? <button type="button" className={chip} aria-label="放大" title="放大" onClick={onZoomIn}><Plus size={14} /></button> : null}
        </div>
      ) : null}
      <button type="button" className={chip} disabled={busy} onClick={onRefresh}>
        <RefreshCw size={14} className={busy ? "animate-spin" : undefined} />
        刷新图谱
      </button>
      {issuesCount > 0 && onOpenIssues ? (
        <button type="button" className={`${chip} border-amber-300 text-amber-700`} onClick={onOpenIssues} title="查看待处理 Wiki 问题">
          <AlertCircle size={15} />
          {issuesCount} 个问题
        </button>
      ) : null}
      <details className="relative">
        <summary className={`${chip} list-none cursor-pointer`} aria-label="图谱操作帮助" title="图谱操作帮助">
          <HelpCircle size={16} />
        </summary>
        <div className="absolute right-0 top-full z-20 mt-1.5 w-72 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-3.5 text-xs leading-5 text-[var(--app-text-muted)] shadow-lg">
          <p className="font-semibold text-[var(--app-text)]">操作提示</p>
          <dl className="mt-2 space-y-1.5">
            {helpRows.map(row => <div key={row.action} className="flex items-start justify-between gap-3">
              <dt className="shrink-0 rounded border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-1.5 py-0.5 font-medium text-[var(--app-text)]">{row.action}</dt>
              <dd className="text-right">{row.desc}</dd>
            </div>)}
          </dl>
        </div>
      </details>
      {folder ? (
        <button type="button" className={chip} onClick={onClearFolder}>
          返回目录视图（当前：{folder.name}）
        </button>
      ) : null}
    </div>
  );
}

export type GraphStatusCard = {
  mode: "overview" | "ego";
  primary: string;
  secondary: string;
  action?: { label: string; onClick: () => void };
};

/** Overview summary: how much of the graph is shown, and why. */
export function KnowledgeGraphStatusCard({ card }: { card: GraphStatusCard }) {
  const ego = card.mode === "ego";
  const Icon = ego ? Focus : Network;
  return (
    <div className="rounded-xl bg-[var(--app-surface-muted)]/70 p-2.5 text-xs">
      <p className="flex items-center gap-1.5 font-medium text-[var(--app-text)]"><Icon size={14} />{ego ? "局部图" : "全库概览"}</p>
      <p className="mt-1.5 truncate text-sm font-semibold text-[var(--app-text)]" title={card.primary}>{card.primary}</p>
      <p className="mt-0.5 text-[var(--app-text-muted)]">{card.secondary}</p>
      {card.action ? (
        <button type="button" className={`${chip} mt-2 !h-8 w-full`} onClick={card.action.onClick}>{card.action.label}</button>
      ) : null}
    </div>
  );
}

export function KnowledgeGraphLegend({
  mode, viewMode, types, activeTypes, onToggleType, arrows, onToggleArrows,
  onFit, onZoomIn, onZoomOut, frontierCount, onGrowFrontier, busy, familiarCount = 0,
  unlinkedCount = 0, showUnlinked = true, onToggleUnlinked, drawerOpen = false,
  statusCard = null,
}: {
  mode: GraphSourceMode;
  viewMode: GraphViewMode;
  types: string[];
  activeTypes: string[];
  onToggleType: (type: string, checked: boolean) => void;
  arrows: boolean;
  onToggleArrows: () => void;
  onFit: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  drawerOpen?: boolean;
  familiarCount?: number;
  frontierCount?: number;
  onGrowFrontier?: () => void;
  busy?: boolean;
  unlinkedCount?: number;
  showUnlinked?: boolean;
  onToggleUnlinked?: () => void;
  statusCard?: GraphStatusCard | null;
}) {
  const showTypes = viewMode === "page" || mode === "entity";
  return (
    <aside className={`absolute right-4 top-4 z-10 flex max-h-[calc(100%-2rem)] w-52 flex-col gap-2.5 overflow-auto rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)]/95 p-3.5 text-sm shadow-lg backdrop-blur-sm ${drawerOpen ? "lg:right-[calc(480px+1rem)]" : ""}`}>
      {statusCard ? <KnowledgeGraphStatusCard card={statusCard} /> : null}
      {statusCard && (showTypes || familiarCount > 0) ? <hr className="my-0.5 border-[var(--app-border)]" /> : null}
      {showTypes ? types.map((type, index) => {
        const active = activeTypes.includes(type);
        return <button key={type} type="button" role="checkbox" aria-checked={active}
          onClick={() => onToggleType(type, !active)}
          className={`flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-xl px-1.5 py-1 text-left transition hover:bg-[var(--app-surface-muted)] ${active ? "" : "opacity-45"}`}>
          <i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: nodeColor(type, index) }} />
          <span className="truncate text-[var(--app-text)]">{mode === "wiki" ? wikiTypes[type as keyof typeof wikiTypes] || type : type}</span>
        </button>;
      }) : null}
      {familiarCount > 0 ? <div className="flex min-h-9 items-center gap-2 px-1.5 py-1 text-[var(--app-text-muted)]">
        <i className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[#0052d9]" />
        <span>熟悉页面 · {familiarCount}</span>
      </div> : null}
      <hr className="my-0.5 border-[var(--app-border)]" />
      <div className="flex flex-col gap-2">
        <button type="button" className={`${chip} w-full justify-start gap-2`} onClick={onFit}>
          <Maximize2 size={14} />适应屏幕
        </button>
        {onZoomIn || onZoomOut ? (
          <div className="flex gap-2">
            {onZoomOut ? <button type="button" className={`${chip} flex-1 justify-center gap-1`} aria-label="缩小" onClick={onZoomOut}><Minus size={14} />缩小</button> : null}
            {onZoomIn ? <button type="button" className={`${chip} flex-1 justify-center gap-1`} aria-label="放大" onClick={onZoomIn}><Plus size={14} />放大</button> : null}
          </div>
        ) : null}
        {unlinkedCount > 0 && onToggleUnlinked ? (
          <button type="button" className={`${chip} w-full`} aria-pressed={!showUnlinked} onClick={onToggleUnlinked}>
            {showUnlinked ? "隐藏" : "显示"}无链接页面（{unlinkedCount}）
          </button>
        ) : null}
        <button type="button" className={`${chip} w-full`} aria-pressed={!arrows} onClick={onToggleArrows}>
          {arrows ? "隐藏箭头" : "显示箭头"}
        </button>
        {viewMode === "page" && frontierCount && frontierCount > 0 && onGrowFrontier ? (
          <button type="button" className={`${chip} w-full`} disabled={busy} onClick={onGrowFrontier}
            title="继续加载当前图中尚未展开的高连接节点">
            扩展前沿（{frontierCount}）
          </button>
        ) : null}
      </div>
    </aside>
  );
}