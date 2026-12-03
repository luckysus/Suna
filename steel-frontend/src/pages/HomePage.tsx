import { ArrowRight } from "lucide-react";
import { useEffect } from "react";
import EcosystemMarquee from "../components/home/EcosystemMarquee";
import HeroWorkflowPreview from "../components/home/HeroWorkflowPreview";
import PublicPageFrame from "../components/home/PublicPageFrame";
import "./homePage.css";

interface HomePageProps {
  onLogin: () => void;
  onRegister: () => void;
  onNavigateAbout?: () => void;
}

export default function HomePage({
  onLogin,
  onRegister,
  onNavigateAbout,
}: HomePageProps) {
  useEffect(() => {
    const rawHash = typeof window !== "undefined" ? window.location.hash : "";
    if (!rawHash) return;
    const target = document.getElementById(rawHash.slice(1));
    if (target) {
      target.scrollIntoView();
    }
  }, []);

  return (
    <PublicPageFrame
      activePage="home"
      onLogin={onLogin}
      onRegister={onRegister}
      onNavigateAbout={onNavigateAbout}
    >
      {({ copy }) => (
        <>
          {/* Centered Spacious Hero */}
          <section className="px-4 pt-16 pb-20 text-center sm:px-6 sm:pt-24 sm:pb-28 lg:px-8">
            <div className="mx-auto max-w-4xl">
              <h1 className="text-4xl font-bold tracking-tight text-[var(--home-ink)] [text-wrap:balance] sm:text-[2.75rem] lg:text-5xl lg:leading-[1.15]">
                {copy.hero.title}
              </h1>

              <p className="mx-auto mt-5 text-base leading-relaxed text-[var(--home-muted)] sm:text-lg">
                {copy.hero.subtitle}
              </p>

              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={onLogin}
                  className="home-cta-primary inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-7 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] sm:text-base"
                >
                  <span>{copy.hero.primaryCta}</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mt-12 sm:mt-14">
              <HeroWorkflowPreview label={copy.hero.previewLabel} preview={copy.preview} />
            </div>
          </section>

          {/* Horizontal Infinite Marquee Section (WorkBuddy-inspired) */}
          <EcosystemMarquee
            title={copy.marqueeSection.title}
            subtitle={copy.marqueeSection.subtitle}
            ariaLabel={copy.marqueeSection.ariaLabel}
            items={copy.marqueeSection.items}
          />
        </>
      )}
    </PublicPageFrame>
  );
}
