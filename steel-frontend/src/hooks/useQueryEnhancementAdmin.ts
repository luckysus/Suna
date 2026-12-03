import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import {
  getQueryEnhancementAdminConfig,
  saveQueryEnhancementAdminConfig as saveQueryEnhancementAdminConfigRequest,
} from "../services/user";
import type { QueryEnhancementConfigInfo } from "../types/rag";

export const DEFAULT_QUERY_ENHANCEMENT_CONFIG: QueryEnhancementConfigInfo = {
  enable_contextual: true,
  enable_alias_expansion: true,
  enable_broad_rewrite: false,
  enable_multi_query: false,
  enable_hyde: false,
  enable_step_back: false,
  enable_decomposition: false,
  max_multi_queries: 3,
  max_decomposed_queries: 3,
  max_variant_chars: 240,
  max_hyde_chars: 800,
  max_total_chars: 2400,
  stage_timeout_seconds: 6,
};

function normalizeQueryEnhancementConfig(cfg: QueryEnhancementConfigInfo): QueryEnhancementConfigInfo {
  return {
    enable_contextual: cfg.enable_contextual !== false,
    enable_alias_expansion: cfg.enable_alias_expansion !== false,
    enable_broad_rewrite: cfg.enable_broad_rewrite === true,
    enable_multi_query: cfg.enable_multi_query === true,
    enable_hyde: cfg.enable_hyde === true,
    enable_step_back: cfg.enable_step_back === true,
    enable_decomposition: cfg.enable_decomposition === true,
    max_multi_queries: cfg.max_multi_queries || 3,
    max_decomposed_queries: cfg.max_decomposed_queries || 3,
    max_variant_chars: cfg.max_variant_chars || 240,
    max_hyde_chars: cfg.max_hyde_chars || 800,
    max_total_chars: cfg.max_total_chars || 2400,
    stage_timeout_seconds: cfg.stage_timeout_seconds || 6,
  };
}

type UseQueryEnhancementAdminArgs = {
  setSecuritySaving: Dispatch<SetStateAction<boolean>>;
  setProfileError: Dispatch<SetStateAction<string>>;
};

export function useQueryEnhancementAdmin({
  setSecuritySaving,
  setProfileError,
}: UseQueryEnhancementAdminArgs) {
  const [queryEnhancementConfig, setQueryEnhancementConfig] = useState<QueryEnhancementConfigInfo>(DEFAULT_QUERY_ENHANCEMENT_CONFIG);

  const loadQueryEnhancementConfig = useCallback(async () => {
    const resp = await getQueryEnhancementAdminConfig();
    if (!resp.ok) throw new Error(await resp.text());
    const cfg = await resp.json() as QueryEnhancementConfigInfo;
    setQueryEnhancementConfig(normalizeQueryEnhancementConfig(cfg));
    return cfg;
  }, []);

  const saveQueryEnhancementConfig = useCallback(async (next?: QueryEnhancementConfigInfo) => {
    const payload = next ?? queryEnhancementConfig;
    setSecuritySaving(true);
    setProfileError("");
    try {
      const resp = await saveQueryEnhancementAdminConfigRequest(payload);
      if (!resp.ok) throw new Error(await resp.text());
      const cfg = await resp.json() as QueryEnhancementConfigInfo;
      setQueryEnhancementConfig(normalizeQueryEnhancementConfig(cfg));
    } catch (err: any) {
      setProfileError(err.message || String(err));
    } finally {
      setSecuritySaving(false);
    }
  }, [queryEnhancementConfig, setProfileError, setSecuritySaving]);

  return {
    queryEnhancementConfig,
    setQueryEnhancementConfig,
    loadQueryEnhancementConfig,
    saveQueryEnhancementConfig,
  };
}
