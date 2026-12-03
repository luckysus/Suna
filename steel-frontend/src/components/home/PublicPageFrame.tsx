import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { BrandLogo } from "../BrandLogo";
import { PlatformLegalLinks } from "../layout/PlatformNotices";
import { useAppSettings } from "../../context/AppSettingsContext";
import usePlatformSite, { type PlatformSite } from "../../hooks/usePlatformSite";
import HomeHeader from "./HomeHeader";
import { getHomePageCopy, type HomePageCopy } from "./homeContent";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export interface PublicPageContext {
  brandName: string;
  site: PlatformSite | null;
  copy: HomePageCopy;
  registrationEnabled: boolean;
}

interface PublicPageFrameProps {
  activePage: "home" | "about";
  onLogin: () => void;
  onRegister: () => void;
  onNavigateHome?: (hash?: string) => void;
  onNavigateAbout?: () => void;
  children: ReactNode | ((ctx: PublicPageContext) => ReactNode);
}

export default function PublicPageFrame({
  activePage,
  onLogin,
  onRegister,
  onNavigateHome,
  onNavigateAbout,
  children,
}: PublicPageFrameProps) {
  const { language, setForceSystemTheme } = useAppSettings();
  const site = usePlatformSite();
  const copy = getHomePageCopy(language);

  const [registrationEnabled, setRegistrationEnabled] = useState(true);

  // Public pages always follow OS light (warm-white) / dark (charcoal),
  // ignoring any stale localStorage theme saved from workspace or login views.
  useLayoutEffect(() => {
    setForceSystemTheme(true);
    return () => setForceSystemTheme(false);
  }, [setForceSystemTheme]);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/auth/security-config`, { cache: "no-store" })
      .then((resp) => (resp.ok ? resp.json() : null))
      .then((json) => {
        if (active && json && typeof json.registration_enabled === "boolean") {
          setRegistrationEnabled(json.registration_enabled);
        }
      })
      .catch(() => {
        // Keep default registration CTA available if public config endpoint is unreachable.
      });
    return () => {
      active = false;
    };
  }, []);

  const brandName = site?.name?.trim() || (language === "en" ? "Steel Agent" : "钢铁智能体");

  return (
    <div
      data-i18n-ignore="true"
      className="home-shell flex min-h-dvh flex-col overflow-x-clip pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--home-cta-bg)] focus:px-3.5 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--home-cta-text)] focus:shadow-lg"
      >
        {language === "en" ? "Skip to main content" : "跳转到主内容"}
      </a>

      <HomeHeader
        brandName={brandName}
        copy={copy.nav}
        activePage={activePage}
        registrationEnabled={registrationEnabled}
        onLogin={onLogin}
        onRegister={onRegister}
        onNavigateHome={onNavigateHome}
        onNavigateAbout={onNavigateAbout}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {typeof children === "function"
          ? children({ brandName, site, copy, registrationEnabled })
          : children}
      </main>

      <footer className="border-t border-[var(--home-border)] bg-[var(--home-surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2.5 px-4 py-5 text-xs text-[var(--home-muted)] sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-2">
              <BrandLogo size={18} className="shrink-0 text-[var(--home-ink)]" />
              <span>© 2026 {brandName}</span>
            </span>
            {site?.contact_email && (
              <a
                href={`mailto:${site.contact_email}`}
                className="underline-offset-4 hover:text-[var(--home-ink)] hover:underline"
              >
                {copy.footer.contactPrefix}
                {site.contact_email}
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
            <a
              href="/terms"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--home-ink)]"
            >
              {copy.footer.terms}
            </a>
            <a
              href="/privacy"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--home-ink)]"
            >
              {copy.footer.privacy}
            </a>
            <PlatformLegalLinks site={site} />
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--home-ink)]"
            >
              {copy.footer.icpLabel}
            </a>
            <a
              href="https://beian.mps.gov.cn/#/query/webSearch?code=13012502000102"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 transition-colors hover:text-[var(--home-ink)]"
            >
              <img
                src="/gongan.png"
                alt={language === "en" ? "Public security filing" : "公安备案"}
                width={16}
                height={16}
                className="h-4 w-4 shrink-0"
              />
              <span>{copy.footer.gonganLabel}</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
