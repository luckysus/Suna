import type { ReactNode } from "react";

interface AuthFieldProps {
  icon: ReactNode;
  label?: string;
  ariaLabel?: string;
  name?: string;
  autoComplete?: string;
  spellCheck?: boolean;
  required?: boolean;
  type?: string;
  inputMode?: "text" | "none" | "tel" | "url" | "email" | "numeric" | "decimal" | "search";
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  right?: ReactNode;
}

export function AuthField({
  icon,
  label,
  ariaLabel,
  name,
  autoComplete,
  spellCheck,
  required = false,
  type = "text",
  inputMode,
  value,
  placeholder,
  onChange,
  onEnter,
  right,
}: AuthFieldProps) {
  return (
    <label className="block">
      {label ? (
        <span className="mb-1.5 block text-[13px] font-medium tracking-normal text-[#6f6258]">
          {label}
          {required ? <span className="ml-1 text-[var(--app-accent)]">*</span> : null}
        </span>
      ) : null}
      <span className="relative block">
        <span aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8a7668]">{icon}</span>
        <input
          type={type}
          inputMode={inputMode}
          name={name}
          required={required}
          aria-label={label ? undefined : ariaLabel || placeholder}
          autoComplete={autoComplete}
          spellCheck={spellCheck}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing && event.keyCode !== 229) {
              onEnter?.();
            }
          }}
          placeholder={placeholder}
          className="auth-field-input h-12 w-full rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] pl-11 pr-11 text-base text-[var(--app-text)] outline-none transition-colors placeholder:text-[var(--app-text-muted)] hover:border-[var(--app-text-muted)] focus:border-[var(--app-accent)] focus:bg-[var(--app-surface)] focus-visible:ring-2 focus-visible:ring-[var(--app-border)]"
        />
        {right ? <span className="absolute right-3.5 top-1/2 -translate-y-1/2">{right}</span> : null}
      </span>
    </label>
  );
}
