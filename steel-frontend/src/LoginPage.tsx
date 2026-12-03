import { Check, CheckCircle2, ChevronDown, Droplets, Eye, EyeOff, Flame, Lock, Mail, Monitor, Moon, ShieldCheck, Sun, User, X } from "lucide-react";
import type { AppTheme } from "./context/AppSettingsContext";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useDismissiblePopover from "./hooks/useDismissiblePopover";
import { useAuthChallenge } from "./hooks/useAuthChallenge";
import { usePasswordResetSync } from "./hooks/usePasswordResetSync";
import { AuthBrandPanel } from "./components/auth/AuthBrandPanel";
import { AuthField } from "./components/auth/AuthField";
import { getApiErrorMessage } from "./components/auth/authApiErrors";

import TurnstileWidget from "./components/TurnstileWidget";
import GeetestWidget from "./components/GeetestWidget";
import { useAppSettings } from "./context/AppSettingsContext";
import usePlatformSite from "./hooks/usePlatformSite";
import { PlatformLegalLinks } from "./components/layout/PlatformNotices";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

type AuthMode = "login" | "register" | "forgot" | "reset";

export interface AuthUserInfo {
  username: string;
  role?: string;
  email?: string;
  avatar_version?: number | null;
}

interface LoginPageProps {
  onLogin: (user?: AuthUserInfo) => void;
  authClient?: "web";
  initialMode?: "login" | "register";
  onModeChange?: (mode: AuthMode) => void;
}

type CaptchaProvider = "turnstile" | "geetest" | "slider" | "none";

interface CaptchaConfig {
  provider: CaptchaProvider;
  turnstile_site_key: string;
  geetest_captcha_id: string;
}

interface AuthSecurityConfig {
  registration_enabled: boolean;
  email_verify_enabled: boolean;
  password_reset_enabled: boolean;
  frontend_url: string;
}

export default function LoginPage({
  onLogin,
  authClient = "web",
  initialMode = "login",
  onModeChange,
}: LoginPageProps) {
  const { language, setLanguage, theme, setTheme } = useAppSettings();
  const platformSite = usePlatformSite();
  const [openHeaderMenu, setOpenHeaderMenu] = useState<"language" | "theme" | null>(null);
  const languageMenuRef = useRef<HTMLDivElement>(null);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<AuthMode>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const path = window.location.pathname.toLowerCase();
      if (params.get("token") || path.endsWith("/reset-password")) {
        return "reset";
      }
    }
    return initialMode;
  });
  const [username, setUsername] = useState(() => {
    try {
      return localStorage.getItem("steel_agent_remember_username") || "";
    } catch {
      return "";
    }
  });
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem("steel_agent_remember_email") || "";
    } catch {
      return "";
    }
  });
  const [rememberAccount, setRememberAccount] = useState(() => {
    try {
      return Boolean(localStorage.getItem("steel_agent_remember_email"));
    } catch {
      return false;
    }
  });
  const [resetToken, setResetToken] = useState("");
  const [requestedResetEmail, setRequestedResetEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);
  useDismissiblePopover(openHeaderMenu === "language", languageMenuRef, () => setOpenHeaderMenu(null));
  useDismissiblePopover(openHeaderMenu === "theme", themeMenuRef, () => setOpenHeaderMenu(null));
  const [sliderOpen, setSliderOpen] = useState(false);
  const [sliderChallengeId, setSliderChallengeId] = useState("");
  const [sliderValue, setSliderValue] = useState(0); const [sliderTarget, setSliderTarget] = useState(1);
  const [sliderStartAt, setSliderStartAt] = useState(0);
  const [sliderLoading, setSliderLoading] = useState(false);
  const [sliderError, setSliderError] = useState("");
  const [sliderDragging, setSliderDragging] = useState(false);
  const [sliderPurpose, setSliderPurpose] = useState<"email" | "login" | "register">("email");
  const [captchaConfig, setCaptchaConfig] = useState<CaptchaConfig>({ provider: "none", turnstile_site_key: "", geetest_captcha_id: "" });
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [captchaConfigReady, setCaptchaConfigReady] = useState(false);
  const [securityConfigReady, setSecurityConfigReady] = useState(false);
  const [authSecurityConfig, setAuthSecurityConfig] = useState<AuthSecurityConfig>({
    registration_enabled: true,
    email_verify_enabled: true,
    password_reset_enabled: true,
    frontend_url: "",
  });
  const requestPendingRef = useRef(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const emailRef = useRef(email);
  emailRef.current = email.trim().toLowerCase();
  const [agreeLegal, setAgreeLegal] = useState(() => {
    try {
      return localStorage.getItem("steel_agent_legal_agreed") === "1";
    } catch {
      return false;
    }
  });
  const sliderTrackRef = useRef<HTMLDivElement | null>(null);

  const isRegister = mode === "register";
  const isForgot = mode === "forgot";
  const isReset = mode === "reset";
  const activeProvider: CaptchaProvider = captchaConfig.provider;
  const authConfigReady = captchaConfigReady && securityConfigReady;
  const widgetVerificationEnabled = activeProvider === "turnstile" || activeProvider === "geetest";
  const challenge = useAuthChallenge(JSON.stringify([mode, email, username, password, confirmPassword,
    emailCode, agreeLegal, activeProvider, authSecurityConfig.email_verify_enabled]));
  // Turnstile stays rendered from page load; a pending action asks for a fresh token.
  useEffect(() => {
    if (activeProvider === "turnstile" && challenge.pending) {
      setTurnstileReset((value) => value + 1);
    }
  }, [activeProvider, challenge.pending]);
  const pendingRef = useRef(false);
  pendingRef.current = challenge.pending;
  const handleTurnstileToken = useCallback((token: string) => {
    if (pendingRef.current) {
      challenge.onToken(token);
      return;
    }
    setTurnstileToken(token);
  }, [challenge.onToken]);
  const takeTurnstileToken = () => {
    if (activeProvider !== "turnstile" || !turnstileToken) return "";
    setTurnstileToken("");
    return turnstileToken;
  };
  const notifyPasswordReset = usePasswordResetSync(
    isForgot && requestedResetEmail === emailRef.current ? requestedResetEmail : "",
    () => {
      challenge.cancel();
      setSliderOpen(false);
      setRequestedResetEmail("");
      setMode("login");
      setPassword("");
      setConfirmPassword("");
      setEmailCode("");
      setError("");
      setInfo("密码已重置，请重新登录");
    },
  );
  const authHeaders: Record<string, string> = { "Content-Type": "application/json" };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname.toLowerCase();
    const tokenFromUrl = params.get("token") || "";
    const emailFromUrl = params.get("email") || "";
    if ((path.endsWith("/reset-password") || tokenFromUrl) && tokenFromUrl) {
      setMode("reset");
      setResetToken(tokenFromUrl);
      setEmail(emailFromUrl);
      setInfo("请设置你的新密码。");
      window.history.replaceState({}, document.title, window.location.origin + window.location.pathname);
    }
  }, []);

  useEffect(() => {
    setMode((prev) => {
      if (prev === "reset" || prev === "forgot") return prev;
      return initialMode;
    });
  }, [initialMode]);

  useEffect(() => {
    let cancelled = false;
    const wait = (milliseconds: number) => new Promise(resolve => window.setTimeout(resolve, milliseconds));
    async function loadCaptchaConfig() {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const response = await fetch(`${API_BASE}/api/auth/captcha-config`, { cache: "no-store" });
          if (!response.ok) throw new Error(`captcha config ${response.status}`);
          const json = await response.json();
          if (!cancelled) {
            const provider: CaptchaProvider = ["turnstile", "geetest", "slider", "none"].includes(json?.provider)
              ? (json.provider as CaptchaProvider)
              : "none";
            setCaptchaConfig({
              provider,
              turnstile_site_key: String(json?.turnstile_site_key || ""),
              geetest_captcha_id: String(json?.geetest_captcha_id || ""),
            });
            setCaptchaConfigReady(true);
          }
          return;
        } catch {
          if (attempt < 2) await wait(250 * (attempt + 1));
        }
      }
      if (!cancelled) setError("验证配置加载失败，请刷新页面后重试");
    }
    async function loadAuthConfig() {
      try {
        const response = await fetch(`${API_BASE}/api/auth/security-config`, { cache: "no-store" });
        if (!response.ok) throw new Error("security config unavailable");
        const authJson = await response.json();
        if (!cancelled) {
          const registrationAllowed = authJson?.registration_enabled !== false;
          setAuthSecurityConfig({
            registration_enabled: registrationAllowed,
            email_verify_enabled: authJson?.email_verify_enabled !== false,
            password_reset_enabled: authJson?.password_reset_enabled !== false,
            frontend_url: String(authJson?.frontend_url || ""),
          });
          setSecurityConfigReady(true);
          if (!registrationAllowed) {
            setMode((prev) => {
              if (prev === "register") {
                setError("当前系统未开放注册");
                onModeChange?.("login");
                return "login";
              }
              return prev;
            });
          }
        }
      } catch {
        if (!cancelled) setError("验证配置加载失败，请刷新页面后重试");
      }
    }
    void Promise.all([loadCaptchaConfig(), loadAuthConfig()]);
    return () => {
      cancelled = true;
    };
  }, []);

  const checkEmailFormat = () => {
    const value = email.trim();
    if (!value.includes("@") || !value.slice(value.lastIndexOf("@") + 1).includes(".") || value.length > 254) {
      setError("邮箱格式不正确");
      return false;
    }
    return true;
  };

  const requestEmailAction = async (captchaToken: string) => {
    if (!authConfigReady || requestPendingRef.current) return;
    if (!email.trim()) {
      setError("请先输入邮箱地址");
      return;
    }
    if (!checkEmailFormat()) return;
    if (isRegister && !authSecurityConfig.email_verify_enabled) {
      setError("当前注册未启用邮箱验证，无需发送验证码");
      return;
    }
    if (isForgot && !authSecurityConfig.password_reset_enabled) {
      setError("当前未开启忘记密码邮箱重置");
      return;
    }
    const captchaProof = captchaToken || takeTurnstileToken();
    if (widgetVerificationEnabled && !captchaProof) {
      challenge.request(requestEmailAction);
      return;
    }
    if (activeProvider === "slider" && !captchaProof) {
      await openSliderChallenge("email");
      return;
    }
    const requestedEmail = emailRef.current;
    const requestedMode = mode;
    requestPendingRef.current = true;
    setCodeLoading(true);
    setError("");
    setInfo("");
    try {
      const endpoint = isForgot ? "/api/auth/forgot-password" : "/api/auth/send-code";
      const captchaFields = {
        captcha_token: activeProvider === "slider" ? captchaProof : null,
        turnstile_token: activeProvider === "turnstile" ? captchaProof : null,
        geetest_token: activeProvider === "geetest" ? captchaProof : null,
      };
      const body = isForgot
        ? { email: email.trim(), ...captchaFields }
        : { email: email.trim(), username: username.trim(), purpose: "register", ...captchaFields };
      const resp = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify(body),
      });
      const json = await resp.json().catch(() => ({}));
      const fallback = isForgot ? "重置链接发送失败" : "验证码发送失败";
      if (!resp.ok) throw new Error(getApiErrorMessage(json, fallback));
      if (emailRef.current !== requestedEmail || modeRef.current !== requestedMode) return;
      if (isForgot) setRequestedResetEmail(requestedEmail);
      setInfo(json.message || (isForgot ? "密码重置链接已发送，请查收邮箱。" : "验证码已发送"));
    } catch (err: any) {
      if (emailRef.current === requestedEmail && modeRef.current === requestedMode) {
        setError(err.message || String(err));
      }
    } finally {
      setCodeLoading(false);
      requestPendingRef.current = false;
      if (activeProvider === "turnstile") setTurnstileReset((value) => value + 1);
    }
  };

  const openSliderChallenge = async (purpose: "email" | "login" | "register") => {
    if (requestPendingRef.current || sliderLoading) return;
    setError("");
    setInfo("");
    setSliderError("");
    setSliderValue(0);
    setSliderLoading(true);
    try {
      const resp = await fetch(`${API_BASE}/api/auth/slider-captcha`);
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(getApiErrorMessage(json, "滑块验证加载失败"));
      setSliderChallengeId(json.challenge_id || ""); setSliderTarget(typeof json.target === "number" ? json.target : 1);
      setSliderPurpose(purpose);
      setSliderOpen(true);
      setSliderStartAt(Date.now());
    } catch (err: any) {
      setError(err.message || String(err));
    } finally {
      setSliderLoading(false);
    }
  };

  const verifySliderCaptcha = async (overrideValue?: number) => {
    if (!sliderChallengeId || sliderLoading) return;
    const effectiveValue = overrideValue ?? sliderValue;
    setSliderLoading(true);
    setSliderError("");
    try {
      const resp = await fetch(`${API_BASE}/api/auth/slider-captcha/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challenge_id: sliderChallengeId,
          position: effectiveValue / 100,
          duration_ms: Math.max(150, Date.now() - sliderStartAt),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(getApiErrorMessage(json, "滑块验证失败"));
      const captchaToken = json.captcha_token || "";
      setSliderOpen(false);
      setSliderValue(0);
      setSliderChallengeId("");
      if (sliderPurpose === "login") {
        await submitLogin(captchaToken);
      } else if (sliderPurpose === "register") {
        await submitRegister(captchaToken);
      } else {
        await requestEmailAction(captchaToken);
      }
    } catch (err: any) {
      setSliderError(err.message || String(err));
      setSliderValue(0);
      setSliderStartAt(Date.now());
      try {
        const resp = await fetch(`${API_BASE}/api/auth/slider-captcha`);
        const json = await resp.json().catch(() => ({}));
        if (resp.ok) { setSliderChallengeId(json.challenge_id || ""); setSliderTarget(typeof json.target === "number" ? json.target : 1); }
      } catch {
        // The visible error already tells the user to retry.
      }
    } finally {
      setSliderLoading(false);
    }
  };

  useEffect(() => {
    if (!sliderDragging) return;

    const updateFromPointer = (clientX: number) => {
      const track = sliderTrackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const handleWidth = 40;
      const maxTravel = Math.max(1, rect.width - handleWidth - 8);
      const next = ((clientX - rect.left - handleWidth / 2) / maxTravel) * 100;
      setSliderValue(Math.min(100, Math.max(0, next)));
    };

    const handlePointerMove = (event: PointerEvent) => {
      event.preventDefault();
      updateFromPointer(event.clientX);
    };

    const handlePointerUp = (event: PointerEvent) => {
      event.preventDefault();
      setSliderDragging(false);
      const track = sliderTrackRef.current;
      if (!track) {
        setSliderValue(0);
        return;
      }
      const rect = track.getBoundingClientRect();
      const handleWidth = 40;
      const maxTravel = Math.max(1, rect.width - handleWidth - 8);
      const next = Math.min(100, Math.max(0, ((event.clientX - rect.left - handleWidth / 2) / maxTravel) * 100));
      if (Math.abs(next / 100 - sliderTarget) <= 0.01) {
        setSliderValue(next);
        void verifySliderCaptcha();
      } else { setSliderValue(0); setSliderError(`请拖动到标记位置（约 ${Math.round(sliderTarget * 100)}%）`); }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp, { passive: false });
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [sliderDragging, sliderChallengeId, sliderLoading, sliderStartAt]);

  useEffect(() => {
    if (!sliderOpen) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setSliderOpen(false);
        setSliderValue(0);
        setSliderError("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sliderOpen]);

  const submitLogin = async (proof = "") => {
    if (!authConfigReady || requestPendingRef.current) return;
    if (!email.trim() || !password) {
      setError("请输入邮箱和密码");
      return;
    }
    if (!checkEmailFormat()) return;
    if (!agreeLegal) {
      setError("请先阅读并同意《服务条款》和《隐私政策》");
      return;
    }
    const effectiveProof = proof || takeTurnstileToken();
    if (widgetVerificationEnabled && !effectiveProof) {
      challenge.request(submitLogin);
      return;
    }
    if (activeProvider === "slider" && !effectiveProof) {
      await openSliderChallenge("login");
      return;
    }
    requestPendingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const resp = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders,
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(activeProvider === "slider" ? { captcha_token: effectiveProof } : {}),
          ...(activeProvider === "turnstile" ? { turnstile_token: effectiveProof } : {}),
          ...(activeProvider === "geetest" ? { geetest_token: effectiveProof } : {}),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(getApiErrorMessage(json, "邮箱或密码不正确"));
      try {
        if (rememberAccount) localStorage.setItem("steel_agent_remember_email", email.trim().toLowerCase());
        else localStorage.removeItem("steel_agent_remember_email");
        localStorage.removeItem("steel_agent_remember_username");
      } catch {
        // Remembering the account is a convenience only.
      }
      onLogin({
        username: String(json?.username || ""),
        role: typeof json?.role === "string" ? json.role : undefined,
        email: typeof json?.email === "string" ? json.email : undefined,
        avatar_version: typeof json?.avatar_version === "number" ? json.avatar_version : json?.avatar_version ?? null,
      });
    } catch (err: any) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
      requestPendingRef.current = false;
      if (activeProvider === "turnstile") setTurnstileReset((value) => value + 1);
    }
  };

  const submitRegister = async (proof = "") => {
    if (!authConfigReady || requestPendingRef.current) return;
    if (!authSecurityConfig.registration_enabled) {
      setError("当前系统未开放注册");
      return;
    }
    if (!username.trim() || !email.trim() || !password || !confirmPassword || (authSecurityConfig.email_verify_enabled && !emailCode.trim())) {
      setError("请完整填写注册信息");
      return;
    }
    if (!checkEmailFormat()) return;
    if (!agreeLegal) {
      setError("请先阅读并同意《服务条款》和《隐私政策》");
      return;
    }
    if (username.trim().length < 3) {
      setError("用户名至少 3 个字符");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    const captchaProof = authSecurityConfig.email_verify_enabled ? "" : (proof || takeTurnstileToken());
    if (!authSecurityConfig.email_verify_enabled && widgetVerificationEnabled && !captchaProof) {
      challenge.request(submitRegister);
      return;
    }
    if (!authSecurityConfig.email_verify_enabled && activeProvider === "slider" && !captchaProof) {
      await openSliderChallenge("register");
      return;
    }
    requestPendingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const resp = await fetch(`${API_BASE}/api/auth/register`, {
        method: "POST",
        credentials: "include",
        headers: authHeaders,
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          password,
          code: authSecurityConfig.email_verify_enabled ? emailCode.trim() : "disabled",
          ...(!authSecurityConfig.email_verify_enabled ? {
            ...(activeProvider === "slider" ? { captcha_token: captchaProof } : {}),
            ...(activeProvider === "turnstile" ? { turnstile_token: captchaProof } : {}),
            ...(activeProvider === "geetest" ? { geetest_token: captchaProof } : {}),
          } : {}),
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(getApiErrorMessage(json, "注册失败"));
      onLogin({
        username: String(json?.username || username.trim()),
        role: typeof json?.role === "string" ? json.role : undefined,
        email: typeof json?.email === "string" ? json.email : undefined,
        avatar_version: typeof json?.avatar_version === "number" ? json.avatar_version : json?.avatar_version ?? null,
      });
    } catch (err: any) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
      requestPendingRef.current = false;
      if (!authSecurityConfig.email_verify_enabled && activeProvider === "turnstile") {
        setTurnstileReset((value) => value + 1);
      }
    }
  };

  const submitResetPassword = async () => {
    if (!authConfigReady || requestPendingRef.current) return;
    if (!authSecurityConfig.password_reset_enabled) {
      setError("当前未开启忘记密码邮箱重置");
      return;
    }
    if (!email.trim() || !resetToken.trim() || !password || !confirmPassword) {
      setError("请通过邮件中的重置链接进入，并完整填写新密码");
      return;
    }
    if (!checkEmailFormat()) return;
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    requestPendingRef.current = true;
    setLoading(true);
    setError("");
    try {
      const resp = await fetch(`${API_BASE}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          token: resetToken.trim(),
          password,
        }),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(getApiErrorMessage(json, "密码重置失败"));
      setInfo("密码已重置，请重新登录");
      setMode("login");
      setPassword("");
      setConfirmPassword("");
      setResetToken("");
      notifyPasswordReset(email.trim().toLowerCase());
    } catch (err: any) {
      setError(err.message || String(err));
    } finally {
      setLoading(false);
      requestPendingRef.current = false;
    }
  };

  const submit = () => {
    if (mode === "login") return void submitLogin();
    if (mode === "register") return void submitRegister();
    if (mode === "reset") return void submitResetPassword();
    return void requestEmailAction("");
  };

  const switchMode = (nextMode: AuthMode) => {
    if (requestPendingRef.current || sliderLoading || nextMode === mode) return;
    if (nextMode === "register" && !authSecurityConfig.registration_enabled) {
      setError("当前系统未开放注册");
      return;
    }
    if ((nextMode === "forgot" || nextMode === "reset") && !authSecurityConfig.password_reset_enabled) {
      setError("当前未开启忘记密码邮箱重置");
      return;
    }
    setMode(nextMode);
    onModeChange?.(nextMode);
    setError("");
    setInfo("");
    setPassword("");
    setConfirmPassword("");
    setEmailCode("");
    if (nextMode !== "reset") setResetToken("");
    setSliderOpen(false);
    setSliderChallengeId("");
    setSliderValue(0);
    setSliderError("");
    setSliderPurpose("email");
    challenge.cancel();
  };

  const { title, subtitle, buttonText } = useMemo(() => {
    if (isRegister) {
      return { title: "创建账户", subtitle: "注册一个新账户开始使用", buttonText: "注册" };
    }
    if (isForgot) {
      return { title: "重置密码", subtitle: "输入邮箱地址，我们会发送密码重置链接", buttonText: "发送重置链接" };
    }
    if (isReset) {
      return { title: "设置新密码", subtitle: "请为你的账户设置新密码", buttonText: "重置密码" };
    }
    return { title: "欢迎回来", subtitle: "登录你的账户以继续使用", buttonText: "登录" };
  }, [isForgot, isRegister, isReset]);

  return (
    <div className="flex h-screen overflow-hidden bg-[#f5f0e8] text-[#2b2118] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <AuthBrandPanel />

      <main id="main-content" tabIndex={-1} className="relative flex min-w-0 flex-1 flex-col overflow-y-auto bg-[#f5f0e8] lg:w-[65%] lg:flex-none focus:outline-none">
        <a
          href="#auth-form"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#2b2118] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#f5f0e8] focus:shadow-lg"
        >
          跳转到表单
        </a>
        <header className="flex shrink-0 items-center justify-end gap-2.5 px-6 pt-5 lg:px-10">
          <div ref={languageMenuRef} className="relative w-32 shrink-0">
            <button
              type="button"
              data-i18n-ignore="true"
              onClick={() => setOpenHeaderMenu((open) => open === "language" ? null : "language")}
              className="relative flex h-9 w-full items-center justify-center rounded-lg border border-[#d8c9ba] px-2 text-xs font-semibold text-[#6f6258] transition-colors hover:border-[#cc785c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]"
              aria-label={language === "en" ? "Language" : "语言"}
              aria-haspopup="menu"
              aria-expanded={openHeaderMenu === "language"}
            >
              <span>{language === "en" ? "English" : "简体中文"}</span>
              <ChevronDown size={14} className="absolute right-2.5" aria-hidden="true" />
            </button>
            {openHeaderMenu === "language" && (
              <div role="menu" className="absolute left-1/2 top-full z-50 mt-1 w-full -translate-x-1/2 overflow-hidden rounded-lg border border-[#d8c9ba] bg-[#f8f1e8] p-1 shadow-lg overscroll-contain">
                {([["zh-CN", "简体中文"], ["en", "English"]] as const).map(([value, label]) => (
                  <button key={value} type="button" role="menuitemradio" aria-checked={language === value} onClick={() => { setLanguage(value); setOpenHeaderMenu(null); }} className="relative flex h-8 w-full items-center justify-center gap-2 rounded-md px-2 text-xs font-medium text-[#6f6258] transition-colors hover:bg-[#efe5da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]">
                    {label}{language === value && <Check size={13} className="absolute right-3" aria-hidden="true" />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div ref={themeMenuRef} className="relative w-32 shrink-0">
            <button
              type="button"
              onClick={() => setOpenHeaderMenu((open) => open === "theme" ? null : "theme")}
              className="relative flex h-9 w-full items-center justify-center rounded-lg border border-[#d8c9ba] px-2 text-xs font-semibold text-[#6f6258] transition-colors hover:border-[#cc785c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]"
              aria-label={language === "en" ? "Appearance" : "外观"}
              aria-haspopup="menu"
              aria-expanded={openHeaderMenu === "theme"}
            >
              <span className="absolute left-2.5 flex w-4 justify-center">
                {theme === "charcoal" ? <Moon size={14} aria-hidden="true" /> : theme === "ink-blue" ? <Droplets size={14} aria-hidden="true" /> : theme === "warm-orange" ? <Flame size={14} aria-hidden="true" /> : theme === "system" ? <Monitor size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
              </span>
              <span>{
                theme === "warm-white" ? (language === "en" ? "Warm white" : "暖白")
                  : theme === "charcoal" ? (language === "en" ? "Charcoal" : "炭黑")
                    : theme === "warm-orange" ? (language === "en" ? "Warm orange" : "暖橙")
                      : theme === "ink-blue" ? (language === "en" ? "Ink blue" : "墨蓝")
                        : (language === "en" ? "System" : "跟随系统")
              }</span>
              <ChevronDown size={14} className="absolute right-2.5" aria-hidden="true" />
            </button>
            {openHeaderMenu === "theme" && (
              <div role="menu" className="absolute left-1/2 top-full z-50 mt-1 w-full -translate-x-1/2 overflow-hidden rounded-lg border border-[#d8c9ba] bg-[#f8f1e8] p-1 shadow-lg overscroll-contain">
                {([
                  { value: "warm-white" as AppTheme, zh: "暖白", en: "Warm white", Icon: Sun },
                  { value: "charcoal" as AppTheme, zh: "炭黑", en: "Charcoal", Icon: Moon },
                  { value: "warm-orange" as AppTheme, zh: "暖橙", en: "Warm orange", Icon: Flame },
                  { value: "ink-blue" as AppTheme, zh: "墨蓝", en: "Ink blue", Icon: Droplets },
                  { value: "system" as AppTheme, zh: "跟随系统", en: "System", Icon: Monitor },
                ]).map(({ value, zh, en, Icon }) => {
                  const label = language === "en" ? en : zh;
                  return <button key={value} type="button" role="menuitemradio" aria-checked={theme === value} onClick={() => { setTheme(value); setOpenHeaderMenu(null); }} className="relative flex h-8 w-full items-center gap-2 rounded-md px-2 text-xs font-medium text-[#6f6258] transition-colors hover:bg-[#efe5da] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]">
                    <Icon size={14} className="ml-1 shrink-0" aria-hidden="true" />
                    <span className="flex-1 text-center">{label}</span>
                    <Check size={13} className={`mr-1 shrink-0 ${theme === value ? "opacity-100" : "opacity-0"}`} aria-hidden="true" />
                  </button>;
                })}
              </div>
            )}
          </div>
        </header>

        <div className="flex flex-1 items-center justify-center px-5 py-6">
        <div id="auth-form" className="w-full max-w-[420px] rounded-2xl border border-[#e6d8ca] bg-[#f8f1e8]/95 p-7 shadow-[0_24px_70px_rgba(72,52,38,0.14)] sm:p-8">
          <div className="mb-6">
            <h2 className="text-[22px] font-bold tracking-tight text-[#2b2118] [text-wrap:balance]">{title}</h2>
            <p className="mt-1.5 text-sm text-[#6f6258]">{subtitle}</p>
            {(mode === "login" || isRegister) && (
              <div className="mt-5 flex gap-8 border-b border-[#eadfd2]">
                <span className="-mb-px border-b-2 border-[#cc785c] pb-2.5 text-[15px] font-semibold text-[#cc785c]">
                  {isRegister ? "注册账号" : "账号登录"}
                </span>
              </div>
            )}
            {(isForgot || isReset) && (
              <button
                type="button"
                onClick={() => switchMode("login")}
                className="mt-4 text-sm font-medium text-[#cc785c] underline-offset-4 hover:underline"
              >
                ← 返回登录
              </button>
            )}
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="space-y-3">
            {isRegister && (
              <AuthField
                icon={<User size={18} />}
                label="用户名"
                name="username"
                autoComplete="username"
                spellCheck={false}
                required
                value={username}
                onChange={setUsername}
                onEnter={submit}
                placeholder="3-32 个字符…"
              />
            )}

            {(isForgot || isReset || isRegister || mode === "login") && (
              <AuthField
                icon={<Mail size={18} />}
                label="邮箱"
                name="email"
                type="email"
                autoComplete="email"
                spellCheck={false}
                required
                value={email}
                onChange={value => { setEmail(value); setEmailCode(""); }}
                onEnter={submit}
                placeholder="例如 name@example.com…"
              />
            )}

            {isRegister && authSecurityConfig.email_verify_enabled && (
              <div className="grid grid-cols-[minmax(0,1fr)_96px] items-end gap-3">
                <AuthField
                  icon={<Mail size={18} />}
                  label="邮箱验证码"
                  name="emailCode"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  spellCheck={false}
                  required
                  value={emailCode}
                  onChange={setEmailCode}
                  onEnter={submit}
                  placeholder="6 位验证码…"
                />
                <button
                  type="button"
                  onClick={() => void requestEmailAction("")}
                  disabled={!authConfigReady || codeLoading || sliderLoading || challenge.pending}
                  className="h-11 shrink-0 rounded-lg border border-[#cc785c]/40 bg-[#fffaf3]/80 px-3 text-sm font-medium text-[#cc785c] transition-colors hover:bg-[#cc785c]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] active:translate-y-[1px] motion-reduce:active:translate-y-0 disabled:opacity-50"
                >
                  {codeLoading || sliderLoading ? "发送中…" : "验证码"}
                </button>
              </div>
            )}

            {isForgot && (
              <button
                type="button"
                onClick={() => void requestEmailAction("")}
                disabled={!authConfigReady || codeLoading || sliderLoading || challenge.pending}
                className="h-11 w-full rounded-lg bg-[#c96f55] text-[15px] font-semibold tracking-wide text-white shadow-[0_10px_24px_rgba(126,66,47,0.26)] transition-colors hover:bg-[#bd6048] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] active:translate-y-[1px] motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {codeLoading || sliderLoading ? "发送中…" : "发送密码重置链接"}
              </button>
            )}

            {(mode === "login" || isRegister || isReset) && (
              <AuthField
                icon={<Lock size={18} />}
                label={isReset ? "新密码" : "密码"}
                name="password"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={setPassword}
                onEnter={submit}
                placeholder="至少 6 位密码…"
                right={
                  <button
                    type="button"
                    aria-label={showPassword ? "隐藏密码" : "显示密码"}
                    onClick={() => setShowPassword((value) => !value)}
                    className="rounded text-[#b0a69e] transition-colors hover:text-[#cc785c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]"
                  >
                    {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                }
              />
            )}

            {(isRegister || isReset) && (
              <AuthField
                icon={<Lock size={18} />}
                label="确认密码"
                name="confirmPassword"
                autoComplete="new-password"
                required
                type={showConfirmPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={setConfirmPassword}
                onEnter={submit}
                placeholder="再次输入密码…"
                right={
                  <button
                    type="button"
                    aria-label={showConfirmPassword ? "隐藏确认密码" : "显示确认密码"}
                    onClick={() => setShowConfirmPassword((value) => !value)}
                    className="rounded text-[#b0a69e] transition-colors hover:text-[#cc785c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]"
                  >
                    {showConfirmPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                }
              />
            )}

            {activeProvider === "turnstile" && !isReset && (
              <TurnstileWidget
                siteKey={captchaConfig.turnstile_site_key}
                resetSignal={turnstileReset}
                onToken={handleTurnstileToken}
                onError={setError}
              />
            )}
            {activeProvider === "geetest" && challenge.pending && !isReset && (
              <GeetestWidget
                apiBase={`${API_BASE}/api/auth`}
                resetSignal={0}
                onToken={challenge.onToken}
                onClose={challenge.cancel}
                onError={setError}
              />
            )}
          </form>

          {info && (
            <div role="status" aria-live="polite" className="mt-3 flex items-start gap-2 rounded-lg border border-green-200/70 bg-green-50/70 px-3 py-2.5 text-xs text-green-700">
              <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-green-500" aria-hidden="true" />
              <span>{info}</span>
            </div>
          )}
          {error && (
            <div role="alert" aria-live="polite" className="mt-3 rounded-lg border border-[#e8c6b9] bg-[#fff3ee]/80 px-3 py-2.5 text-xs leading-relaxed text-[#b96549]">{error}</div>
          )}

          {mode === "login" ? (
            <div className="mt-4 flex items-center justify-between text-sm">
              <label className="flex cursor-pointer items-center gap-2 text-[13px] text-[#6f6258]">
                <input
                  type="checkbox"
                  checked={rememberAccount}
                  onChange={(event) => setRememberAccount(event.target.checked)}
                  className="h-4 w-4 cursor-pointer rounded border-[var(--app-border)] accent-[var(--app-accent)]"
                />
                记住邮箱
              </label>
              {authSecurityConfig.password_reset_enabled && (
                <button type="button" className="text-[13px] font-medium text-[#cc785c] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] rounded" onClick={() => switchMode("forgot")}>
                  忘记密码？
                </button>
              )}
            </div>
          ) : null}

          {(mode === "login" || isRegister) && (
            <div className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-[#6f6258]">
              <input
                type="checkbox"
                id="agree-legal-checkbox"
                checked={agreeLegal}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setAgreeLegal(checked);
                  try {
                    if (checked) {
                      localStorage.setItem("steel_agent_legal_agreed", "1");
                    } else {
                      localStorage.removeItem("steel_agent_legal_agreed");
                    }
                  } catch {
                    // ignore storage errors
                  }
                }}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-[var(--app-border)] accent-[var(--app-accent)]"
              />
              <label htmlFor="agree-legal-checkbox" className="cursor-pointer">
                {language === "en" ? "I have read and agree to " : "我已阅读并同意"}
              </label>
              <span>
                <a
                  href="/terms"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#cc785c] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] rounded"
                >
                  《服务条款》
                </a>
                {language === "en" ? " and " : "和"}
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#cc785c] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] rounded"
                >
                  《隐私政策》
                </a>
              </span>
            </div>
          )}

          {!isForgot && (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!authConfigReady || loading || codeLoading || sliderLoading || challenge.pending}
              className="mt-5 h-11 w-full rounded-lg bg-[#c96f55] text-[15px] font-semibold tracking-wide text-white shadow-[0_10px_24px_rgba(126,66,47,0.26)] transition-[background-color,box-shadow,transform,opacity] hover:bg-[#bd6048] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#cc785c]/30 active:translate-y-[1px] motion-reduce:active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "处理中…" : buttonText}
            </button>
          )}

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[13px]">
            {mode === "login" && authSecurityConfig.registration_enabled ? (
              <>
                <span className="text-[#6f6258]">没有账号？</span>
                <button type="button" className="font-semibold text-[#cc785c] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] rounded" onClick={() => switchMode("register")}>
                  立即注册
                </button>
              </>
            ) : (
              <>
                <span className="text-[#6f6258]">{mode === "login" ? " " : "已有账号？"}</span>
                <button type="button" className="font-semibold text-[#cc785c] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] rounded" onClick={() => switchMode("login")}>
                  立即登录
                </button>
              </>
            )}
          </div>
        </div>
        </div>
        <footer className="shrink-0 px-4 pb-4">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-[13px] leading-relaxed text-[#9c8e7f]">
            <span>© 2026 钢铁智能体 · All Rights Reserved</span>
            <a
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[#cc785c]"
            >
              冀ICP备2026010950号-2
            </a>
            <a
              href="https://beian.mps.gov.cn/#/query/webSearch?code=13012502000102"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 transition-colors hover:text-[#cc785c]"
            >
              <img src="/gongan.png" alt="公安备案" width={18} height={18} className="h-[18px] w-[18px] shrink-0" />
              冀公网安备13012502000102号
            </a>
            <PlatformLegalLinks site={platformSite} />
          </div>
        </footer>
      </main>

      {sliderOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="完成滑块验证"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#2b2118]/50 px-4 backdrop-blur-sm overscroll-contain"
          onClick={() => {
            setSliderOpen(false);
            setSliderValue(0);
            setSliderError("");
          }}
        >
          <div
            className="w-full max-w-[360px] rounded-2xl border border-[#e6d8ca] bg-[#f5f0e8] p-5 shadow-[0_20px_60px_rgba(43,33,24,0.25)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-bold text-[#2b2118]">完成滑块验证</h3>
                <p className="mt-1 text-xs leading-relaxed text-[#6f6258]">
                  拖动滑块（或使用左右方向键后按回车）到标记位置，通过后自动{isForgot ? "发送密码重置链接" : sliderPurpose === "login" ? "完成登录" : sliderPurpose === "register" ? "完成注册" : "发送邮箱验证码"}。
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSliderOpen(false);
                  setSliderValue(0);
                  setSliderError("");
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e4d8cc] text-[#6f6258] transition-colors hover:border-[#cc785c]/40 hover:text-[#cc785c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c]"
                aria-label="关闭滑块验证"
                title="关闭"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5">
              <div ref={sliderTrackRef} className="relative h-12 select-none overflow-hidden rounded-lg border border-[#e4d8cc] bg-[#efe7db]">
                <div
                  className="absolute inset-y-0 left-0 rounded-l-lg bg-[#cc785c]/15 transition-[width] duration-75 motion-reduce:transition-none"
                  style={{ width: `${Math.min(100, Math.max(0, sliderValue))}%` }}
                />
                <div className="pointer-events-none absolute inset-y-1 w-0.5 bg-[#cc785c]/70" style={{ left: `calc(${Math.round(sliderTarget * 100)}% - 1px)` }} />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-medium text-[#6f6258] tabular-nums">
                  {sliderLoading ? "验证中…" : `拖动滑块到 ${Math.round(sliderTarget * 100)}% 标记处`}
                </div>
                <button
                  type="button"
                  role="slider"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(sliderValue)}
                  disabled={sliderLoading}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    setSliderStartAt(Date.now());
                    setSliderError("");
                    setSliderDragging(true);
                  }}
                  onKeyDown={(event) => {
                    if (sliderLoading) return;
                    const step = event.shiftKey ? 10 : 2;
                    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                      event.preventDefault();
                      setSliderError("");
                      setSliderValue((prev) => Math.min(100, prev + step));
                    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
                      event.preventDefault();
                      setSliderError("");
                      setSliderValue((prev) => Math.max(0, prev - step));
                    } else if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      if (Math.abs(sliderValue / 100 - sliderTarget) <= 0.02) {
                        void verifySliderCaptcha(sliderValue);
                      } else {
                        setSliderError(`请拖动或按方向键调至标记位置（约 ${Math.round(sliderTarget * 100)}%）`);
                      }
                    }
                  }}
                  className="absolute top-1 flex h-10 w-10 touch-none items-center justify-center rounded-lg bg-[#fffaf3] text-[#cc785c] shadow-[0_2px_8px_rgba(72,52,38,0.18)] transition-[left] duration-75 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#cc785c] disabled:cursor-not-allowed disabled:opacity-70"
                  style={{ left: `calc(${Math.min(100, Math.max(0, sliderValue))}% - ${sliderValue >= 98 ? 42 : 0}px)` }}
                  aria-label="拖动滑块完成验证"
                >
                  <ShieldCheck size={18} aria-hidden="true" />
                </button>
              </div>
              {sliderError && <div role="alert" aria-live="polite" className="mt-3 rounded-lg border border-[#e8c6b9] bg-[#fff3ee]/80 px-3 py-2 text-xs text-[#b96549]">{sliderError}</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
