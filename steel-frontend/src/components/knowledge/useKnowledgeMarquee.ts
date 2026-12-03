import {useEffect, useRef, useState, type Dispatch, type PointerEvent, type SetStateAction} from 'react';

type Point = {x: number; y: number};
type Drag = {start: Point; origin: Point; current: Point; base: string[]; next: string[]; additive: boolean; toggle: boolean; moved: boolean; pointer: number};

export default function useKnowledgeMarquee(enabled: boolean, selection: string[], setSelection: Dispatch<SetStateAction<string[]>>, scope: string) {
  const ref = useRef<HTMLDivElement>(null), drag = useRef<Drag | null>(null), frame = useRef(0), suppressClick = useRef(false);
  const [box, setBox] = useState<{left: number; top: number; width: number; height: number} | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  const stop = (cancel = false) => {
    cancelAnimationFrame(frame.current);
    const current = drag.current;drag.current = null;setBox(null);setPreview(null);
    if (current && ref.current?.hasPointerCapture(current.pointer)) ref.current.releasePointerCapture(current.pointer);
    if (current?.moved && !cancel) setSelection(current.next);
    suppressClick.current = !!current?.moved;
  };
  useEffect(() => {stop(true);return () => cancelAnimationFrame(frame.current);}, [scope, enabled]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {if (event.key === 'Escape' && drag.current) {event.preventDefault();stop(true);}};
    window.addEventListener('keydown', keydown);return () => window.removeEventListener('keydown', keydown);
  }, []);
  const update = () => {
    const value = drag.current, root = ref.current;
    if (!value || !root || !value.moved) return;
    let scroll: HTMLElement | null = root;
    while (scroll && !(scroll.scrollHeight > scroll.clientHeight && /auto|scroll/.test(getComputedStyle(scroll).overflowY))) scroll = scroll.parentElement;
    if (scroll) {
      const bounds = scroll.getBoundingClientRect();
      scroll.scrollTop += value.current.y > bounds.bottom - 28 ? 12 : value.current.y < bounds.top + 28 ? -12 : 0;
    }
    const rect = root.getBoundingClientRect();
    const start = {x: rect.left + value.start.x - root.scrollLeft, y: rect.top + value.start.y - root.scrollTop};
    const left = Math.min(start.x, value.current.x), top = Math.min(start.y, value.current.y);
    const right = Math.max(start.x, value.current.x), bottom = Math.max(start.y, value.current.y);
    setBox({left, top, width: right - left, height: bottom - top});
    const hits = Array.from(root.querySelectorAll<HTMLElement>('[data-document-id]')).filter(node => {
      const rect = node.getBoundingClientRect();return rect.right >= left && rect.left <= right && rect.bottom >= top && rect.top <= bottom;
    }).map(node => node.dataset.documentId!);
    const next = value.additive ? [...new Set([...value.base, ...hits])] : value.toggle
      ? [...value.base.filter(id => !hits.includes(id)), ...hits.filter(id => !value.base.includes(id))] : hits;
    value.next = next;
    setPreview(previous => previous?.length === next.length && previous.every(id => next.includes(id)) ? previous : next);
    frame.current = requestAnimationFrame(update);
  };
  return {ref, box, selection: preview ?? selection, handlers: {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      suppressClick.current = false;
      if (!enabled || event.button !== 0 || event.pointerType === 'touch' || (event.target as HTMLElement).closest('button,a,input,label,select,textarea,summary,[role="button"]')) return;
      const rect = event.currentTarget.getBoundingClientRect();
      drag.current = {start: {x: event.clientX - rect.left + event.currentTarget.scrollLeft, y: event.clientY - rect.top + event.currentTarget.scrollTop}, origin: {x: event.clientX, y: event.clientY}, current: {x: event.clientX, y: event.clientY}, base: [...selection], next: [...selection], additive: event.shiftKey, toggle: event.ctrlKey || event.metaKey, moved: false, pointer: event.pointerId};
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const value = drag.current;if (!value) return;
      value.current = {x: event.clientX, y: event.clientY};
      if (!value.moved && Math.hypot(value.origin.x - event.clientX, value.origin.y - event.clientY) >= 5) {value.moved = true;window.getSelection()?.removeAllRanges();update();}
      if (value.moved) event.preventDefault();
    },
    onPointerUp: () => {if (drag.current?.moved) update();stop();}, onPointerCancel: () => stop(true),
    onLostPointerCapture: () => {if (drag.current) stop(true);},
    onClickCapture: (event: React.MouseEvent<HTMLDivElement>) => {if (suppressClick.current) {event.preventDefault();event.stopPropagation();suppressClick.current = false;}},
  }};
}
