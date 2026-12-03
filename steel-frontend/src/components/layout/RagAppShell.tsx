import React, { useLayoutEffect } from "react";
import { isNarrowAgentViewport } from "../../utils/agentViewport";
import Lightbox from "../common/Lightbox";
import SystemStatsIndicator from "../common/SystemStatsIndicator";
import AdvancedFilterModal from "../search/AdvancedFilterModal";
import AgentSidebar from "../agent/AgentSidebar";
import AgentMemberCenter from "../agent/AgentMemberCenter";
import RetrievalSidebarControls from "../search/RetrievalSidebarControls";
import RagAppOverlays from "./RagAppOverlays";
import RagMainContent from "./RagMainContent";
import KnowledgeWorkspace from "../knowledge/KnowledgeWorkspace";
import KnowledgeAssistantHost from "../knowledge/KnowledgeAssistantHost";
import useKnowledgeLocation, { readKnowledgeLocation } from "../knowledge/useKnowledgeLocation";
import { proxyImg, renderHighlighted } from "../../utils/searchRender";
import { readCachedAvatarVersion, resolveAvatarVersion, userAvatarUrl } from "../../services/user";

type RagAppShellProps = Record<string, any>;

export default function RagAppShell(props: RagAppShellProps) {
  const [membersOpen, setMembersOpen] = React.useState(false);
  const [knowledgeLocation, navigateKnowledge] = useKnowledgeLocation();
  const knowledgeOpen = knowledgeLocation.open;
  const setKnowledgeOpen = (open: boolean) => navigateKnowledge({ ...readKnowledgeLocation(), open });
  const cachedAvatarVersion = React.useMemo(
    () => readCachedAvatarVersion(props.authUser?.username || props.profileUsername),
    [props.authUser?.username, props.profileUsername, props.profileInfo?.avatar_version, props.authUser?.avatar_version],
  );
  const resolvedAvatarVersion = resolveAvatarVersion(
    props.profileInfo?.avatar_version,
    props.authUser?.avatar_version,
    cachedAvatarVersion,
  );
  const profileAvatarUrl = userAvatarUrl(resolvedAvatarVersion);
  const profileAvatarKnown = resolvedAvatarVersion !== undefined;
  React.useEffect(() => {
    if (!profileAvatarUrl || typeof document === "undefined") return;
    const id = `agent-avatar-preload:${profileAvatarUrl}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "preload";
    link.as = "image";
    link.href = profileAvatarUrl;
    document.head.appendChild(link);
  }, [profileAvatarUrl]);
  const {
    lightboxSrc,
    setLightboxSrc,
    showAdvancedFilter,
    steelMarkInput,
    steelGradeInput,
    steelMarkOptions,
    steelGradeOptions,
    filteredSteelMarkOptions,
    filteredSteelGradeOptions,
    steelMarkActiveIndex,
    steelGradeActiveIndex,
    steelMarkDropdownOpen,
    steelGradeDropdownOpen,
    steelMarkRef,
    steelGradeRef,
    steelMarkDropdownListRef,
    steelGradeDropdownListRef,
    setShowAdvancedFilter,
    handleAdvancedFilterClear,
    handleAdvancedFilterApply,
    handleSteelMarkInputChange,
    handleSteelGradeInputChange,
    handleSteelMarkFocus,
    handleSteelGradeFocus,
    handleSteelMarkInputKeyDown,
    handleSteelGradeInputKeyDown,
    toggleSteelMarkDropdown,
    toggleSteelGradeDropdown,
    handleSteelMarkSelect,
    handleSteelGradeSelect,
    previewSteelMarkOption,
    previewSteelGradeOption,
    isAgentMode,
    agentSidebarCollapsed,
    agentRecentChatsOpen,
    agentConversationSyncError,
    agentConversations,
    filteredAgentConversations,
    agentSessionId,
    renamingConversationId,
    renamingConversationTitle,
    agentConversationMenuId,
    profileInitial,
    profileUsername,
    setRenamingConversationTitle,
    setAgentSidebarCollapsed,
    startNewAgentConversation,
    setAgentRecentChatsOpen,
    setAgentHistorySearchOpen,
    selectAgentConversation,
    toggleAgentConversationPin,
    beginRenameAgentConversation,
    shareAgentConversation,
    deleteAgentConversation,
    setAgentConversationMenuId,
    commitRenameAgentConversation,
    openProfileCenter,
    agentModelMenuOpen,
    setAgentModelMenuOpen,
    availableChatModels,
    currentChatModelName,
    currentChatModelId,
    activeModelDisplayName,
    switchAgentModel,
    webSearchEnabled,
    toggleWebSearch,
    activeLlmConfig,
    currentChatProvider,
    currentChatBaseUrl,
    isStreaming,
    agentMessagesRef,
    agentMessagesEndRef,
    agentIsFollowingLatest,
    followAgentMessagesToLatest,
    pauseAgentMessagesFollowing,
    agentMessages,
    agentResponse,
    agentLoading,
    agentStreaming,
    agentError,
    agentProgress,
    query,
    setQuery,
    handleAgentSubmit,
    runAgent,
    agentAttachmentController,
    beginEditAgentMessage, forkAgentConversation,
    submitEditedAgentMessage,
    cancelEditAgentMessage,
    editingAgentMessageIndex,
    editingAgentMessageText,
    setEditingAgentMessageText,
    copyAgentMessage,
    copiedAgentMessageIndex,
    handleAgentFeedback,
    confirmAgentAction,
    clearAgentMemory,
    setAppMode,
    onSwitchRetrieval,
    onSwitchAgent,
    handleLogout,
    overviewData,
    overviewLoading,
    isAIMode,
    data,
    loading,
    aiAnswer,
    isProductionAI,
    stopAIStreaming,
    handleAIModeToggle,
    handleCompositionModeToggle,
    handleCoilMatchModeToggle,
    isCompositionMode,
    isCoilMatchMode,
    coilMatchLoading,
    coilMatchError,
    coilMatchResults,
    resultView,
    setResultView,
    includeProduction,
    setIncludeProduction,
    topK,
    setTopK,
    openAdvancedFilter,
    showFilters,
    setShowFilters,
    labServiceStatus,
    labServiceLoading,
    labRetrievalAvailable,
    labOptimizationAvailable,
    labCardTone,
    refreshLabServiceStatus,
    handleLabServiceAction,
    activeTab,
    visibleTabs,
    handleTabChange,
    handleExport,
    exporting,
    resultPaneRef,
    handleResultPaneScroll,
    totalProductionCount,
    displayedProductionRecords,
    setActiveTab,
    showProfileCenter,
    setShowProfileCenter,
    profileInfo,
    setProfileInfo,
    evaluationDashboard,
    profileSaving,
    securitySaving,
    profileError,
    profileTab,
    setProfileTab,
    llmProvider,
    setLlmProvider,
    llmBaseUrl,
    setLlmBaseUrl,
    llmModelName,
    setLlmModelName,
    llmApiKey,
    setLlmApiKey,
    llmDisplayName,
    setLlmDisplayName,
    customProviderNames,
    llmModels,
    setLlmModels,
    llmModelsLoading,
    llmModelsNote,
    turnstileConfig,
    turnstileEnabled,
    setTurnstileEnabled,
    turnstileSiteKey,
    setTurnstileSiteKey,
    turnstileSecretKey,
    setTurnstileSecretKey,
    turnstileSaving,
    captchaConfig,
    captchaProvider,
    setCaptchaProvider,
    geetestCaptchaId,
    setGeetestCaptchaId,
    geetestPrivateKey,
    setGeetestPrivateKey,
    saveCaptchaAdminConfig,
    authSecurityConfig,
    setAuthSecurityConfig,
    emailSmtpConfig,
    setEmailSmtpConfig,
    emailSmtpPassword,
    setEmailSmtpPassword,
    saveEmailSmtpConfig,
    knowledgeBaseSecurityConfig,
    setKnowledgeBaseSecurityConfig,
    saveKnowledgeBaseSecurityConfig,
    queryEnhancementConfig,
    setQueryEnhancementConfig,
    saveQueryEnhancementConfig,
    mineruProcessingConfig,
    mineruUsage,
    setMineruProcessingConfig,
    mineruApiKey,
    setMineruApiKey,
    saveMineruProcessingConfig,
    retrievalModelsConfig,
    parserEnginesConfig,
    parserEngineApiKeys,
    setParserEngineApiKeys,
    saveParserEngineConfig,
    checkParserEngineConfig,
    setRetrievalModelsConfig,
    retrievalApiKey,
    setRetrievalApiKey,
    saveRetrievalModelsConfig,
    isSecurityAdmin,
    isComputeAdmin, computeMaterialConfig, setComputeMaterialConfig, saveComputeMaterialConfig,
    llmDraftDirty,
    profileLlmModels,
    loadLlmModels,
    loadLlmConfig,
    saveProfileLlmConfig,
    saveTurnstileAdminConfig,
    saveAuthSecurityConfig,
    showOptimizer,
    setShowOptimizer,
    optimizerComposition,
    selectedStandardIdx,
    targetYield,
    setTargetYield,
    targetTensile,
    setTargetTensile,
    targetElong,
    setTargetElong,
    optimizing,
    optimizeResult,
    optimizeResults,
    activeResultTab,
    setActiveResultTab,
    optimizeProgress,
    optimizeMaxiter,
    setOptimizeMaxiter,
    optimizePopsize,
    setOptimizePopsize,
    optimizeAlgorithm,
    setOptimizeAlgorithm,
    optimizeError,
    optimizeLogs,
    optimizeStopping,
    optimizerRestoring,
    currentOptimizingIdx,
    perRecordLogs,
    paretoIdx,
    setParetoIdx,
    tabViewMode,
    setTabViewMode,
    tabTransition,
    activeOptimizerStandardRecords,
    activeOptimizerStandardColumns,
    hasOptimizerData,
    handleOpenOptimizer,
    handleSelectStandard,
    handleToggleAllStandards,
    handleOptimize,
    requestOptimizeCancel,
    exportingScheme,
    setExportingScheme,
    showTraining,
    setShowTraining,
    showRag,
    setShowRag,
    trainingEntrySource,
    setTrainingEntrySource,
    trainingTab,
    setTrainingTab,
    trainingModelVersion,
    setTrainingModelVersion,
    trainingModelType,
    setTrainingModelType,
    useCarbonEquivalent,
    setUseCarbonEquivalent,
    maxRows,
    setMaxRows,
    handleStartTraining,
    trainingStarting,
    trainingRunStatus,
    handleCancelTraining,
    cancelling,
    trainingStatus,
    trainingLogs,
    trainingLogEndRef,
    fetchTrainingModels,
    trainingModelsLoading,
    trainingModels,
    expandedModelLogs,
    modelLogDataMap,
    handleActivateModel,
    handleViewModelLogs,
    handleDeleteModel,
    modelLogLoading,
    deletingModel,
    showLiterature,
    setShowLiterature,
    knowledgeViewMode,
    openKnowledgeCreate,
    openKnowledgeAppend,
    openKnowledgeDetail,
    litFolders, litFoldersLoading, litFoldersLoaded, fetchLitFolders,
    litBatches, litBatchesLoading, fetchLitBatches, retryLitBatch,
    literatureFiles,
    literatureFilesLoading,
    selectedLiteratureFile,
    setSelectedLiteratureFile,
    literatureFilePreview,
    literaturePreviewLoading,
    litJobs,
    litLoading,
    expandedJobLogs,
    expandedJobId,
    setExpandedJobId,
    knowledgeStep,
    setKnowledgeStep,
    knowledgeName,
    setKnowledgeName,
    knowledgeFolder,
    setKnowledgeFolder,
    knowledgeUploadedFiles,
    knowledgeUploadBusy,
    knowledgeParseMode,
    setKnowledgeParseMode,
    knowledgeExtractImages,
    setKnowledgeExtractImages,
    knowledgeExtractOcr,
    setKnowledgeExtractOcr,
    knowledgeExtractTables,
    setKnowledgeExtractTables,
    knowledgeEnableFormula,
    setKnowledgeEnableFormula,
    knowledgePageRanges,
    setKnowledgePageRanges,
    knowledgeFilterText,
    setKnowledgeFilterText,
    knowledgeSegmentMode,
    setKnowledgeSegmentMode,
    knowledgeMaxChunkSize,
    setKnowledgeMaxChunkSize,
    knowledgeMinChunkSize,
    setKnowledgeMinChunkSize,
    knowledgeChunkOverlap,
    setKnowledgeChunkOverlap,
    openKnowledgeWizard,
    uploadKnowledgeFiles,
    renameKnowledgeFile,
    deleteKnowledgeFile,
    deleteKnowledgeFolder,
    mergeKnowledgeFolder,
    selectedKnowledgeFolder,
    canContinueKnowledgeUpload,
    confirmKnowledgeProcessing,
    deleteLitJob,
    agentHistorySearchOpen,
    agentHistorySearch,
    setAgentHistorySearch,
    recentAgentConversations,
    adviceModeEnabled,
    yieldRp02Value,
    setYieldRp02Value,
    tensileStrengthValue,
    setTensileStrengthValue,
    elongationValue,
    setElongationValue,
    slabWidthMin,
    setSlabWidthMin,
    slabWidthMax,
    setSlabWidthMax,
    slabThicknessMin,
    setSlabThicknessMin,
    slabThicknessMax,
    setSlabThicknessMax,
    yieldRp02Min,
    setYieldRp02Min,
    yieldRp02Max,
    setYieldRp02Max,
    tensileStrengthMin,
    setTensileStrengthMin,
    tensileStrengthMax,
    setTensileStrengthMax,
    elongationMin,
    setElongationMin,
    elongationMax,
    setElongationMax,
    austenitizingTempMin,
    setAustenitizingTempMin,
    austenitizingTempMax,
    setAustenitizingTempMax,
    austenitizingTimeMin,
    setAustenitizingTimeMin,
    austenitizingTimeMax,
    setAustenitizingTimeMax,
    temperingTempMin,
    setTemperingTempMin,
    temperingTempMax,
    setTemperingTempMax,
    temperingTimeMin,
    setTemperingTimeMin,
    temperingTimeMax,
    setTemperingTimeMax,
    material,
    handleSearch,
    steelMark,
    steelGrade,
    aiAnswerRef,
    setProfileError,
    setRenamingConversationId,
  } = props;

  React.useEffect(() => {
    const showCanvasConversation = () => {
      setMembersOpen(false);
      if (knowledgeOpen) setKnowledgeOpen(false);
      props.setIsAgentMode?.(true);
    };
    window.addEventListener("agent-canvas-return", showCanvasConversation);
    return () => window.removeEventListener("agent-canvas-return", showCanvasConversation);
  }, [knowledgeOpen, props.setIsAgentMode]);

  useLayoutEffect(() => {
    if (isNarrowAgentViewport()) {
      setAgentSidebarCollapsed(true);
    }
  }, [setAgentSidebarCollapsed, isAgentMode]);

  const collapseAgentSidebarOnMobile = () => {
    if (isNarrowAgentViewport()) {
      setAgentSidebarCollapsed(true);
    }
  };

return (
  <div className="relative h-[100dvh] bg-[var(--app-bg)] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-[var(--app-text)] font-sans antialiased overflow-hidden selection:bg-[var(--app-surface-hover)]">
    <a
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[120] focus:rounded-lg focus:bg-[var(--app-text)] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--app-bg)] focus:shadow-lg"
    >
      跳转到主内容
    </a>
    {/* ---- subtle background wash（中性灰，避免暗色主题出蓝调）---- */}
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden rag-ambient-wash">
      <div className="absolute -top-[40%] -left-[20%] h-[80vh] w-[60vw] rounded-full bg-zinc-200/35 blur-[120px]" />
      <div className="absolute -bottom-[30%] -right-[15%] h-[60vh] w-[50vw] rounded-full bg-zinc-300/25 blur-[100px]" />
    </div>

    {/* ---- lightbox overlay ---- */}
    {lightboxSrc && (
      <Lightbox src={lightboxSrc} alt="图片预览" onClose={() => setLightboxSrc(null)} />
    )}

    {/* ---- advanced filter modal ---- */}
    <AdvancedFilterModal
      open={showAdvancedFilter}
      steelMarkInput={steelMarkInput}
      steelGradeInput={steelGradeInput}
      steelMarkOptions={steelMarkOptions}
      steelGradeOptions={steelGradeOptions}
      filteredSteelMarkOptions={filteredSteelMarkOptions}
      filteredSteelGradeOptions={filteredSteelGradeOptions}
      steelMarkActiveIndex={steelMarkActiveIndex}
      steelGradeActiveIndex={steelGradeActiveIndex}
      steelMarkDropdownOpen={steelMarkDropdownOpen}
      steelGradeDropdownOpen={steelGradeDropdownOpen}
      steelMarkRef={steelMarkRef}
      steelGradeRef={steelGradeRef}
      steelMarkDropdownListRef={steelMarkDropdownListRef}
      steelGradeDropdownListRef={steelGradeDropdownListRef}
      onClose={() => setShowAdvancedFilter(false)}
      onClear={handleAdvancedFilterClear}
      onApply={handleAdvancedFilterApply}
      onSteelMarkInputChange={handleSteelMarkInputChange}
      onSteelGradeInputChange={handleSteelGradeInputChange}
      onSteelMarkFocus={handleSteelMarkFocus}
      onSteelGradeFocus={handleSteelGradeFocus}
      onSteelMarkKeyDown={handleSteelMarkInputKeyDown}
      onSteelGradeKeyDown={handleSteelGradeInputKeyDown}
      onToggleSteelMarkDropdown={toggleSteelMarkDropdown}
      onToggleSteelGradeDropdown={toggleSteelGradeDropdown}
      onSteelMarkSelect={handleSteelMarkSelect}
      onSteelGradeSelect={handleSteelGradeSelect}
      onSteelMarkPreview={previewSteelMarkOption}
      onSteelGradePreview={previewSteelGradeOption}
    />
    <div className="relative z-10 flex h-[100dvh]">
      {/* ========================= LEFT SIDEBAR ========================= */}
      <AgentSidebar
        onOpenKnowledge={() => {
          setMembersOpen(false);
          setKnowledgeOpen(true);
          collapseAgentSidebarOnMobile();
        }}
        knowledgeActive={knowledgeOpen}
        membersActive={membersOpen}
        onOpenMembers={() => { setKnowledgeOpen(false); setMembersOpen(true); collapseAgentSidebarOnMobile(); }}
        isAgentMode={isAgentMode}
        collapsed={agentSidebarCollapsed}
        recentChatsOpen={agentRecentChatsOpen}
        conversationSyncError={agentConversationSyncError}
        historyLoading={props.agentHistoryLoading}
        conversations={agentConversations}
        filteredConversations={filteredAgentConversations}
        activeSessionId={agentSessionId}
        renamingConversationId={renamingConversationId}
        renamingConversationTitle={renamingConversationTitle}
        conversationMenuId={agentConversationMenuId}
        profileInitial={profileInitial}
        profileUsername={profileUsername}
        profileAvatarUrl={profileAvatarUrl}
        profileAvatarKnown={profileAvatarKnown}
        setRenamingConversationTitle={setRenamingConversationTitle}
        onExpand={() => {
          setAgentSidebarCollapsed(false);
          setAgentRecentChatsOpen(false);
        }}
        onCollapse={() => setAgentSidebarCollapsed(true)}
        onStartNew={() => {
          setMembersOpen(false);
          setKnowledgeOpen(false);
          startNewAgentConversation();
          setAgentRecentChatsOpen(false);
          setAgentHistorySearchOpen(false);
          collapseAgentSidebarOnMobile();
        }}
        onOpenHistorySearch={() => {
          setAgentRecentChatsOpen(false);
          setAgentHistorySearchOpen(true);
          setAgentHistorySearch("");
        }}
        onToggleRecentChats={() => {
          setAgentHistorySearchOpen(false);
          setAgentRecentChatsOpen((open: boolean) => !open);
        }}
        onSelectConversation={(conversation) => {
          setMembersOpen(false);
          setKnowledgeOpen(false);
          selectAgentConversation(conversation);
          collapseAgentSidebarOnMobile();
        }}
        onCommitRename={commitRenameAgentConversation}
        onCancelRename={() => setRenamingConversationId(null)}
        onTogglePin={toggleAgentConversationPin}
        onToggleConversationMenu={(conversation) => setAgentConversationMenuId(agentConversationMenuId === conversation.sessionId ? null : conversation.sessionId)}
        onShareConversation={shareAgentConversation}
        onBeginRename={beginRenameAgentConversation}
        onDeleteConversation={deleteAgentConversation}
        onOpenProfile={openProfileCenter}
        onLogout={handleLogout}
        onSwitchRetrieval={() => {
          setMembersOpen(false);
          setKnowledgeOpen(false);
          onSwitchRetrieval();
          collapseAgentSidebarOnMobile();
        }}
        onSwitchAgent={() => {
          setMembersOpen(false);
          setKnowledgeOpen(false);
          onSwitchAgent();
          collapseAgentSidebarOnMobile();
        }}
      >
        <RetrievalSidebarControls
          overviewData={overviewData}
          adviceModeEnabled={adviceModeEnabled}
          isCoilMatchMode={isCoilMatchMode}
          yieldRp02Value={yieldRp02Value}
          setYieldRp02Value={setYieldRp02Value}
          tensileStrengthValue={tensileStrengthValue}
          setTensileStrengthValue={setTensileStrengthValue}
          elongationValue={elongationValue}
          setElongationValue={setElongationValue}
          slabWidthMin={slabWidthMin}
          setSlabWidthMin={setSlabWidthMin}
          slabWidthMax={slabWidthMax}
          setSlabWidthMax={setSlabWidthMax}
          slabThicknessMin={slabThicknessMin}
          setSlabThicknessMin={setSlabThicknessMin}
          slabThicknessMax={slabThicknessMax}
          setSlabThicknessMax={setSlabThicknessMax}
          yieldRp02Min={yieldRp02Min}
          setYieldRp02Min={setYieldRp02Min}
          yieldRp02Max={yieldRp02Max}
          setYieldRp02Max={setYieldRp02Max}
          tensileStrengthMin={tensileStrengthMin}
          setTensileStrengthMin={setTensileStrengthMin}
          tensileStrengthMax={tensileStrengthMax}
          setTensileStrengthMax={setTensileStrengthMax}
          elongationMin={elongationMin}
          setElongationMin={setElongationMin}
          elongationMax={elongationMax}
          setElongationMax={setElongationMax}
          austenitizingTempMin={austenitizingTempMin}
          setAustenitizingTempMin={setAustenitizingTempMin}
          austenitizingTempMax={austenitizingTempMax}
          setAustenitizingTempMax={setAustenitizingTempMax}
          austenitizingTimeMin={austenitizingTimeMin}
          setAustenitizingTimeMin={setAustenitizingTimeMin}
          austenitizingTimeMax={austenitizingTimeMax}
          setAustenitizingTimeMax={setAustenitizingTimeMax}
          temperingTempMin={temperingTempMin}
          setTemperingTempMin={setTemperingTempMin}
          temperingTempMax={temperingTempMax}
          setTemperingTempMax={setTemperingTempMax}
          temperingTimeMin={temperingTimeMin}
          setTemperingTimeMin={setTemperingTimeMin}
          temperingTimeMax={temperingTimeMax}
          setTemperingTimeMax={setTemperingTimeMax}
          material={material}
          topK={topK}
          setTopK={setTopK}
          includeProduction={includeProduction}
          setIncludeProduction={setIncludeProduction}
        />
      </AgentSidebar>

      {membersOpen ? <AgentMemberCenter key={profileUsername} state={props.memberState} onOpenSidebar={() => setAgentSidebarCollapsed(false)} modelContext={{ llm_config: { provider: currentChatProvider, base_url: currentChatBaseUrl, model_name: currentChatModelName, profile_id: props.currentChatModelProfileId || undefined } }}/> : knowledgeOpen ? <KnowledgeWorkspace key={profileUsername} onOpenSidebar={() => setAgentSidebarCollapsed(false)} onOpenProfileSettings={tab => { setProfileTab(tab); setShowProfileCenter(true); }} /> : <RagMainContent
        memberState={props.memberState}
        selectedMemberId={props.selectedMemberId}
        selectMember={props.selectMember}
        agentChatMode={props.agentChatMode}
        selectAgentChatMode={props.selectAgentChatMode}
        isAgentMode={isAgentMode}
        agentSidebarCollapsed={agentSidebarCollapsed}
        onOpenSidebar={() => { setAgentSidebarCollapsed(false); setAgentRecentChatsOpen(false); }}
        setAppMode={setAppMode}
        openKnowledgeWizard={() => setKnowledgeOpen(true)}
        onOpenRag={() => {
          setShowProfileCenter(false);
          setShowRag(true);
        }}
        showRag={showRag}
        isSecurityAdmin={isSecurityAdmin}
        setTrainingEntrySource={setTrainingEntrySource}
        setShowTraining={setShowTraining}
        handleOpenOptimizer={handleOpenOptimizer}
        isComputeAdmin={isComputeAdmin}
        optimizing={optimizing}
        query={query}
        setQuery={setQuery}
        handleSearch={handleSearch}
        loading={loading}
        coilMatchLoading={coilMatchLoading}
        includeProduction={includeProduction}
        adviceModeEnabled={adviceModeEnabled}
        isCoilMatchMode={isCoilMatchMode}
        isAIMode={isAIMode}
        handleAIModeToggle={handleAIModeToggle}
        handleCompositionModeToggle={handleCompositionModeToggle}
        handleCoilMatchModeToggle={handleCoilMatchModeToggle}
        isCompositionMode={isCompositionMode}
        data={data}
        resultView={resultView}
        setResultView={setResultView}
        isStreaming={isStreaming}
        isProductionAI={isProductionAI}
        stopAIStreaming={stopAIStreaming}
        aiAnswerRef={aiAnswerRef}
        aiAnswer={aiAnswer}
        steelMark={steelMark}
        steelGrade={steelGrade}
        setActiveTab={setActiveTab}
        visibleTabs={visibleTabs}
        activeTab={activeTab}
        handleTabChange={handleTabChange}
        openAdvancedFilter={openAdvancedFilter}
        handleExport={handleExport}
        exporting={exporting}
        resultPaneRef={resultPaneRef}
        handleResultPaneScroll={handleResultPaneScroll}
        totalProductionCount={totalProductionCount}
        displayedProductionRecords={displayedProductionRecords}
        renderHighlighted={renderHighlighted}
        proxyImg={proxyImg}
        setLightboxSrc={setLightboxSrc}
        coilMatchResults={coilMatchResults}
        coilMatchError={coilMatchError}
        agentMessagesRef={agentMessagesRef}
        agentMessagesEndRef={agentMessagesEndRef}
        agentIsFollowingLatest={agentIsFollowingLatest}
        followAgentMessagesToLatest={followAgentMessagesToLatest}
        pauseAgentMessagesFollowing={pauseAgentMessagesFollowing}
        agentMessages={agentMessages}
        agentSessionLoading={props.agentSessionLoading}
        agentLoading={agentLoading}
        agentStreaming={agentStreaming}
        agentError={agentError}
        agentProgress={agentProgress}
        agentResponse={agentResponse}
        agentSessionId={agentSessionId}
        editingAgentMessageIndex={editingAgentMessageIndex}
        editingAgentMessageText={editingAgentMessageText}
        copiedAgentMessageIndex={copiedAgentMessageIndex}
        agentModelMenuOpen={agentModelMenuOpen}
        availableChatModels={availableChatModels}
        currentChatModelName={currentChatModelName}
        currentChatModelId={currentChatModelId}
        activeModelDisplayName={activeModelDisplayName}
        setEditingAgentMessageText={setEditingAgentMessageText}
        setAgentModelMenuOpen={setAgentModelMenuOpen}
        cancelEditAgentMessage={cancelEditAgentMessage}
        submitEditedAgentMessage={submitEditedAgentMessage}
        copyAgentMessage={copyAgentMessage}
        beginEditAgentMessage={beginEditAgentMessage} forkAgentConversation={forkAgentConversation}
        handleAgentFeedback={handleAgentFeedback}
        confirmAgentAction={confirmAgentAction}
        handleAgentSubmit={handleAgentSubmit}
        stopAgentRun={props.stopAgentRun}
        agentStopping={props.agentStopping}
        workerContinuation={props.workerContinuation}
        clearWorkerContinuation={props.clearWorkerContinuation}
        teamMessageSending={props.teamMessageSending}
        teamMessageNotice={props.teamMessageNotice}
        teamMessagesEnabled={props.teamMessagesEnabled}
        queuedTurns={props.queuedTurns}
        queueSending={props.queueSending}
        queueActingId={props.queueActingId}
        steerQueuedTurn={props.steerQueuedTurn}
        editQueuedTurn={props.editQueuedTurn}
        openQueuedSideChat={props.openQueuedSideChat}
        sideChatContext={props.sideChatContext}
        cancelQueuedTurn={props.cancelQueuedTurn}
        switchAgentModel={switchAgentModel}
        webSearchEnabled={webSearchEnabled}
        toggleWebSearch={toggleWebSearch}
        agentAttachmentController={agentAttachmentController}
      />}
      <KnowledgeAssistantHost title="知识库"/>
    </div>

    <RagAppOverlays
      platformModels={props.platformModels}
      isAgentMode={isAgentMode}
      agentSidebarCollapsed={agentSidebarCollapsed}
      agentRecentChatsOpen={agentRecentChatsOpen}
      recentAgentConversations={recentAgentConversations}
      agentSessionId={agentSessionId}
      setAgentRecentChatsOpen={setAgentRecentChatsOpen}
      selectAgentConversation={selectAgentConversation}
      agentHistorySearchOpen={agentHistorySearchOpen}
      agentHistorySearch={agentHistorySearch}
      historySearchResult={props.historySearchResult}
      filteredAgentConversations={filteredAgentConversations}
      setAgentHistorySearch={setAgentHistorySearch}
      setAgentHistorySearchOpen={setAgentHistorySearchOpen}
      startNewAgentConversation={startNewAgentConversation}
      showProfileCenter={showProfileCenter}
      setShowProfileCenter={setShowProfileCenter}
      showRag={showRag}
      setShowRag={setShowRag}
      profileInitial={profileInitial}
      profileUsername={profileUsername}
      profileTab={profileTab}
      setProfileTab={setProfileTab}
      profileError={profileError}
      setProfileError={setProfileError}
      llmDraftDirty={llmDraftDirty}
      llmProvider={llmProvider}
      setLlmProvider={setLlmProvider}
      llmApiKey={llmApiKey}
      setLlmApiKey={setLlmApiKey}
      llmDisplayName={llmDisplayName}
      setLlmDisplayName={setLlmDisplayName}
      customProviderNames={customProviderNames}
      llmBaseUrl={llmBaseUrl}
      setLlmBaseUrl={setLlmBaseUrl}
      llmModelName={llmModelName}
      setLlmModelName={setLlmModelName}
      llmModelsLoading={llmModelsLoading}
      profileLlmModels={profileLlmModels}
      llmModelsNote={llmModelsNote}
      setLlmModels={setLlmModels}
      loadLlmConfig={loadLlmConfig}
      loadLlmModels={loadLlmModels}
      profileInfo={profileInfo}
      setProfileInfo={setProfileInfo}
      evaluationDashboard={evaluationDashboard}
      saveProfileLlmConfig={saveProfileLlmConfig}
      profileSaving={profileSaving}
      labCardTone={labCardTone}
      labRetrievalAvailable={labRetrievalAvailable}
      labOptimizationAvailable={labOptimizationAvailable}
      labServiceStatus={labServiceStatus}
      handleLabServiceAction={handleLabServiceAction}
      labServiceLoading={labServiceLoading}
      isSecurityAdmin={isSecurityAdmin}
      isComputeAdmin={isComputeAdmin} computeMaterialConfig={computeMaterialConfig} setComputeMaterialConfig={setComputeMaterialConfig} saveComputeMaterialConfig={saveComputeMaterialConfig}
      saveAuthSecurityConfig={saveAuthSecurityConfig}
      securitySaving={securitySaving}
      authSecurityConfig={authSecurityConfig}
      setAuthSecurityConfig={setAuthSecurityConfig}
      emailSmtpConfig={emailSmtpConfig}
      setEmailSmtpConfig={setEmailSmtpConfig}
      emailSmtpPassword={emailSmtpPassword}
      setEmailSmtpPassword={setEmailSmtpPassword}
      saveEmailSmtpConfig={saveEmailSmtpConfig}
      knowledgeBaseSecurityConfig={knowledgeBaseSecurityConfig}
      setKnowledgeBaseSecurityConfig={setKnowledgeBaseSecurityConfig}
      saveKnowledgeBaseSecurityConfig={saveKnowledgeBaseSecurityConfig}
      queryEnhancementConfig={queryEnhancementConfig}
      setQueryEnhancementConfig={setQueryEnhancementConfig}
      saveQueryEnhancementConfig={saveQueryEnhancementConfig}
      mineruProcessingConfig={mineruProcessingConfig}
      mineruUsage={mineruUsage}
      setMineruProcessingConfig={setMineruProcessingConfig}
      mineruApiKey={mineruApiKey}
      setMineruApiKey={setMineruApiKey}
      saveMineruProcessingConfig={saveMineruProcessingConfig}
      retrievalModelsConfig={retrievalModelsConfig}
      parserEngines={parserEnginesConfig}
      parserEngineApiKeys={parserEngineApiKeys}
      setParserEngineApiKeys={setParserEngineApiKeys}
      saveParserEngineConfig={saveParserEngineConfig}
      checkParserEngineConfig={checkParserEngineConfig}
      setRetrievalModelsConfig={setRetrievalModelsConfig}
      retrievalApiKey={retrievalApiKey}
      setRetrievalApiKey={setRetrievalApiKey}
      saveRetrievalModelsConfig={saveRetrievalModelsConfig}
      turnstileEnabled={turnstileEnabled}
      setTurnstileEnabled={setTurnstileEnabled}
      turnstileSiteKey={turnstileSiteKey}
      setTurnstileSiteKey={setTurnstileSiteKey}
      turnstileSecretKey={turnstileSecretKey}
      setTurnstileSecretKey={setTurnstileSecretKey}
      turnstileConfig={turnstileConfig}
      saveTurnstileAdminConfig={saveTurnstileAdminConfig}
      turnstileSaving={turnstileSaving}
      captchaConfig={captchaConfig}
      captchaProvider={captchaProvider}
      setCaptchaProvider={setCaptchaProvider}
      geetestCaptchaId={geetestCaptchaId}
      setGeetestCaptchaId={setGeetestCaptchaId} geetestPrivateKey={geetestPrivateKey} setGeetestPrivateKey={setGeetestPrivateKey}
      saveCaptchaAdminConfig={saveCaptchaAdminConfig} showOptimizer={showOptimizer} setTrainingEntrySource={setTrainingEntrySource}
      setShowOptimizer={setShowOptimizer} setShowTraining={setShowTraining} hasOptimizerData={hasOptimizerData}
      optimizing={optimizing} optimizeResults={optimizeResults} optimizeResult={optimizeResult} optimizerRestoring={optimizerRestoring}
      handleToggleAllStandards={handleToggleAllStandards} selectedStandardIdx={selectedStandardIdx}
      activeOptimizerStandardRecords={activeOptimizerStandardRecords} activeOptimizerStandardColumns={activeOptimizerStandardColumns}
      handleSelectStandard={handleSelectStandard} targetYield={targetYield} setTargetYield={setTargetYield}
      targetTensile={targetTensile} setTargetTensile={setTargetTensile} targetElong={targetElong} setTargetElong={setTargetElong}
      optimizeAlgorithm={optimizeAlgorithm} setOptimizeAlgorithm={setOptimizeAlgorithm} optimizeMaxiter={optimizeMaxiter} setOptimizeMaxiter={setOptimizeMaxiter}
      optimizePopsize={optimizePopsize} setOptimizePopsize={setOptimizePopsize} handleOptimize={handleOptimize} optimizeProgress={optimizeProgress}
      requestOptimizeCancel={requestOptimizeCancel} optimizeStopping={optimizeStopping} optimizeError={optimizeError} currentOptimizingIdx={currentOptimizingIdx}
      setActiveResultTab={setActiveResultTab} activeResultTab={activeResultTab} optimizeLogs={optimizeLogs} perRecordLogs={perRecordLogs}
      tabTransition={tabTransition} tabViewMode={tabViewMode} setTabViewMode={setTabViewMode} paretoIdx={paretoIdx} setParetoIdx={setParetoIdx}
      exportingScheme={exportingScheme} setExportingScheme={setExportingScheme} showLiterature={showLiterature} knowledgeViewMode={knowledgeViewMode}
      openKnowledgeCreate={openKnowledgeCreate} openKnowledgeAppend={openKnowledgeAppend} openKnowledgeDetail={openKnowledgeDetail}
      knowledgeStep={knowledgeStep} setKnowledgeStep={setKnowledgeStep} knowledgeName={knowledgeName} setKnowledgeName={setKnowledgeName}
      knowledgeFolder={knowledgeFolder} setKnowledgeFolder={setKnowledgeFolder} knowledgeUploadedFiles={knowledgeUploadedFiles} knowledgeUploadBusy={knowledgeUploadBusy}
      litFolders={litFolders} litFoldersLoading={litFoldersLoading} litFoldersLoaded={litFoldersLoaded} fetchLitFolders={fetchLitFolders}
      litBatches={litBatches} litBatchesLoading={litBatchesLoading} fetchLitBatches={fetchLitBatches} retryLitBatch={retryLitBatch}
      literatureFiles={literatureFiles} literatureFilesLoading={literatureFilesLoading}
      selectedLiteratureFile={selectedLiteratureFile} setSelectedLiteratureFile={setSelectedLiteratureFile}
      literatureFilePreview={literatureFilePreview} literaturePreviewLoading={literaturePreviewLoading} litJobs={litJobs}
      canContinueKnowledgeUpload={canContinueKnowledgeUpload} litLoading={litLoading} expandedJobId={expandedJobId} expandedJobLogs={expandedJobLogs}
      knowledgeParseMode={knowledgeParseMode} setKnowledgeParseMode={setKnowledgeParseMode} knowledgeExtractImages={knowledgeExtractImages}
      setKnowledgeExtractImages={setKnowledgeExtractImages} knowledgeExtractOcr={knowledgeExtractOcr} setKnowledgeExtractOcr={setKnowledgeExtractOcr}
      knowledgeExtractTables={knowledgeExtractTables} setKnowledgeExtractTables={setKnowledgeExtractTables}
      knowledgeEnableFormula={knowledgeEnableFormula} setKnowledgeEnableFormula={setKnowledgeEnableFormula}
      knowledgePageRanges={knowledgePageRanges} setKnowledgePageRanges={setKnowledgePageRanges} knowledgeFilterText={knowledgeFilterText} setKnowledgeFilterText={setKnowledgeFilterText}
      knowledgeSegmentMode={knowledgeSegmentMode} setKnowledgeSegmentMode={setKnowledgeSegmentMode}
      knowledgeMaxChunkSize={knowledgeMaxChunkSize} setKnowledgeMaxChunkSize={setKnowledgeMaxChunkSize}
      knowledgeMinChunkSize={knowledgeMinChunkSize} setKnowledgeMinChunkSize={setKnowledgeMinChunkSize} knowledgeChunkOverlap={knowledgeChunkOverlap} setKnowledgeChunkOverlap={setKnowledgeChunkOverlap}
      setShowLiterature={setShowLiterature} uploadKnowledgeFiles={uploadKnowledgeFiles} renameKnowledgeFile={renameKnowledgeFile}
      deleteKnowledgeFile={deleteKnowledgeFile} deleteKnowledgeFolder={deleteKnowledgeFolder} mergeKnowledgeFolder={mergeKnowledgeFolder}
      confirmKnowledgeProcessing={confirmKnowledgeProcessing} deleteLitJob={deleteLitJob} setExpandedJobId={setExpandedJobId}
      showTraining={showTraining} trainingEntrySource={trainingEntrySource} trainingTab={trainingTab} setTrainingTab={setTrainingTab}
      trainingModelVersion={trainingModelVersion} setTrainingModelVersion={setTrainingModelVersion}
      trainingModelType={trainingModelType} setTrainingModelType={setTrainingModelType}
      material={material} useCarbonEquivalent={useCarbonEquivalent} setUseCarbonEquivalent={setUseCarbonEquivalent}
      maxRows={maxRows} setMaxRows={setMaxRows}
      handleStartTraining={handleStartTraining} trainingStarting={trainingStarting} trainingRunStatus={trainingRunStatus}
      handleCancelTraining={handleCancelTraining} cancelling={cancelling} trainingStatus={trainingStatus} trainingLogs={trainingLogs}
      trainingLogEndRef={trainingLogEndRef} fetchTrainingModels={fetchTrainingModels} trainingModelsLoading={trainingModelsLoading} trainingModels={trainingModels}
      expandedModelLogs={expandedModelLogs} modelLogDataMap={modelLogDataMap} handleActivateModel={handleActivateModel}
      handleViewModelLogs={handleViewModelLogs} handleDeleteModel={handleDeleteModel} modelLogLoading={modelLogLoading}
      deletingModel={deletingModel} />
    {(showTraining || showOptimizer) && isComputeAdmin && <SystemStatsIndicator />}
  </div>
);
}
