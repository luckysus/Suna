import { Check, Globe, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAppSettings } from "../../context/AppSettingsContext";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import { BrandLogo } from "../BrandLogo";
import type { HomePageCopy } from "./homeContent";

interface HomeHeaderProps {
  brandName: string;
  copy: HomePageCopy["nav"];
  activePage?: "home" | "about";
  registrationEnabled: boolean;
  onLogin: () => void;
  onRegister: () => void;
  onNavigateHome?: (hash?: string) => void;
  onNavigateAbout?: () => void;
}

export default function HomeHeader({
  brandName,
  copy,
  activePage = "home",
  registrationEnabled,
  onLogin,
  onRegister,
  onNavigateHome,
  onNavigateAbout,
}: HomeHeaderProps) {
  const { language, setLanguage } = useAppSettings();
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const languageMenuRef = useRef<HTMLDivElement>(null);

  useDismissiblePopover(languageMenuOpen, languageMenuRef, () => setLanguageMenuOpen(false));

  useEffect(() => {
    const syncScroll = () => setScrolled(window.scrollY > 12);
    syncScroll();
    window.addEventListener("scroll", syncScroll, { passive: true });
    return () => window.removeEventListener("scroll", syncScroll);
  }, []);

  const handleBrandClick = () => {
    setMobileOpen(false);
    if (activePage === "about" && onNavigateHome) {
      onNavigateHome();
      return;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleHomeClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    setMobileOpen(false);
    if (!event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      if (activePage === "about" && onNavigateHome) {
        onNavigateHome();
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    }
  };

  const handleAboutClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    setMobileOpen(false);
    if (onNavigateAbout && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      onNavigateAbout();
    }
  };

  return (
    <header
      data-i18n-ignore="true"
      data-scrolled={scrolled || mobileOpen ? "true" : "false"}
      className="home-header sticky top-0 z-40"
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={handleBrandClick}
          className="home-ghost-btn flex cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
        >
          <BrandLogo size={26} className="shrink-0 text-[var(--home-ink)]" />
          <span className="text-lg font-bold tracking-tight text-[var(--home-ink)]">
            {brandName}
          </span>
        </button>

        <nav
          aria-label={language === "en" ? "Primary navigation" : "主导航"}
          className="hidden items-center gap-8 md:flex"
        >
          <a
            href="/"
            onClick={handleHomeClick}
            aria-current={activePage === "home" ? "page" : undefined}
            className={`rounded text-sm transition-colors hover:text-[var(--home-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
              activePage === "home"
                ? "font-semibold text-[var(--home-ink)]"
                : "font-medium text-[var(--home-muted)]"
            }`}
          >
            {copy.home}
          </a>
          <a
            href="/about"
            onClick={handleAboutClick}
            aria-current={activePage === "about" ? "page" : undefined}
            className={`rounded text-sm transition-colors hover:text-[var(--home-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] ${
              activePage === "about"
                ? "font-semibold text-[var(--home-ink)]"
                : "font-medium text-[var(--home-muted)]"
            }`}
          >
            {copy.about}
          </a>
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <div ref={languageMenuRef} className="relative mr-1">
            <button
              type="button"
              onClick={() => setLanguageMenuOpen((open) => !open)}
              aria-label={language === "en" ? "Language" : "语言"}
              aria-haspopup="menu"
              aria-expanded={languageMenuOpen}
              className="home-ghost-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              <Globe size={14} aria-hidden="true" />
              <span>{language === "en" ? "EN" : "中文"}</span>
            </button>
            {languageMenuOpen && (
              <div
                role="menu"
                className="home-surface-card absolute right-0 top-full z-50 mt-1.5 w-32 overflow-hidden rounded-xl p-1"
              >
                {([
                  ["zh-CN", "简体中文"],
                  ["en", "English"],
                ] as const).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    role="menuitemradio"
                    aria-checked={language === val}
                    onClick={() => {
                      setLanguage(val);
                      setLanguageMenuOpen(false);
                    }}
                    className="flex h-8 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 text-xs font-medium text-[var(--home-text)] transition-colors hover:bg-[var(--home-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
                  >
                    <span>{label}</span>
                    {language === val && <Check size={13} aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onLogin}
            className="home-cta-secondary inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-4 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
          >
            {copy.login}
          </button>

          {registrationEnabled && (
            <button
              type="button"
              onClick={onRegister}
              className="home-cta-primary inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-5 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {copy.register}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <button
            type="button"
            onClick={onLogin}
            className="home-cta-secondary inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-3.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
          >
            {copy.login}
          </button>
          {registrationEnabled && (
            <button
              type="button"
              onClick={onRegister}
              className="home-cta-primary inline-flex h-9 cursor-pointer items-center justify-center rounded-full px-3.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
            >
              {copy.register}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? copy.closeMenu : copy.openMenu}
            aria-expanded={mobileOpen}
            className="home-ghost-btn inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
          >
            {mobileOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--home-border)] bg-[var(--home-bg)] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label={language === "en" ? "Mobile navigation" : "移动端导航"}>
            <a
              href="/"
              onClick={handleHomeClick}
              aria-current={activePage === "home" ? "page" : undefined}
              className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm hover:bg-[var(--home-surface-hover)] ${
                activePage === "home" ? "font-semibold text-[var(--home-ink)]" : "font-medium text-[var(--home-ink)]"
              }`}
            >
              {copy.home}
            </a>
            <a
              href="/about"
              onClick={handleAboutClick}
              aria-current={activePage === "about" ? "page" : undefined}
              className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm hover:bg-[var(--home-surface-hover)] ${
                activePage === "about" ? "font-semibold text-[var(--home-ink)]" : "font-medium text-[var(--home-ink)]"
              }`}
            >
              {copy.about}
            </a>
          </nav>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--home-border)] pt-3">
            <button
              type="button"
              onClick={() => setLanguage(language === "en" ? "zh-CN" : "en")}
              className="home-cta-secondary inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-medium"
            >
              <span>{language === "en" ? "切换为简体中文" : "Switch to English"}</span>
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
