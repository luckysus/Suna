import { Megaphone, Wrench, X } from "lucide-react";
import { useState } from "react";
import type { PlatformSite } from "../../hooks/usePlatformSite";

export function MaintenancePage({ site }: { site: PlatformSite }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--app-bg,#f5f0e8)] px-6">
      <div className="w-full max-w-md rounded-2xl border border-[var(--app-border,#e6d8ca)] bg-[var(--app-surface,#fffaf3)] p-8 text-center shadow-lg">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--app-surface-muted,#f1e9de)] text-[var(--app-accent,#cc785c)]">
          <Wrench size={24} aria-hidden="true" />
        </div>
        <h1 className="mt-5 text-xl font-semibold text-[var(--app-text,#2b2118)] [text-wrap:balance]">
          {site.name || "SteelAgent"} 正在维护
        </h1>
        <p className="mt-3 text-sm text-[var(--app-text-muted,#6f6258)]">
          平台暂时不可用，请稍后刷新页面。
          {site.contact_email ? `如需帮助，请联系 ${site.contact_email}。` : ""}
        </p>
        <button
          type="button"
          onClick={() => location.reload()}
          className="mt-6 rounded-lg bg-[var(--app-accent,#cc785c)] px-5 py-2 text-sm font-semibold text-white transition-colors hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent,#cc785c)]"
        >
          重新加载
        </button>
      </div>
    </div>
  );
}

export function PlatformLegalLinks({ site }: { site: PlatformSite | null }) {
  return (
    <>
      {site?.help_url ? <a href={site.help_url} target="_blank" rel="noreferrer" className="transition-colors hover:text-[#cc785c]">帮助中心</a> : null}
      {site?.terms_url ? <a href={site.terms_url} target="_blank" rel="noreferrer" className="transition-colors hover:text-[#cc785c]">服务条款</a> : null}
    </>
  );
}

export function Announcement({ site }: { site: PlatformSite | null }) {
  const announcement = site?.announcement?.trim() || "";
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem("steel_announcement_dismissed") === announcement;
    } catch {
      return false;
    }
  });
  if (!announcement || dismissed) return null;
  const close = () => {
    try {
      sessionStorage.setItem("steel_announcement_dismissed", announcement);
    } catch {
      // ignore storage errors
    }
    setDismissed(true);
  };
  return (
    <aside
      role="status"
      aria-label="平台公告"
      className="fixed bottom-4 right-4 z-[90] w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[var(--app-border,#e6d8ca)] bg-[var(--app-surface,#fffaf3)] p-4 shadow-[0_12px_40px_rgba(43,33,24,0.18)]"
    >
      <div className="flex items-start gap-3">
        <Megaphone size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--app-accent,#cc785c)]" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[var(--app-text,#2b2118)]">平台公告</p>
          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--app-text-muted,#6f6258)]">
            {announcement}
          </p>
        </div>
        <button type="button" aria-label="关闭公告" onClick={close} className="shrink-0 rounded text-[var(--app-text-muted,#6f6258)] transition-colors hover:text-[var(--app-text,#2b2118)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent,#cc785c)]">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}