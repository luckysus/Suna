import { useEffect, useState } from "react";
import { useAppSettings, type ResolvedAppTheme } from "../../context/AppSettingsContext";

const ILLUSTRATIONS: Record<ResolvedAppTheme, string> = {
  "warm-white": "/auth/chat-bot-warm-white.svg",
  charcoal: "/auth/chat-bot-charcoal.svg",
  "warm-orange": "/auth/chat-bot-warm-orange.svg",
  "ink-blue": "/auth/chat-bot-ink-blue.svg",
};

function resolveTheme(theme: string): ResolvedAppTheme {
  if (theme === "charcoal" || theme === "warm-orange" || theme === "ink-blue" || theme === "warm-white") {
    return theme;
  }
  // Child effects run before the provider updates document.dataset.theme, so read the OS directly.
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "charcoal";
  }
  return "warm-white";
}

export function AuthBrandPanel() {
  const { theme } = useAppSettings();
  const [resolved, setResolved] = useState<ResolvedAppTheme>(() => resolveTheme(theme));

  useEffect(() => {
    setResolved(resolveTheme(theme));
    if (theme !== "system" || !window.matchMedia) return undefined;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const sync = () => setResolved(resolveTheme("system"));
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [theme]);

  const isDarkPanel = resolved === "charcoal" || resolved === "ink-blue";

  return (
    <section className="auth-brand-panel relative hidden min-w-0 flex-col overflow-hidden lg:flex lg:w-[35%] lg:shrink-0">
      {/* Keep orbs away from the title; low contrast white-on-white made 暖白 unreadable */}
      <div className="pointer-events-none absolute -left-32 top-40 h-64 w-64 rounded-full bg-black/20" />
      <div className="pointer-events-none absolute -bottom-28 -right-20 h-80 w-80 rounded-full bg-black/15" />
      <div className="pointer-events-none absolute right-8 top-[42%] h-24 w-24 rounded-full bg-black/10" />

      <div className="relative z-10 flex flex-1 flex-col px-10 pb-12 pt-14">
        <h1 className="mt-4 text-[30px] font-bold leading-tight text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.55),0_6px_20px_rgba(0,0,0,0.35)] [text-wrap:balance]">
          让钢铁研发更聪明
          <span className="mt-1 block text-[20px] font-medium tracking-wide text-white/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.5)]">
            AI 驱动的材料研发助手
          </span>
        </h1>
        <div className="flex min-h-0 flex-1 items-center justify-center py-8">
          <img
            key={resolved}
            src={ILLUSTRATIONS[resolved]}
            alt="钢铁智能体机器人插画"
            width={350}
            height={350}
            fetchPriority="high"
            className={
              isDarkPanel
                ? "h-auto w-full max-w-[350px] bg-transparent"
                : "h-auto w-full max-w-[350px] bg-transparent drop-shadow-[0_20px_40px_rgba(63,32,20,0.35)]"
            }
            draggable={false}
          />
        </div>
      </div>
    </section>
  );
}
