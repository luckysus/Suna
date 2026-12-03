import { useEffect, useLayoutEffect } from "react";
import { BrandLogo } from "../components/BrandLogo";
import { LegalDocsContent, legalDocTitle, type LegalDocKind } from "../components/auth/legalDocs";
import { useAppSettings } from "../context/AppSettingsContext";
import usePlatformSite from "../hooks/usePlatformSite";
import "./homePage.css";

export default function LegalPage({ doc }: { doc: LegalDocKind }) {
  const { language, setForceSystemTheme } = useAppSettings();
  const site = usePlatformSite();
  const brandName = site?.name?.trim() || "钢铁智能体";

  useLayoutEffect(() => {
    setForceSystemTheme(true);
    return () => setForceSystemTheme(false);
  }, [setForceSystemTheme]);

  useEffect(() => {
    document.title = legalDocTitle(doc, language);
  }, [doc, language]);

  return (
    <div className="home-shell min-h-dvh">
      <header className="border-b border-[var(--home-border)] bg-[var(--home-surface)]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <a href="/" className="flex items-center gap-2.5 text-[var(--home-ink)]">
            <BrandLogo size={22} />
            <span className="text-sm font-bold">{brandName}</span>
          </a>
          <a href="/" className="text-sm text-[var(--home-muted)] transition-colors hover:text-[var(--home-ink)]">
            {language === "en" ? "Back home" : "返回首页"}
          </a>
        </div>
      </header>
      <main className="px-4 py-10 sm:px-6 sm:py-14">
        <LegalDocsContent doc={doc} />
      </main>
    </div>
  );
}
