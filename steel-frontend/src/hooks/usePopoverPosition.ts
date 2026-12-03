import { useLayoutEffect, useState, type RefObject } from "react";

/** Keep portaled composer popovers above their trigger, clear of toolbar scrolling. */
export default function usePopoverPosition(
  open: boolean,
  trigger: RefObject<HTMLElement>,
  width: number,
  align: "start" | "end" | "center" = "end",
) {
  const [position, setPosition] = useState({ left: 0, bottom: 0, width, maxHeight: 400 });
  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const actualWidth = Math.min(Math.max(width, rect.width), window.innerWidth - 24);
      const left = align === "center"
        ? rect.left + (rect.width - actualWidth) / 2
        : align === "start"
          ? rect.left
          : rect.right - actualWidth;
      setPosition({
        left: Math.max(12, Math.min(left, window.innerWidth - actualWidth - 12)),
        bottom: Math.max(12, window.innerHeight - rect.top + 8),
        width: actualWidth,
        maxHeight: Math.max(64, rect.top - 20),
      });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, trigger, width, align]);
  return position;
}
