import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, ExternalLink, Image as ImageIcon, Info, RotateCw, Search, X, ZoomIn, ZoomOut } from "lucide-react";
import { API_BASE } from "../../services/api";
import { inputClass, buttonClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";
import { type KnowledgeBase } from "../../services/knowledgeWorkspace";
import KnowledgeGallerySources from "./KnowledgeGallerySources";
import KnowledgeGalleryFilters from "./KnowledgeGalleryFilters";
import KnowledgeMarkdown from './KnowledgeMarkdown';
import useKnowledgeGallery, { useGalleryConfig, type GalleryRules } from "./useKnowledgeGallery";

type Props = { kb: KnowledgeBase; onOpenDocument?: (id: string) => void };

function imageUrl(kb: KnowledgeBase, path: string) {
  return `${API_BASE}/api/knowledge-workspace/${encodeURIComponent(kb.id)}/files?file_path=${encodeURIComponent(path)}`;
}

export default function KnowledgeGallery({ kb, onOpenDocument }: Props) {
  const galleryConfig = useGalleryConfig(kb.id);
  const galleryAttributes = galleryConfig.config?.attributes || [];
  const searchFields = galleryConfig.config?.search_in ?? galleryAttributes.filter(item => item.usage.in_searchfield).map(item => item.id);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("builtin:created_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [filter, setFilter] = useState<Record<string, string[]>>({});
  const [rules, setRules] = useState<GalleryRules>({});
  const [policyNotice, setPolicyNotice] = useState('');
  const [sourceIds, setSourceIds] = useState<string[]>([]);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const pendingViewerIndex = useRef<number | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [translation, setTranslation] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [showInfo, setShowInfo] = useState(true);
  const [viewerError, setViewerError] = useState(false);
  const [dimensions, setDimensions] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const viewerImgRef = useRef<HTMLImageElement>(null);
  const originalPixels = useRef(false);
  const [baseScale, setBaseScale] = useState(1);
  const actualScale = zoom * baseScale;
  const measureScale = () => {
    const img = viewerImgRef.current;
    if (!img?.naturalWidth || !img.clientWidth) return;
    const scale = img.clientWidth / img.naturalWidth;
    setBaseScale(scale);
    if (originalPixels.current) setZoom(1 / scale);
  };
  useEffect(() => {
    const img = viewerImgRef.current;
    if (!img) return;
    const observer = new ResizeObserver(measureScale);observer.observe(img);
    return () => observer.disconnect();
  }, [viewerIndex, showInfo]);
  const actualPixels = () => {
    const img = viewerImgRef.current;
    if (!img?.naturalWidth || !img.clientWidth) return;
    originalPixels.current = true;
    setZoom(img.naturalWidth / img.clientWidth);
    setTranslation({x: 0, y: 0});
  };
  const gridRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const returnImage = useRef<string | null>(null);

  const effectiveSort = galleryAttributes.some(item => item.id === sort && item.usage.in_sortfield) ? sort : galleryAttributes.find(item => item.usage.in_sortfield)?.id || 'builtin:created_at';
  const validValues = useCallback((id: string, values: string[]) => {
    const attribute = galleryAttributes.find(item => item.id === id && item.usage.in_filter);
    return attribute ? values.filter(value => !attribute.values?.length || attribute.values.some(item => item.value === value)) : [];
  }, [galleryConfig.config]);
  const activeFilters = useMemo(() => Object.fromEntries(Object.entries(filter).map(([id, values]) => [id, validValues(id, values)]).filter(([, values]) => values.length)), [filter, validValues]);
  const activeRules = useMemo(() => Object.fromEntries(Object.entries(rules).map(([id, values]) => [id, Object.fromEntries(Object.entries(values).filter(([value]) => validValues(id, [value]).length))]).filter(([, values]) => Object.keys(values).length)), [rules, validValues]);
  useEffect(() => {
    if (!galleryConfig.config) return;
    if (JSON.stringify(filter) !== JSON.stringify(activeFilters) || JSON.stringify(rules) !== JSON.stringify(activeRules)) {
      setFilter(activeFilters);setRules(activeRules);setPolicyNotice('图库策略已更新，已移除失效筛选条件。');
    }
  }, [galleryConfig.config, activeFilters, activeRules]);
  const recoverPolicy = useCallback(async () => {
    const previous = JSON.stringify(galleryConfig.config);
    const latest = await galleryConfig.reload();
    const changed = latest !== null && JSON.stringify(latest) !== previous;
    if (changed) setPolicyNotice('图库策略已更新，已刷新搜索和排序配置。');
    return changed;
  }, [galleryConfig.config, galleryConfig.reload]);
  const {items, attributes: attributeValues, total, hasMore, loading, error, loadMore, reload} = useKnowledgeGallery(kb.id, {
    keyword: query, sort_by: effectiveSort, sort_order: order, attribute_filters: activeFilters, document_ids: sourceIds,
    search_in: searchFields, attribute_rules: activeRules,
  }, galleryConfig.config !== null, recoverPolicy, JSON.stringify(galleryConfig.config));
  useEffect(() => {
    pendingViewerIndex.current = null;
    setViewerIndex(null);
  }, [kb.id, query, sort, order, activeFilters, sourceIds, rules, galleryConfig.config?.search_in]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore || loading || error || viewerIndex !== null) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void loadMore();
    }, {rootMargin: "300px"});
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, error, loadMore, viewerIndex]);

  useEffect(() => {
    const cards = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("article") || []);
    const resize = (targets: HTMLElement[]) => {
      const spans = targets.map(card => Math.ceil((card.getBoundingClientRect().height + 12) / 13));
      targets.forEach((card, index) => {card.style.gridRowEnd = `span ${spans[index]}`;});
    };
    resize(cards);
    const observer = new ResizeObserver(entries => resize(entries.map(entry => entry.target as HTMLElement)));
    cards.forEach(card => observer.observe(card));
    return () => observer.disconnect();
  }, [items]);

  const sortAttributes = galleryAttributes.filter(item => item.usage.in_sortfield);
  const narrowed = !!query.trim() || sourceIds.length > 0 || Object.keys(activeFilters).length > 0 || Object.keys(rules).length > 0;
  const clearAll = () => {
    setQuery(""); setSourceIds([]); setFilter({}); setRules({});
    if (galleryConfig.config?.search_in) void galleryConfig.saveSearchIn(null);
  };
  const viewerImage = viewerIndex === null ? null : items[viewerIndex] || null;
  const resetView = () => { originalPixels.current = false; setZoom(1); setRotation(0); setTranslation({ x: 0, y: 0 }); };
  const zoomTo = (target: number, anchor = { x: 0, y: 0 }) => {
    originalPixels.current = false;
    const next = Math.min(Math.max(8, 2 / baseScale), Math.max(0.2, target));
    const ratio = next / zoom;
    setTranslation(current => next <= 1 ? { x: 0, y: 0 } : {
      x: anchor.x - (anchor.x - current.x) * ratio,
      y: anchor.y - (anchor.y - current.y) * ratio,
    });
    setZoom(next);
  };
  const zoomAtPointer = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    zoomTo(zoom * Math.exp(-event.deltaY * 0.002), {
      x: event.clientX - rect.left - rect.width / 2,
      y: event.clientY - rect.top - rect.height / 2,
    });
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || zoom <= 1 || viewerError || (event.target as HTMLElement).closest("button")) return;
    dragRef.current = { x: event.clientX, y: event.clientY, tx: translation.x, ty: translation.y };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start) return;
    setTranslation({ x: start.tx + event.clientX - start.x, y: start.ty + event.clientY - start.y });
  };
  const onPointerUp = () => { dragRef.current = null; setDragging(false); };
  const copyText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(`${label}已复制`);
    } catch {
      setCopyStatus(`${label}复制失败`);
    }
    window.setTimeout(() => setCopyStatus(""), 1600);
  };
  const downloadImage = async () => {
    if (!viewerImage) return;
    try {
      const response = await fetch(imageUrl(kb, viewerImage.url), { credentials: "include" });
      if (!response.ok) throw new Error("image download failed");
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = viewerImage.name.replace(/[\\/:*?\"<>|]+/g, "_") || "image";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch {
      setCopyStatus("图片下载失败");
      window.setTimeout(() => setCopyStatus(""), 1600);
    }
  };
  const rotateImage = () => {
    const nextRotation = (rotation + 90) % 360;
    const image = viewerImgRef.current;
    const stage = stageRef.current;
    const fit = image && stage && nextRotation % 180
      ? Math.min(1, (stage.clientWidth - 32) / image.clientHeight, (stage.clientHeight - 32) / image.clientWidth)
      : 1;
    setRotation(nextRotation);
    setZoom(originalPixels.current && image?.clientWidth ? image.naturalWidth / image.clientWidth : Math.max(0.2, fit));
    setTranslation({ x: 0, y: 0 });
  };
  const stepViewer = async (direction: -1 | 1) => {
    if (viewerIndex === null) return;
    const nextIndex = viewerIndex + direction;
    if (nextIndex >= 0 && nextIndex < items.length) {
      resetView();
      setViewerIndex(nextIndex);
      return;
    }
    if (direction < 0 || !hasMore || loading) return;
    pendingViewerIndex.current = nextIndex;
    const loaded = await loadMore();
    if (pendingViewerIndex.current !== nextIndex) return;
    pendingViewerIndex.current = null;
    if (loaded) {resetView(); setViewerIndex(nextIndex);}
    else setCopyStatus("下一张图片加载失败，请重试");
  };
  const closeViewer = () => {returnImage.current = viewerImage?.id ?? null; pendingViewerIndex.current = null; setViewerIndex(null); resetView();};
  useEffect(() => {
    if (viewerIndex !== null || !returnImage.current) return;
    const card = Array.from(gridRef.current?.querySelectorAll<HTMLElement>('[data-gallery-image]') || []).find(node => node.dataset.galleryImage === returnImage.current);
    returnImage.current = null;
    if (card) {card.scrollIntoView({block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});card.querySelector('button')?.focus({preventScroll: true});}
  }, [viewerIndex]);
  const displayAttribute = (value: unknown) => Array.isArray(value)
    ? value.map(item => String(item)).join("、")
    : value && typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
  const attributeLabel = (name: string) => galleryAttributes.find(item => item.name === name || item.id === name || `${item.source}:${item.name}` === name)?.label || name;

  useEffect(() => {
    if (viewerIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key === "Escape") closeViewer();
      if (event.key === "ArrowLeft") { event.preventDefault(); void stepViewer(-1); }
      if (event.key === "ArrowRight") { event.preventDefault(); void stepViewer(1); }
      if (event.key === "+" || event.key === "=") { event.preventDefault(); zoomTo(zoom * 1.25); }
      if (event.key === "-") { event.preventDefault(); zoomTo(zoom / 1.25); }
      if (event.key === "0") { event.preventDefault(); resetView(); }
      if (event.key.toLowerCase() === "r") { event.preventDefault(); rotateImage(); }
      if (event.key.toLowerCase() === "i") { event.preventDefault(); setShowInfo(value => !value); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [viewerIndex, items, hasMore, loading, zoom, loadMore]);
  useEffect(() => {
    setViewerError(false);
    setDimensions("");
    setCopyStatus("");
    resetView();
  }, [viewerImage?.id]);
  const emptyKnown = !items.length && kb.image_count === 0;
  const emptyState = <div className="py-16 text-center text-sm text-slate-500"><ImageIcon size={30} className="mx-auto mb-3 text-slate-300" />{narrowed ? "当前筛选条件下没有图片" : "暂无图片"}{narrowed && <button type="button" className="ml-3 text-emerald-700 hover:underline" onClick={clearAll}>清空全部筛选</button>}</div>;
  return <section aria-label="图片库" className="space-y-4">
    {policyNotice && <p role="status" className="mb-3 text-xs text-slate-500">{policyNotice}</p>}
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
      <label className="relative min-w-52 flex-1"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" /><span className="sr-only">搜索图片</span><input className={`${inputClass} pl-9`} value={query} disabled={!galleryConfig.config || !searchFields.length} placeholder="在所选字段中搜索图片" onChange={event => setQuery(event.target.value)} /></label>
      <KnowledgeGallerySources kbId={kb.id} selected={sourceIds} onChange={setSourceIds}/>
      {galleryConfig.config && <KnowledgeGalleryFilters config={galleryConfig.config} facets={attributeValues} rules={rules} selections={filter} saving={galleryConfig.saving} onRules={setRules} onSelections={setFilter} onSearchIn={galleryConfig.saveSearchIn}/>}
      <AppSelect className="w-40" triggerClassName="h-10 rounded-lg px-3.5 text-base font-medium" aria-label="图片排序" disabled={!galleryConfig.config || !sortAttributes.length} value={effectiveSort || ""} onChange={setSort} options={!sortAttributes.length ? [{ value: "", label: "默认顺序" }] : sortAttributes.map(item => ({ value: item.id, label: item.label }))}/>
      <button type="button" className={buttonClass} aria-label="切换排序方向" title="切换排序方向" onClick={() => setOrder(value => value === "asc" ? "desc" : "asc")}>{order === "asc" ? "正序" : "倒序"}</button>
    </div>
    {galleryConfig.error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">图库配置{galleryConfig.config ? "保存" : "加载"}失败：{galleryConfig.error}{!galleryConfig.config && <button type="button" className="ml-3 underline" onClick={() => void galleryConfig.reload()}>重试</button>}</p>}
    {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}<button type="button" className="ml-3 underline" onClick={() => items.length ? void loadMore() : void reload()}>重试</button></p>}
    {emptyKnown ? emptyState : galleryConfig.loading || loading && !items.length ? (kb.image_count > 0 ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4"><span role="status" className="sr-only">正在加载图片…</span>{Array.from({length: 8}).map((_, index) => <div key={index} aria-hidden="true" className="h-56 animate-pulse rounded-lg border border-slate-200 bg-[var(--app-surface-muted)]"/>)}</div> : <p role="status" className="py-12 text-center text-sm text-slate-500">正在加载图片…</p>) : !galleryConfig.config ? null : !items.length ? emptyState : <div ref={gridRef} className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" style={{gridAutoRows: "1px"}}>
      {items.map((item, index) => <article key={item.id} data-gallery-image={item.id} className="self-start overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <button type="button" aria-label={`预览${item.name}`} className="block min-h-20 w-full bg-slate-50" onClick={() => setViewerIndex(index)}><img src={imageUrl(kb, item.url)} alt={item.caption || item.name} className="block h-auto w-full object-contain" loading="lazy" /></button>
        <div className="space-y-1.5 p-3"><p className="kb-doc-title truncate" title={item.name}>{item.name}</p><p className="kb-doc-meta line-clamp-2">{item.caption || "暂无说明"}</p>{item.source_document_id && <button type="button" className="flex max-w-full items-center gap-1 truncate text-sm font-medium text-emerald-700 hover:underline" onClick={() => onOpenDocument?.(item.source_document_id)}><ExternalLink size={14} />{item.source_document_name || "打开来源文档"}</button>}</div>
      </article>)}
    </div>}
    <div ref={loadMoreRef} className="flex items-center justify-center gap-3 py-4 text-sm text-slate-500"><span>已加载 {items.length} / {total} 张图片</span>{loading && !emptyKnown ? <span role="status">正在加载图片…</span> : hasMore && !error ? <button type="button" className={buttonClass} onClick={() => void loadMore()}>加载更多图片</button> : null}</div>
    {viewerImage && <div className="fixed inset-0 z-50 bg-neutral-950 text-white" role="dialog" aria-modal="true" aria-label={viewerImage.name} onClick={closeViewer}>
      <div className="flex h-full min-h-0 flex-col" onClick={event => event.stopPropagation()}>
        <header className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2 md:px-5">
          <div className="flex min-w-0 items-baseline gap-3"><span className="shrink-0 text-xs tabular-nums text-white/60">{(viewerIndex || 0) + 1} / {total}</span><h2 className="truncate text-sm font-medium" title={viewerImage.name}>{viewerImage.name}</h2></div>
          <div className="flex shrink-0 items-center gap-1">
            <button type="button" className="inline-flex size-8 items-center justify-center rounded text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-30" aria-label="缩小图片" title="缩小图片" disabled={zoom <= 0.2} onClick={() => zoomTo(zoom / 1.25)}><ZoomOut size={17}/></button>
            <button type="button" className="min-w-12 rounded px-1 text-center text-xs tabular-nums text-white/75 hover:bg-white/10" aria-label="适应视窗" title="适应视窗" onClick={resetView}>{Math.round(actualScale * 100)}%</button>
            <button type="button" className="rounded px-2 text-xs text-white/75 hover:bg-white/10" aria-label="原始像素 1:1" title="按原始像素查看" disabled={viewerError} onClick={actualPixels}>1:1</button>
            <button type="button" className="inline-flex size-8 items-center justify-center rounded text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-30" aria-label="放大图片" title="放大图片" disabled={zoom >= Math.max(8, 2 / baseScale)} onClick={() => zoomTo(zoom * 1.25)}><ZoomIn size={17}/></button>
            <button type="button" className="inline-flex size-8 items-center justify-center rounded text-white/75 hover:bg-white/10 hover:text-white" aria-label="旋转图片" title="旋转图片" onClick={rotateImage}><RotateCw size={17}/></button>
            <button type="button" className="inline-flex size-8 items-center justify-center rounded text-white/75 hover:bg-white/10 hover:text-white" aria-label="下载图片" title="下载图片" onClick={() => void downloadImage()}><Download size={17}/></button>
            <button type="button" className="inline-flex size-8 items-center justify-center rounded text-white/75 hover:bg-white/10 hover:text-white" aria-label="打开原图" title="打开原图" onClick={() => window.open(imageUrl(kb, viewerImage.url), "_blank", "noopener,noreferrer")}><ExternalLink size={16}/></button>
            <button type="button" className={`inline-flex size-8 items-center justify-center rounded hover:bg-white/10 ${showInfo ? "text-emerald-300" : "text-white/75 hover:text-white"}`} aria-label={showInfo ? "隐藏图片信息" : "显示图片信息"} aria-pressed={showInfo} title={showInfo ? "隐藏图片信息" : "显示图片信息"} onClick={() => setShowInfo(value => !value)}><Info size={17}/></button>
            <button type="button" className="inline-flex size-8 items-center justify-center rounded text-white/75 hover:bg-white/10 hover:text-white" aria-label="关闭图片预览" title="关闭图片预览" onClick={closeViewer}><X size={18}/></button>
          </div>
        </header>
        <div className={`grid min-h-0 flex-1 grid-cols-1 ${showInfo ? "grid-rows-[minmax(0,1fr)_minmax(8rem,30vh)] md:grid-rows-1 md:grid-cols-[minmax(0,1fr)_340px]" : "grid-rows-1"}`}>
          <div className="flex min-h-0 min-w-0 flex-col">
            <div ref={stageRef} className={`relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden bg-neutral-950 ${zoom > 1 ? dragging ? "cursor-grabbing" : "cursor-grab" : "cursor-zoom-in"}`} onWheel={zoomAtPointer} onDoubleClick={event => { if ((event.target as HTMLElement).closest("button")) return; const rect = stageRef.current?.getBoundingClientRect(); if (zoom > 1) resetView(); else if (rect) zoomTo(2.5, { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 }); }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
              {!viewerError ? <img ref={viewerImgRef} src={imageUrl(kb, viewerImage.url)} alt={viewerImage.caption || viewerImage.name} draggable={false} onLoad={event => {setDimensions(`${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight}`);measureScale();}} onError={() => setViewerError(true)} className="max-h-full max-w-full select-none object-contain" style={{ transform: `translate(${translation.x}px, ${translation.y}px) rotate(${rotation}deg) scale(${zoom})` }} /> : <p role="status" className="px-6 text-center text-sm text-white/60">图片无法加载</p>}
              <button type="button" className="absolute left-3 top-1/2 z-10 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 disabled:opacity-30" aria-label="上一张图片" title="上一张图片" disabled={viewerIndex === 0} onClick={() => void stepViewer(-1)}><ChevronLeft size={22}/></button>
              <button type="button" className="absolute right-3 top-1/2 z-10 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80 disabled:opacity-30" aria-label="下一张图片" title="下一张图片" disabled={!hasMore && viewerIndex === items.length - 1 || loading} onClick={() => void stepViewer(1)}><ChevronRight size={22}/></button>
            </div>
            {items.length > 1 && <nav aria-label="图片缩略图" className="flex h-20 shrink-0 items-center gap-2 overflow-x-auto border-t border-white/10 px-3 py-2">
              {items.map((item, index) => <button key={item.id} type="button" className={`h-14 w-20 shrink-0 overflow-hidden rounded border-2 bg-black/30 ${viewerIndex === index ? "border-emerald-400" : "border-transparent hover:border-white/40"}`} aria-label={`第${index + 1}张图片`} aria-current={viewerIndex === index ? "true" : undefined} onClick={() => { pendingViewerIndex.current = null; resetView(); setViewerIndex(index); }}><img src={imageUrl(kb, item.url)} alt="" loading="lazy" draggable={false} className="h-full w-full object-contain" /></button>)}
            </nav>}
          </div>
          {showInfo && <aside className="min-h-0 overflow-y-auto border-t border-white/10 bg-[#18191b] px-4 py-3 text-sm md:border-l md:border-t-0 md:px-5 md:py-5">
            <header className="border-b border-white/10 pb-3"><p className="break-words font-medium">{viewerImage.figure_type || "图片"}{viewerImage.header_path ? ` · ${viewerImage.header_path}` : ""}</p><p className="mt-1 break-all text-xs text-white/50">{viewerImage.name}</p></header>
            <section className="border-b border-white/10 py-3">
              <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold text-white/55">图片说明</h3>{(viewerImage.caption || viewerImage.title) && <button type="button" className="inline-flex items-center gap-1 text-xs text-white/60 hover:text-white" onClick={() => void copyText(viewerImage.caption || viewerImage.title, "图片说明")}>{copyStatus === "图片说明已复制" ? <Check size={13}/> : <Copy size={13}/>}复制</button>}</div>
              <div className="prose prose-invert mt-2 max-w-none break-words text-sm leading-6"><KnowledgeMarkdown content={viewerImage.caption || viewerImage.title || "暂无说明"}/></div>
            </section>
            <section className="border-b border-white/10 py-3">
              <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold text-white/55">OCR 文本</h3>{viewerImage.ocr_text && <button type="button" className="inline-flex items-center gap-1 text-xs text-white/60 hover:text-white" onClick={() => void copyText(viewerImage.ocr_text, "OCR 文本")}>{copyStatus === "OCR 文本已复制" ? <Check size={13}/> : <Copy size={13}/>}复制</button>}</div>
              <div className="prose prose-invert mt-2 max-h-48 max-w-none overflow-auto break-words text-sm leading-6"><KnowledgeMarkdown content={viewerImage.ocr_text || "暂无 OCR 文本"}/></div>
            </section>
            <section className="border-b border-white/10 py-3"><h3 className="text-xs font-semibold text-white/55">观察属性</h3>
              {Object.keys(viewerImage.attributes || {}).length ? <dl className="mt-2 space-y-2">{Object.entries(viewerImage.attributes).map(([name, value]) => <div key={name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3"><dt className="break-words text-white/50">{attributeLabel(name)}</dt><dd className="break-words text-white/85">{displayAttribute(value)}</dd></div>)}</dl> : <p className="mt-2 text-white/50">暂无已观察属性</p>}
            </section>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 py-3 text-xs"><dt className="text-white/50">尺寸</dt><dd className="text-white/80">{dimensions || "读取中"}</dd><dt className="text-white/50">状态</dt><dd className="text-white/80">{viewerImage.is_enabled ? "已启用" : "已停用"}</dd></dl>
            {viewerImage.source_document_id && <button type="button" className="mt-1 inline-flex max-w-full items-center gap-2 text-left text-emerald-300 hover:text-emerald-200" onClick={() => { closeViewer(); onOpenDocument?.(viewerImage.source_document_id); }}><ExternalLink size={14}/><span className="truncate">{viewerImage.source_document_name || "打开来源文档"}</span></button>}
            {copyStatus && <p role="status" className="mt-3 text-xs text-white/55">{copyStatus}</p>}
          </aside>}
        </div>
      </div>
    </div>}
  </section>;
}
