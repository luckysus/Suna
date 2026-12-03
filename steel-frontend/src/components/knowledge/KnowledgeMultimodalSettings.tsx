import type { KnowledgeSettings } from "../../services/knowledgeWorkspace";
import type { KnowledgeModelProfile } from "../../types/knowledgeModels";
import AppSelect from "../ui/AppSelect";
import { inputClass } from "./KnowledgeSettingsForm";
import KnowledgeImagePipelineSettings from "./KnowledgeImagePipelineSettings";

export default function KnowledgeMultimodalSettings({ value, profiles, onChange, mode }: {
  value: KnowledgeSettings; profiles: KnowledgeModelProfile[];
  onChange: (value: KnowledgeSettings) => void; mode: "image" | "asr";
}) {
  const image = mode === "image";
  const enabled = image ? !!value.image_enabled : (value.asr_enabled ?? !!value.audio_model_id);
  const modelId = (image ? value.image_model_id : value.audio_model_id) || "";
  const models = profiles.filter(model => model.kind === (image ? "vision" : "asr"));
  const label = image ? "图片理解" : "语音识别";
  return <div className="space-y-0">
    <label className="flex items-start justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span className="min-w-0 flex-1"><span className="block">{image ? "多模态功能" : "启用音频语音识别"}</span><span className="mt-1 block text-xs leading-5 text-slate-500">{image ? "启用图片等多模态内容的理解能力" : "启用后可上传音频到知识库，系统自动将语音转写为文本并参与解析与检索"}</span></span><input className="mt-1" type="checkbox" checked={enabled} onChange={e => onChange(image
      ? {...value, image_enabled: e.target.checked, processing: {...value.processing, extract_images: e.target.checked || value.processing.extract_images}}
      : {...value, asr_enabled: e.target.checked})}/></label>
    {enabled && <>
      <label className="flex items-center justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span className="min-w-0 flex-1">{label}模型<span className="mt-1 block text-xs text-slate-500">{image ? "用于多模态理解的视觉语言模型（必选）" : "用于音频中语音转文本的识别模型（如 OpenAI Whisper）"}</span></span><AppSelect aria-label={`知识库${label}模型`} className="max-w-[360px] w-full" triggerClassName={inputClass} value={modelId} onChange={v => onChange(image ? {...value, image_model_id: v || null} : {...value, audio_model_id: v || null})} options={[{ value: "", label: `请选择${label}模型` }, ...(modelId && !models.some(model => model.id === modelId) ? [{ value: modelId, label: "当前选择不可用，请检查模型配置" }] : []), ...models.map(model => ({ value: model.id, label: `${model.name} · ${model.model_name}` }))]} /></label>
    {image && <>
      <KnowledgeImagePipelineSettings value={value} onChange={onChange}/>
      <label className="flex items-center justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span>图片描述语言</span><AppSelect aria-label="图片描述语言" className="max-w-[360px] w-full" triggerClassName={inputClass} value={value.image_description_language || ""} onChange={v => onChange({...value, image_description_language: v})} options={[["", "跟随文档语言"], ["zh", "中文"], ["en", "英语"], ["ja", "日语"], ["ko", "韩语"], ["ru", "俄语"], ["fr", "法语"], ["de", "德语"], ["es", "西班牙语"], ["pt", "葡萄牙语"], ["it", "意大利语"], ["ar", "阿拉伯语"]].map(([code, name]) => ({ value: code, label: name }))} /></label>
      <label className="block border-b border-slate-200 py-4 text-sm">图片解析要求<textarea aria-label="图片解析要求" className={`${inputClass} mt-2`} rows={3} maxLength={4000} value={value.image_instructions || ""} placeholder="例如：重点识别设备铭牌、型号、告警代码和表格中的单位…" onChange={e => onChange({...value, image_instructions: e.target.value})}/></label>
    </>}
    {image && <label className="flex items-start justify-between gap-8 border-b border-slate-200 py-4 text-sm"><span>图片原生向量检索<span className="mt-1 block text-xs text-slate-500">直接编码原图，需选择支持图文输入的 Embedding 模型；修改后需重新解析。</span></span><input aria-label="图片原生向量检索" type="checkbox" checked={!!value.image_vector_enabled} onChange={event => onChange({...value, image_vector_enabled: event.target.checked, vector_enabled: event.target.checked || value.vector_enabled, processing: {...value.processing, extract_images: event.target.checked || value.processing.extract_images}})}/></label>}
      <p className="pt-3 text-xs text-slate-500">{image ? "使用独立视觉模型理解提取的图片，说明参与索引。修改设置后需重新解析文档；失败时保留旧索引。" : "关闭后音频解析会明确提示未启用，保留已有索引。"}</p>
    </>}
  </div>;
}
