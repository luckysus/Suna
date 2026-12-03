import { BookOpen, FileText, HelpCircle, Network } from "lucide-react";
import type { PreviewMicroViewsCopy } from "./homeContent";

const GROUP_ICONS = [FileText, BookOpen, HelpCircle, Network];

export default function KnowledgeRagPreview({ copy }: { copy: PreviewMicroViewsCopy["rag"] }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:h-full lg:grid-cols-12">
      {/* Left: knowledge base tree */}
      <aside className="rounded-2xl border border-[var(--home-border)] bg-[var(--home-surface)] p-4 lg:col-span-4 lg:flex lg:flex-col">
        <div className="text-sm font-bold text-[var(--home-ink)]">{copy.kbName}</div>
        <p className="mt-1 text-[11px] text-[var(--home-muted)]">{copy.kbMeta}</p>
        <ul className="mt-3 space-y-3 lg:flex lg:flex-1 lg:flex-col lg:justify-between">
          {copy.groups.map((group, index) => {
            const Icon = GROUP_ICONS[index % GROUP_ICONS.length];
            return (
              <li key={group.label}>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-[var(--home-muted)]">
                  <Icon size={12} aria-hidden="true" />
                  {group.label}
                </div>
                <ul className="mt-1.5 space-y-0.5">
                  {group.items.map((item) => (
                    <li key={item.label}>
                      <div
                        className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs ${
                          item.active
                            ? "bg-[var(--home-surface-raised)] font-medium text-[var(--home-ink)]"
                            : "text-[var(--home-text)]"
                        }`}
                      >
                        <span className="truncate">{item.label}</span>
                        {item.count && (
                          <span className="shrink-0 font-mono text-[10px] text-[var(--home-muted)]">{item.count}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </aside>

      {/* Right: wiki page */}
      <div className="flex flex-col rounded-2xl border border-[var(--home-border)] bg-[var(--home-surface)] p-5 lg:col-span-8">
        <div className="font-mono text-[11px] text-[var(--home-muted)]">{copy.page.crumb}</div>
        <h3 className="mt-2 text-lg font-bold tracking-tight text-[var(--home-ink)]">{copy.page.title}</h3>
        <p className="mt-1 text-[11px] text-[var(--home-muted)]">{copy.page.meta}</p>

        <div className="mt-3 space-y-2.5 text-sm leading-7 text-[var(--home-text)]">
          <p>{copy.page.lead}<Cite label={copy.page.citations[0]} /></p>
          <p>{copy.page.mid}<Cite label={copy.page.citations[1]} /></p>
          <p>{copy.page.tail}<Cite label={copy.page.citations[2]} /></p>
        </div>

        <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--home-border)] pt-3 text-[11px] text-[var(--home-muted)]">
          {copy.stats.map((stat) => (
            <span key={stat.label}><strong className="text-[var(--home-ink)]">{stat.value}</strong> {stat.label}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Cite({ label }: { label: string }) {
  return <span className="home-cite-chip mx-1 inline-flex items-center rounded px-1.5 py-0.5 font-mono text-xs font-semibold">{label}</span>;
}
