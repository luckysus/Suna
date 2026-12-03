import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Crosshair, Maximize, ScanSearch } from "lucide-react";

export type CanvasMenuTarget = { x: number; y: number; id: string; kind?: "input" | "member" | "captain" };
export default function CanvasMenu({ target, close, select, center, fit }: { target: CanvasMenuTarget; close: () => void; select: () => void; center: () => void; fit: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  const previousFocus = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const before = previousFocus.current;
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
    const dismiss = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) close(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); close(); before?.focus({ preventScroll: true }); } };
    document.addEventListener("pointerdown", dismiss); document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", dismiss); document.removeEventListener("keydown", key, true); };
  }, []);
  const act = (action: () => void) => { close(); previousFocus.current?.focus({ preventScroll: true }); action(); };
  return createPortal(<div ref={menu} className="canvas-context-menu" role="menu" aria-label="画布操作" style={{ left: Math.max(8, Math.min(target.x, window.innerWidth - 200)), top: Math.max(8, Math.min(target.y, window.innerHeight - (target.id ? 142 : 56))) }}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      const buttons = [...menu.current!.querySelectorAll<HTMLButtonElement>("button")];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault(); buttons[event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
      } else if (event.key === "Tab") { event.preventDefault(); close(); previousFocus.current?.focus({ preventScroll: true }); }
    }}>
    {target.id && <><button type="button" role="menuitem" onClick={() => act(select)}><ScanSearch size={14} />{target.kind === "input" ? "查看完整提问" : target.kind === "captain" ? "查看最终回答" : "查看详情"}</button><button type="button" role="menuitem" onClick={() => act(center)}><Crosshair size={14} />居中此节点</button><div role="separator" /></>}
    <button type="button" role="menuitem" onClick={() => act(fit)}><Maximize size={14} />适应画布</button>
  </div>, document.body);
}
