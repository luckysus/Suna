import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import usePopoverPosition from "../../hooks/usePopoverPosition";

export type AppSelectOption = { value: string; label: string; disabled?: boolean };
export type AppSelectGroup = { label: string; options: AppSelectOption[] };

type AppSelectBase = {
  options?: AppSelectOption[];
  groups?: AppSelectGroup[];
  "aria-label"?: string;
  disabled?: boolean;
  /** Width / layout on the outer wrapper (menu matches this width). */
  className?: string;
  /** Extra classes on the trigger button. */
  triggerClassName?: string;
  /** Extra classes on the menu panel. */
  menuClassName?: string;
  /** Minimum width in pixels when the menu opens above the trigger. */
  menuMinWidth?: number;
  placeholder?: string;
  /** Open upward via portal when the trigger sits near the viewport bottom. */
  placement?: "bottom" | "top";
};

type SingleSelectProps = AppSelectBase & {
  multiple?: false;
  value: string;
  onChange: (value: string) => void;
};

type MultiSelectProps = AppSelectBase & {
  /** Menu items toggle instead of closing; the trigger shows the selected count. */
  multiple: true;
  value: string[];
  onChange: (values: string[]) => void;
};

type AppSelectProps = SingleSelectProps | MultiSelectProps;

const defaultTrigger =
  "inline-flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] px-3 py-2.5 text-sm text-[var(--app-text)] outline-none transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:border-[var(--app-accent)] focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:opacity-50";

const defaultMenu =
  "max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-1 shadow-lg shadow-black/15";

function flatten(options: AppSelectOption[] | undefined, groups: AppSelectGroup[] | undefined) {
  if (groups?.length) return groups.flatMap(group => group.options);
  return options ?? [];
}

export default function AppSelect(props: AppSelectProps) {
  const {
    options, groups, "aria-label": ariaLabel, disabled = false, className = "",
    triggerClassName = "", menuClassName = "", menuMinWidth = 184, placeholder = "请选择", placement = "bottom",
  } = props;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const openUp = placement === "top";
  useDismissiblePopover(open, openUp ? menuRef : rootRef, () => setOpen(false), openUp ? triggerRef : undefined);
  const menuPosition = usePopoverPosition(open && openUp, triggerRef, menuMinWidth, "start");
  const items = useMemo(() => flatten(options, groups), [options, groups]);
  const selectedValues = props.multiple ? props.value : [props.value];
  const current = props.multiple
    ? (props.value.length ? `已选 ${props.value.length} 项` : placeholder)
    : items.find(item => item.value === props.value)?.label || placeholder;

  const pick = (next: string) => {
    if (props.multiple) {
      props.onChange(props.value.includes(next) ? props.value.filter(value => value !== next) : [...props.value, next]);
      return;
    }
    props.onChange(next);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const focusOptionAt = (index: number) => {
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? []);
    if (!buttons.length) return;
    const target = buttons[(index + buttons.length) % buttons.length];
    target?.focus();
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? []);
    if (!buttons.length) return;
    const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusOptionAt(currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusOptionAt(currentIndex <= 0 ? buttons.length - 1 : currentIndex - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOptionAt(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOptionAt(buttons.length - 1);
    }
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      window.requestAnimationFrame(() => {
        const buttons = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? []);
        if (!buttons.length) return;
        const selectedIdx = buttons.findIndex(button => button.getAttribute("aria-selected") === "true");
        const fallbackIdx = event.key === "ArrowUp" ? buttons.length - 1 : 0;
        buttons[selectedIdx >= 0 ? selectedIdx : fallbackIdx]?.focus();
      });
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const menuBody = groups?.length
    ? groups.map((group, index) => (
      <li key={`${group.label}:${index}`} className="min-w-0">
        {group.label ? (
          <div className="px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[var(--app-text-muted)]">{group.label}</div>
        ) : null}
        <ul>
          {group.options.map(item => (
            <OptionRow key={`${group.label}:${item.value}`} item={item} selected={selectedValues.includes(item.value)} onPick={pick} />
          ))}
        </ul>
      </li>
    ))
    : (options ?? []).map(item => (
      <OptionRow key={item.value || "__empty__"} item={item} selected={selectedValues.includes(item.value)} onPick={pick} />
    ));

  const menu = open && !disabled ? (
    <ul
      ref={menuRef}
      role="listbox"
      aria-label={ariaLabel}
      style={openUp ? { left: menuPosition.left, bottom: menuPosition.bottom, width: menuPosition.width, minWidth: "max-content", maxWidth: "calc(100vw - 24px)", maxHeight: Math.min(256, menuPosition.maxHeight) } : undefined}
      className={`${defaultMenu} ${openUp ? "fixed z-[100]" : "absolute left-0 z-30 mt-1.5 min-w-full w-max max-w-[calc(100vw-2rem)]"} ${menuClassName}`.trim()}
      onKeyDown={handleMenuKeyDown}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {menuBody}
    </ul>
  ) : null;

  return (
    <div ref={rootRef} className={`relative ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen(prev => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`${defaultTrigger} ${triggerClassName}`.trim()}
      >
        <span className="min-w-0 truncate text-left">{current}</span>
        <ChevronDown size={15} aria-hidden="true" className={`shrink-0 text-[var(--app-text-muted)] transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
      </button>
      {openUp && menu ? createPortal(menu, triggerRef.current?.closest("dialog[open]") ?? document.body) : menu}
    </div>
  );
}

function OptionRow({ item, selected, onPick }: { item: AppSelectOption; selected: boolean; onPick: (value: string) => void }) {
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={selected}
        disabled={item.disabled}
        className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:bg-[var(--app-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40 ${
          selected
            ? "bg-[var(--app-surface-muted,var(--app-surface-hover))] font-medium text-[var(--app-text)]"
            : "text-[var(--app-text)] hover:bg-[var(--app-surface-hover)]"
        }`}
        onClick={() => onPick(item.value)}
      >
        <span className="min-w-0 truncate">{item.label}</span>
        {selected && <Check size={14} aria-hidden="true" className="shrink-0 text-[var(--app-accent)]" />}
      </button>
    </li>
  );
}
