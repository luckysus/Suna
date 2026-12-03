import {
  BotMessageSquare,
  Brain,
  Loader2,
  Menu,
  Network,
  Search,
  Settings2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import AgentPage from "../../pages/AgentPage";
import SearchPage from "../../pages/SearchPage";
import { useAppSettings } from "../../context/AppSettingsContext";

type RagMainContentProps = Record<string, any>;

export default function RagMainContent(props: RagMainContentProps) {
  const { agentTitle, retrievalTitle } = useAppSettings();
  const {
    isAgentMode,
    agentSidebarCollapsed,
    onOpenSidebar,
    onOpenRag,
    isSecurityAdmin,
    showRag,
    setTrainingEntrySource,
    setShowTraining,
    handleOpenOptimizer,
    isComputeAdmin,
    optimizing,
    query,
    setQuery,
    handleSearch,
    loading,
    coilMatchLoading,
    includeProduction,
    adviceModeEnabled,
    isCoilMatchMode,
    isAIMode,
    handleAIModeToggle,
    handleCompositionModeToggle,
    handleCoilMatchModeToggle,
    isCompositionMode,
  } = props;

  return (
    <main
      id="main-content"
      tabIndex={-1}
      aria-label={isAgentMode ? agentTitle : retrievalTitle}
      className={`agent-main-shell flex h-full min-h-0 flex-1 flex-col overflow-hidden focus:outline-none ${isAgentMode ? "bg-[var(--app-bg)]" : ""}`}
    >
      <section
        className={`agent-main-header shrink-0 pt-4 pb-3 transition-[padding] duration-300 ${
          isAgentMode ? "border-b border-[var(--app-border)] bg-[var(--app-bg)]" : ""
        } ${isAgentMode && agentSidebarCollapsed ? "pl-8 pr-6" : "px-6"} max-md:px-3`}
      >
        <h1 className="sr-only">{isAgentMode ? agentTitle : retrievalTitle}</h1>
        <div className="mb-3 flex items-center justify-between md:justify-end">
          <button
            type="button"
            onClick={onOpenSidebar}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#eadfd2] bg-white/80 text-[#6f6258] transition-colors hover:bg-[#fffaf3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] md:hidden"
            aria-label="打开侧栏"
            title="打开侧栏"
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <div className="flex items-center gap-2 max-md:gap-1">
            {isSecurityAdmin && (
              <button
                type="button"
                onClick={onOpenRag}
                className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] max-md:px-2.5 ${
                  showRag ? "bg-[var(--app-surface-hover)] text-[var(--app-accent)]" : "text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-accent)]"
                }`}
                aria-current={showRag ? "page" : undefined}
              >
                <Network className="h-6 w-6" aria-hidden="true" />
                <span className="max-md:hidden">RAG</span>
              </button>
            )}
            {isComputeAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setTrainingEntrySource("main");
                    setShowTraining(true);
                  }}
                  className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-lg text-[var(--app-text-muted)] transition-colors hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] max-md:px-2.5"
                >
                  <Brain className="w-6 h-6" aria-hidden="true" />
                  <span className="max-md:hidden">模型训练</span>
                </button>
                <button
                  type="button"
                  onClick={handleOpenOptimizer}
                  className={`flex items-center gap-2 px-3.5 py-2 text-lg rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] max-md:px-2.5 ${
                    optimizing
                      ? "bg-[var(--app-surface-hover)] text-[var(--app-accent)]"
                      : "text-[var(--app-text-muted)] hover:bg-[var(--app-surface-hover)] hover:text-[var(--app-accent)]"
                  }`}
                >
                  <Settings2 className={`w-6 h-6 ${optimizing ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden="true" />
                  <span className="max-md:hidden">{optimizing ? "优化中" : "工艺优化"}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {!isAgentMode && (
          <>
            <div className="relative">
              <div className="relative flex items-center gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-2 transition-shadow duration-200 focus-within:shadow-md focus-within:border-indigo-300 focus-within:ring-4 focus-within:ring-indigo-50">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50">
                  <Search size={16} className="text-slate-400" aria-hidden="true" />
                </div>
                <input
                  type="search"
                  name="rag_search_query"
                  aria-label="检索问题或工艺关键词"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                    if (e.key === "Enter") {
                      handleSearch();
                    }
                  }}
                  placeholder="例如：钢铁材料中析出强化对屈服强度的影响机理…"
                  className="min-w-0 flex-1 bg-transparent text-lg text-slate-900 placeholder:text-slate-400 outline-none max-md:text-base"
                />
                <button
                  type="button"
                  onClick={handleSearch}
                  disabled={loading || coilMatchLoading || (!query.trim() && !includeProduction && !adviceModeEnabled && !isCoilMatchMode)}
                  className="flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[var(--app-accent)] px-5 text-base font-semibold text-[var(--app-bg)] shadow-sm transition-[opacity,background-color] duration-200 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] focus-visible:ring-offset-2 disabled:opacity-40 disabled:cursor-not-allowed max-md:px-3"
                >
                  {loading ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
                  {loading ? "检索中…" : "检索"}
                </button>
              </div>
            </div>
            <p className="mt-1.5 text-sm text-slate-400 text-right max-md:hidden">Enter 快速检索</p>
          </>
        )}

        {!isAgentMode && (
          <div className="flex items-center gap-3 mt-2 max-md:gap-2 max-md:overflow-x-auto max-md:pb-1">
            <button
              type="button"
              onClick={handleAIModeToggle}
              disabled={adviceModeEnabled}
              aria-pressed={isAIMode}
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium transition-colors duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] max-md:px-2 max-md:py-1.5 max-md:text-xs max-md:gap-1 ${
                isAIMode
                  ? "border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm"
                  : "border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:border-[var(--app-text-muted)] hover:text-[var(--app-text)]"
              } ${adviceModeEnabled ? "cursor-not-allowed opacity-80" : ""}`}
              title={adviceModeEnabled ? "选择成分建议后，智能深度回答会自动开启且不可关闭" : undefined}
            >
              <BotMessageSquare size={16} aria-hidden="true" />
              <span>智能深度问答</span>
              <span
                className={`ml-0.5 inline-flex items-center justify-center w-[32px] rounded-md py-0.5 text-xs font-bold uppercase tracking-wide max-md:ml-0 max-md:w-[26px] max-md:text-[10px] ${
                  isAIMode
                    ? "bg-[var(--app-bg)]/20 text-[var(--app-bg)]"
                    : "bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]"
                }`}
              >
                {isAIMode ? "ON" : "OFF"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleCompositionModeToggle}
              aria-pressed={isCompositionMode}
              className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium transition-colors duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] max-md:px-2 max-md:py-1.5 max-md:text-xs max-md:gap-1 ${
                isCompositionMode
                  ? "border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm"
                  : "border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:border-[var(--app-text-muted)] hover:text-[var(--app-text)]"
              }`}
            >
              <BotMessageSquare size={16} aria-hidden="true" />
              <span>成分建议</span>
              <span
                className={`ml-0.5 inline-flex items-center justify-center w-[32px] rounded-md py-0.5 text-xs font-bold uppercase tracking-wide max-md:ml-0 max-md:w-[26px] max-md:text-[10px] ${
                  isCompositionMode
                    ? "bg-[var(--app-bg)]/20 text-[var(--app-bg)]"
                    : "bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]"
                }`}
              >
                {isCompositionMode ? "ON" : "OFF"}
              </span>
            </button>
            {isComputeAdmin && (
              <button
                type="button"
                onClick={handleCoilMatchModeToggle}
                aria-pressed={isCoilMatchMode}
                className={`flex items-center gap-2 rounded-lg border px-3.5 py-2 text-base font-medium transition-colors duration-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-accent)] max-md:px-2 max-md:py-1.5 max-md:text-xs max-md:gap-1 ${
                  isCoilMatchMode
                    ? "border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm"
                    : "border-[var(--app-border)] bg-[var(--app-surface)] text-[var(--app-text-muted)] hover:border-[var(--app-text-muted)] hover:text-[var(--app-text)]"
                }`}
              >
                <TrendingUp size={16} aria-hidden="true" />
                <span>钢卷匹配</span>
                <span
                  className={`ml-0.5 inline-flex items-center justify-center w-[32px] rounded-md py-0.5 text-xs font-bold uppercase tracking-wide max-md:ml-0 max-md:w-[26px] max-md:text-[10px] ${
                    isCoilMatchMode
                      ? "bg-[var(--app-bg)]/20 text-[var(--app-bg)]"
                      : "bg-[var(--app-surface-muted)] text-[var(--app-text-muted)]"
                  }`}
                >
                  {isCoilMatchMode ? "ON" : "OFF"}
                </span>
              </button>
            )}
          </div>
        )}
      </section>

      <SearchPage {...props} />
      <AgentPage {...props} />
    </main>
  );
}

