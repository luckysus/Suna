import { defaultRangeExtractor, useVirtualizer } from "@tanstack/react-virtual";
import type { ReactNode } from "react";

export type DetailItem = { id: string; content: ReactNode; estimate: number };
/** One measured list includes the goal and result, so neither is pinned above the log. */
export default function DetailList({ items, parent, live }: { items: DetailItem[]; parent: HTMLDivElement | null; live: boolean }) {
  const list = useVirtualizer({
    count: items.length, getScrollElement: () => parent, enabled: Boolean(parent),
    estimateSize: index => items[index].estimate, getItemKey: index => items[index].id,
    overscan: 6, paddingStart: 18, paddingEnd: 18,
    rangeExtractor: range => {
      const indexes = defaultRangeExtractor(range);
      if (live) for (const index of [items.length - 2, items.length - 1]) if (index >= 0 && !indexes.includes(index)) indexes.push(index);
      return indexes.sort((a, b) => a - b);
    },
  });
  return <div className="canvas-detail-list" style={{ height: list.getTotalSize() }}>{list.getVirtualItems().map(item => <div key={item.key} data-index={item.index} ref={list.measureElement} className="canvas-detail-item" style={{ transform: `translateY(${item.start}px)` }}>{items[item.index].content}</div>)}</div>;
}
