import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { AuthUserInfo } from "../LoginPage";
import type { LLMModelInfo } from "../types/llm";
import type {
  AuthSecurityConfigInfo,
  CaptchaAdminConfigInfo,
  CaptchaProviderValue,
  ComputeMaterialConfigInfo,
  EmailSmtpConfigInfo,
  KnowledgeBaseSecurityConfigInfo,
  LLMConfigInfo,
  MinerUProcessingConfigInfo,
  ParserEngineConfigInfo,
  ParserEngineId,
  ParserEnginesConfigInfo,
  MinerUUsageInfo,
  QueryEnhancementConfigInfo,
  RetrievalModelsConfigInfo,
  TurnstileAdminConfigInfo,
  UserProfileInfo,
  UserProfileStatsInfo,
} from "../types/rag";
import {
  getAuthSecurityAdminConfig,
  getCaptchaAdminConfig,
  getComputeMaterialAdminConfig,
  getEmailSmtpAdminConfig,
  getKnowledgeBaseSecurityAdminConfig,
  getMinerUProcessingAdminConfig,
  getParserEnginesAdminConfig,
  getMinerUUsageAdminStatus,
  getRetrievalModelsAdminConfig,
  getTurnstileAdminConfig,
  getUserLlmConfig,
  getUserProfile,
  getUserProfileStats,
  postUserLlmModels,
  saveAuthSecurityAdminConfig as saveAuthSecurityAdminConfigRequest,
  saveCaptchaAdminConfig as saveCaptchaAdminConfigRequest,
  saveComputeMaterialAdminConfig as saveComputeMaterialAdminConfigRequest,
  saveEmailSmtpAdminConfig as saveEmailSmtpAdminConfigRequest,
  saveKnowledgeBaseSecurityAdminConfig as saveKnowledgeBaseSecurityAdminConfigRequest,
  saveMinerUProcessingAdminConfig as saveMinerUProcessingAdminConfigRequest,
  saveParserEngineAdminConfig,
  checkParserEngineAdminConfig,
  saveRetrievalModelsAdminConfig as saveRetrievalModelsAdminConfigRequest,
  saveTurnstileAdminConfig as saveTurnstileAdminConfigRequest,
  saveUserLlmConfig as saveUserLlmConfigRequest,
  writeCachedAvatarVersion,
} from "../services/user";
import { useChatModelProfiles } from "./useChatModelProfiles";
import {
  DEFAULT_LLM_MODELS,
  LLM_MODEL_CACHE_TTL_MS,
  sortDoubaoModelsByDate,
} from "../services/llmModels";
import {
  DEFAULT_QUERY_ENHANCEMENT_CONFIG,
  useQueryEnhancementAdmin,
} from "./useQueryEnhancementAdmin";

type ProfileTab = "general" | "memory" | "account" | "model" | "skills" | "registration" | "email" | "knowledge" | "infrastructure" | "parser" | "compute" | "captcha";

interface UseProfileSettingsArgs {
  authChecked: boolean;
  isAuthenticated: boolean;
  authUser: AuthUserInfo | null;
  onBeforeOpenProfile?: () => void;
}

export interface UseProfileSettingsResult {
  showProfileCenter: boolean;
  setShowProfileCenter: Dispatch<SetStateAction<boolean>>;
  profileInfo: UserProfileInfo | null;
  setProfileInfo: Dispatch<SetStateAction<UserProfileInfo | null>>;
  profileSaving: boolean;
  securitySaving: boolean;
  profileError: string;
  setProfileError: Dispatch<SetStateAction<string>>;
  profileTab: ProfileTab;
  setProfileTab: Dispatch<SetStateAction<ProfileTab>>;
  llmProvider: string;
  setLlmProvider: Dispatch<SetStateAction<string>>;
  llmBaseUrl: string;
  setLlmBaseUrl: Dispatch<SetStateAction<string>>;
  llmModelName: string;
  setLlmModelName: Dispatch<SetStateAction<string>>;
  llmApiKey: string;
  setLlmApiKey: Dispatch<SetStateAction<string>>;
  llmDisplayName: string;
  setLlmDisplayName: Dispatch<SetStateAction<string>>;
  customProviderNames: Record<string, string>;
  activeLlmConfig: LLMConfigInfo | null;
  llmModels: LLMModelInfo[];
  setLlmModels: Dispatch<SetStateAction<LLMModelInfo[]>>;
  llmModelsLoading: boolean;
  llmModelsNote: string;
  turnstileConfig: TurnstileAdminConfigInfo | null;
  turnstileEnabled: boolean;
  setTurnstileEnabled: Dispatch<SetStateAction<boolean>>;
  turnstileSiteKey: string;
  setTurnstileSiteKey: Dispatch<SetStateAction<string>>;
  turnstileSecretKey: string;
  setTurnstileSecretKey: Dispatch<SetStateAction<string>>;
  turnstileSaving: boolean;
  captchaConfig: CaptchaAdminConfigInfo | null;
  captchaProvider: CaptchaProviderValue;
  setCaptchaProvider: Dispatch<SetStateAction<CaptchaProviderValue>>;
  geetestCaptchaId: string;
  setGeetestCaptchaId: Dispatch<SetStateAction<string>>;
  geetestPrivateKey: string;
  setGeetestPrivateKey: Dispatch<SetStateAction<string>>;
  saveCaptchaAdminConfig: (next?: { provider?: CaptchaProviderValue }) => Promise<void>;
  authSecurityConfig: AuthSecurityConfigInfo;
  setAuthSecurityConfig: Dispatch<SetStateAction<AuthSecurityConfigInfo>>;
  emailSmtpConfig: EmailSmtpConfigInfo;
  setEmailSmtpConfig: Dispatch<SetStateAction<EmailSmtpConfigInfo>>;
  emailSmtpPassword: string;
  setEmailSmtpPassword: Dispatch<SetStateAction<string>>;
  knowledgeBaseSecurityConfig: KnowledgeBaseSecurityConfigInfo;
  setKnowledgeBaseSecurityConfig: Dispatch<SetStateAction<KnowledgeBaseSecurityConfigInfo>>;
  queryEnhancementConfig: QueryEnhancementConfigInfo;
  setQueryEnhancementConfig: Dispatch<SetStateAction<QueryEnhancementConfigInfo>>;
  mineruProcessingConfig: MinerUProcessingConfigInfo;
  parserEnginesConfig: ParserEnginesConfigInfo;
  parserEngineApiKeys: Record<ParserEngineId, string>;
  setParserEngineApiKeys: Dispatch<SetStateAction<Record<ParserEngineId, string>>>;
  setMineruProcessingConfig: Dispatch<SetStateAction<MinerUProcessingConfigInfo>>;
  mineruUsage: MinerUUsageInfo | null;
  mineruApiKey: string;
  setMineruApiKey: Dispatch<SetStateAction<string>>;
  retrievalModelsConfig: RetrievalModelsConfigInfo;
  setRetrievalModelsConfig: Dispatch<SetStateAction<RetrievalModelsConfigInfo>>;
  retrievalApiKey: string;
  setRetrievalApiKey: Dispatch<SetStateAction<string>>;
  computeMaterialConfig: ComputeMaterialConfigInfo;
  setComputeMaterialConfig: Dispatch<SetStateAction<ComputeMaterialConfigInfo>>;
  profileUsername: string;
  profileInitial: string;
  isSecurityAdmin: boolean;
  isComputeAdmin: boolean;
  llmDraftDirty: boolean;
  currentChatProvider: string;
  currentChatBaseUrl: string;
  currentChatModelName: string;
  activeModelDisplayName: string;
  availableChatModels: LLMModelInfo[];
  chatModelsLoaded: boolean;
  profileLlmModels: LLMModelInfo[];
  loadLlmModels: (provider: string, baseUrl: string, apiKey?: string, options?: { force?: boolean; quiet?: boolean }) => Promise<void>;
  loadLlmConfig: (provider: string) => Promise<LLMConfigInfo>;
  openProfileCenter: () => Promise<void>;
  saveProfileLlmConfig: () => Promise<void>;
  saveTurnstileAdminConfig: (next?: { enabled?: boolean; site_key?: string; secret_key?: string }) => Promise<void>;
  saveAuthSecurityConfig: (next?: AuthSecurityConfigInfo) => Promise<void>;
  saveEmailSmtpConfig: () => Promise<void>;
  saveKnowledgeBaseSecurityConfig: (next?: KnowledgeBaseSecurityConfigInfo) => Promise<void>;
  saveQueryEnhancementConfig: (next?: QueryEnhancementConfigInfo) => Promise<void>;
  saveMineruProcessingConfig: (next?: MinerUProcessingConfigInfo, apiKey?: string) => Promise<void>;
  loadParserEnginesConfig: () => Promise<ParserEnginesConfigInfo>;
  saveParserEngineConfig: (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => Promise<void>;
  checkParserEngineConfig: (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => Promise<void>;
  saveRetrievalModelsConfig: (next?: RetrievalModelsConfigInfo, apiKey?: string) => Promise<void>;
  saveComputeMaterialConfig: (next?: ComputeMaterialConfigInfo) => Promise<void>;
  switchAgentModel: (modelName: string) => Promise<void>;
}

export function useProfileSettings({
  authChecked,
  isAuthenticated,
  authUser,
  onBeforeOpenProfile,
}: UseProfileSettingsArgs): UseProfileSettingsResult {
  const [showProfileCenter, setShowProfileCenter] = useState(false);
  const [profileInfo, setProfileInfo] = useState<UserProfileInfo | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [securitySaving, setSecuritySaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileTab, setProfileTab] = useState<ProfileTab>("general");
  const [llmProvider, setLlmProvider] = useState("deepseek");
  const [llmBaseUrl, setLlmBaseUrl] = useState("");
  const [llmModelName, setLlmModelName] = useState("");
  const [llmApiKey, setLlmApiKey] = useState("");
  const [llmDisplayName, setLlmDisplayName] = useState("");
  const [customProviderNames, setCustomProviderNames] = useState<Record<string, string>>({});
  const [activeLlmConfig, setActiveLlmConfig] = useState<LLMConfigInfo | null>(null);
  const { models: chatModelProfiles, defaultContextWindow, loaded: chatModelsLoaded, reload: loadChatModelProfiles } = useChatModelProfiles(
    authChecked && isAuthenticated ? authUser?.username ?? "authenticated" : null,
    activeLlmConfig,
  );
  const [llmModels, setLlmModels] = useState<LLMModelInfo[]>([]);
  const [llmModelsLoading, setLlmModelsLoading] = useState(false);
  const [llmModelsNote, setLlmModelsNote] = useState("");
  const llmModelsCacheRef = useRef<Record<string, { at: number; models: LLMModelInfo[]; source: string; error?: string }>>({});
  const agentModelSwitchSeqRef = useRef(0);
  const [turnstileConfig, setTurnstileConfig] = useState<TurnstileAdminConfigInfo | null>(null);
  const [turnstileEnabled, setTurnstileEnabled] = useState(false);
  const [turnstileSiteKey, setTurnstileSiteKey] = useState("");
  const [turnstileSecretKey, setTurnstileSecretKey] = useState("");
  const [turnstileSaving, setTurnstileSaving] = useState(false);
  const [captchaConfig, setCaptchaConfig] = useState<CaptchaAdminConfigInfo | null>(null);
  const [captchaProvider, setCaptchaProvider] = useState<CaptchaProviderValue>("none");
  const [geetestCaptchaId, setGeetestCaptchaId] = useState("");
  const [geetestPrivateKey, setGeetestPrivateKey] = useState("");
  const [authSecurityConfig, setAuthSecurityConfig] = useState<AuthSecurityConfigInfo>({
    registration_enabled: true,
    email_verify_enabled: true,
    password_reset_enabled: true,
    frontend_url: "",
  });
  const [knowledgeBaseSecurityConfig, setKnowledgeBaseSecurityConfig] = useState<KnowledgeBaseSecurityConfigInfo>({
    shared_enabled: false,
  });
  const [emailSmtpConfig, setEmailSmtpConfig] = useState<EmailSmtpConfigInfo>({
    host: "",
    port: 465,
    username: "",
    from_email: "",
    from_name: "钢铁智能体",
    use_tls: true,
    password_configured: false,
    password_preview: "",
  });
  const [emailSmtpPassword, setEmailSmtpPassword] = useState("");
  const {
    queryEnhancementConfig,
    setQueryEnhancementConfig,
    loadQueryEnhancementConfig,
    saveQueryEnhancementConfig,
  } = useQueryEnhancementAdmin({ setSecuritySaving, setProfileError });
  const [mineruProcessingConfig, setMineruProcessingConfig] = useState<MinerUProcessingConfigInfo>({
    provider_mode: "cloud_only",
    api_base: "https://mineru.net",
    model_version: "vlm",
    batch_size: 50,
    file_is_ocr: true,
    enable_formula: true,
    enable_table: true,
    api_key_configured: false,
    api_key_preview: "",
  });
  const [mineruUsage, setMineruUsage] = useState<MinerUUsageInfo | null>(null);
  const [mineruApiKey, setMineruApiKey] = useState("");
  const [parserEnginesConfig, setParserEnginesConfig] = useState<ParserEnginesConfigInfo>({ engines: [] });
  const [parserEngineApiKeys, setParserEngineApiKeys] = useState<Record<ParserEngineId, string>>({ mineru_cloud: "", paddleocr_vl_cloud: "" });
  const [retrievalModelsConfig, setRetrievalModelsConfig] = useState<RetrievalModelsConfigInfo>({
    provider_mode: "cloud_only",
    api_base: "https://api.siliconflow.cn",
    embedding_model: "BAAI/bge-m3",
    rerank_model: "BAAI/bge-reranker-v2-m3",
    api_key_configured: false,
    api_key_preview: "",
  });
  const [retrievalApiKey, setRetrievalApiKey] = useState("");
  const [computeMaterialConfig, setComputeMaterialConfig] = useState<ComputeMaterialConfigInfo>({
    material: "wear_resistant",
    label: "耐磨钢",
    supported_materials: [
      { key: "wear_resistant", label: "耐磨钢" },
      { key: "nb_microalloy", label: "Nb微合金钢" },
    ],
  });

  const profileUsername = profileInfo?.username?.trim() || authUser?.username?.trim() || "用户";
  const profileInitial = profileUsername.slice(0, 1).toUpperCase() || "D";
  // Security admin UI: any role=admin. Backend may further restrict via SECURITY_ADMIN_USERNAMES.
  const isSecurityAdmin = String(authUser?.role || "").toLowerCase() === "admin";
  const isComputeAdmin = isSecurityAdmin;

  // 登录后立即拉一次 profile（含 avatar_version），避免侧栏头像要等到打开设置才出现。
  useEffect(() => {
    if (!authChecked || !isAuthenticated) {
      setProfileInfo(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const profileResp = await getUserProfile();
        if (!profileResp.ok || cancelled) return;
        const profileJson = await profileResp.json() as UserProfileInfo;
        if (cancelled) return;
        writeCachedAvatarVersion(profileJson.username || authUser?.username, profileJson.avatar_version ?? null);
        setProfileInfo(prev => (prev ? {
          ...profileJson,
          stats: prev.stats ?? profileJson.stats,
          traffic: prev.traffic ?? profileJson.traffic,
          llm: prev.llm ?? profileJson.llm,
        } : profileJson));
      } catch {
        // 侧栏头像预取失败时保留字母回退，不打断主流程。
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authChecked, isAuthenticated, authUser?.username]);
  const llmDraftDirty = Boolean(activeLlmConfig) && (
    llmProvider !== (activeLlmConfig?.provider || "") ||
    llmBaseUrl !== (activeLlmConfig?.base_url || "") ||
    llmModelName !== (activeLlmConfig?.model_name || "") ||
    llmDisplayName !== (activeLlmConfig?.display_name || "") ||
    Boolean(llmApiKey.trim())
  );

  const rememberCustomProviderName = useCallback((provider: string, name: string) => {
    if (!provider.startsWith("custom")) return;
    setCustomProviderNames(prev => (prev[provider] === name ? prev : { ...prev, [provider]: name }));
  }, []);

  const loadLlmModels = useCallback(async (provider: string, baseUrl: string, apiKey = "", options?: { force?: boolean; quiet?: boolean }) => {
    const providerKey = provider || "custom";
    const fallback = DEFAULT_LLM_MODELS[providerKey] ?? [];
    const cacheKey = `${providerKey}|${baseUrl || ""}|${apiKey.trim() ? "with-key" : "saved-key"}`;
    const cached = llmModelsCacheRef.current[cacheKey];
    if (!options?.force && cached && Date.now() - cached.at < LLM_MODEL_CACHE_TTL_MS) {
      setLlmModels(cached.models.length ? cached.models : fallback);
      setLlmModelsNote(cached.error && !options?.quiet ? cached.error : "");
      return;
    }
    if (!cached && !options?.quiet) setLlmModels(fallback);
    setLlmModelsLoading(!options?.quiet);
    if (!options?.quiet) setLlmModelsNote("");
    try {
      const resp = await postUserLlmModels({
        provider: providerKey,
        base_url: baseUrl || "",
        api_key: apiKey.trim() || null,
      });
      if (!resp.ok) throw new Error(await resp.text());
      const json: { models?: LLMModelInfo[]; source?: string; error?: string } = await resp.json();
      const models = Array.isArray(json.models) ? json.models : [];
      const nextModels = models.length ? models : fallback;
      llmModelsCacheRef.current[cacheKey] = { at: Date.now(), models: nextModels, source: json.source || "fallback", error: json.error || "" };
      setLlmModels(nextModels);
      setLlmModelsNote(json.error && !options?.quiet ? json.error : "");
    } catch (err: any) {
      llmModelsCacheRef.current[cacheKey] = { at: Date.now(), models: fallback, source: "fallback", error: err.message || String(err) };
      setLlmModels(fallback);
      setLlmModelsNote(options?.quiet ? "" : (err.message || String(err)));
    } finally {
      setLlmModelsLoading(false);
    }
  }, []);

  const loadLlmConfig = useCallback(async (provider: string) => {
    const params = new URLSearchParams({ provider });
    const resp = await getUserLlmConfig(params);
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as LLMConfigInfo;
    rememberCustomProviderName(cfg.provider || provider, cfg.display_name || "");
    return cfg;
  }, [rememberCustomProviderName]);

  const loadCustomProviderNames = useCallback(async () => {
    for (const key of ["custom", "custom2"]) {
      try {
        await loadLlmConfig(key);
      } catch { /* 名称加载失败不影响主流程 */ }
    }
  }, [loadLlmConfig]);

  useEffect(() => {
    if (!authChecked || !isAuthenticated) return;
    let cancelled = false;
    async function loadSavedLlmConfig() {
      try {
        const resp = await getUserLlmConfig();
        if (!resp.ok) throw new Error(await resp.text());
        const llm = await resp.json() as LLMConfigInfo;
        if (cancelled) return;
        setActiveLlmConfig(llm);
        setProfileInfo(prev => prev ? { ...prev, llm } : prev);
        setLlmProvider(llm.provider || "deepseek");
        setLlmBaseUrl(llm.base_url || "");
        setLlmModelName(llm.model_name || "");
        setLlmApiKey("");
        setLlmDisplayName(llm.display_name || "");
        rememberCustomProviderName(llm.provider || "", llm.display_name || "");
        void loadLlmModels(llm.provider || "deepseek", llm.base_url || "", "", { quiet: true });
      } catch (err) {
        console.warn("加载已保存模型配置失败", err);
      }
    }
    void loadSavedLlmConfig();
    return () => {
      cancelled = true;
    };
  }, [authChecked, isAuthenticated, loadLlmModels, rememberCustomProviderName]);

  const loadTurnstileAdminConfig = useCallback(async () => {
    const resp = await getTurnstileAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as TurnstileAdminConfigInfo;
    setTurnstileConfig(cfg);
    setTurnstileEnabled(Boolean(cfg.enabled));
    setTurnstileSiteKey(cfg.site_key || "");
    setTurnstileSecretKey("");
    return cfg;
  }, []);

  const loadCaptchaAdminConfig = useCallback(async () => {
    const resp = await getCaptchaAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as CaptchaAdminConfigInfo;
    setCaptchaConfig(cfg);
    setCaptchaProvider(cfg.provider || "none");
    setTurnstileEnabled(cfg.provider === "turnstile");
    setTurnstileSiteKey(cfg.turnstile_site_key || "");
    setTurnstileSecretKey("");
    setGeetestCaptchaId(cfg.geetest_captcha_id || "");
    setGeetestPrivateKey("");
    return cfg;
  }, []);

  const loadAuthSecurityConfig = useCallback(async () => {
    const resp = await getAuthSecurityAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as AuthSecurityConfigInfo;
    setAuthSecurityConfig({
      registration_enabled: cfg.registration_enabled !== false,
      email_verify_enabled: cfg.email_verify_enabled !== false,
      password_reset_enabled: cfg.password_reset_enabled !== false,
      frontend_url: cfg.frontend_url || "",
    });
    return cfg;
  }, []);

  const loadKnowledgeBaseSecurityConfig = useCallback(async () => {
    const resp = await getKnowledgeBaseSecurityAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as KnowledgeBaseSecurityConfigInfo;
    setKnowledgeBaseSecurityConfig({
      shared_enabled: cfg.shared_enabled === true,
    });
    return cfg;
  }, []);

  const loadMineruProcessingConfig = useCallback(async () => {
    const resp = await getMinerUProcessingAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as MinerUProcessingConfigInfo;
    setMineruProcessingConfig({
      provider_mode: "cloud_only",
      api_base: cfg.api_base || "https://mineru.net",
      model_version: cfg.model_version || "vlm",
      batch_size: cfg.batch_size || 50,
      file_is_ocr: cfg.file_is_ocr !== false,
      enable_formula: cfg.enable_formula !== false,
      enable_table: cfg.enable_table !== false,
      api_key_configured: cfg.api_key_configured === true,
      api_key_preview: cfg.api_key_preview || "",
    });
    setMineruApiKey("");
    return cfg;
  }, []);

  const loadParserEnginesConfig = useCallback(async () => {
    const resp = await getParserEnginesAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as ParserEnginesConfigInfo;
    setParserEnginesConfig({ engines: Array.isArray(cfg.engines) ? cfg.engines : [] });
    setParserEngineApiKeys({ mineru_cloud: "", paddleocr_vl_cloud: "" });
    return cfg;
  }, []);
  const loadMineruUsage = useCallback(async () => {
    const resp = await getMinerUUsageAdminStatus();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as MinerUUsageInfo;
    setMineruUsage(cfg);
    return cfg;
  }, []);

  const loadRetrievalModelsConfig = useCallback(async () => {
    const resp = await getRetrievalModelsAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as RetrievalModelsConfigInfo;
    setRetrievalModelsConfig({
      provider_mode: "cloud_only",
      api_base: cfg.api_base || "https://api.siliconflow.cn",
      embedding_model: cfg.embedding_model || "BAAI/bge-m3",
      rerank_model: cfg.rerank_model || "BAAI/bge-reranker-v2-m3",
      api_key_configured: cfg.api_key_configured === true,
      api_key_preview: cfg.api_key_preview || "",
    });
    setRetrievalApiKey("");
    return cfg;
  }, []);

  const loadEmailSmtpConfig = useCallback(async () => {
    const resp = await getEmailSmtpAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as EmailSmtpConfigInfo;
    setEmailSmtpConfig({
      host: cfg.host || "",
      port: cfg.port || 465,
      username: cfg.username || "",
      from_email: cfg.from_email || cfg.username || "",
      from_name: cfg.from_name || "钢铁智能体",
      use_tls: cfg.use_tls !== false,
      password_configured: cfg.password_configured === true,
      password_preview: cfg.password_preview || "",
    });
    setEmailSmtpPassword("");
    return cfg;
  }, []);

  const loadComputeMaterialConfig = useCallback(async () => {
    const resp = await getComputeMaterialAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as ComputeMaterialConfigInfo;
    setComputeMaterialConfig({
      material: cfg.material === "nb_microalloy" ? "nb_microalloy" : "wear_resistant",
      label: cfg.label || (cfg.material === "nb_microalloy" ? "Nb微合金钢" : "耐磨钢"),
      supported_materials: Array.isArray(cfg.supported_materials) && cfg.supported_materials.length
        ? cfg.supported_materials
        : [
            { key: "wear_resistant", label: "耐磨钢" },
            { key: "nb_microalloy", label: "Nb微合金钢" },
          ],
    });
    return cfg;
  }, []);

  const openProfileCenter = useCallback(async () => {
    onBeforeOpenProfile?.();
    setShowProfileCenter(true);
    setProfileTab("general");
    setProfileError("");
    if (profileInfo) {
      setActiveLlmConfig(profileInfo.llm);
      setLlmProvider(profileInfo.llm.provider || "deepseek");
      setLlmBaseUrl(profileInfo.llm.base_url || "");
      setLlmModelName(profileInfo.llm.model_name || "");
      setLlmApiKey("");
      setLlmDisplayName(profileInfo.llm.display_name || "");
    }
    void loadChatModelProfiles();
    void loadCustomProviderNames();
    try {
      const profileResp = await getUserProfile();
      if (!profileResp.ok) throw new Error(await profileResp.text());
      const profileJson: UserProfileInfo = await profileResp.json();
      let mergedProfile = profileJson;
      try {
        const statsResp = await getUserProfileStats();
        if (statsResp.ok) {
          const statsJson = await statsResp.json() as UserProfileStatsInfo;
          mergedProfile = {
            ...profileJson,
            stats: statsJson.stats || profileJson.stats,
            traffic: statsJson.traffic || profileJson.traffic,
          };
        }
      } catch {
        // 统计刷新失败时保留 profile 接口的稳定数据，不打断配置使用。
      }
      writeCachedAvatarVersion(mergedProfile.username || authUser?.username, mergedProfile.avatar_version ?? null);
      setProfileInfo(mergedProfile);
      setActiveLlmConfig(mergedProfile.llm);
      setLlmProvider(mergedProfile.llm.provider || "deepseek");
      setLlmBaseUrl(mergedProfile.llm.base_url || "");
      setLlmModelName(mergedProfile.llm.model_name || "");
      setLlmApiKey("");
      setLlmDisplayName(mergedProfile.llm.display_name || "");
      const mergedIsAdmin = String(mergedProfile.role || "").toLowerCase() === "admin";
      if (mergedIsAdmin) {
        try {
          await loadComputeMaterialConfig();
        } catch (err) {
          console.warn("加载计算材料配置失败", err);
        }
      } else {
        setComputeMaterialConfig({
          material: "wear_resistant",
          label: "耐磨钢",
          supported_materials: [
            { key: "wear_resistant", label: "耐磨钢" },
            { key: "nb_microalloy", label: "Nb微合金钢" },
          ],
        });
      }
      const mergedIsSecurityAdmin = mergedIsAdmin;
      if (mergedIsSecurityAdmin) {
        try {
          await Promise.all([loadTurnstileAdminConfig(), loadCaptchaAdminConfig(), loadAuthSecurityConfig(), loadEmailSmtpConfig(), loadKnowledgeBaseSecurityConfig(), loadQueryEnhancementConfig(), loadMineruProcessingConfig(), loadMineruUsage(), loadRetrievalModelsConfig(), loadParserEnginesConfig()]);
        } catch (err) {
          console.warn("加载安全配置失败", err);
        }
      } else {
        setTurnstileConfig(null);
        setTurnstileEnabled(false);
        setTurnstileSiteKey("");
        setTurnstileSecretKey("");
        setCaptchaConfig(null);
        setCaptchaProvider("none");
        setGeetestCaptchaId("");
        setGeetestPrivateKey("");
        setAuthSecurityConfig({
          registration_enabled: true,
          email_verify_enabled: true,
          password_reset_enabled: true,
          frontend_url: "",
        });
        setEmailSmtpConfig({
          host: "",
          port: 465,
          username: "",
          from_email: "",
          from_name: "钢铁智能体",
          use_tls: true,
          password_configured: false,
          password_preview: "",
        });
        setEmailSmtpPassword("");
        setKnowledgeBaseSecurityConfig({ shared_enabled: false });
        setQueryEnhancementConfig(DEFAULT_QUERY_ENHANCEMENT_CONFIG);
        setMineruProcessingConfig({
          provider_mode: "cloud_only",
          api_base: "https://mineru.net",
          model_version: "vlm",
          batch_size: 50,
          file_is_ocr: true,
          enable_formula: true,
          enable_table: true,
          api_key_configured: false,
          api_key_preview: "",
        });
        setMineruUsage(null);
        setMineruApiKey("");
        setRetrievalModelsConfig({
          provider_mode: "cloud_only",
          api_base: "https://api.siliconflow.cn",
          embedding_model: "BAAI/bge-m3",
          rerank_model: "BAAI/bge-reranker-v2-m3",
          api_key_configured: false,
          api_key_preview: "",
        });
        setRetrievalApiKey("");
        setParserEnginesConfig({ engines: [] });
        setParserEngineApiKeys({ mineru_cloud: "", paddleocr_vl_cloud: "" });
      }
      void loadLlmModels(mergedProfile.llm.provider || "deepseek", mergedProfile.llm.base_url || "", "", { quiet: true });
    } catch (err: any) {
      setProfileError(err.message || String(err));
    }
  }, [loadAuthSecurityConfig, loadCaptchaAdminConfig, loadChatModelProfiles, loadComputeMaterialConfig, loadCustomProviderNames, loadEmailSmtpConfig, loadKnowledgeBaseSecurityConfig, loadLlmModels, loadMineruProcessingConfig, loadMineruUsage, loadQueryEnhancementConfig, loadParserEnginesConfig, loadRetrievalModelsConfig, loadTurnstileAdminConfig, onBeforeOpenProfile, profileInfo]);

  const saveProfileLlmConfig = useCallback(async () => {
    setProfileSaving(true);
    setProfileError("");
    try {
      const resp = await saveUserLlmConfigRequest({
        provider: llmProvider,
        api_key: llmApiKey || null,
        base_url: llmBaseUrl,
        model_name: llmModelName,
        display_name: llmDisplayName.trim(),
      });
      if (!resp.ok) throw new Error(await resp.text());
      const llm = await resp.json() as LLMConfigInfo;
      setProfileInfo(prev => prev ? { ...prev, llm } : prev);
      setActiveLlmConfig(llm);
      setLlmApiKey("");
      setLlmDisplayName(llm.display_name || "");
      rememberCustomProviderName(llm.provider || llmProvider, llm.display_name || "");
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setProfileSaving(false);
    }
  }, [llmApiKey, llmBaseUrl, llmDisplayName, llmModelName, llmProvider, rememberCustomProviderName]);

  const saveTurnstileAdminConfig = useCallback(async (next?: { enabled?: boolean; site_key?: string; secret_key?: string }) => {
    const payload = {
      enabled: next?.enabled ?? turnstileEnabled,
      site_key: next?.site_key ?? turnstileSiteKey,
      secret_key: (next?.secret_key ?? turnstileSecretKey).trim() ? (next?.secret_key ?? turnstileSecretKey).trim() : null,
    };
    setTurnstileSaving(true);
    setProfileError("");
    try {
      const resp = await saveTurnstileAdminConfigRequest(payload);
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as TurnstileAdminConfigInfo;
      setTurnstileConfig(cfg);
      setTurnstileEnabled(Boolean(cfg.enabled));
      setTurnstileSiteKey(cfg.site_key || "");
      setTurnstileSecretKey("");
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setTurnstileSaving(false);
    }
  }, [turnstileEnabled, turnstileSecretKey, turnstileSiteKey]);

  const saveCaptchaAdminConfig = useCallback(async (next?: { provider?: CaptchaProviderValue }) => {
    const provider = next?.provider ?? captchaProvider;
    const payload = {
      provider,
      turnstile_site_key: turnstileSiteKey,
      turnstile_secret_key: turnstileSecretKey.trim() ? turnstileSecretKey.trim() : null,
      geetest_captcha_id: geetestCaptchaId,
      geetest_private_key: geetestPrivateKey.trim() ? geetestPrivateKey.trim() : null,
    };
    setTurnstileSaving(true);
    setProfileError("");
    try {
      const resp = await saveCaptchaAdminConfigRequest(payload);
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as CaptchaAdminConfigInfo;
      setCaptchaConfig(cfg);
      setCaptchaProvider(cfg.provider || "none");
      setTurnstileEnabled(cfg.provider === "turnstile");
      setTurnstileSiteKey(cfg.turnstile_site_key || "");
      setTurnstileSecretKey("");
      setGeetestCaptchaId(cfg.geetest_captcha_id || "");
      setGeetestPrivateKey("");
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setTurnstileSaving(false);
    }
  }, [captchaProvider, geetestCaptchaId, geetestPrivateKey, turnstileSecretKey, turnstileSiteKey]);

  const saveAuthSecurityConfig = useCallback(async (next?: AuthSecurityConfigInfo) => {
    const payload = next ?? authSecurityConfig;
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveAuthSecurityAdminConfigRequest(payload);
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as AuthSecurityConfigInfo;
      setAuthSecurityConfig({
        registration_enabled: cfg.registration_enabled !== false,
        email_verify_enabled: cfg.email_verify_enabled !== false,
        password_reset_enabled: cfg.password_reset_enabled !== false,
        frontend_url: cfg.frontend_url || "",
      });
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [authSecurityConfig]);

  const saveEmailSmtpConfig = useCallback(async () => {
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveEmailSmtpAdminConfigRequest({
        ...emailSmtpConfig,
        password: emailSmtpPassword.trim() ? emailSmtpPassword.trim() : null,
      });
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as EmailSmtpConfigInfo;
      setEmailSmtpConfig({ ...cfg, password_configured: cfg.password_configured === true });
      setEmailSmtpPassword("");
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [emailSmtpConfig, emailSmtpPassword]);

  const saveKnowledgeBaseSecurityConfig = useCallback(async (next?: KnowledgeBaseSecurityConfigInfo) => {
    const payload = next ?? knowledgeBaseSecurityConfig;
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveKnowledgeBaseSecurityAdminConfigRequest(payload);
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as KnowledgeBaseSecurityConfigInfo;
      setKnowledgeBaseSecurityConfig({ shared_enabled: cfg.shared_enabled === true });
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [knowledgeBaseSecurityConfig]);

  const saveMineruProcessingConfig = useCallback(async (next?: MinerUProcessingConfigInfo, apiKey?: string) => {
    const payload = next ?? mineruProcessingConfig;
    const secret = apiKey ?? mineruApiKey;
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveMinerUProcessingAdminConfigRequest({
        ...payload,
        api_key: secret.trim() ? secret.trim() : null,
      });
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as MinerUProcessingConfigInfo;
      setMineruProcessingConfig({
        provider_mode: "cloud_only",
        api_base: cfg.api_base || "https://mineru.net",
        model_version: cfg.model_version || "vlm",
        batch_size: cfg.batch_size || 50,
        file_is_ocr: cfg.file_is_ocr !== false,
        enable_formula: cfg.enable_formula !== false,
        enable_table: cfg.enable_table !== false,
        api_key_configured: cfg.api_key_configured === true,
        api_key_preview: cfg.api_key_preview || "",
      });
      setMineruApiKey("");
      void loadMineruUsage().catch(() => undefined);
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [loadMineruUsage, mineruApiKey, mineruProcessingConfig]);

  const saveParserEngineConfig = useCallback(async (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => {
    const current = parserEnginesConfig.engines.find(item => item.id === engine);
    if (!current) throw new Error("解析引擎配置尚未加载");
    const merged = { ...current, ...next };
    const secret = parserEngineApiKeys[engine].trim();
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveParserEngineAdminConfig({
        engine,
        api_base: merged.api_base,
        model: merged.model,
        batch_size: merged.batch_size,
        file_is_ocr: merged.file_is_ocr,
        enable_formula: merged.enable_formula,
        enable_table: merged.enable_table,
        recognize_seal: merged.recognize_seal,
        recognize_table: merged.recognize_table,
        api_key: secret || null,
      });
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as ParserEnginesConfigInfo;
      setParserEnginesConfig({ engines: Array.isArray(cfg.engines) ? cfg.engines : [] });
      setParserEngineApiKeys(prev => ({ ...prev, [engine]: "" }));
    } catch (err: any) {
      setProfileError(err.message || String(err));
      throw err;
    } finally {
      setSecuritySaving(false);
    }
  }, [parserEngineApiKeys, parserEnginesConfig.engines]);
  const checkParserEngineConfig = useCallback(async (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => {
    const current = parserEnginesConfig.engines.find(item => item.id === engine);
    if (!current) throw new Error("解析引擎配置尚未加载");
    const merged = { ...current, ...next };
    const resp = await checkParserEngineAdminConfig({
      engine,
      api_base: merged.api_base,
      model: merged.model,
      batch_size: merged.batch_size,
      file_is_ocr: merged.file_is_ocr,
      enable_formula: merged.enable_formula,
      enable_table: merged.enable_table,
      recognize_seal: merged.recognize_seal,
      recognize_table: merged.recognize_table,
      api_key: parserEngineApiKeys[engine].trim() || null,
    });
    if (!resp.ok) {
      const payload = await resp.json().catch(() => ({})) as { detail?: string };
      throw new Error(payload.detail || `测试连接失败（${resp.status}）`);
    }
  }, [parserEngineApiKeys, parserEnginesConfig.engines]);
  const saveRetrievalModelsConfig = useCallback(async (next?: RetrievalModelsConfigInfo, apiKey?: string) => {
    const payload = next ?? retrievalModelsConfig;
    const secret = apiKey ?? retrievalApiKey;
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveRetrievalModelsAdminConfigRequest({
        ...payload,
        api_key: secret.trim() ? secret.trim() : null,
      });
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as RetrievalModelsConfigInfo;
      setRetrievalModelsConfig({
        provider_mode: "cloud_only",
        api_base: cfg.api_base || "https://api.siliconflow.cn",
        embedding_model: cfg.embedding_model || "BAAI/bge-m3",
        rerank_model: cfg.rerank_model || "BAAI/bge-reranker-v2-m3",
        api_key_configured: cfg.api_key_configured === true,
        api_key_preview: cfg.api_key_preview || "",
      });
      setRetrievalApiKey("");
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [retrievalApiKey, retrievalModelsConfig]);

  const saveComputeMaterialConfig = useCallback(async (next?: ComputeMaterialConfigInfo) => {
    const payload = next ?? computeMaterialConfig;
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveComputeMaterialAdminConfigRequest({ material: payload.material });
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as ComputeMaterialConfigInfo;
      setComputeMaterialConfig({
        material: cfg.material === "nb_microalloy" ? "nb_microalloy" : "wear_resistant",
        label: cfg.label || payload.label,
        supported_materials: cfg.supported_materials?.length ? cfg.supported_materials : payload.supported_materials,
      });
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [computeMaterialConfig]);

  const savedLlmConfig = activeLlmConfig || profileInfo?.llm || null;
  const currentChatProvider = savedLlmConfig?.provider || llmProvider || "deepseek";
  const currentChatBaseUrl = savedLlmConfig?.base_url || llmBaseUrl || "";
  const currentChatModelName = savedLlmConfig?.model_name || llmModelName || "";

  const activeModelDisplayName = useMemo(() => currentChatModelName || "模型", [currentChatModelName]);

  const availableChatModels = useMemo(() => {
    const profiles = chatModelProfiles.map(model => ({
      id: model.id,
      name: model.name || model.model_name,
      provider: model.provider,
      profile_id: model.id,
      model_name: model.model_name,
      base_url: model.base_url,
      api_key_configured: model.api_key_configured,
      context_window: model.context_window,
    }));
    if (!currentChatModelName) return profiles;
    const legacyAlreadyListed = profiles.some(model => (
      model.model_name === currentChatModelName && model.base_url === currentChatBaseUrl
    ));
    if (legacyAlreadyListed) return profiles;
    return [
      ...profiles,
      {
        id: `legacy:${currentChatProvider}:${currentChatBaseUrl}:${currentChatModelName}`,
        name: currentChatModelName,
        provider: currentChatProvider,
        model_name: currentChatModelName,
        base_url: currentChatBaseUrl,
        api_key_configured: Boolean(activeLlmConfig?.api_key_configured),
        context_window: defaultContextWindow ?? savedLlmConfig?.context_window,
      },
    ];
  }, [activeLlmConfig?.api_key_configured, defaultContextWindow, savedLlmConfig?.context_window, chatModelProfiles, currentChatBaseUrl, currentChatModelName, currentChatProvider]);

  const profileLlmModels = useMemo(
    () => llmProvider === "doubao" ? sortDoubaoModelsByDate(llmModels) : llmModels,
    [llmModels, llmProvider],
  );

  const switchAgentModel = useCallback(async (modelName: string) => {
    const nextModel = modelName.trim();
    if (!nextModel) return;
    const provider = currentChatProvider;
    const baseUrl = currentChatBaseUrl;
    const switchSeq = ++agentModelSwitchSeqRef.current;
    const previousModel = currentChatModelName;
    setProfileError("");
    setLlmProvider(provider);
    setLlmBaseUrl(baseUrl);
    setLlmModelName(nextModel);
    setActiveLlmConfig(prev => prev ? {
      ...prev,
      provider,
      base_url: baseUrl,
      model_name: nextModel,
    } : {
      provider,
      base_url: baseUrl,
      model_name: nextModel,
      api_key_configured: Boolean(profileInfo?.llm?.api_key_configured),
      api_key_preview: profileInfo?.llm?.api_key_preview || "",
    });
    setProfileInfo(prev => prev ? {
      ...prev,
      llm: {
        ...prev.llm,
        provider,
        base_url: baseUrl,
        model_name: nextModel,
      },
    } : prev);
    try {
      const resp = await saveUserLlmConfigRequest({
        provider,
        api_key: null,
        base_url: baseUrl,
        model_name: nextModel,
      });
      if (!resp.ok) throw new Error(await resp.text());
      const llm = await resp.json() as LLMConfigInfo;
      if (agentModelSwitchSeqRef.current === switchSeq) {
        setProfileInfo(prev => prev ? { ...prev, llm } : prev);
        setActiveLlmConfig(llm);
      }
    } catch (err: any) {
      if (agentModelSwitchSeqRef.current === switchSeq) {
        setLlmModelName(previousModel);
        setActiveLlmConfig(prev => prev ? { ...prev, model_name: previousModel } : prev);
        setProfileError(err.message || String(err));
      }
    }
  }, [currentChatBaseUrl, currentChatModelName, currentChatProvider, profileInfo?.llm?.api_key_configured, profileInfo?.llm?.api_key_preview]);

  return {
    showProfileCenter,
    setShowProfileCenter,
    profileInfo,
    setProfileInfo,
    profileSaving,
    securitySaving,
    profileError,
    setProfileError,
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
    activeLlmConfig,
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
    knowledgeBaseSecurityConfig,
    setKnowledgeBaseSecurityConfig,
    queryEnhancementConfig,
    setQueryEnhancementConfig,
    mineruProcessingConfig,
    parserEnginesConfig,
    parserEngineApiKeys,
    setParserEngineApiKeys,
    setMineruProcessingConfig,
    mineruUsage,
    mineruApiKey,
    setMineruApiKey,
    retrievalModelsConfig,
    setRetrievalModelsConfig,
    retrievalApiKey,
    setRetrievalApiKey,
    computeMaterialConfig,
    setComputeMaterialConfig,
    profileUsername,
    profileInitial,
    isSecurityAdmin,
    llmDraftDirty,
    currentChatProvider,
    currentChatBaseUrl,
    currentChatModelName,
    activeModelDisplayName,
    availableChatModels,
    chatModelsLoaded,
    profileLlmModels,
    loadLlmModels,
    loadLlmConfig,
    openProfileCenter,
    saveProfileLlmConfig,
    saveTurnstileAdminConfig,
    saveAuthSecurityConfig,
    saveEmailSmtpConfig,
    saveKnowledgeBaseSecurityConfig,
    saveQueryEnhancementConfig,
    saveMineruProcessingConfig,
    loadParserEnginesConfig,
    saveParserEngineConfig,
    checkParserEngineConfig,
    saveRetrievalModelsConfig,
    saveComputeMaterialConfig,
    isComputeAdmin,
    switchAgentModel,
  };
}
