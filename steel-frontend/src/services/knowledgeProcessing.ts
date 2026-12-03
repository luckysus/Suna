import type { KnowledgeSettings } from "./knowledgeWorkspace";

export type KnowledgeProcessOverrides = Pick<KnowledgeSettings,
  "parser_rules" | "parser_engine" | "enrichment" | "image_enabled" | "image_model_id" |
  "image_description_language" | "image_instructions" | "asr_enabled" | "audio_model_id" |
  "image_pipeline" | "image_vector_enabled" | "image_actions" |
  "opendataloader_hybrid" | "opendataloader_hybrid_url" | "opendataloader_hybrid_mode" | "opendataloader_hybrid_ocr" | "opendataloader_hybrid_fallback"> & {
  parser_engine_overrides?: { pdf_force_scanned: "true" | "false" };
  asr_language?: string;
};

export function processingOverrides(settings: KnowledgeSettings, forceScanned: boolean, asrLanguage: string): KnowledgeProcessOverrides {
  return {
    parser_rules: settings.parser_rules, parser_engine: settings.parser_engine,
    enrichment: settings.enrichment, image_enabled: settings.image_enabled, image_model_id: settings.image_model_id,
    image_description_language: settings.image_description_language, image_instructions: settings.image_instructions,
    image_pipeline: settings.image_pipeline, image_vector_enabled: settings.image_vector_enabled, image_actions: settings.image_actions,
    asr_enabled: settings.asr_enabled, audio_model_id: settings.audio_model_id,
    opendataloader_hybrid: settings.opendataloader_hybrid,
    opendataloader_hybrid_url: settings.opendataloader_hybrid_url,
    opendataloader_hybrid_mode: settings.opendataloader_hybrid_mode,
    opendataloader_hybrid_ocr: settings.opendataloader_hybrid_ocr,
    opendataloader_hybrid_fallback: settings.opendataloader_hybrid_fallback,
    parser_engine_overrides: { pdf_force_scanned: forceScanned ? "true" : "false" }, asr_language: asrLanguage,
  };
}
