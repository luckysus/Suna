import { useEffect, useRef, useState } from "react";
import { useAppSettings } from "../context/AppSettingsContext";

// 极验 Geetest v3 官方 SDK（使用官方稳定入口，内部会加载匹配的版本）
const GEETEST_SCRIPT_SRC = "https://static.geetest.com/static/tools/gt.js";

interface GeetestCaptcha {
  onReady: (handler: () => void) => GeetestCaptcha;
  onSuccess: (handler: () => void) => GeetestCaptcha;
  onError: (handler: () => void) => GeetestCaptcha;
  onClose: (handler: () => void) => GeetestCaptcha;
  verify: () => void;
  destroy: () => void;
  getValidate: () => {
    geetest_challenge: string;
    geetest_validate: string;
    geetest_seccode: string;
  } | null;
}

declare global {
  interface Window {
    initGeetest?: (
      config: Record<string, unknown>,
      callback: (captcha: GeetestCaptcha) => void,
    ) => void;
  }
}

interface GeetestWidgetProps {
  apiBase: string; // 例如 "/api/auth"
  resetSignal: number;
  onToken: (proof: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

type WidgetStatus = "loading" | "ready" | "verified" | "error";

// 全局缓存：极验 SDK 只需加载一次
let geetestScriptLoaded = false;
let geetestScriptLoading: Promise<void> | null = null;

function loadGeetestScript(): Promise<void> {
  if (geetestScriptLoaded && window.initGeetest) {
    return Promise.resolve();
  }
  if (geetestScriptLoading) {
    return geetestScriptLoading;
  }
  geetestScriptLoading = new Promise<void>((resolve, reject) => {
    if (window.initGeetest) {
      geetestScriptLoaded = true;
      resolve();
      return;
    }
    const finish = () => {
      if (window.initGeetest) {
        geetestScriptLoaded = true;
        resolve();
        return true;
      }
      return false;
    };
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GEETEST_SCRIPT_SRC}"]`);
    if (existing) {
      const timer = window.setInterval(() => {
        if (finish()) window.clearInterval(timer);
      }, 100);
      window.setTimeout(() => {
        window.clearInterval(timer);
        if (!finish()) { existing.remove(); reject(new Error("极验脚本加载超时")); }
      }, 10000);
      return;
    }
    const script = document.createElement("script");
    script.src = GEETEST_SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      const timer = window.setInterval(() => {
        if (finish()) window.clearInterval(timer);
      }, 50);
      window.setTimeout(() => {
        window.clearInterval(timer);
        if (!finish()) { script.remove(); reject(new Error("极验脚本初始化失败")); }
      }, 5000);
    };
    script.onerror = () => { script.remove(); reject(new Error("极验脚本加载失败")); };
    document.head.appendChild(script);
  }).finally(() => {
    geetestScriptLoading = null;
  });
  return geetestScriptLoading;
}

export default function GeetestWidget({ apiBase, resetSignal, onToken, onError, onClose }: GeetestWidgetProps) {
  const { language } = useAppSettings();
  const [status, setStatus] = useState<WidgetStatus>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const [retrySignal, setRetrySignal] = useState(0);
  const onTokenRef = useRef(onToken);
  const onErrorRef = useRef(onError);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onTokenRef.current = onToken;
    onErrorRef.current = onError;
    onCloseRef.current = onClose;
  }, [onToken, onError, onClose]);

  useEffect(() => {
    let cancelled = false;
    let failed = false;
    let validating = false;
    let verified = false;
    let opened = false;
    let captcha: GeetestCaptcha | null = null;
    const controller = new AbortController();
    const fail = (message: string) => {
      if (cancelled || failed) return;
      failed = true;
      setStatus("error");
      setErrorMsg(message);
      onTokenRef.current("");
      onErrorRef.current(message);
      captcha?.destroy();
      captcha = null;
    };
    setStatus("loading");
    setErrorMsg("");
    onTokenRef.current("");
    async function init() {
      try {
        await loadGeetestScript();
        if (cancelled) return;

        // challenge 是一次性的，每次初始化都要重新获取
        const res = await fetch(`${apiBase}/geetest/register`, { credentials: "include", signal: controller.signal });
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok || !body?.success || !body?.data) {
          throw new Error(body?.message || "极验初始化失败，请稍后重试");
        }

        const { gt, challenge, success, new_captcha } = body.data;
        if (!gt || !challenge || !window.initGeetest) {
          throw new Error("极验参数不完整");
        }

        window.initGeetest(
          {
            gt,
            challenge,
            offline: success === 0,
            new_captcha: !!new_captcha,
            product: "bind",
            lang: language === "en" ? "en" : "zh-cn",
          },
          (instance: GeetestCaptcha) => {
            if (cancelled || failed) { instance.destroy(); return; }
            captcha = instance;
            instance
              .onReady(() => {
                if (cancelled || failed || opened) return;
                opened = true;
                setStatus("ready");
                try { instance.verify(); } catch { fail("极验验证组件出错，请刷新后重试"); }
              })
              .onSuccess(async () => {
                if (cancelled || failed || validating || verified) return;
                const result = instance.getValidate();
                if (!result) { fail("极验未返回有效凭证，请重试"); return; }
                validating = true;
                // Only the server-validated proof may submit the pending action.
                try {
                  const vr = await fetch(`${apiBase}/geetest/validate`, {
                    method: "POST",
                    credentials: "include",
                    signal: controller.signal,
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      challenge: result.geetest_challenge,
                      validate: result.geetest_validate,
                      seccode: result.geetest_seccode,
                    }),
                  });
                  const vb = await vr.json();
                  if (cancelled || failed) return;
                  if (vr.ok && vb?.success) {
                    verified = true;
                    setStatus("verified");
                    onTokenRef.current(result.geetest_challenge);
                  } else {
                    fail(vb?.message || "极验验证失败，请重试");
                  }
                } catch (err: any) {
                  fail(err?.message || "极验验证请求失败");
                } finally {
                  validating = false;
                }
              })
              .onError(() => {
                fail("极验验证组件出错，请刷新后重试");
              })
              .onClose(() => {
                if (!cancelled && !failed && !validating && !verified) onCloseRef.current();
              });
          },
        );
      } catch (error: any) {
        fail(error?.message || "初始化失败");
      }
    }
    void init();
    return () => {
      cancelled = true;
      controller.abort();
      captcha?.destroy();
    };
  }, [apiBase, language, resetSignal, retrySignal]);

  const handleRetry = () => {
    setRetrySignal(value => value + 1);
  };

  if (status !== "error") return null;

  return (
    <button
      type="button"
      onClick={handleRetry}
      className="w-full h-11 px-4 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 cursor-pointer border-rose-300 bg-rose-50 text-rose-700 transition-colors hover:bg-rose-100"
    >
      {`${errorMsg || "验证失败"}，点击重试`}
    </button>
  );
}
