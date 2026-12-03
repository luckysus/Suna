import { FileSearch, FlaskConical, GitBranch, Network } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MarqueeIconKey, MarqueeItem } from "./homeContent";

interface EcosystemMarqueeProps {
  title: string;
  subtitle: string;
  ariaLabel: string;
  items: MarqueeItem[];
}

const MARQUEE_SPEED_PX_PER_SEC = 25;

const MARQUEE_ICONS: Record<MarqueeIconKey, typeof FlaskConical> = {
  lab: FlaskConical,
  langgraph: GitBranch,
  mineru: FileSearch,
  neo4j: Network,
};

function MarqueeCard({ item }: { item: MarqueeItem }) {
  if (item.logoSrc) {
    return (
      <div className="home-marquee-card home-marquee-card-logo">
        <img
          src={item.logoSrc}
          alt={item.label}
          className="home-marquee-logo-light h-10 w-auto max-w-[280px] object-contain"
          draggable={false}
        />
        {item.logoSrcDark && (
          <img
            src={item.logoSrcDark}
            alt=""
            aria-hidden="true"
            className="home-marquee-logo-dark h-10 w-auto max-w-[280px] object-contain"
            draggable={false}
          />
        )}
      </div>
    );
  }
  const Icon = MARQUEE_ICONS[item.iconKey];
  return (
    <div className="home-marquee-card">
      {item.iconSrc ? (
        <img
          src={item.iconSrc}
          alt=""
          aria-hidden="true"
          width={22}
          height={22}
          className="h-[22px] w-[22px] shrink-0 object-contain"
        />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--home-badge-bg)] text-[var(--home-ink)]">
          <Icon size={17} aria-hidden="true" />
        </span>
      )}
      <span className="whitespace-nowrap text-[15px] font-semibold tracking-tight text-[var(--home-ink)]">
        {item.label}
      </span>
    </div>
  );
}

export default function EcosystemMarquee({
  title,
  subtitle,
  ariaLabel,
  items,
}: EcosystemMarqueeProps) {
  const groupRef = useRef<HTMLDivElement>(null);
  const [durationSeconds, setDurationSeconds] = useState(84);

  useEffect(() => {
    const groupEl = groupRef.current;
    if (!groupEl) return;

    const updateDuration = () => {
      const width = groupEl.getBoundingClientRect().width;
      if (width > 0) {
        setDurationSeconds(Math.max(20, Number((width / MARQUEE_SPEED_PX_PER_SEC).toFixed(2))));
      }
    };

    updateDuration();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateDuration);
    observer.observe(groupEl);
    return () => observer.disconnect();
  }, [items]);

  return (
    <section
      id="ecosystem"
      aria-label={ariaLabel}
      className="home-marquee-section scroll-mt-16 border-t border-[var(--home-border)] py-20 sm:py-24"
    >
      <div className="mx-auto max-w-5xl px-4 text-center sm:px-6">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--home-ink)] [text-wrap:balance] sm:text-3xl">
          {title}
        </h2>
        <p className="mx-auto mt-4 max-w-4xl text-base leading-relaxed text-[var(--home-muted)] [text-wrap:balance]">
          {subtitle}
        </p>
      </div>

      <div className="mx-auto mt-12 max-w-6xl px-4 sm:px-6">
        <div className="home-marquee-viewport">
          <div
            className="home-marquee-track"
            style={{ "--marquee-duration": `${durationSeconds}s` } as CSSProperties}
          >
            <div ref={groupRef} className="home-marquee-group">
              {items.map((item) => (
                <MarqueeCard key={item.id} item={item} />
              ))}
            </div>
            <div className="home-marquee-group home-marquee-duplicate" aria-hidden="true">
              {items.map((item) => (
                <MarqueeCard key={`dup-${item.id}`} item={item} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
