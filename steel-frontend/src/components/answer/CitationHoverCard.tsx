import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

let globalUnlock: (() => void) | null = null;

export default function CitationHoverCard({
  tagLabel,
  children,
  onTagClick,
}: {
  tagLabel: ReactNode;
  children: ReactNode;
  onTagClick?: () => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const [isTooltipHovered, setIsTooltipHovered] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const tagRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const showTooltip = isHovered || isTooltipHovered || isLocked;

  const unlock = useCallback(() => {
    setIsLocked(false);
    if (globalUnlock === unlock) globalUnlock = null;
  }, []);

  useLayoutEffect(() => {
    const tooltip = tooltipRef.current;
    const tag = tagRef.current;
    if (!tooltip || !tag || !showTooltip) return;

    const tagRect = tag.getBoundingClientRect();
    const tooltipW = tooltip.offsetWidth || 340;
    const tooltipH = tooltip.offsetHeight || 0;

    let left = tagRect.left;
    if (left + tooltipW > window.innerWidth - 16) left = window.innerWidth - tooltipW - 16;
    if (left < 16) left = 16;

    if (tagRect.top > tooltipH + 16) {
      tooltip.style.top = `${tagRect.top - tooltipH - 8}px`;
    } else {
      tooltip.style.top = `${tagRect.bottom + 8}px`;
    }
    tooltip.style.left = `${left}px`;
    tooltip.style.visibility = "visible";
  }, [showTooltip]);

  useEffect(() => {
    if (!isLocked) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") unlock();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isLocked, unlock]);

  useEffect(() => {
    if (!isLocked) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!tagRef.current?.contains(target) && !tooltipRef.current?.contains(target)) {
        unlock();
      }
    };
    const timer = setTimeout(() => document.addEventListener("click", handleOutside), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("click", handleOutside);
    };
  }, [isLocked, unlock]);

  useEffect(() => {
    return () => {
      if (globalUnlock === unlock) globalUnlock = null;
    };
  }, [unlock]);

  const handleTagClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onTagClick?.();
    if (isLocked) {
      unlock();
    } else {
      if (globalUnlock && globalUnlock !== unlock) globalUnlock();
      setIsLocked(true);
      globalUnlock = unlock;
    }
  };

  return (
    <span className="relative inline-flex items-baseline">
      <button
        type="button"
        ref={tagRef}
        className="ref-tag inline cursor-pointer border-0 bg-transparent p-0 font-medium text-indigo-600 transition-colors hover:text-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-sm"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onClick={handleTagClick}
      >
        {tagLabel}
      </button>
      {showTooltip && createPortal(
        <div
          ref={tooltipRef}
          className="ref-tooltip w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-2xl"
          style={{ position: "fixed", zIndex: 9999, visibility: "hidden", left: 0, top: 0 }}
          onMouseEnter={() => setIsTooltipHovered(true)}
          onMouseLeave={() => setIsTooltipHovered(false)}
          onClick={(e) => e.stopPropagation()}
        >
          {children}
        </div>,
        document.body
      )}
    </span>
  );
}
