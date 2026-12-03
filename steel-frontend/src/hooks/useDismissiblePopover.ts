import { useEffect, type RefObject } from "react";

export default function useDismissiblePopover(
  open: boolean,
  ref: RefObject<HTMLElement>,
  onClose: () => void,
  triggerRef?: RefObject<HTMLElement>,
) {
  useEffect(() => {
    const container = ref.current;
    if (!open || !container) return;
    const document = container.ownerDocument;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !container.contains(event.target) && !triggerRef?.current?.contains(event.target)) onClose();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      (triggerRef?.current || container.querySelector<HTMLElement>("summary, [aria-haspopup], [role=combobox]"))?.focus();
      onClose();
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside, true);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside, true);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open, ref, onClose, triggerRef]);
}
