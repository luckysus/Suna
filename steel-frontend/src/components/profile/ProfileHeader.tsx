import { X } from "lucide-react";

interface ProfileHeaderProps {
  onClose: () => void;
}

export function ProfileHeader({ onClose }: ProfileHeaderProps) {
  return (
    <div
      className="flex shrink-0 items-center justify-between border-b border-[var(--app-border)] bg-[var(--app-surface)] px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:px-6 md:py-4"
    >
      <h3 className="text-base font-bold text-[var(--app-text)] md:text-lg">系统设置</h3>
      <button
        type="button"
        onClick={onClose}
        className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-text)]"
        aria-label="关闭设置"
      >
        <X size={20} />
      </button>
    </div>
  );
}
