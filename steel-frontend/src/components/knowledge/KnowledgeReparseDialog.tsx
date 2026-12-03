import { useEffect, useState } from "react";
import type { DocumentProcessSnapshot, KnowledgeBase, KnowledgeDocument } from "../../services/knowledgeWorkspace";
import { documentProcessingConfig, emptySettings, kbPath, knowledgeRequest, settingsOf } from "../../services/knowledgeWorkspace";
import { processingOverrides } from "../../services/knowledgeProcessing";
import type { LiteratureProcessingOptions } from "../../services/literatureTypes";
import KnowledgeChunkingSettings, { type KnowledgeChunkingConfig } from "./KnowledgeChunkingSettings";
import KnowledgeParserStatus from "./KnowledgeParserStatus";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import { filename } from "./useKnowledgeDocuments";
import type { KnowledgeModelProfile } from "../../types/knowledgeModels";
import KnowledgeParserRules from "./KnowledgeParserRules";
import KnowledgeAdvancedSettings from "./KnowledgeAdvancedSettings";
import KnowledgeGraphSettings from "./KnowledgeGraphSettings";
import KnowledgeMultimodalSettings from "./KnowledgeMultimodalSettings";
import AppSelect from "../ui/AppSelect";
import { isSteelDesktop } from "../../desktop/api";

export default function KnowledgeReparseDialog({
  kb,
  document,
  busy,
  onClose,
  onSubmit,
}: {
  kb: KnowledgeBase;
  document: KnowledgeDocument;
  busy: boolean;
  onClose: () => void;
  onSubmit: (modelId: string | undefined, processing: LiteratureProcessingOptions) => Promise<void>;
}) {
  const desktop = isSteelDesktop();
  const [profiles, setProfiles] = useState<KnowledgeModelProfile[]>([]);
  const [settings, setSettings] = useState(() => settingsOf(kb));
  const [forceScanned, setForceScanned] = useState(false);
  const [asrLanguage, setAsrLanguage] = useState("");
  const [modelId, setModelId] = useState("");
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState<LiteratureProcessingOptions>({separators: [], enable_parent_child: false, parent_chunk_size: 2048, child_chunk_size: 512, strategy: "auto", token_limit: 0, languages: [], ...emptySettings().processing, ...kb.processing});
  const [applied, setApplied] = useState<DocumentProcessSnapshot | null>(null);
  const [useKbDefaults, setUseKbDefaults] = useState(false);
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  const [configLoading, setConfigLoading] = useState(true);
  const sourceLabel = applied?.source === "datasource" ? "数据源同步" : applied?.source === "reparse" ? "重新解析" : applied?.source === "upload" ? "上传" : "解析";
  const applySnapshot = (snapshot: DocumentProcessSnapshot | null) => {
    if (!snapshot?.config) return;
    const merged = {...settingsOf(kb), ...snapshot.config, processing: {...emptySettings().processing, ...snapshot.config.processing}};
    setSettings(merged);
    setProcessing(merged.processing);
  };
  useEffect(() => {
    let active = true;
    documentProcessingConfig(kb.id, document.id)
      .then(snapshot => { if (!active) return; setApplied(snapshot); applySnapshot(snapshot); })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : String(error)); })
      .finally(() => { if (active) setConfigLoading(false); });
    return () => { active = false; };
  }, [kb.id, document.id]);
  useEffect(() => {
    let active = true;
    knowledgeRequest<{ models: KnowledgeModelProfile[] }>(`${kbPath(kb.id)}/model-profiles`)
      .then(result => { if (active) setProfiles(result.models); })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : String(error)); });
    return () => { active = false; };
  }, [kb.id]);
  return <KnowledgeDialog title={`重新解析：${filename(document)}`} wide onClose={() => { if (!busy) onClose(); }}>
    <form className="space-y-4" onSubmit={async event => {
      event.preventDefault(); setError("");
      if ((processing.chunk_overlap ?? 0) >= (processing.max_chunk_size ?? 800) || (processing.min_chunk_size ?? 0) > (processing.max_chunk_size ?? 800)) {
        setError("最小分块和重叠长度必须小于最大分块长度。"); return;
      }
      try {
        if (saveAsDefault) {
          const current = settingsOf(kb);
          await knowledgeRequest(kbPath(kb.id), "PUT", {
            ...current,
            processing: {...current.processing, ...processing, embedding_model_id: current.processing.embedding_model_id},
            parser_engine: settings.parser_engine, parser_rules: settings.parser_rules,
            opendataloader_hybrid: settings.opendataloader_hybrid, opendataloader_hybrid_url: settings.opendataloader_hybrid_url,
            opendataloader_hybrid_mode: settings.opendataloader_hybrid_mode, opendataloader_hybrid_ocr: settings.opendataloader_hybrid_ocr,
            opendataloader_hybrid_fallback: settings.opendataloader_hybrid_fallback,
            image_enabled: settings.image_enabled, image_model_id: settings.image_model_id,
            image_description_language: settings.image_description_language, image_instructions: settings.image_instructions,
            image_pipeline: settings.image_pipeline, image_vector_enabled: settings.image_vector_enabled, image_actions: settings.image_actions,
            asr_enabled: settings.asr_enabled, audio_model_id: settings.audio_model_id, enrichment: settings.enrichment,
          });
        }
        await onSubmit(modelId || undefined, {...processing, process_config: processingOverrides(settings, forceScanned, asrLanguage)});
      } catch (error) {setError(error instanceof Error ? error.message : String(error));}
    }}>
      <p className="text-sm text-slate-600">{desktop ? "使用桌面端内置的解析与分块规则重新建立关键词索引。" : "默认沿用该文档上次解析配置；仅本次调整不会修改知识库默认配置。向量模型留空表示沿用当前模型。"}</p>
      <fieldset disabled={desktop} className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
        <p className="text-slate-600">{applied?.config
          ? `上次解析配置：第 ${applied.revision || 1} 版 · ${sourceLabel}${applied.fingerprint ? ` · ${applied.fingerprint.slice(0, 8)}` : ""}`
          : "暂无历史解析配置，将使用知识库当前默认值。"}</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={useKbDefaults} onChange={event => {
          const checked = event.target.checked;
          setUseKbDefaults(checked);
          if (checked) { setSettings(settingsOf(kb)); setProcessing({...emptySettings().processing, ...kb.processing}); }
          else applySnapshot(applied);
        }}/>使用知识库当前默认配置</label>
        {kb.can_manage && <label className="flex items-center gap-2"><input type="checkbox" checked={saveAsDefault} onChange={event => setSaveAsDefault(event.target.checked)}/>同时保存为知识库默认配置（仅解析与分块相关项）</label>}
      </fieldset>
      <KnowledgeParserStatus kbId={kb.id} filenames={[document.source_file || filename(document)]}/>
      <fieldset disabled={desktop || busy || configLoading} className="space-y-4">
      <label className="block text-sm">本次向量模型<AppSelect className="mt-2 w-full" triggerClassName="w-full rounded-lg border border-slate-200 px-3 py-2" value={modelId} onChange={setModelId} options={[{ value: "", label: "沿用知识库当前配置" }, ...profiles.filter(profile => profile.kind === "embedding").map(profile => ({ value: profile.id, label: `${profile.name} · ${profile.model_name}${profile.dimension ? `（${profile.dimension}维）` : ""}` }))]} /></label>
      <label className="block text-sm">解析模式<AppSelect aria-label="解析模式" className="w-full" triggerClassName={inputClass} value={processing.parse_mode || "precise"} onChange={v => setProcessing({...processing, parse_mode: v})} options={[{ value: "precise", label: "精确解析" }, { value: "fast", label: "快速解析" }]} /></label>
      <div className="flex flex-wrap gap-4">{([['extract_images', '提取图片'], ['extract_ocr', '图片文字识别'], ['extract_tables', '提取表格'], ['enable_formula', '识别公式']] as const).map(([field, label]) => <label key={field} className="flex gap-2 text-sm"><input type="checkbox" checked={!!processing[field]} onChange={event => setProcessing({...processing, [field]: event.target.checked})}/>{label}</label>)}</div>
      <label className="block text-sm">页码范围<input className={inputClass} value={processing.page_ranges || ""} placeholder="例如 1-5,8" onChange={event => setProcessing({...processing, page_ranges: event.target.value})}/></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={forceScanned} onChange={event => setForceScanned(event.target.checked)}/>PDF 强制扫描识别</label>
      {forceScanned && <p className="text-xs text-slate-500">本次使用 MinerU pipeline 强制 OCR，优先于快速解析与文字识别开关；适用于扫描 PDF。</p>}
      <details><summary className="cursor-pointer font-medium">本次解析规则</summary>
        <KnowledgeParserRules kbId={kb.id} value={settings.parser_rules} onChange={parser_rules => setSettings({...settings, parser_rules})}/>
      <label className="block text-sm">默认解析引擎<AppSelect aria-label="本次默认解析引擎" className="w-full" triggerClassName={inputClass} value={settings.parser_engine ?? "mineru"} onChange={v => setSettings({...settings, parser_engine: v as typeof settings.parser_engine})} options={[{ value: "mineru", label: "MinerU" }, { value: "paddleocr_vl_cloud", label: "PaddleOCR-VL Cloud" }, { value: "opendataloader", label: "OpenDataLoader" }, { value: "builtin", label: "内置解析" }, { value: "markitdown", label: "MarkItDown" }, { value: "anydoc", label: "AnyDoc" }]} /></label>
      </details>
      <KnowledgeChunkingSettings value={processing as KnowledgeChunkingConfig} onChange={value => setProcessing({...processing, ...value})}/>
      <details><summary className="cursor-pointer font-medium">本次问题生成与标签</summary>
        <KnowledgeAdvancedSettings value={settings.enrichment} models={profiles.filter(profile => profile.kind === "chat")} onChange={value => setSettings({...settings, enrichment: {...(settings.enrichment || emptySettings().enrichment!), ...value}})}/>
      </details>
      <details><summary className="cursor-pointer font-medium">本次图谱抽取</summary>
        <KnowledgeGraphSettings kbId={kb.id} value={settings.enrichment?.graph} summaryModelId={kb.summary_model_id} summaryProvider={kb.summary_provider} onChange={graph => setSettings({...settings, enrichment: {...(settings.enrichment || emptySettings().enrichment!), graph}})}/>
      </details>
      <details><summary className="cursor-pointer font-medium">本次图片理解与语音识别</summary>
        {(["image", "asr"] as const).map(mode => <KnowledgeMultimodalSettings key={mode} mode={mode} value={{...settings, processing}} profiles={profiles} onChange={value => {setSettings(value); setProcessing(value.processing);}}/>)}
        <label className="block text-sm">本次语音语言<input aria-label="本次语音语言" className={inputClass} maxLength={3} pattern="[a-z]{2,3}|" placeholder="留空自动识别，例如 zh 或 en" value={asrLanguage} onChange={event => setAsrLanguage(event.target.value)}/></label>
      </details>
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <div className="flex justify-end gap-2"><button type="button" className={buttonClass} disabled={busy} onClick={onClose}>取消</button><button type="submit" className={primaryClass} disabled={busy}>{busy ? "提交中…" : "开始重新解析"}</button></div>
    </form>
  </KnowledgeDialog>;
}
