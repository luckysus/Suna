import { ArrowRight, BotMessageSquare, Database, Search, Sparkles } from "lucide-react";
import { BrandLogo } from "./components/BrandLogo";

interface ModeSelectPageProps {
  onSelectRetrieval: () => void;
  onSelectAgent: () => void;
  onLogout: () => void;
}

export default function ModeSelectPage({ onSelectRetrieval, onSelectAgent, onLogout }: ModeSelectPageProps) {
  return (
    <div className="relative h-[100dvh] overflow-hidden bg-[#f5f0e8] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-[#2b2118]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#2b2118] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#f5f0e8] focus:shadow-lg"
      >
        跳转到主内容
      </a>
      <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-[1] h-full w-full opacity-[0.035]" xmlns="http://www.w3.org/2000/svg">
        <filter id="noise-mode">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="4" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#noise-mode)" />
      </svg>

      <header className="relative z-10 flex items-center justify-between px-8 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f5f0e8] shadow-neu-card">
            <BrandLogo size={36} className="text-[#cc785c]" />
          </div>
          <div className="leading-tight">
            <h1 className="font-sans text-xl font-bold tracking-tight text-[#2b2118] [text-wrap:balance]">钢铁智能体</h1>
            <p className="font-mono text-xs uppercase tracking-[0.1em] text-[#6f6258]">多模态检索与工艺决策平台</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="rounded-lg bg-[#f5f0e8] px-4 py-2 font-mono text-xs uppercase tracking-wider text-[#6f6258] shadow-neu-card transition-[color,transform,box-shadow] hover:text-[#7e422f] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] active:translate-y-[2px] active:shadow-neu-pressed motion-reduce:transition-none motion-reduce:active:translate-y-0"
        >
          退出登录
        </button>
      </header>

      <main id="main-content" tabIndex={-1} className="relative z-10 flex h-[calc(100dvh-82px)] items-center justify-center overflow-y-auto px-6 focus:outline-none max-md:items-start max-md:px-4 max-md:py-6">
        <div className="grid w-full max-w-5xl grid-cols-1 gap-8 md:grid-cols-2">
          <button
            type="button"
            onClick={onSelectRetrieval}
            className="group min-h-[245px] rounded-2xl bg-[#f5f0e8] px-7 py-7 text-left shadow-neu-card transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-neu-float focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#cc785c]/35 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#f5f0e8] shadow-neu-pressed">
              <Search size={24} className="text-[#cc785c]" aria-hidden="true" />
            </div>
            <h2 className="font-sans text-2xl font-bold text-[#2b2118] [text-wrap:balance]">检索模式</h2>
            <p className="mt-3 text-base leading-relaxed text-[#6f6258]">
              进入原本的多模态检索、生产数据、成分建议、工艺优化、模型训练等完整工作台。
            </p>
            <div className="mt-6 flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.1em] text-[#6f6258]">
                <Database size={16} aria-hidden="true" />
                保留原有使用体验
              </div>
              <ArrowRight size={18} className="text-[#d8c9ba] transition-transform group-hover:translate-x-1 group-hover:text-[#cc785c] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" aria-hidden="true" />
            </div>
          </button>

          <button
            type="button"
            onClick={onSelectAgent}
            className="group min-h-[245px] rounded-2xl bg-[#f5f0e8] px-7 py-7 text-left shadow-neu-card transition-[transform,box-shadow] duration-200 hover:-translate-y-1 hover:shadow-neu-float focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#cc785c]/35 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[#f5f0e8] shadow-neu-pressed">
              <BotMessageSquare size={24} className="text-[#cc785c]" aria-hidden="true" />
            </div>
            <h2 className="font-sans text-2xl font-bold text-[#2b2118] [text-wrap:balance]">智能体模式</h2>
            <p className="mt-3 text-base leading-relaxed text-[#6f6258]">
              单独进入钢铁智能体页面，让系统自动规划、调用工具、汇总证据和比较方案。
            </p>
            <div className="mt-6 flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.1em] text-[#6f6258]">
                <Sparkles size={16} aria-hidden="true" />
                独立验证新能力
              </div>
              <ArrowRight size={18} className="text-[#d8c9ba] transition-transform group-hover:translate-x-1 group-hover:text-[#cc785c] motion-reduce:transition-none motion-reduce:group-hover:translate-x-0" aria-hidden="true" />
            </div>
          </button>
        </div>
      </main>
    </div>
  );
}
