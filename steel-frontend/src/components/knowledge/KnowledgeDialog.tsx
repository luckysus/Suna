import { useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, X } from "lucide-react";

export default function KnowledgeDialog({
  title,
  onClose,
  children,
  actions,
  wide = false,
  drawer = false,
  floating = false,
  modal = false,
  bare = false,
  resizable = false,
  stableHeight = false,
  dialogHeight,
  drawerWidth = 720,
  widthKey = "knowledge.sidebar.width",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  wide?: boolean;
  drawer?: boolean;
  floating?: boolean;
  modal?: boolean;
  bare?: boolean;
  resizable?: boolean;
  /** 固定弹窗高度并让内容区滚动，避免展开/收起时弹窗跳动。 */
  stableHeight?: boolean;
  dialogHeight?: string;
  drawerWidth?: number;
  widthKey?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [width, setWidth] = useState(() => {
    try {return Math.max(360, Math.min(1600, Number(localStorage.getItem(widthKey)) || 960));} catch {return 960;}
  });
  const [maximized, setMaximized] = useState(false);
  const dragCleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => dragCleanup.current?.(), []);
  useEffect(() => {
    if (resizable) {try {localStorage.setItem(widthKey, String(width));} catch { /* UI preferences may be unavailable. */ }}
  }, [resizable, width, widthKey]);
  const resize = (value: number) => setWidth(Math.max(Math.min(360, window.innerWidth), Math.min(window.innerWidth, value)));
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (drawer && !modal) dialog.show();
    else dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [drawer, modal]);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={event => {
        if (drawer && event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      style={resizable ? {width: maximized ? "100vw" : `${width}px`, ...(floating ? {height: 'min(82dvh, 850px)', top: 'auto', bottom: 16, right: 16, borderRadius: 12} : drawer ? {right: 'var(--knowledge-assistant-dock-width, 0px)', maxWidth: 'calc(100vw - var(--knowledge-assistant-dock-width, 0px))'} : {})} : drawer ? {width: `${drawerWidth}px`, maxWidth: "100vw"} : undefined}
      className={`knowledge-dialog fixed z-50 overscroll-contain border border-slate-200 bg-white p-0 text-slate-800 shadow-xl ${drawer ? "backdrop:bg-transparent inset-y-0 left-auto right-0 m-0 h-dvh max-h-dvh w-[720px] max-w-full" : "backdrop:bg-black/30 inset-0 m-auto max-h-[90dvh] rounded-xl"} ${!drawer ? `${bare ? "h-[750px] w-[1000px]" : wide ? "w-[1100px]" : "w-[560px]"} max-w-[95vw] ${stableHeight ? `flex ${dialogHeight || (wide ? "h-[min(700px,90dvh)]" : "h-[min(560px,88dvh)]")} flex-col overflow-hidden` : ""}` : ""} ${resizable ? "overflow-hidden open:flex open:flex-col" : ""}`}
      aria-label={title}
    >
      {resizable && !maximized && <div role="separator" tabIndex={0} aria-label="调整侧栏宽度" aria-orientation="vertical" aria-valuemin={Math.min(360, window.innerWidth)} aria-valuemax={window.innerWidth} aria-valuenow={Math.min(width, window.innerWidth)} className="absolute inset-y-0 left-0 z-30 w-2 cursor-col-resize touch-none hover:bg-emerald-200/60 focus-visible:bg-emerald-200 focus-visible:outline-none"
        onKeyDown={event => {if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {event.preventDefault();resize(event.key === "Home" ? 360 : event.key === "End" ? window.innerWidth : width + (event.key === "ArrowLeft" ? 32 : -32));}}}
        onPointerDown={event => {
          event.preventDefault();
          dragCleanup.current?.();
          const start = event.clientX, previousWidth = ref.current?.getBoundingClientRect().width || width;
          const previousCursor = document.body.style.cursor, previousSelect = document.body.style.userSelect;
          document.body.style.cursor = "col-resize";document.body.style.userSelect = "none";
          const move = (value: PointerEvent) => resize(previousWidth + start - value.clientX);
          const finish = () => {
            window.removeEventListener("pointermove", move);window.removeEventListener("pointerup", finish);window.removeEventListener("pointercancel", finish);
            document.body.style.cursor = previousCursor;document.body.style.userSelect = previousSelect;dragCleanup.current = null;
          };
          window.addEventListener("pointermove", move);window.addEventListener("pointerup", finish);window.addEventListener("pointercancel", finish);dragCleanup.current = finish;
        }}/>}
      {bare && <button type="button" aria-label="关闭" onClick={onClose} className="absolute right-4 top-4 z-30 rounded-md bg-slate-100 p-2 text-slate-600 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"><X size={18} aria-hidden="true" /></button>}
      {!bare && <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-3 border-b bg-white px-6 py-4">
        <h2 className="min-w-0 flex-1 truncate text-lg font-semibold" title={title}>{title}</h2>
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        {resizable && <button type="button" aria-label={maximized ? "还原侧栏" : "最大化侧栏"} title={maximized ? "还原" : "最大化"} onClick={() => setMaximized(value => !value)} className="rounded p-2 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">{maximized ? <Minimize2 size={18} aria-hidden="true"/> : <Maximize2 size={18} aria-hidden="true"/>}</button>}
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="rounded p-2 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>}
      <div className={bare ? "h-full" : resizable ? "flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain p-4" : stableHeight ? "min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 [scrollbar-gutter:stable]" : "p-6"}>{children}</div>
    </dialog>
  );
}
