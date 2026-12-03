import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { isNarrowAgentViewport } from "../utils/agentViewport";
import { initialAgentProgress, type AgentProgressState } from "../agent/AgentProgressBar";
import type { AgentConversation, AgentMessage, AgentRecommendation, AgentResponse } from "../agent/types";
import { clearAgentSessionRuntimeSnapshots, type AgentSessionRuntimeStore } from "../utils/agentRuntimeState";
import type { LabServiceStatusInfo } from "../services/labService";
import { useAuth } from "../context/AuthContext";
import { cancelAgentRun } from "../services/agentTeam";
import { fetchAgentChatModelSetting, saveAgentChatModelSetting } from "../services/agentConversations";
import type { AppMode, ComputeMaterialKey, SearchResponse, TabId } from "../types/rag";
import { useLabServiceStatus } from "./useLabServiceStatus";
import { useAgentConversations } from "./useAgentConversations";
import { useAgentRuntime } from "./useAgentRuntime";
import { useAgentMembers } from "./useAgentMembers";
import { useAgentScroll } from "./useAgentScroll";
import { useAdvancedSteelFilters } from "./useAdvancedSteelFilters";
import { useLiteratureUpload } from "./useLiteratureUpload";
import { useOptimizationState } from "./useOptimizationState";
import { useProfileSettings } from "./useProfileSettings";
import { usePlatformModels } from "./usePlatformModels";
import { useEvaluationDashboard } from "./useEvaluationDashboard";
import { useRagEntryGateProps } from "./useRagEntryGateProps";
import { useResultWorkspace } from "./useResultWorkspace";
import { useSearchMode } from "./useSearchMode";
import { useTrainingJobs } from "./useTrainingJobs";
export function useRagAppController() {
  const { isAuthenticated, authChecked, authUser, authError, retryAuth, markLoggedIn, logoutAuth } =
    useAuth();
  const authScopeKey = isAuthenticated ? authUser?.username ?? "" : "";
  const [appMode, setAppMode] = useState<AppMode>("agent");
  const [query, setQuery] = useState("");
  const [slabWidthMin, setSlabWidthMin] = useState(0);
  const [slabWidthMax, setSlabWidthMax] = useState(99999);
  const [slabThicknessMin, setSlabThicknessMin] = useState(0);
  const [slabThicknessMax, setSlabThicknessMax] = useState(99999);
  const [yieldRp02Min, setYieldRp02Min] = useState(0);
  const [yieldRp02Max, setYieldRp02Max] = useState(99999);
  const [tensileStrengthMin, setTensileStrengthMin] = useState(0);
  const [tensileStrengthMax, setTensileStrengthMax] = useState(99999);
  const [elongationMin, setElongationMin] = useState(0);
  const [elongationMax, setElongationMax] = useState(99999);
  const [austenitizingTempMin, setAustenitizingTempMin] = useState(0);
  const [austenitizingTempMax, setAustenitizingTempMax] = useState(99999);
  const [austenitizingTimeMin, setAustenitizingTimeMin] = useState(0);
  const [austenitizingTimeMax, setAustenitizingTimeMax] = useState(99999);
  const [temperingTempMin, setTemperingTempMin] = useState(0);
  const [temperingTempMax, setTemperingTempMax] = useState(99999);
  const [temperingTimeMin, setTemperingTimeMin] = useState(0);
  const [temperingTimeMax, setTemperingTimeMax] = useState(99999);
  const [yieldRp02Value, setYieldRp02Value] = useState<number | "">("");
  const [tensileStrengthValue, setTensileStrengthValue] = useState<number | "">("");
  const [elongationValue, setElongationValue] = useState<number | "">("");
  const [topK, setTopK] = useState(10);
  const [includeProduction, setIncludeProduction] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<SearchResponse | null>(null);
  const [selectedMaterial, setSelectedMaterial] = useState<ComputeMaterialKey>("wear_resistant");
  const advancedFilters = useAdvancedSteelFilters({
    data,
    onApply: () => {
      pendingFilterSearchRef.current = true;
    },
  });
  const { steelMark, steelGrade } = advancedFilters;
  const [activeTab, setActiveTab] = useState<TabId>("literature");
  const resultPaneRef = useRef<HTMLDivElement>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);
  const [exportingScheme, setExportingScheme] = useState(false);
  const [isAgentMode, setIsAgentMode] = useState(true);
  const [agentLoading, setAgentLoading] = useState(false);
  const [agentStreaming, setAgentStreaming] = useState(false);
  const [agentError, setAgentError] = useState("");
  const [agentProgress, setAgentProgress] = useState<AgentProgressState>(initialAgentProgress);
  const [agentScrollToBottomKey, setAgentScrollToBottomKey] = useState(0);
  // The chat model is an account-level choice shared by every conversation.
  const [agentChatModel, setAgentChatModel] = useState<{ id: string; name: string }>({ id: "", name: "" });
  const activeSessionIdRef = useRef("");
  const agentSessionRuntimeRef = useRef<AgentSessionRuntimeStore>(new Map());
  useEffect(() => {
    clearAgentSessionRuntimeSnapshots(agentSessionRuntimeRef.current, { abort: true });
    // Do not clear activeSessionIdRef here: attachment polling keys off it, and
    // wiping the ref while agentSessionId state remains leaves chips stuck on “解析中”.
    setData(null);
    setQuery("");
    setIncludeProduction(false);
    setActiveTab("literature");
    setShowFilters(false);
    setLightboxSrc(null);
    setYieldRp02Value("");
    setTensileStrengthValue("");
    setElongationValue("");
    setAgentError("");
    setAgentProgress(initialAgentProgress);
  }, [authScopeKey, agentSessionRuntimeRef]);
  const {
    isAIMode,
    setIsAIMode,
    isCompositionMode,
    setIsCompositionMode,
    isCoilMatchMode,
    setIsCoilMatchMode,
    coilMatchResults,
    setCoilMatchResults,
    coilMatchLoading,
    coilMatchError,
    setCoilMatchError,
    aiAnswer,
    setAiAnswer,
    resultView,
    setResultView,
    isStreaming,
    isProductionAI,
    aiAnswerRef,
    abortControllerRef,
    pendingFilterSearchRef,
    adviceMode,
    adviceModeEnabled,
    stopAIStreaming,
    handleAIModeToggle,
    handleCompositionModeToggle,
    handleCoilMatchModeToggle,
    handleSearch,
  } = useSearchMode({
    query,
    slabWidthMin,
    slabWidthMax,
    slabThicknessMin,
    slabThicknessMax,
    yieldRp02Min,
    yieldRp02Max,
    tensileStrengthMin,
    tensileStrengthMax,
    elongationMin,
    elongationMax,
    austenitizingTempMin,
    austenitizingTempMax,
    austenitizingTimeMin,
    austenitizingTimeMax,
    temperingTempMin,
    temperingTempMax,
    temperingTimeMin,
    temperingTimeMax,
    yieldRp02Value,
    tensileStrengthValue,
    elongationValue,
    topK,
    includeProduction,
    setIncludeProduction,
    loading,
    setLoading,
    setData,
    steelMark,
    steelGrade,
    setActiveTab,
    setAgentLoading,
    setAgentStreaming,
    setAgentProgress,
    material: selectedMaterial,
  });
  const resultWorkspace = useResultWorkspace({
    authScopeKey,
    data,
    query,
    includeProduction,
    adviceMode,
    adviceModeEnabled,
    resultView,
    isAIMode,
    activeTab,
    setActiveTab,
    resultPaneRef,
    slabWidthMin,
    slabWidthMax,
    slabThicknessMin,
    slabThicknessMax,
    yieldRp02Min,
    yieldRp02Max,
    tensileStrengthMin,
    tensileStrengthMax,
    elongationMin,
    elongationMax,
    austenitizingTempMin,
    austenitizingTempMax,
    austenitizingTimeMin,
    austenitizingTimeMax,
    temperingTempMin,
    temperingTempMax,
    temperingTimeMin,
    temperingTimeMax,
    yieldRp02Value,
    tensileStrengthValue,
    elongationValue,
    steelMark,
    steelGrade,
    setSlabWidthMin,
    setSlabWidthMax,
    setSlabThicknessMin,
    setSlabThicknessMax,
    setYieldRp02Min,
    setYieldRp02Max,
    setTensileStrengthMin,
    setTensileStrengthMax,
    setElongationMin,
    setElongationMax,
    setAustenitizingTempMin,
    setAustenitizingTempMax,
    setAustenitizingTimeMin,
    setAustenitizingTimeMax,
    setTemperingTempMin,
    setTemperingTempMax,
    setTemperingTimeMin,
    setTemperingTimeMax,
    material: selectedMaterial,
  });
  const profileSettings = useProfileSettings({ authChecked, isAuthenticated, authUser, onBeforeOpenProfile: () => { setAgentRecentChatsOpen(false); setAgentHistorySearchOpen(false); } });
  const evaluationDashboard = useEvaluationDashboard(isAuthenticated && profileSettings.isSecurityAdmin);
  useEffect(() => { setSelectedMaterial(profileSettings.computeMaterialConfig.material); }, [profileSettings.computeMaterialConfig.material]);
  const previousMaterialRef = useRef<ComputeMaterialKey>(selectedMaterial);
  useEffect(() => { if (previousMaterialRef.current === selectedMaterial) return; previousMaterialRef.current = selectedMaterial; setData(null); setIncludeProduction(false); setActiveTab("literature"); }, [selectedMaterial]);
  const conversations = useAgentConversations({
    authChecked,
    isAuthenticated,
    authUserKey: authUser?.username ?? "",
    agentLoading,
    setAgentLoading,
    setAgentStreaming,
    activeSessionIdRef,
    agentSessionRuntimeRef,
    abortControllerRef,
    setAgentProgress,
    setAgentError,
    setQuery,
    setAgentScrollToBottomKey,
  });

  const {
    agentSessionId,
    selectedMemberId, selectMember,
    agentChatMode, selectAgentChatMode,
    setAgentSessionId,
    agentMessages,
    setAgentMessages,
    agentResponse,
    setAgentResponse,
    agentConversations,
    setAgentConversations,
    agentHistorySearchOpen,
    setAgentHistorySearchOpen,
    agentHistorySearch,
    setAgentHistorySearch,
    agentRecentChatsOpen,
    setAgentRecentChatsOpen,
    agentModelMenuOpen,
    setAgentModelMenuOpen,
    agentConversationSyncError,
    restoredAttachments,
    setAgentConversationSyncError,
    agentConversationMenuId,
    setAgentConversationMenuId,
    renamingConversationId,
    setRenamingConversationId,
    renamingConversationTitle,
    setRenamingConversationTitle,
    copiedAgentMessageIndex,
    setCopiedAgentMessageIndex,
    editingAgentMessageIndex,
    editingAgentMessageText,
    setEditingAgentMessageText,
    agentSidebarCollapsed,
    setAgentSidebarCollapsed,
    persistAgentConversation,
    startNewAgentConversation,
    selectAgentConversation,
    toggleAgentConversationPin,
    deleteAgentConversation,
    removeConversationBySessionId,
    beginRenameAgentConversation,
    commitRenameAgentConversation,
    shareAgentConversation,
    beginEditAgentMessage,
    cancelEditAgentMessage,
    forkAgentConversation,
  } = conversations;
  useLayoutEffect(() => {
    if (isNarrowAgentViewport()) {
      setAgentSidebarCollapsed(true);
    }
  }, [isAgentMode, setAgentSidebarCollapsed]);

  const collapseAgentSidebarOnMobile = useCallback(() => {
    if (isNarrowAgentViewport()) {
      setAgentSidebarCollapsed(true);
    }
  }, [setAgentSidebarCollapsed]);

  const agentChatModelStorageKey = authScopeKey ? `steel_agent_chat_model_${authScopeKey}` : "";
  // Read before paint so the model chip never paints the account default first.
  useLayoutEffect(() => {
    try {
      const parsed = JSON.parse(window.localStorage.getItem(agentChatModelStorageKey) || "{}");
      setAgentChatModel({
        id: typeof parsed.id === "string" ? parsed.id : "",
        name: typeof parsed.name === "string" ? parsed.name : "",
      });
    } catch {
      setAgentChatModel({ id: "", name: "" });
    }
  }, [agentChatModelStorageKey]);
  useEffect(() => {
    if (!authChecked || !isAuthenticated) return;
    let cancelled = false;
    fetchAgentChatModelSetting().then(id => {
      if (!cancelled && id) setAgentChatModel(previous => previous.id === id ? previous : { id, name: "" });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [authChecked, isAuthenticated]);
  const agentScroll = useAgentScroll({
    isAgentMode,
    agentMessages,
    agentLoading,
    agentStreaming,
    agentProgress,
    agentScrollToBottomKey,
  });
  const {
    activeLlmConfig,
    availableChatModels,
    chatModelsLoaded,
    currentChatProvider,
    currentChatBaseUrl,
    currentChatModelName,
    profileInfo,
    setProfileError,
    setProfileInfo,
  } = profileSettings;
  const sessionModelKey = agentChatModel.id;
  const legacyChatModel = availableChatModels.find(model => (
    !model.profile_id && model.model_name === currentChatModelName
  ));
  const defaultChatModel = availableChatModels.find(model => (
    model.model_name === currentChatModelName && model.base_url === currentChatBaseUrl
  )) || legacyChatModel || availableChatModels[0];
  const sessionChatModel = availableChatModels.find(model => model.id === sessionModelKey)
    || availableChatModels.find(model => model.model_name === sessionModelKey);
  // A stored selection the profile list has not loaded yet must not paint as the account default.
  const modelSelectionPending = Boolean(sessionModelKey) && !sessionChatModel && !chatModelsLoaded;
  const selectedChatModel = sessionChatModel || defaultChatModel;
  const selectedChatModelName = selectedChatModel?.model_name || selectedChatModel?.name || currentChatModelName;
  const selectedChatProvider = selectedChatModel?.provider || currentChatProvider;
  const selectedChatBaseUrl = selectedChatModel?.base_url || currentChatBaseUrl;
  const selectedChatModelProfileId = selectedChatModel?.profile_id || "";
  const selectedChatModelHasApiKey = selectedChatModel?.api_key_configured
    ?? Boolean(activeLlmConfig?.api_key_configured);
  const selectedModelDisplayName = sessionChatModel?.name
    || (modelSelectionPending ? agentChatModel.name || "模型" : selectedChatModel?.name)
    || selectedChatModelName || "模型";
  useEffect(() => {
    const name = sessionChatModel?.name;
    if (!sessionChatModel || !name || agentChatModel.id !== sessionChatModel.id || agentChatModel.name === name) return;
    const next = { id: agentChatModel.id, name };
    setAgentChatModel(next);
    try { window.localStorage.setItem(agentChatModelStorageKey, JSON.stringify(next)); } catch { /* storage may be unavailable */ }
  }, [agentChatModel, agentChatModelStorageKey, sessionChatModel?.id, sessionChatModel?.name]);
  const handleSwitchAgentModel = useCallback((modelId: string) => {
    const nextModel = modelId.trim();
    if (!nextModel) return;
    const next = { id: nextModel, name: availableChatModels.find(model => model.id === nextModel)?.name || "" };
    setAgentChatModel(next);
    try { window.localStorage.setItem(agentChatModelStorageKey, JSON.stringify(next)); } catch { /* storage may be unavailable */ }
    saveAgentChatModelSetting(nextModel).catch(() => {});
  }, [availableChatModels, agentChatModelStorageKey]);
  const handleStartNewAgentConversation = useCallback(() => {
    startNewAgentConversation();
  }, [startNewAgentConversation]);
  const labService = useLabServiceStatus();
  const {
    labServiceStatus,
    labServiceLoading,
    labServiceCheckedRef,
    refreshLabServiceStatus,
  } = labService;
  const [showTraining, setShowTraining] = useState(false); const [showRag, setShowRag] = useState(false);
  const [trainingEntrySource, setTrainingEntrySource] = useState<'main' | 'optimizer'>('main');
  const literatureUpload = useLiteratureUpload(authScopeKey);
  const trainingJobs = useTrainingJobs(showTraining, selectedMaterial);
  const optimizationState = useOptimizationState({
    data,
    setData,
    yieldRp02Value,
    tensileStrengthValue,
    elongationValue,
    material: selectedMaterial,
  });
  const {
    optimizerComposition,
    optimizeMaxiter,
    optimizePopsize,
    optimizeAlgorithm,
  } = optimizationState;
  const handleLogout = useCallback(async () => {
    const runId = agentResponse?.run_id;
    if (runId && (agentLoading || agentStreaming)) {
      void cancelAgentRun(runId).catch(() => undefined);
    }
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeSessionIdRef.current = "";
    await logoutAuth();
    setProfileInfo(null);
    setAppMode("select");
    setShowRag(false);
    setAgentSessionId("");
    setAgentMessages([]);
    setAgentResponse(null);
    setAgentConversations([]);
    setAgentLoading(false);
    setAgentStreaming(false);
    setAgentError("");
    setQuery("");
    setAgentProgress(initialAgentProgress);
  }, [
    abortControllerRef,
    agentLoading,
    agentResponse,
    agentStreaming,
    logoutAuth,
    setAgentConversations,
    setAgentError,
    setAgentLoading,
    setAgentMessages,
    setAgentProgress,
    setAgentResponse,
    setAgentSessionId,
    setAgentStreaming,
    setAppMode,
    setProfileInfo,
    setQuery,
  ]);
  const agentRuntime = useAgentRuntime({
    agentChatMode, selectAgentChatMode,
    selectedMemberId,
    query,
    setQuery,
    agentSessionId,
    setAgentSessionId,
    agentMessages,
    restoredAttachments,
    setAgentMessages,
    agentResponse,
    setAgentResponse,
    agentLoading,
    setAgentLoading,
    agentStreaming,
    setAgentStreaming,
    setAgentScrollToBottomKey,
    activeSessionIdRef,
    agentSessionRuntimeRef,
    setAgentError,
    agentProgress,
    setAgentProgress,
    setAgentModelMenuOpen,
    setCopiedAgentMessageIndex,
    editingAgentMessageIndex,
    editingAgentMessageText,
    cancelEditAgentMessage,
    persistAgentConversation,
    removeConversationBySessionId,
    abortControllerRef,
    yieldRp02Min,
    yieldRp02Max,
    tensileStrengthMin,
    tensileStrengthMax,
    elongationMin,
    elongationMax,
    optimizerComposition,
    data,
    optimizeMaxiter,
    optimizePopsize,
    optimizeAlgorithm,
    activeLlmConfig,
    profileInfo,
    currentChatProvider: selectedChatProvider,
    currentChatBaseUrl: selectedChatBaseUrl,
    currentChatModelName: selectedChatModelName,
    currentChatModelProfileId: selectedChatModelProfileId,
    currentChatModelHasApiKey: selectedChatModelHasApiKey,
  });
  useEffect(() => {
    if (isAgentMode && !labServiceCheckedRef.current && !labServiceLoading) {
      void refreshLabServiceStatus({ quiet: true });
    }
  }, [isAgentMode, labServiceLoading, labServiceStatus, refreshLabServiceStatus]);
  const { shouldShowEntryGate, entryGateProps } = useRagEntryGateProps({
    authChecked,
    authError, retryAuth,
    isAuthenticated,
    appMode,
    markLoggedIn,
    handleLogout,
    setProfileInfo,
    setAppMode,
    setIsAgentMode,
    setQuery,
    setIsAIMode,
    setIsCompositionMode,
    setIsCoilMatchMode,
    setData,
    setCoilMatchResults,
    setCoilMatchError,
  });
  const memberState = useAgentMembers(isAuthenticated ? authUser?.username ?? "" : "");
  const { platformModels } = usePlatformModels(isAuthenticated);
  const shellProps = {
    agentChatMode, selectAgentChatMode,
    memberState, selectedMemberId, selectMember,
    platformModels,
    lightboxSrc,
    setLightboxSrc,
    ...advancedFilters,
    isAgentMode,
    authUser,
    ...profileSettings,
    currentChatModelName: selectedChatModelName,
    currentChatModelId: selectedChatModel?.id || "",
    activeModelDisplayName: selectedModelDisplayName,
    currentChatModelProfileId: selectedChatModelProfileId,
    switchAgentModel: handleSwitchAgentModel,
    evaluationDashboard,
    agentSidebarCollapsed,
    agentRecentChatsOpen,
    agentConversationSyncError,
    agentHistoryLoading: conversations.agentHistoryLoading,
    agentSessionLoading: conversations.agentSessionLoading,
    agentConversations,
    filteredAgentConversations: conversations.filteredAgentConversations,
    agentSessionId,
    renamingConversationId,
    renamingConversationTitle,
    agentConversationMenuId,
    setRenamingConversationTitle,
    setAgentSidebarCollapsed,
    startNewAgentConversation: handleStartNewAgentConversation,
    setAgentRecentChatsOpen,
    setAgentHistorySearchOpen,
    selectAgentConversation,
    toggleAgentConversationPin,
    beginRenameAgentConversation,
    shareAgentConversation,
    deleteAgentConversation,
    setAgentConversationMenuId,
    commitRenameAgentConversation,
    agentModelMenuOpen,
    setAgentModelMenuOpen,
    isStreaming,
    ...agentScroll,
    agentMessages,
    agentResponse,
    agentLoading,
    agentStreaming,
    agentError,
    agentProgress,
    query,
    setQuery,
    ...agentRuntime,
    beginEditAgentMessage,
    forkAgentConversation,
    cancelEditAgentMessage,
    editingAgentMessageIndex,
    editingAgentMessageText,
    setEditingAgentMessageText,
    copiedAgentMessageIndex,
    setAppMode,
    onSwitchRetrieval: () => {
      entryGateProps.onSelectRetrieval();
      collapseAgentSidebarOnMobile();
    },
    onSwitchAgent: () => {
      entryGateProps.onSelectAgent();
      collapseAgentSidebarOnMobile();
    },
    handleLogout,
    ...resultWorkspace,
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
    showFilters,
    setShowFilters,
    ...labService,
    activeTab,
    resultPaneRef,
    setActiveTab,
    ...optimizationState,
    exportingScheme,
    setExportingScheme,
    showTraining,
    setShowTraining,
    showRag,
    setShowRag,
    trainingEntrySource,
    setTrainingEntrySource,
    ...trainingJobs,
    ...literatureUpload,
    agentHistorySearchOpen,
    agentHistorySearch,
    historySearchResult: conversations.historySearchResult,
    setAgentHistorySearch,
    recentAgentConversations: conversations.recentAgentConversations,
    adviceModeEnabled,
    yieldRp02Value, setYieldRp02Value,
    tensileStrengthValue, setTensileStrengthValue,
    elongationValue, setElongationValue,
    slabWidthMin, setSlabWidthMin,
    slabWidthMax, setSlabWidthMax,
    slabThicknessMin, setSlabThicknessMin,
    slabThicknessMax, setSlabThicknessMax,
    yieldRp02Min, setYieldRp02Min,
    yieldRp02Max, setYieldRp02Max,
    tensileStrengthMin, setTensileStrengthMin,
    tensileStrengthMax, setTensileStrengthMax,
    elongationMin, setElongationMin,
    elongationMax, setElongationMax,
    austenitizingTempMin, setAustenitizingTempMin,
    austenitizingTempMax, setAustenitizingTempMax,
    austenitizingTimeMin, setAustenitizingTimeMin,
    austenitizingTimeMax, setAustenitizingTimeMax,
    temperingTempMin, setTemperingTempMin,
    temperingTempMax, setTemperingTempMax,
    temperingTimeMin, setTemperingTimeMin,
    temperingTimeMax, setTemperingTimeMax,
    material: selectedMaterial,
    handleSearch,
    steelMark,
    steelGrade,
    aiAnswerRef,
    setProfileError,
    setRenamingConversationId,
  };
  return { shouldShowEntryGate, entryGateProps, shellProps };
}
