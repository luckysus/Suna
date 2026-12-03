import { useCallback, useRef, useState, type ReactNode } from "react";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";

export default function KnowledgePopover({ children, closeOnAction = false, onOpenChange }: { children: ReactNode; closeOnAction?: boolean; onOpenChange?: (open: boolean) => void }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);

  const close = useCallback(() => {
    const details = ref.current;
    if (details) details.open = false;
  }, []);
  useDismissiblePopover(open, ref, close);

  return <details ref={ref} name="knowledge-popover" className="relative" onToggle={event => {setOpen(event.currentTarget.open); onOpenChange?.(event.currentTarget.open);}} onClickCapture={event => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    if (closeOnAction && button && !button.disabled) event.currentTarget.open = false;
  }}>
    {children}
  </details>;
}
