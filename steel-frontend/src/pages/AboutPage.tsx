import { Code2, ExternalLink, GraduationCap, Mail } from "lucide-react";
import PublicPageFrame from "../components/home/PublicPageFrame";
import type { TeamMemberProfile } from "../components/home/homeContent";
import "./homePage.css";

interface AboutPageProps {
  onLogin: () => void;
  onRegister: () => void;
  onNavigateHome: (hash?: string) => void;
}

function EditorialProfileRow({
  member,
  kind,
  hasDivider = true,
}: {
  member: TeamMemberProfile;
  kind: "advisor" | "developer";
  hasDivider?: boolean;
}) {
  const FallbackIcon = kind === "advisor" ? GraduationCap : Code2;

  return (
    <article
      className={`grid grid-cols-1 gap-8 py-12 md:grid-cols-12 md:gap-10 md:py-14 ${
        hasDivider ? "border-b border-[var(--home-border)]" : ""
      }`}
    >
      {/* Left column: Vertical editorial portrait frame */}
      <div className="md:col-span-3">
        {member.avatarSrc ? (
          <div className="w-40 overflow-hidden rounded-2xl border border-[var(--home-border)] bg-white md:w-full md:max-w-[200px]">
            <img
              src={member.avatarSrc}
              alt={member.name}
              className="aspect-[4/5] w-full object-cover object-top"
              draggable={false}
            />
          </div>
        ) : (
          <div className="home-canvas-bg flex aspect-[4/5] w-40 items-center justify-center rounded-2xl border border-[var(--home-border)] text-[var(--home-muted)] md:w-full md:max-w-[200px]">
            <FallbackIcon size={28} strokeWidth={1.5} aria-hidden="true" />
          </div>
        )}
      </div>

      {/* Right column: Clean print-inspired typography without boxed container */}
      <div className="flex flex-col justify-between md:col-span-9">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[var(--home-ink)] sm:text-3xl">
            {member.name}
          </h2>
          <p className="mt-1.5 whitespace-pre-wrap text-sm font-medium text-[var(--home-muted)] sm:text-base">
            {member.affiliation}
          </p>

          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[var(--home-text)]">
            {member.bio}
          </p>

          {member.tags.length > 0 && (
            <ul className="mt-6 flex flex-wrap gap-2" aria-label={member.roleBadge}>
              {member.tags.map((tag) => (
                <li
                  key={tag}
                  className="rounded-full border border-[var(--home-border)] px-3 py-1 text-xs font-medium text-[var(--home-muted)]"
                >
                  {tag}
                </li>
              ))}
            </ul>
          )}
        </div>

        {(member.email || (member.linkHref && member.linkLabel)) && (
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--home-border)] pt-4">
            {member.linkHref && member.linkLabel && (
              <a
                href={member.linkHref}
                target={member.linkHref.startsWith("http") ? "_blank" : undefined}
                rel={member.linkHref.startsWith("http") ? "noreferrer" : undefined}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--home-ink)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)]"
              >
                <span>{member.linkLabel}</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            )}
            {member.email && (
              <span className="inline-flex select-text items-center gap-1.5 font-mono text-xs text-[var(--home-muted)] sm:text-sm">
                <Mail size={14} aria-hidden="true" />
                <span>{member.email}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default function AboutPage({
  onLogin,
  onRegister,
  onNavigateHome,
}: AboutPageProps) {
  return (
    <PublicPageFrame
      activePage="about"
      onLogin={onLogin}
      onRegister={onRegister}
      onNavigateHome={onNavigateHome}
    >
      {({ copy }) => (
        <div className="mx-auto max-w-5xl px-4 pb-10 sm:px-6 sm:pb-16 lg:px-8">
          {/* Centered Minimal Page Header */}
          <header className="mx-auto max-w-4xl border-b border-[var(--home-border)] pt-14 pb-10 text-center sm:pt-20 sm:pb-12">
            <h1 className="text-3xl font-bold tracking-tight text-[var(--home-ink)] [text-wrap:balance] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.15]">
              {copy.aboutPage.title}
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[var(--home-muted)] sm:text-lg">
              {copy.aboutPage.subtitle}
            </p>
          </header>

          {/* Unboxed Hairline-Separated Profiles */}
          <section aria-label={copy.nav.about}>
            <EditorialProfileRow
              member={copy.aboutPage.advisor}
              kind="advisor"
            />
            <EditorialProfileRow
              member={copy.aboutPage.developer}
              kind="developer"
              hasDivider={false}
            />
          </section>
        </div>
      )}
    </PublicPageFrame>
  );
}
