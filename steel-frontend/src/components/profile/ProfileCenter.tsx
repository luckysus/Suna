import { useEffect, type Dispatch, type SetStateAction } from "react";
import {
  CircleUserRound,
  Gauge,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  Network,
  RefreshCw,
  Save,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import SettingsSwitch from "../common/SettingsSwitch";
import AppSelect from "../ui/AppSelect";
import type { LabServiceStatusInfo } from "../../services/labService";
import type { LLMModelInfo } from "../../types/llm";
import type {
  AuthSecurityConfigInfo,
  CaptchaAdminConfigInfo,
  CaptchaProviderValue,
  ComputeMaterialConfigInfo,
  EmailSmtpConfigInfo,
  KnowledgeBaseSecurityConfigInfo,
  LLMConfigInfo,
  RetrievalModelsConfigInfo,
  TurnstileAdminConfigInfo,
  UserProfileInfo,
  ParserEngineConfigInfo,
  ParserEngineId,
} from "../../types/rag";
import { ProfileHeader } from "./ProfileHeader";
import { ProfileTabs, type ProfileTab } from "./ProfileTabs";
import ComputeMaterialPanel from "./ComputeMaterialPanel";
import AgentSkillsPanel from "./AgentSkillsPanel";
import KnowledgeInfrastructurePanel from "./KnowledgeInfrastructurePanel";
import GeneralSettingsPanel from "./GeneralSettingsPanel";
import MemorySettingsPanel from "./MemorySettingsPanel";
import ProfileModelManager from "./ProfileModelManager";
import UserInfoPanel from "./UserInfoPanel";
import EmailSmtpPanel from "./EmailSmtpPanel";
import { writeCachedAvatarVersion } from "../../services/user";
import ParserEnginePanel from "./ParserEnginePanel";
import PlatformUsagePanel from "./PlatformUsagePanel";
import type { PlatformModelsSnapshot } from "../../hooks/usePlatformModels";

type LabCardTone = "slate" | "emerald" | "amber" | "red";
const COMPUTE_MATERIAL_OPTIONS: ComputeMaterialConfigInfo["supported_materials"] = [{ key: "wear_resistant", label: "耐磨钢" }, { key: "nb_microalloy", label: "Nb微合金钢" }];
interface ProfileCenterProps {
  showProfileCenter: boolean;
  setShowProfileCenter: Dispatch<SetStateAction<boolean>>;
  profileInitial: string;
  profileUsername: string;
  profileTab: ProfileTab;
  platformModels?: PlatformModelsSnapshot | null;
  setProfileTab: Dispatch<SetStateAction<ProfileTab>>;
  profileError: string;
  setProfileError: Dispatch<SetStateAction<string>>;
  llmDraftDirty: boolean;
  llmProvider: string;
  setLlmProvider: Dispatch<SetStateAction<string>>;
  llmApiKey: string;
  setLlmApiKey: Dispatch<SetStateAction<string>>;
  llmDisplayName: string;
  setLlmDisplayName: Dispatch<SetStateAction<string>>;
  customProviderNames: Record<string, string>;
  llmBaseUrl: string;
  setLlmBaseUrl: Dispatch<SetStateAction<string>>;
  llmModelName: string;
  setLlmModelName: Dispatch<SetStateAction<string>>;
  llmModelsLoading: boolean;
  profileLlmModels: LLMModelInfo[];
  llmModelsNote: string;
  setLlmModels: Dispatch<SetStateAction<LLMModelInfo[]>>;
  loadLlmConfig: (provider: string) => Promise<LLMConfigInfo>;
  loadLlmModels: (provider: string, baseUrl: string, apiKey?: string, options?: { force?: boolean; quiet?: boolean }) => Promise<void>;
  profileInfo: UserProfileInfo | null;
  setProfileInfo?: Dispatch<SetStateAction<UserProfileInfo | null>>;
  retrievalModelsConfig?: RetrievalModelsConfigInfo;
  parserEngines: { engines: ParserEngineConfigInfo[] };
  parserEngineApiKeys: Record<ParserEngineId, string>;
  setParserEngineApiKeys: Dispatch<SetStateAction<Record<ParserEngineId, string>>>;
  saveParserEngineConfig: (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => Promise<void>;
  checkParserEngineConfig: (engine: ParserEngineId, next?: Partial<ParserEngineConfigInfo>) => Promise<void>;
  saveProfileLlmConfig: () => void | Promise<void>;
  profileSaving: boolean;
  labCardTone: LabCardTone;
  labRetrievalAvailable: boolean;
  labOptimizationAvailable: boolean;
  labServiceStatus: LabServiceStatusInfo | null;
  handleLabServiceAction: () => void | Promise<void>;
  labServiceLoading: boolean;
  isSecurityAdmin: boolean;
  saveAuthSecurityConfig: (next?: AuthSecurityConfigInfo) => void | Promise<void>;
  securitySaving: boolean;
  authSecurityConfig: AuthSecurityConfigInfo;
  setAuthSecurityConfig: Dispatch<SetStateAction<AuthSecurityConfigInfo>>;
  emailSmtpConfig: EmailSmtpConfigInfo;
  setEmailSmtpConfig: Dispatch<SetStateAction<EmailSmtpConfigInfo>>;
  emailSmtpPassword: string;
  setEmailSmtpPassword: Dispatch<SetStateAction<string>>;
  saveEmailSmtpConfig: () => void | Promise<void>;
  knowledgeBaseSecurityConfig: KnowledgeBaseSecurityConfigInfo;
  setKnowledgeBaseSecurityConfig: Dispatch<SetStateAction<KnowledgeBaseSecurityConfigInfo>>;
  saveKnowledgeBaseSecurityConfig: (next?: KnowledgeBaseSecurityConfigInfo) => void | Promise<void>;
  isComputeAdmin: boolean;
  computeMaterialConfig: ComputeMaterialConfigInfo;
  setComputeMaterialConfig: Dispatch<SetStateAction<ComputeMaterialConfigInfo>>;
  saveComputeMaterialConfig: (next?: ComputeMaterialConfigInfo) => void | Promise<void>;
  turnstileEnabled: boolean;
  setTurnstileEnabled: Dispatch<SetStateAction<boolean>>;
  turnstileSiteKey: string;
  setTurnstileSiteKey: Dispatch<SetStateAction<string>>;
  turnstileSecretKey: string;
  setTurnstileSecretKey: Dispatch<SetStateAction<string>>;
  turnstileConfig: TurnstileAdminConfigInfo | null;
  saveTurnstileAdminConfig: (next?: { enabled?: boolean; site_key?: string; secret_key?: string }) => void | Promise<void>;
  turnstileSaving: boolean;
  captchaConfig: CaptchaAdminConfigInfo | null;
  captchaProvider: CaptchaProviderValue;
  setCaptchaProvider: Dispatch<SetStateAction<CaptchaProviderValue>>;
  geetestCaptchaId: string;
  setGeetestCaptchaId: Dispatch<SetStateAction<string>>;
  geetestPrivateKey: string;
  setGeetestPrivateKey: Dispatch<SetStateAction<string>>;
  saveCaptchaAdminConfig: (next?: { provider?: CaptchaProviderValue }) => void | Promise<void>;
}
export default function ProfileCenter({
  showProfileCenter,
  setShowProfileCenter,
  profileUsername,
  profileTab,
  platformModels = null,
  setProfileTab,
  profileError,
  setProfileError,
  llmDraftDirty,
  llmProvider,
  setLlmProvider,
  llmApiKey,
  setLlmApiKey,
  llmDisplayName,
  setLlmDisplayName,
  customProviderNames,
  llmBaseUrl,
  setLlmBaseUrl,
  llmModelName,
  setLlmModelName,
  llmModelsLoading,
  profileLlmModels,
  llmModelsNote,
  setLlmModels,
  loadLlmConfig,
  loadLlmModels,
  profileInfo,
  setProfileInfo,
  retrievalModelsConfig,
  parserEngines,
  parserEngineApiKeys,
  setParserEngineApiKeys,
  saveParserEngineConfig,
  checkParserEngineConfig,
  saveProfileLlmConfig,
  profileSaving,
  labCardTone,
  labRetrievalAvailable,
  labOptimizationAvailable,
  labServiceStatus,
  handleLabServiceAction,
  labServiceLoading,
  isSecurityAdmin,
  saveAuthSecurityConfig,
  securitySaving,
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
  isComputeAdmin,
  computeMaterialConfig,
  setComputeMaterialConfig,
  saveComputeMaterialConfig,
  turnstileEnabled,
  setTurnstileEnabled,
  turnstileSiteKey,
  setTurnstileSiteKey,
  turnstileSecretKey,
  setTurnstileSecretKey,
  turnstileConfig,
  saveTurnstileAdminConfig,
  turnstileSaving,
  captchaConfig,
  captchaProvider,
  setCaptchaProvider,
  geetestCaptchaId,
  setGeetestCaptchaId,
  geetestPrivateKey,
  setGeetestPrivateKey,
  saveCaptchaAdminConfig,
}: ProfileCenterProps) {
  const effectiveProfileTab = !isSecurityAdmin && ["registration", "email", "knowledge", "infrastructure", "parser", "compute", "captcha"].includes(profileTab)
    ? "general"
    : profileTab;
  useEffect(() => {
    if (!showProfileCenter) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowProfileCenter(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showProfileCenter, setShowProfileCenter]);
  return (
    <>
      {showProfileCenter && (
        <div
          className="app-modal-backdrop fixed inset-0 z-[70] flex items-center justify-center px-4 overscroll-contain max-md:px-0"
          onPointerDown={() => setShowProfileCenter(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="设置"
            className="flex h-[min(820px,90vh)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[var(--app-border)] bg-[var(--app-surface)] shadow-2xl max-md:h-[100dvh] max-md:max-w-full max-md:rounded-none"
            onPointerDown={(event) => event.stopPropagation()}
          >
            <ProfileHeader onClose={() => setShowProfileCenter(false)} />
            <div className="flex min-h-0 flex-1 overflow-hidden max-md:flex-col">
              <ProfileTabs
                profileTab={effectiveProfileTab}
                setProfileTab={setProfileTab}
                isSecurityAdmin={isSecurityAdmin}
                isComputeAdmin={isComputeAdmin}
              />
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 max-md:p-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))]">
                {profileError && (
                  <div role="alert" aria-live="polite" className="mb-4 break-words rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm leading-relaxed text-red-600">
                    {profileError}
                  </div>
                )}
                {effectiveProfileTab === "general" && <GeneralSettingsPanel />}
                {effectiveProfileTab === "memory" && <MemorySettingsPanel />}
                {effectiveProfileTab === "account" && (
                  <UserInfoPanel
                    profileInfo={profileInfo}
                    profileUsername={profileUsername}
                    onAvatarVersionChange={(version) => {
                      writeCachedAvatarVersion(profileUsername, version);
                      setProfileInfo?.(prev => (prev ? { ...prev, avatar_version: version } : prev));
                    }}
                  />
                )}
                {effectiveProfileTab === "email" && (
                  <EmailSmtpPanel
                    config={emailSmtpConfig}
                    password={emailSmtpPassword}
                    setPassword={setEmailSmtpPassword}
                    onChange={(next) => setEmailSmtpConfig((prev) => ({ ...prev, ...next }))}
                    onSave={saveEmailSmtpConfig}
                    saving={securitySaving}
                  />
                )}
                <div className={`${effectiveProfileTab === "model" ? "space-y-5" : "hidden"}`}>
                  <ProfileModelManager />
                </div>
                {effectiveProfileTab === "usage" && <PlatformUsagePanel snapshot={platformModels} />}
                {effectiveProfileTab === "registration" && (
                  <div className="space-y-4">
                    <section className="rounded-xl border border-slate-200 bg-white p-4">
                        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                              <UserPlus size={20} className="text-[var(--app-accent)]" aria-hidden="true" />
                              注册设置
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500">
                              控制新用户注册、邮箱验证和忘记密码邮箱重置。
                            </p>
                          </div>
                        </div>
                        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900">开放注册</div>
                              <div className="mt-0.5 text-xs leading-relaxed text-slate-500">关闭后，新用户不能自行创建账号。</div>
                            </div>
                            <SettingsSwitch
                              label="开放注册"
                              checked={authSecurityConfig.registration_enabled}
                              onChange={(checked) => setAuthSecurityConfig((prev) => {
                                const next = { ...prev, registration_enabled: checked };
                                void saveAuthSecurityConfig(next);
                                return next;
                              })}
                            />
                          </div>
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900">邮箱验证</div>
                              <div className="mt-0.5 text-xs leading-relaxed text-slate-500">开启后，注册时必须先通过邮箱验证码。</div>
                            </div>
                            <SettingsSwitch
                              label="邮箱验证"
                              checked={authSecurityConfig.email_verify_enabled}
                              onChange={(checked) => setAuthSecurityConfig((prev) => {
                                const next = {
                                  ...prev,
                                  email_verify_enabled: checked,
                                  password_reset_enabled: checked ? prev.password_reset_enabled : false,
                                };
                                void saveAuthSecurityConfig(next);
                                return next;
                              })}
                            />
                          </div>
                          {authSecurityConfig.email_verify_enabled && (
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3">
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-slate-900">忘记密码邮箱重置</div>
                                <div className="mt-0.5 text-xs leading-relaxed text-slate-500">开启后，用户可以通过邮箱验证码重置密码。</div>
                              </div>
                              <SettingsSwitch
                                label="忘记密码邮箱重置"
                                checked={authSecurityConfig.password_reset_enabled}
                                onChange={(checked) => setAuthSecurityConfig((prev) => {
                                  const next = { ...prev, password_reset_enabled: checked };
                                  void saveAuthSecurityConfig(next);
                                  return next;
                                })}
                              />
                            </div>
                          )}
                          {authSecurityConfig.email_verify_enabled && authSecurityConfig.password_reset_enabled && (
                            <div className="px-4 py-3">
                              <label className="block space-y-1.5">
                                <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                                  <Globe size={16} className="text-slate-500" aria-hidden="true" />
                                  前端地址
                                </span>
                                <input
                                  type="url"
                                  name="frontend_url"
                                  autoComplete="off"
                                  spellCheck={false}
                                  value={authSecurityConfig.frontend_url}
                                  onChange={(event) => setAuthSecurityConfig((prev) => ({
                                    ...prev,
                                    frontend_url: event.target.value,
                                  }))}
                                  onBlur={() => void saveAuthSecurityConfig()}
                                  placeholder="https://your-domain.com"
                                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus-visible:ring-4 focus-visible:ring-indigo-100"
                                />
                                <span className="block text-xs leading-relaxed text-slate-400">
                                  用于邮件中的密码重置入口，请填写用户实际访问的网站地址。
                                </span>
                              </label>
                            </div>
                          )}
                        </div>
                      </section>
                  </div>
                )}
                {effectiveProfileTab === "knowledge" && (
                  <div className="space-y-4">
                    <section className="rounded-xl border border-slate-200 bg-white p-4">
                        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                          <div className="min-w-0">
                            <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">
                              <Globe size={20} className="text-[var(--app-accent)]" aria-hidden="true" />
                              <span>管理员知识库共享</span>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  knowledgeBaseSecurityConfig.shared_enabled
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-slate-200 text-slate-500"
                                }`}
                              >
                                {knowledgeBaseSecurityConfig.shared_enabled ? "已开启" : "已关闭"}
                              </span>
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500">
                              关闭时，所有新建知识库默认只对创建者可见；开启后，管理员新建的知识库会作为共享知识库入库，普通用户仍然默认私有。
                            </p>
                          </div>
                            <SettingsSwitch
                            label={knowledgeBaseSecurityConfig.shared_enabled ? "关闭管理员知识库共享" : "开启管理员知识库共享"}
                            checked={knowledgeBaseSecurityConfig.shared_enabled}
                            onChange={(checked) => setKnowledgeBaseSecurityConfig((prev) => {
                              const next = { ...prev, shared_enabled: checked };
                              void saveKnowledgeBaseSecurityConfig(next);
                              return next;
                            })}
                          />
                        </div>
                      </section>
                  </div>
                )}
                {effectiveProfileTab === "infrastructure" && isSecurityAdmin && <KnowledgeInfrastructurePanel />}
                {effectiveProfileTab === "parser" && isSecurityAdmin && <ParserEnginePanel engines={parserEngines.engines} apiKeys={parserEngineApiKeys} setApiKeys={setParserEngineApiKeys} saveConfig={saveParserEngineConfig} checkConfig={checkParserEngineConfig} saving={securitySaving} />}
                {effectiveProfileTab === "skills" && <AgentSkillsPanel />}
                {effectiveProfileTab === "compute" && isComputeAdmin && <ComputeMaterialPanel config={computeMaterialConfig} setConfig={setComputeMaterialConfig} saveConfig={saveComputeMaterialConfig} options={COMPUTE_MATERIAL_OPTIONS} />}
                {effectiveProfileTab === "captcha" && (
                  <div className="space-y-4">
                    <section
                        className="rounded-xl border border-[var(--app-border)] bg-[var(--app-surface)] p-4 transition-colors"
                      >
                        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                          <div className="min-w-0">
                            <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-900">
                              <ShieldCheck
                                size={20}
                                aria-hidden="true"
                                className={`shrink-0 ${captchaProvider !== "none" ? "text-cyan-600" : "text-slate-400"}`}
                              />
                              <span>人机验证</span>
                              {turnstileSaving && <Loader2 size={16} aria-hidden="true" className="shrink-0 animate-spin motion-reduce:animate-none text-cyan-500" />}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-500">
                              登录、注册、发送验证码和找回密码前的人机验证防护，四选一。
                            </p>
                          </div>
                        </div>
                        <label className="mb-3 block space-y-1.5">
                          <span className="text-sm font-semibold text-slate-600">验证方式</span>
                          <AppSelect
                            aria-label="人机验证方式"
                            className="w-full"
                            triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus-visible:border-cyan-300 focus-visible:ring-4 focus-visible:ring-cyan-100"
                            value={captchaProvider}
                            onChange={(provider) => {
                              setCaptchaProvider(provider as CaptchaProviderValue);
                              void saveCaptchaAdminConfig({ provider: provider as CaptchaProviderValue });
                            }}
                            options={[
                              { value: "none", label: "关闭（不验证）" },
                              { value: "turnstile", label: "Cloudflare Turnstile" },
                              { value: "geetest", label: "极验滑块（Geetest）" },
                              { value: "slider", label: "内置滑块" },
                            ]}
                          />
                        </label>
                        {captchaProvider === "turnstile" && (
                          <div className="grid gap-3">
                            <label className="space-y-1.5">
                              <span className="text-sm font-semibold text-slate-600">站点密钥</span>
                              <input
                                name="turnstile_site_key"
                                autoComplete="off"
                                spellCheck={false}
                                value={turnstileSiteKey}
                                onChange={(event) => setTurnstileSiteKey(event.target.value)}
                                onBlur={() => void saveCaptchaAdminConfig()}
                                placeholder="0x4AAAA…"
                                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-300 focus-visible:ring-4 focus-visible:ring-cyan-100"
                              />
                              <span className="block text-xs leading-relaxed text-slate-400">
                                从 Cloudflare Dashboard 获取，前端会公开使用这个 site key。
                              </span>
                            </label>
                            <label className="space-y-1.5">
                              <span className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                                <Mail size={15} className="text-slate-400" aria-hidden="true" />
                                私密密钥
                              </span>
                              <input
                                type="password"
                                name="turnstile_secret_key"
                                autoComplete="new-password"
                                spellCheck={false}
                                value={turnstileSecretKey}
                                onChange={(event) => setTurnstileSecretKey(event.target.value)}
                                onBlur={() => {
                                  if (turnstileSecretKey.trim()) void saveCaptchaAdminConfig();
                                }}
                                placeholder={captchaConfig?.turnstile_secret_key_configured ? `已配置：${captchaConfig.turnstile_secret_key_preview}，留空则保留当前值` : "输入 Secret Key"}
                                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-300 focus-visible:ring-4 focus-visible:ring-cyan-100"
                              />
                              <span className="block text-xs leading-relaxed text-slate-400">
                                私密密钥只保存在后端数据库中，不会返回给前端。
                              </span>
                            </label>
                          </div>
                        )}
                        {captchaProvider === "geetest" && (
                          <div className="grid gap-3">
                            <label className="space-y-1.5">
                              <span className="text-sm font-semibold text-slate-600">极验 ID（captcha_id）</span>
                              <input
                                name="geetest_captcha_id"
                                autoComplete="off"
                                spellCheck={false}
                                value={geetestCaptchaId}
                                onChange={(event) => setGeetestCaptchaId(event.target.value)}
                                onBlur={() => void saveCaptchaAdminConfig()}
                                placeholder="极验后台获取的 captcha_id"
                                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-300 focus-visible:ring-4 focus-visible:ring-cyan-100"
                              />
                              <span className="block text-xs leading-relaxed text-slate-400">
                                极验官网「行为验证」应用的 ID，前端会公开使用。
                              </span>
                            </label>
                            <label className="space-y-1.5">
                              <span className="flex items-center gap-2 text-sm font-semibold text-slate-600">
                                <KeyRound size={15} className="text-slate-400" aria-hidden="true" />
                                极验 KEY（private_key）
                              </span>
                              <input
                                type="password"
                                name="geetest_private_key"
                                autoComplete="new-password"
                                spellCheck={false}
                                value={geetestPrivateKey}
                                onChange={(event) => setGeetestPrivateKey(event.target.value)}
                                onBlur={() => {
                                  if (geetestPrivateKey.trim()) void saveCaptchaAdminConfig();
                                }}
                                placeholder={captchaConfig?.geetest_private_key_configured ? `已配置：${captchaConfig.geetest_private_key_preview}，留空则保留当前值` : "输入极验 KEY"}
                                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-cyan-300 focus-visible:ring-4 focus-visible:ring-cyan-100"
                              />
                              <span className="block text-xs leading-relaxed text-slate-400">
                                极验 KEY 只保存在后端数据库中，不会返回给前端。
                              </span>
                            </label>
                          </div>
                        )}
                        {captchaProvider === "slider" && (
                          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
                            使用系统内置滑块验证，无需额外密钥配置。
                          </p>
                        )}
                        {captchaProvider === "none" && (
                          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">
                            已关闭人机验证，登录/注册/发码将不再要求验证。
                          </p>
                        )}
                      </section>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
