import { Cpu, Database, Microscope } from "lucide-react";
import { useEffect, useState } from "react";
import GrainAnalysisPreview from "./GrainAnalysisPreview";
import KnowledgeRagPreview from "./KnowledgeRagPreview";
import type { PreviewMicroViewsCopy, PreviewTabId } from "./homeContent";

interface HeroWorkflowPreviewProps {
  label: string;
  preview: PreviewMicroViewsCopy;
}

const TAB_ICONS: Record<PreviewTabId, typeof Cpu> = {
  multi_agent: Cpu,
  knowledge_wiki: Database,
  grain_analysis: Microscope,
};

export function HeroWorkflowPreview({ label, preview }: HeroWorkflowPreviewProps) {
  const [activeId, setActiveId] = useState<PreviewTabId>("multi_agent");

  const activeWindowTitle =
    activeId === "multi_agent"
      ? preview.canvas.windowTitle
      : activeId === "knowledge_wiki"
        ? preview.rag.windowTitle
        : preview.grain.windowTitle;

  return (
    <div data-i18n-ignore="true" className="mx-auto max-w-[900px]">
      <div className="mb-5 flex justify-center">
        <div
          role="tablist"
          aria-label={label}
          className="home-surface-card inline-flex flex-wrap items-center justify-center gap-1 rounded-full p-1"
        >
          {preview.tabs.map((tab) => {
            const Icon = TAB_ICONS[tab.id];
            const isSelected = tab.id === activeId;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-active={isSelected ? "true" : "false"}
                onClick={() => setActiveId(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
                  isSelected ? "home-tab-active" : "home-tab-idle"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        aria-label={activeWindowTitle}
        className="home-preview-frame overflow-hidden rounded-3xl text-left"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--home-border)] bg-[var(--home-surface)] px-4 py-2.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <svg width="36" height="8" viewBox="0 0 36 8" aria-hidden="true" className="shrink-0">
              <circle cx="4" cy="4" r="4" fill="#FF5F57" />
              <circle cx="18" cy="4" r="4" fill="#FEBC2E" />
              <circle cx="32" cy="4" r="4" fill="#28C840" />
            </svg>
            <span className="truncate text-xs font-medium text-[var(--home-muted)]">
              {activeWindowTitle}
            </span>
          </div>
          <span className="home-pill hidden rounded-full px-2.5 py-0.5 text-xs font-medium sm:inline-flex">
            {preview.tabs.find((tab) => tab.id === activeId)?.label}
          </span>
        </div>

        <div className="p-4 sm:p-6 lg:h-[527px]">
          {/* Keep the demo mounted and playing while other tabs are shown. */}
          <div className={activeId === "multi_agent" ? "lg:h-full" : "hidden"} aria-hidden={activeId !== "multi_agent" || undefined}>
            <DemoReplay label={preview.canvas.windowTitle} />
          </div>
          {activeId === "knowledge_wiki" ? (
            <KnowledgeRagPreview copy={preview.rag} />
          ) : activeId === "grain_analysis" ? (
            <GrainAnalysisPreview copy={preview.grain} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function usePrefersDark() {
  const [dark, setDark] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  return dark;
}

// Remounting (tab switch or a trip to About) must not restart the loop.
let demoPlaybackSeconds = 0;

function DemoReplay({ label }: { label: string }) {
  // Muted autoplay is exempt from the motion setting, so opt out explicitly.
  const [reduceMotion] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  // The recording bakes in its own page background; serve the variant that matches the theme.
  const dark = usePrefersDark();
  const src = dark ? "/home/multi-agent-demo-dark-v3.mp4" : "/home/multi-agent-demo-v3.mp4";
  const poster = dark ? "/home/multi-agent-demo-dark-v3-poster.jpg" : "/home/multi-agent-demo-v3-poster.jpg";
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--home-border)] bg-black lg:h-full">
      <video
        key={src}
        className="block h-auto w-full lg:h-full lg:object-cover"
        src={src}
        poster={poster}
        onLoadedMetadata={(event) => {
          if (demoPlaybackSeconds > 0) event.currentTarget.currentTime = demoPlaybackSeconds;
        }}
        onTimeUpdate={(event) => {
          demoPlaybackSeconds = event.currentTarget.currentTime;
        }}
        autoPlay={!reduceMotion}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={label}
      />
    </div>
  );
}

export default HeroWorkflowPreview;
