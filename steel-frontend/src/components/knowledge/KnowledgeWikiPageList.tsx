import {useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';
import type {WikiPageSummary} from './useKnowledgeWikiCatalog';
import {startWikiDrag} from './wikiDrag';

const rowHeight = 56;
export default function KnowledgeWikiPageList({kbId, pages, total, resetKey, activeId, canDrag, busy, loading, error, hasMore, onMore, onOpen, scrollRoot}: {
  kbId: string; pages: WikiPageSummary[]; total: number; resetKey: string; activeId?: string; canDrag: boolean; busy: boolean;
  loading: boolean; error: string; hasMore: boolean; onMore: () => Promise<void>; onOpen: (id: string) => void;
  scrollRoot?: RefObject<HTMLElement>;
}) {
  const root = useRef<HTMLDivElement>(null), sentinel = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const more = useRef(onMore);more.current = onMore;
  useEffect(() => {if (root.current && !scrollRoot) root.current.scrollTop = 0;setTop(0);}, [resetKey, scrollRoot]);
  useEffect(() => {
    const viewport = scrollRoot?.current;
    if (!viewport) return;
    const update = () => {if (root.current) setTop(Math.max(0, viewport.getBoundingClientRect().top - root.current.getBoundingClientRect().top));};
    update();viewport.addEventListener('scroll', update, {passive: true});
    return () => viewport.removeEventListener('scroll', update);
  }, [scrollRoot, resetKey, pages.length]);
  useEffect(() => {
    if (!hasMore || loading || error || !sentinel.current) return;
    const observer = new IntersectionObserver(entries => {if (entries.some(entry => entry.isIntersecting)) void more.current();}, {root: scrollRoot?.current || root.current, rootMargin: '100px'});
    observer.observe(sentinel.current);return () => observer.disconnect();
  }, [hasMore, loading, error, pages.length, scrollRoot]);
  const start = Math.max(0, Math.floor(top / rowHeight) - 4), end = Math.min(pages.length, start + Math.max(20, Math.ceil((scrollRoot?.current?.clientHeight || 0) / rowHeight) + 8));
  return <div ref={root} role="region" aria-label="Wiki页面列表" className={scrollRoot ? 'border-t pt-1' : 'h-96 overflow-y-auto border-t pt-1'} onScroll={scrollRoot ? undefined : event => setTop(event.currentTarget.scrollTop)}>
    <div role="list" aria-label="已加载Wiki页面" style={{height: pages.length * rowHeight, position: 'relative'}}>
      {pages.slice(start, end).map((item, offset) => <div role="listitem" aria-posinset={start + offset + 1} aria-setsize={total} key={item.id} style={{position: 'absolute', top: (start + offset) * rowHeight, width: '100%', height: rowHeight}}>
        <button aria-label={item.title} draggable={canDrag && !busy} onDragStart={event => startWikiDrag(event.dataTransfer, {kbId, kind: 'page', slug: item.slug, revision: item.revision})}
          className={`block h-full w-full truncate rounded-lg px-2 py-1.5 text-left text-sm transition-colors ${activeId === item.id ? "bg-[var(--app-surface-muted)] font-medium text-[var(--app-text)]" : "text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]"}`} disabled={busy} onClick={() => onOpen(item.id)}>
          {item.title}<small className="block truncate text-xs text-[var(--app-text-muted)]" title={item.summary}>{item.summary || item.slug}</small>
        </button>
      </div>)}
    </div>
    <div ref={sentinel} className="h-1"/>
    {loading && <p role="status" className="py-2 text-xs text-slate-500">正在加载页面…</p>}
    {error && <button className="py-2 text-xs text-red-700 underline" onClick={() => void onMore()}>加载失败，点击重试</button>}
    {!loading && !error && !pages.length && <p className="py-2 text-xs text-slate-500">暂无匹配页面</p>}
    {!loading && pages.length > 0 && <p className="py-2 text-xs text-slate-400">已加载 {pages.length} / {total} 页</p>}
  </div>;
}
