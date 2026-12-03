type SettingsSwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label: string;
};

export default function SettingsSwitch({
  checked,
  onChange,
  disabled = false,
  label,
}: SettingsSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      disabled={disabled}
      aria-label={label}
      className={`relative h-7 w-12 shrink-0 rounded-full border-2 transition-[background-color,border-color,opacity] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none ${
        checked
          ? "border-[var(--app-accent)] bg-[var(--app-accent)]"
          : "border-[var(--app-border)] bg-[var(--app-surface-muted)]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full shadow-sm transition-transform motion-reduce:transition-none ${
          checked
            ? "translate-x-5 bg-[var(--app-bg)]"
            : "translate-x-0 bg-[var(--app-text-muted)]"
        }`}
      />
    </button>
  );
}
