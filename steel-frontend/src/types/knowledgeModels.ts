import type {ContextWindowSettings, ResolvedContextWindow} from './modelContext';

export type RerankLimits = {max_query_chars: number; max_document_chars: number; max_total_chars: number; max_documents: number; concurrency: number};
export type AsrOptions = {max_file_bytes: number; max_encoded_bytes: number; formats: string[]; timeout_seconds: number; response_format: 'json' | 'verbose_json' | 'text'; language_param: 'form' | 'header' | 'asr_options' | 'none'};
export type KnowledgeModelProfile = {
  id: string; name: string; provider: string; kind: 'chat' | 'embedding' | 'reranker' | 'asr' | 'vision';
  model_name: string; base_url: string; dimension: number | null; context_window: ResolvedContextWindow | null;
  input_format: 'text' | 'jina' | 'vllm' | 'dashscope' | 'ark' | 'nvidia' | 'gemini' | 'anthropic' | 'chat_audio' | 'tencent_lke' | 'volcengine';
  thinking_format: 'none' | 'enable_thinking' | 'thinking' | 'reasoning_effort'; region: string;
  rerank_limits: RerankLimits | null; asr_options: AsrOptions | null;
  revision: number; api_key_configured: boolean; secret_key_configured: boolean;
};
export type ModelDraft = Omit<KnowledgeModelProfile, 'id' | 'revision' | 'api_key_configured' | 'secret_key_configured' | 'context_window'> & {
  api_key: string; secret_key: string; context_window: ContextWindowSettings | null;
};
export const defaultRerankLimits = (): RerankLimits => ({max_query_chars: 8192, max_document_chars: 32000, max_total_chars: 1000000, max_documents: 100, concurrency: 4});
export const defaultAsrOptions = (): AsrOptions => ({max_file_bytes: 26214400, max_encoded_bytes: 41943040, formats: ['mp3','wav','m4a','flac','ogg','mp4','mov','webm','mkv','avi','mpeg','mpg'], timeout_seconds: 120, response_format: 'verbose_json', language_param: 'form'});
