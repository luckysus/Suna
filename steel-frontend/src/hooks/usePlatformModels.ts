import { useCallback, useEffect, useRef, useState } from "react";

export interface PlatformModelInfo {
  id: string;
  name: string;
  kind: string;
  model_name: string;
  dimension?: number | null;
  is_default?: boolean;
}

export interface PlatformModelsSnapshot {
  grantEnabled: boolean;
  dailyTokens: number;
  concurrency: number;
  remainingTokensToday: number | null;
  models: PlatformModelInfo[];
}

/**
 * 平台公共模型授权与剩余额度（脱敏）：个人模型优先，平台模型仅在
 * 管理员显式授权后可用。数据来自 /api/platform/models，不含任何密钥。
 */
export function usePlatformModels(authenticated: boolean) {
  const [snapshot, setSnapshot] = useState<PlatformModelsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);

  const reload = useCallback(async () => {
    if (!authenticated) {
      setSnapshot(null);
      return;
    }
    const current = ++sequence.current;
    setLoading(true);
    try {
      const response = await fetch("/api/platform/models", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const data = await response.json() as {
        models: PlatformModelInfo[];
        grant: { enabled: number | boolean; daily_tokens: number; concurrency: number };
        remaining_tokens_today: number | null;
      };
      if (sequence.current === current) {
        setSnapshot({
          grantEnabled: Boolean(data.grant?.enabled),
          dailyTokens: Number(data.grant?.daily_tokens) || 0,
          concurrency: Number(data.grant?.concurrency) || 0,
          remainingTokensToday:
            typeof data.remaining_tokens_today === "number" ? data.remaining_tokens_today : null,
          models: Array.isArray(data.models) ? data.models : [],
        });
      }
    } catch {
      if (sequence.current === current) setSnapshot(null);
    } finally {
      if (sequence.current === current) setLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    void reload();
    const refresh = () => { if (document.visibilityState === "visible") void reload(); };
    const onPush = () => { void reload(); };
    window.addEventListener("steel-agent:model-profiles-changed", refresh);
    window.addEventListener("steel-agent:platform-usage-changed", onPush);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    // Server-sent usage changes keep every open client in sync.
    const events = authenticated ? new EventSource("/api/platform/usage/stream") : null;
    events?.addEventListener("usage", onPush);
    return () => {
      window.removeEventListener("steel-agent:model-profiles-changed", refresh);
      window.removeEventListener("steel-agent:platform-usage-changed", onPush);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      events?.close();
    };
  }, [authenticated, reload]);

  return { platformModels: snapshot, loading, reload };
}
