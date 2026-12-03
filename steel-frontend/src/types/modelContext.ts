export type ContextWindowSettings = {
  mode: "recommended" | "manual";
  tokens: number | null;
};

export type ResolvedContextWindow = ContextWindowSettings & {
  recommended_tokens: number;
  effective_tokens: number;
  input_limit_tokens: number;
  output_limit_tokens: number | null;
  source: "default" | "model_rule" | "model_api_rule" | "provider_site_rule" | "template_model_rule" | "provider_model_rule" | "personal";
  rules_revision: number;
};

export const recommendedContextWindow = (): ContextWindowSettings => ({ mode: "recommended", tokens: null });

export function contextWindowSettings(value: ContextWindowSettings): ContextWindowSettings {
  return { mode: value.mode, tokens: value.tokens };
}

export function validContextWindow(value: ContextWindowSettings | null): boolean {
  return value === null || (value.tokens === null ? value.mode === "recommended"
    : Number.isInteger(value.tokens) && value.tokens > 0 && value.tokens <= 2147483647);
}
