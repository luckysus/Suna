import { useCallback, useEffect, useRef, useState } from "react";
import { knowledgeRequest, listChatModelProfiles, type ChatModelProfile } from "../services/knowledgeWorkspace";
import type { ResolvedContextWindow } from "../types/modelContext";

/** Refresh resolved capacities while retaining conversation usage separately. */
export function useChatModelProfiles(identity: string | null, defaultModel?: { provider: string; model_name: string; base_url: string } | null) {
  const defaultKey = defaultModel?.model_name && defaultModel.base_url ? JSON.stringify([defaultModel.provider, defaultModel.model_name, defaultModel.base_url]) : "";
  const [snapshot, setSnapshot] = useState<{ identity: string; models: ChatModelProfile[]; defaultKey: string; defaultContextWindow: ResolvedContextWindow | null } | null>(null);
  const scope = useRef(identity);
  const sequence = useRef(0);
  scope.current = identity;
  const reload = useCallback(async () => {
    if (identity === null) return;
    const current = ++sequence.current;
    try {
      const [provider, model_name, base_url] = defaultKey ? JSON.parse(defaultKey) : [];
      const [result, defaultContextWindow] = await Promise.all([
        listChatModelProfiles(),
        defaultKey ? knowledgeRequest<ResolvedContextWindow>("/model-context/resolve", "POST", { provider, model_name, base_url }).catch(() => null) : null,
      ]);
      if (scope.current === identity && current === sequence.current) {
        setSnapshot({ identity, models: result.models.filter(model => model.kind === "chat"), defaultKey, defaultContextWindow });
      }
    } catch (error) {
      if (scope.current === identity && current === sequence.current) {
        // Settle as loaded on failure so callers fall back instead of waiting forever.
        setSnapshot(previous => ({
          identity,
          models: previous?.identity === identity ? previous.models : [],
          defaultKey,
          defaultContextWindow: previous?.identity === identity ? previous.defaultContextWindow : null,
        }));
      }
      console.warn("模型配置刷新失败", error);
    }
  }, [identity, defaultKey]);

  useEffect(() => {
    if (identity === null) { setSnapshot(null); return; }
    void reload();
    const refresh = () => { if (document.visibilityState === "visible") void reload(); };
    window.addEventListener("steel-agent:model-profiles-changed", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 60000);
    return () => {
      sequence.current += 1;
      window.clearInterval(timer);
      window.removeEventListener("steel-agent:model-profiles-changed", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [identity, reload]);

  const current = snapshot?.identity === identity ? snapshot : null;
  return { models: current?.models ?? [], defaultContextWindow: current?.defaultKey === defaultKey ? current.defaultContextWindow : null, loaded: current !== null, reload };
}
