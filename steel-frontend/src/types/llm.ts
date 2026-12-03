import type { ResolvedContextWindow } from "./modelContext";

export interface LLMModelInfo {
  id: string;
  name: string;
  provider?: string;
  /** Knowledge model profile metadata used by the conversation picker. */
  profile_id?: string;
  model_name?: string;
  base_url?: string;
  api_key_configured?: boolean;
  context_window?: ResolvedContextWindow;
}
