export const wikiDragType = "application/x-steel-wiki-item";
export type WikiDragItem = {kbId: string; kind: "page"; slug: string; revision: number} | {kbId: string; kind: "folder"; id: string; path: string};
export function startWikiDrag(transfer: DataTransfer, item: WikiDragItem) {
  transfer.effectAllowed = "move";transfer.setData(wikiDragType, JSON.stringify(item));
}
export function readWikiDrag(transfer: DataTransfer, kbId: string): WikiDragItem | null {
  try {
    const item = JSON.parse(transfer.getData(wikiDragType)) as WikiDragItem;
    if (item.kbId !== kbId) return null;
    if (item.kind === "page" && typeof item.slug === "string" && item.slug.length <= 500 && Number.isInteger(item.revision) && item.revision >= 1) return item;
    if (item.kind === "folder" && typeof item.id === "string" && typeof item.path === "string" && item.path) return item;
  } catch { /* Foreign drags are ignored. */ }
  return null;
}
