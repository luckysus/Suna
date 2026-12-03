import { useEffect, useState, type ReactNode } from "react";
import { Box, Cloud, Database, FileSearch, Files, HelpCircle, Image as ImageIcon, Info, Network, Settings, SlidersHorizontal, Sparkles, Volume2 } from "lucide-react";
import { defaultEnrichment, emptySettings, type KnowledgeBase, type KnowledgeSettings, type KnowledgeEnrichment } from "../../services/knowledgeWorkspace";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import { isSteelDesktop } from "../../desktop/api";
import type { KnowledgeModelProfile } from "../../types/knowledgeModels";
import KnowledgeParserRules from "./KnowledgeParserRules";
import KnowledgeGraphSettings from "./KnowledgeGraphSettings";
import KnowledgeAdvancedSettings from "./KnowledgeAdvancedSettings";
import KnowledgeChunkingSettings from "./KnowledgeChunkingSettings";
import KnowledgeStorageSettings from "./KnowledgeStorageSettings";
import KnowledgeVectorSettings from "./KnowledgeVectorSettings";
import KnowledgeMultimodalSettings from "./KnowledgeMultimodalSettings";
import KnowledgeParseOptions from "./KnowledgeParseOptions";
import KnowledgeProfilePanel from "./KnowledgeProfilePanel";
import KnowledgeRetrievalSettings from "./KnowledgeRetrievalSettings";
import AppSelect from "../ui/AppSelect";

export const inputClass =
  "w-full rounded-lg border border-[var(--app-border)] bg-[var(--app-bg)] px-3 py-2.5 text-base text-[var(--app-text)] outline-none transition-colors focus:border-[var(--app-accent)] focus:ring-2 focus:ring-[var(--app-border)]";
export const buttonClass =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface)] px-3.5 text-base font-medium text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:opacity-50";
export const primaryClass =
  "inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[var(--app-border-strong)] bg-[var(--app-accent)] px-4 text-base font-semibold text-[var(--app-bg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--app-border)] disabled:cursor-not-allowed disabled:opacity-50";
const navButtonClass = "knowledge-settings-nav-button inline-flex w-full cursor-pointer items-center justify-start gap-2 rounded-md border-0 px-3 py-2 text-base text-[var(--app-text)] hover:bg-[var(--app-surface-muted)]";
const settingRowClass = "flex items-center justify-between gap-8 border-b border-slate-200 py-4 text-base";

function AssistantWriteButton({kbId, label, prompt}: {kbId?: string; label: string; prompt: string}) {
  if (!kbId) return null;
  return <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 underline underline-offset-2"
    onMouseDown={event => event.preventDefault()}
    onClick={event => window.dispatchEvent(new CustomEvent("knowledge-assistant:write", {detail: {
      context: {knowledge_base_id: kbId}, title: "知识库设置", anchor: event.currentTarget, prompt,
    }}))}><Sparkles size={12}/>{label}</button>;
}
const settingInfoClass = "min-w-0 flex-1";
const settingControlClass = `${inputClass} w-[55%] max-w-[400px] shrink-0`;
type SettingsPanel = {id: string; label: string; group: string; content: ReactNode};

export default function KnowledgeSettingsForm({
  initial,
  editing = false,
  onSave,
  onCancel,
  knowledgeBaseId,
  hasFiles = false,
  onOpenProfileSettings,
  knowledgeBase,
  initialSection = "basic",
  panels = [],
}: {
  initial: KnowledgeSettings;
  editing?: boolean;
  onSave: (settings: KnowledgeSettings) => Promise<void>;
  onCancel?: () => void;
  knowledgeBaseId?: string;
  hasFiles?: boolean;
  onOpenProfileSettings?: (tab: "infrastructure") => void;
  knowledgeBase?: KnowledgeBase;
  initialSection?: string;
  panels?: SettingsPanel[];
}) {
  const [value, setValue] = useState(initial);
  const canEdit = !knowledgeBase || knowledgeBase.can_manage;
  const extraTabs = panels.map(panel => panel.id);
  const [section, setSection] = useState(initialSection);
  useEffect(() => setSection(initialSection), [initialSection]);
  const [visited, setVisited] = useState<string[]>([]);
  useEffect(() => {
    if (section.startsWith("aux:")) setVisited(current => current.includes(section) ? current : [...current, section]);
  }, [section]);
  const [models, setModels] = useState<{provider: string; display_name: string; model_name: string}[]>([]);
  const [profiles, setProfiles] = useState<KnowledgeModelProfile[]>([]);
  const [chunkingDirty, setChunkingDirty] = useState(false);
  const [modelError, setModelError] = useState("");
  const [embeddingStatus, setEmbeddingStatus] = useState<{ id: string; nonempty: boolean } | null>(null);
  const [embeddingError, setEmbeddingError] = useState("");
  const embeddingReason = !knowledgeBaseId ? "" : embeddingError ||
    (embeddingStatus?.id !== knowledgeBaseId ? "正在检查知识库内容，暂不能更换 Embedding 模型。" :
      embeddingStatus.nonempty ? "知识库已有文档或问答，不能更换 Embedding 模型。" : "");
  useEffect(() => {
    if (section !== "models" || !knowledgeBaseId) return;
    let active = true;
    setEmbeddingStatus(null);
    setEmbeddingError("");
    knowledgeRequest<{ knowledge_bases: KnowledgeBase[] }>("")
      .then(result => {
        const kb = result.knowledge_bases.find(item => item.id === knowledgeBaseId);
        if (!kb) throw new Error("无法确认知识库内容，暂不能更换 Embedding 模型。");
        if (active) setEmbeddingStatus({ id: knowledgeBaseId, nonempty: kb.document_count > 0 || kb.faq_count > 0 });
      })
      .catch(() => { if (active) setEmbeddingError("无法确认知识库内容，暂不能更换 Embedding 模型。请重新打开模型配置重试。"); });
    return () => { active = false; };
  }, [section, knowledgeBaseId]);
  useEffect(() => {
    let active = true;
    if (section === "models" || section === "advanced" || section === "images" || section === "audio" || (!editing && section === "basic")) {
      const endpoint = knowledgeBaseId ? `/${encodeURIComponent(knowledgeBaseId)}/model-profiles` : "/model-profiles";
      Promise.all([
        knowledgeRequest<{models: typeof models}>("/models"),
        knowledgeRequest<{models: typeof profiles}>(endpoint),
      ]).then(([legacy, owned]) => {
        if (!active) return;
        setModels(legacy.models); setProfiles(owned.models); setModelError("");
        if (!editing) {
          const chat = owned.models.find(model => model.kind === "chat" && model.api_key_configured) || owned.models.find(model => model.kind === "chat");
          const embedding = owned.models.find(model => model.kind === "embedding" && model.api_key_configured) || owned.models.find(model => model.kind === "embedding");
          setValue(current => ({
            ...current,
            summary_model_id: current.summary_model_id || chat?.id || null,
            summary_provider: current.summary_provider || (!chat ? legacy.models[0]?.provider || null : null),
            embedding_model_id: current.embedding_model_id || (current.kind === "faq" ? null : embedding?.id || null),
          }));
        }
      }).catch(e => {if (active) setModelError(e.message);});
    }
    return () => {active = false;};
  }, [section, knowledgeBaseId]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const isFaq = value.kind === "faq";
  const wiki = {...defaultEnrichment().wiki, ...(value.enrichment?.wiki || {})};
  const indexingLocked = editing && hasFiles;
  const ragEnabled = !isFaq && value.search_enabled !== false &&
    ((value.vector_enabled ?? true) || (value.keyword_enabled ?? true));
  const wikiOnly = !isFaq && wiki.enabled && !ragEnabled;
  const usesOpenDataLoader = value.parser_engine === "opendataloader" || value.parser_rules?.some(rule => rule.engine === "opendataloader");
  useEffect(() => {
    const basicSections = isFaq
      ? ["basic", "models", "vector", "retrieval", "faq"]
      : ["basic", "models", "vector", "retrieval", "parser", "chunking", "images", "audio", "graph", "advanced", "storage"];
    const allowed = [...(canEdit ? basicSections : []), ...extraTabs.map(id => `aux:${id}`)];
    if (!allowed.includes(section)) setSection(allowed[0] || "basic");
  }, [isFaq, section, canEdit, extraTabs.join(",")]);
  useEffect(() => {
    if (editing || chunkingDirty) return;
    setValue(current => ({
      ...current,
      processing: {
        ...current.processing,
        max_chunk_size: wikiOnly ? 2048 : 512,
        chunk_overlap: wikiOnly || current.processing.segment_mode !== "custom" ? 0 : (current.processing.chunk_overlap ?? 80),
        enable_parent_child: wikiOnly ? false : true,
      },
    }));
  }, [editing, chunkingDirty, wikiOnly]);
  const updateWiki = (patch: Partial<KnowledgeEnrichment["wiki"]>) => {
    setValue({
      ...value,
      enrichment: {
        ...defaultEnrichment(),
        ...(value.enrichment || {}),
        wiki: {...wiki, ...patch},
      },
    });
  };
  return (
    <div className="grid h-full min-h-0 gap-0 md:grid-cols-[208px_minmax(0,1fr)]">
      <nav aria-label="知识库设置分类" className="knowledge-settings-nav flex min-h-0 flex-wrap gap-2 overflow-y-auto border-b bg-slate-50 pb-3 md:flex-col md:border-b-0 md:border-r md:pr-2">
        <div className="w-full border-b border-slate-200 px-3 py-3 text-base font-semibold text-slate-900">{editing ? "知识库设置" : "新建知识库"}</div>
        {canEdit && <>
        <p className="w-full px-3 py-2 text-xs text-slate-500">基础</p>
        {([['basic', '基本信息', Info], ['models', '模型配置', Box], ['vector', '向量存储', Database], ['retrieval', '检索设置', SlidersHorizontal]] as const).map(([key, label, Icon]) => <button key={key} type="button" disabled={busy} aria-current={section === key ? "page" : undefined} className={`knowledge-settings-nav-button ${navButtonClass} ${section === key ? "bg-emerald-50 font-medium text-emerald-600" : ""}`} onClick={() => setSection(key)}><Icon size={16} strokeWidth={1.8} />{label}</button>)}
        {isFaq && <button type="button" disabled={busy} aria-current={section === "faq" ? "page" : undefined} className={`knowledge-settings-nav-button ${navButtonClass} ${section === "faq" ? "bg-emerald-50 font-medium text-emerald-600" : ""}`} onClick={() => setSection("faq")}><HelpCircle size={16} strokeWidth={1.8} />FAQ 设置</button>}
        {!isFaq && <><p className="w-full px-3 pb-1 pt-3 text-xs text-slate-400">索引与解析</p>{([['parser', '解析引擎', FileSearch], ['chunking', '分块设置', Files], ['images', '图像处理', ImageIcon], ['audio', '音频处理', Volume2], ['graph', '知识图谱', Network], ['advanced', '高级设置', Settings]] as const).map(([key, label, Icon]) => <button key={key} type="button" disabled={busy} aria-current={section === key ? "page" : undefined} className={`knowledge-settings-nav-button ${navButtonClass} ${section === key ? "bg-emerald-50 font-medium text-emerald-600" : ""}`} onClick={() => setSection(key)}><Icon size={16} strokeWidth={1.8} />{label}</button>)}</>}
        {!isFaq && <><p className="w-full px-3 py-2 text-xs text-slate-500">存储与数据</p><button type="button" disabled={busy} aria-current={section === "storage" ? "page" : undefined} className={`knowledge-settings-nav-button ${navButtonClass} ${section === "storage" ? "bg-emerald-50 font-medium text-emerald-600" : ""}`} onClick={() => setSection("storage")}><Cloud size={16} strokeWidth={1.8} />存储引擎</button></>}
        </>}
        {Array.from(new Set(panels.map(panel => panel.group))).map(group => {
          const tabs = panels.filter(panel => panel.group === group);
          return <div key={group} className="w-full"><p className="px-3 pb-1 pt-3 text-xs text-slate-400">{group}</p>{tabs.map(panel => <button key={panel.id} type="button" disabled={busy} aria-current={section === `aux:${panel.id}` ? "page" : undefined} className={`knowledge-settings-nav-button ${navButtonClass} ${section === `aux:${panel.id}` ? "bg-emerald-50 font-medium text-emerald-600" : ""}`} onClick={() => setSection(`aux:${panel.id}`)}>{panel.label}</button>)}</div>;
        })}
      </nav>
      <div className="min-h-0 min-w-0 overflow-hidden">
      {canEdit && <form className="h-full" hidden={section.startsWith("aux:")}
      onInvalidCapture={(event) => {
        const target = event.target as HTMLElement;
        setSection(target.closest("[data-settings-section]")?.getAttribute("data-settings-section") || "basic");
      }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (value.image_enabled && (!value.image_model_id || !value.processing.extract_images)) {
          setSection("images"); setError("启用图片理解需要选择视觉模型并启用提取图片。"); return;
        }
        if (value.asr_enabled && !value.audio_model_id) {
          setSection("models"); setError("启用语音识别需要选择ASR模型。"); return;
        }
        if (!isSteelDesktop() && !value.summary_model_id && !value.summary_provider) {
          setSection("models"); setError("请选择 LLM 模型。"); return;
        }
        if (!isSteelDesktop() && !isFaq && ragEnabled && !value.embedding_model_id && profiles.some(model => model.kind === "embedding")) {
          setSection("models"); setError("RAG 检索需要配置 Embedding 模型。"); return;
        }
        if (value.kind !== "faq" && value.search_enabled !== false && value.vector_enabled === false && value.keyword_enabled === false) {
          setSection("basic"); setError("启用知识库检索时，至少需要保留关键词检索或向量检索之一。"); return;
        }
        if ((value.processing.min_chunk_size ?? 50) > (value.processing.max_chunk_size ?? 500) || (value.processing.chunk_overlap ?? 0) >= (value.processing.max_chunk_size ?? 500)) {
          setSection("chunking");
          setError("最小分块长度不能大于最大长度，重叠长度必须小于最大长度。");
          return;
        }
        setBusy(true);
        setError("");
        try {
          const normalized = {
            ...value,
            processing: {
              ...value.processing,
              chunk_overlap: value.processing.segment_mode === "custom" ? (value.processing.chunk_overlap ?? 0) : 0,
            },
          };
          const submitted = isFaq ? {
            ...normalized,
            wiki_model_id: null,
            asr_enabled: false,
            audio_model_id: null,
            image_enabled: false,
            image_model_id: null,
            image_pipeline: emptySettings().image_pipeline,
            image_vector_enabled: false,
            image_actions: undefined,
            enrichment: {
              ...defaultEnrichment(),
              question_generation: normalized.enrichment?.question_generation || defaultEnrichment().question_generation,
              auto_tag: normalized.enrichment?.auto_tag || defaultEnrichment().auto_tag,
              table_metadata_instructions: normalized.enrichment?.table_metadata_instructions || "",
            },
          } : normalized;
          await onSave(submitted);
        } catch (error) {
          setError(String(error instanceof Error ? error.message : error));
        } finally {
          setBusy(false);
        }
      }}
      >
      <fieldset disabled={busy || !canEdit} className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden px-8 pb-0 pt-7">
        <div className="min-h-0 flex-1 overflow-y-auto">
        {section === "audio" && !isFaq && <section className="space-y-4"><header><h3 className="text-xl font-semibold">音频语音识别</h3><p className="mt-2 text-sm text-slate-500">配置语音识别（ASR），启用后可上传音频文件并整段转写为文本（常见格式：mp3、wav、m4a、flac、ogg 等）。暂不支持视频上传。</p></header><KnowledgeMultimodalSettings mode="asr" value={value} profiles={profiles} onChange={setValue}/></section>}
        {section === "graph" && !isFaq && <KnowledgeGraphSettings kbId={knowledgeBaseId || ""} value={value.enrichment?.graph} summaryModelId={value.summary_model_id} summaryProvider={value.summary_provider} onChange={graph => setValue({...value, enrichment: {...value.enrichment!, graph}})}/>}
        {section === "faq" && isFaq && <section data-settings-section="faq" className="space-y-5"><header><h3 className="text-xl font-semibold">问答</h3><p className="mt-2 text-sm text-slate-500">设置 FAQ 知识库的索引策略和问答组织方式</p></header><label className="block space-y-2 text-sm"><span>索引方式<span className="ml-1 text-red-500">*</span></span><div className="inline-flex overflow-hidden rounded-md border border-slate-300"><button type="button" className={`border-0 px-4 py-2 text-sm ${value.faq_config?.index_mode === "question_only" ? "bg-emerald-500 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`} aria-pressed={value.faq_config?.index_mode === "question_only"} onClick={() => setValue({...value, faq_config: {...(value.faq_config || {index_mode: "question_only", question_index_mode: "separate"}), index_mode: "question_only"}})}>仅索引问题</button><button type="button" className={`border-0 border-l border-slate-300 px-4 py-2 text-sm ${value.faq_config?.index_mode === "question_answer" ? "bg-emerald-500 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`} aria-pressed={value.faq_config?.index_mode === "question_answer"} onClick={() => setValue({...value, faq_config: {...(value.faq_config || {index_mode: "question_only", question_index_mode: "separate"}), index_mode: "question_answer"}})}>索引问答</button></div><span className="block text-xs text-slate-500">仅索引问题可提升精度，索引问答可提高召回率</span></label><label className="block space-y-2 text-sm"><span>问题索引方式<span className="ml-1 text-red-500">*</span></span><div className="inline-flex overflow-hidden rounded-md border border-slate-300"><button type="button" className={`border-0 px-4 py-2 text-sm ${value.faq_config?.question_index_mode === "combined" ? "bg-emerald-500 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`} aria-pressed={value.faq_config?.question_index_mode === "combined"} onClick={() => setValue({...value, faq_config: {...(value.faq_config || {index_mode: "question_only", question_index_mode: "separate"}), question_index_mode: "combined"}})}>合并索引</button><button type="button" className={`border-0 border-l border-slate-300 px-4 py-2 text-sm ${value.faq_config?.question_index_mode === "separate" ? "bg-emerald-500 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`} aria-pressed={value.faq_config?.question_index_mode === "separate"} onClick={() => setValue({...value, faq_config: {...(value.faq_config || {index_mode: "question_only", question_index_mode: "separate"}), question_index_mode: "separate"}})}>分别索引</button></div><span className="block text-xs text-slate-500">合并索引：标准问和相似问合并索引；分别索引：标准问和每个相似问独立索引，检索更精确但需要更多存储</span></label><p className="rounded-md bg-slate-50 p-3 text-sm text-slate-500">FAQ 条目由标准问、相似问、反例和多个答案组成，可在知识库详情中批量导入、编辑。</p></section>}
        {section === "advanced" && !isFaq && <KnowledgeAdvancedSettings ragEnabled={ragEnabled} value={value.enrichment ? {question_generation: value.enrichment.question_generation, auto_tag: value.enrichment.auto_tag, table_metadata_instructions: value.enrichment.table_metadata_instructions} : undefined} models={profiles.filter(model => model.kind === "chat").map(model => ({id: model.id, name: model.name, model_name: model.model_name}))} onChange={enrichment => setValue({...value, enrichment: {...value.enrichment!, ...enrichment}})}/>}
        {section === "storage" && !isFaq && <KnowledgeStorageSettings kbId={knowledgeBaseId} hasFiles={hasFiles} value={value.storage_backend_id} onChange={storage_backend_id => setValue({...value, storage_backend_id})} onOpenSettings={onOpenProfileSettings ? () => { onCancel?.(); onOpenProfileSettings("infrastructure"); } : undefined}/>}
        <section hidden={section !== "retrieval"} data-settings-section="retrieval" className="space-y-5">
          <KnowledgeRetrievalSettings value={value.retrieval} onChange={retrieval => setValue({ ...value, retrieval })}/>
        </section>
        <section hidden={section !== "vector"} data-settings-section="vector" className="min-h-full">
          <KnowledgeVectorSettings kbId={knowledgeBaseId} editing={editing} value={value.vector_store_id} onChange={vector_store_id => setValue({...value, vector_store_id})} onOpenSettings={onOpenProfileSettings ? () => { onCancel?.(); onOpenProfileSettings("infrastructure"); } : undefined}
            vectorEnabled={value.vector_enabled ?? false} onVectorEnabled={vector_enabled => setValue({...value, vector_enabled})} />
        </section>
        <section hidden={section !== "basic"} data-settings-section="basic" className="space-y-5">
        <header><h3 className="text-xl font-semibold">基本信息</h3><p className="mt-2 text-sm text-slate-500">设置知识库的名称和描述信息</p></header>
        <label className="block space-y-2 text-sm">
          <span>知识库名称<span className="ml-1 text-red-500">*</span></span>
          <input
            autoFocus
            required
            maxLength={50}
            className={inputClass}
            value={value.name}
            onChange={(e) => setValue({ ...value, name: e.target.value })}
            placeholder="请输入知识库名称"
          />
        </label>
        <label className="block space-y-2 text-sm">
          <span>知识库描述</span>
          <textarea
            rows={3}
            maxLength={200}
            className={inputClass}
            value={value.description}
            onChange={(e) =>
              setValue({ ...value, description: e.target.value })
            }
            placeholder="请输入知识库描述（可选）"
          />
          <span className="block text-right text-xs text-slate-400">{value.description.length}/200</span>
        </label>
        <label className="block space-y-2 text-sm"><span className="block">知识库类型<span className="ml-1 text-red-500">*</span></span>
        <div className="inline-flex overflow-hidden rounded-md border border-slate-300">
          {(
            [
              ["document", "文档"],
              ["faq", "问答"],
            ] as const
          ).map(([kind, title]) => (
            <button
              key={kind}
              type="button"
              disabled={editing}
              aria-pressed={value.kind === kind}
              onClick={() => {
                setValue({
                  ...value,
                  kind,
                  enrichment: kind === "document"
                    ? {...defaultEnrichment(), ...(value.enrichment || {}), wiki: {...wiki, enabled: false}}
                    : value.enrichment,
                });
                setSection(kind === "faq"
                  ? (["basic", "models", "faq"].includes(section) ? section : "faq")
                  : section === "faq" ? "basic" : section);
                setError("");
              }}
              className={`border-0 px-5 py-2 text-sm ${value.kind === kind ? "bg-emerald-500 text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              {title}
            </button>
          ))}
        </div>
        </label>
        {knowledgeBaseId && <label className="block space-y-2 text-sm"><span>知识库 ID</span><span className="block text-xs text-slate-500">API 集成时可使用此 ID 指定知识库</span><div className="flex gap-2"><input className={`${inputClass} bg-slate-50`} readOnly value={knowledgeBaseId}/><button type="button" className={buttonClass} onClick={() => void navigator.clipboard.writeText(knowledgeBaseId).catch(() => setError("复制失败，请手动选择并复制知识库 ID"))}>复制</button></div></label>}
        <p className="text-xs text-slate-400">问答类型适合结构化问答数据；文档型支持文件解析与分块，按需开启 Wiki 知识库索引。</p>
        {knowledgeBaseId && <label className="block space-y-2 text-sm"><span>助手操作权限上限</span><AppSelect aria-label="助手操作权限上限" className="w-full" triggerClassName={inputClass} value={value.assistant_max_mode || 'auto_write'} onChange={v => setValue({...value, assistant_max_mode: v as KnowledgeSettings['assistant_max_mode']})} options={[{ value: "read_only", label: "只读" }, { value: "confirm", label: "最多逐次确认" }, { value: "auto_write", label: "允许自动可恢复写入" }]} /><span className="block text-xs text-slate-500">服务端对每次工具执行校验此上限；危险操作始终需要确认。</span></label>}
        {!isFaq && <fieldset className="space-y-3 text-sm"><legend className="font-medium">索引策略<span className="ml-1 text-red-500">*</span></legend><p className="text-xs text-slate-500">配置文档上传后的处理管道，可以独立开启或关闭每种索引方式</p><div className={`grid grid-cols-2 gap-3 ${indexingLocked ? "opacity-60" : ""}`}><label className={`rounded-lg border p-4 ${ragEnabled ? "border-emerald-500 bg-emerald-50" : "border-slate-200"}`}><span className="flex items-center gap-2 font-medium"><input type="checkbox" checked={ragEnabled} disabled={indexingLocked} onChange={e => setValue({...value, search_enabled: e.target.checked, vector_enabled: e.target.checked, keyword_enabled: e.target.checked})}/>RAG 检索</span><span className="mt-2 block text-xs text-slate-500">对文档进行分块、向量化和关键词索引，支持混合检索</span></label><label className={`rounded-lg border p-4 ${wiki.enabled ? "border-emerald-500 bg-emerald-50" : "border-slate-200"}`}><span className="flex items-center gap-2 font-medium"><input type="checkbox" checked={wiki.enabled} disabled={indexingLocked} onChange={e => updateWiki({enabled: e.target.checked})}/>Wiki 知识库 <span className="rounded bg-emerald-100 px-1 text-[10px] text-emerald-700">NEW</span></span><span className="mt-2 block text-xs text-slate-500">自动生成互相关联的 Wiki 知识页面，构建结构化知识体系</span></label></div>{indexingLocked && <p className="text-xs text-amber-700">知识库已有内容，索引策略暂不支持调整。如需变更，请先清空知识库。</p>}</fieldset>}
        {!isFaq && wiki.enabled && <div className="space-y-4 text-sm"><label className="block space-y-2"><span>提取粒度</span><span className="block text-xs text-slate-500">控制每篇文档抽取的 Wiki 实体/概念数量。粒度越细，索引越聚焦；粒度越粗，索引越详尽</span><div className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white"><button type="button" className={`border-0 px-4 py-2 text-sm ${wiki.extraction_granularity === "focused" ? "bg-emerald-500 text-white" : "text-slate-700 hover:bg-slate-50"}`} aria-pressed={wiki.extraction_granularity === "focused"} onClick={() => updateWiki({extraction_granularity: "focused"})}>聚焦</button><button type="button" className={`border-0 border-l border-slate-300 px-4 py-2 text-sm ${wiki.extraction_granularity === "standard" ? "bg-emerald-500 text-white" : "text-slate-700 hover:bg-slate-50"}`} aria-pressed={wiki.extraction_granularity === "standard"} onClick={() => updateWiki({extraction_granularity: "standard"})}>标准</button><button type="button" className={`border-0 border-l border-slate-300 px-4 py-2 text-sm ${wiki.extraction_granularity === "exhaustive" ? "bg-emerald-500 text-white" : "text-slate-700 hover:bg-slate-50"}`} aria-pressed={wiki.extraction_granularity === "exhaustive"} onClick={() => updateWiki({extraction_granularity: "exhaustive"})}>详尽</button></div><span className="block text-xs text-slate-500">{wiki.extraction_granularity === "focused" ? "只抽取文档的主角（如简历 → 人物和项目）。最干净，但可能漏掉次要实体。" : wiki.extraction_granularity === "exhaustive" ? "抽取所有可识别的命名实体与概念，包括一带而过的技术栈。适合将知识库当作术语表使用。" : "抽取主角 + 被详细描述的次要实体/概念。跳过一带而过的通用名词。适合大多数场景。"}</span></label><label className="flex items-center justify-between gap-4 rounded-md border border-slate-200 px-4 py-3"><span className="space-y-1"><span className="block font-medium">自动生成 Wiki</span><span className="block text-xs text-slate-500">关闭后上传文档不会自动编译 Wiki，需手动触发。</span></span><input type="checkbox" checked={wiki.auto_generate} onChange={e => updateWiki({auto_generate: e.target.checked})}/></label><label className="block space-y-2"><span className="flex items-center gap-2">Wiki 内容生成要求<AssistantWriteButton kbId={knowledgeBaseId} label="AI 帮你写" prompt={`请帮我撰写或优化「Wiki 内容生成要求」。当前内容：${wiki.content_instructions || "（未填写）"}\n请给出可直接粘贴的完整文本。`}/></span><span className="block text-xs text-slate-500">控制摘要、页面和首页的表达重点；引用、合并与防幻觉规则由系统固定维护。修改后需重新解析才能影响已有内容。</span><textarea className={inputClass} rows={3} maxLength={4000} value={wiki.content_instructions} onChange={e => updateWiki({content_instructions: e.target.value})} placeholder="例如：使用法务审阅口吻，优先展示责任主体、时间线和风险提示…"/></label><label className="block space-y-2"><span className="flex items-center gap-2">Wiki 提取重点<AssistantWriteButton kbId={knowledgeBaseId} label="AI 帮你写" prompt={`请帮我撰写或优化「Wiki 提取重点」。当前内容：${wiki.extraction_instructions || "（未填写）"}\n请给出可直接粘贴的完整文本。`}/></span><span className="block text-xs text-slate-500">说明应重点识别的领域实体和概念，不会替换系统的 JSON 与引用协议。</span><textarea className={inputClass} rows={3} maxLength={4000} value={wiki.extraction_instructions} onChange={e => updateWiki({extraction_instructions: e.target.value})} placeholder="例如：重点识别产品、版本、组织、负责人和关键技术概念…"/></label><label className="block space-y-2"><span>单次编译最大 Wiki 页面数</span><span className="block text-xs text-slate-500">填写 0 表示不限制。</span><input className={inputClass} type="number" min={0} max={1000} step={1} value={wiki.max_pages_per_ingest} onChange={e => updateWiki({max_pages_per_ingest: Math.min(1000, Math.max(0, Number(e.target.value) || 0))})}/></label><label className="block space-y-2"><span>Wiki 通用生成要求</span><textarea className={inputClass} rows={3} maxLength={4000} value={wiki.instructions} onChange={e => updateWiki({instructions: e.target.value})} placeholder="例如：重点提取材料成分、热处理条件和性能数据"/></label></div>}
        {!isFaq && knowledgeBaseId && <fieldset className="space-y-3 rounded-md border border-slate-200 p-4 text-sm">
          <legend className="px-1 font-medium">AI 知识库描述</legend>
          <label className="flex items-start gap-3"><input className="mt-0.5" type="checkbox" checked={value.profile_config?.enabled ?? false} onChange={event => setValue({...value, profile_config: {...value.profile_config, enabled: event.target.checked, model_id: value.profile_config?.model_id || null, custom_instructions: value.profile_config?.custom_instructions || ""}})}/><span><span className="block">根据文档自动生成知识库简介</span><span className="mt-1 block text-xs text-slate-500">根据文档画像、主题、标签和核心问题生成简介，保留手写描述。</span></span></label>
          {value.profile_config?.enabled && <><label className="block space-y-2"><span>描述模型（可选）</span><AppSelect className="w-full" triggerClassName={inputClass} value={value.profile_config.model_id || ""} onChange={v => setValue({...value, profile_config: {...value.profile_config!, model_id: v || null}})} options={[{ value: "", label: "跟随知识库摘要模型" }, ...profiles.filter(model => model.kind === "chat").map(model => ({ value: model.id, label: `${model.name} · ${model.model_name}` }))]} /></label><label className="block space-y-2"><span>补充要求（可选）</span><textarea className={inputClass} rows={3} maxLength={4000} value={value.profile_config.custom_instructions || ""} onChange={event => setValue({...value, profile_config: {...value.profile_config!, custom_instructions: event.target.value}})} placeholder="例如：面向材料研发人员，优先概括钢种、成分和性能主题"/></label></>}
          {knowledgeBaseId && <KnowledgeProfilePanel kbId={knowledgeBaseId}/>}
        </fieldset>}
        </section>
        <section hidden={section !== "models"} data-settings-section="models" className="space-y-4"><h3 className="text-xl font-semibold">模型配置</h3><p className="text-sm text-slate-500">为知识库选择合适的 AI 模型</p>
          <label className={settingRowClass}><span className={settingInfoClass}><span className="block">LLM 大语言模型<span className="ml-1 text-red-500">*</span></span><span className="mt-1 block text-xs text-slate-500">用于总结和摘要的大语言模型</span></span><AppSelect aria-label="知识库摘要模型" className="w-[55%] max-w-[400px] shrink-0" triggerClassName={inputClass} value={value.summary_model_id ? `profile:${value.summary_model_id}` : value.summary_provider ? `provider:${value.summary_provider}` : ""} onChange={v => setValue({...value, summary_model_id: v.startsWith("profile:") ? v.slice(8) : null, summary_provider: v.startsWith("provider:") ? v.slice(9) : null})} options={[{ value: "", label: "请选择 LLM 模型" }, ...profiles.filter(model => model.kind === "chat").map(model => ({ value: `profile:${model.id}`, label: `${model.name} · ${model.model_name}` })), ...models.map(model => ({ value: `provider:${model.provider}`, label: `${model.display_name || model.provider} · ${model.model_name}` }))]} /></label>
          {!isFaq && wiki.enabled && <label className={settingRowClass}><span className={settingInfoClass}><span className="block">Wiki 合成模型（可选）</span><span className="mt-1 block text-xs text-slate-500">不设置时将回退使用摘要模型</span></span><AppSelect aria-label="知识库Wiki合成模型" className="w-[55%] max-w-[400px] shrink-0" triggerClassName={inputClass} value={value.wiki_model_id || ""} onChange={v => setValue({...value, wiki_model_id: v || null})} options={[{ value: "", label: "跟随知识库摘要模型" }, ...(value.wiki_model_id && !profiles.some(model => model.id === value.wiki_model_id && model.kind === "chat") ? [{ value: value.wiki_model_id, label: "当前选择不可用，请检查模型配置" }] : []), ...profiles.filter(model => model.kind === "chat").map(model => ({ value: model.id, label: `${model.name} · ${model.model_name}${!model.api_key_configured ? "（未配置密钥）" : ""}` }))]} /></label>}
          {(isFaq || ragEnabled || wiki.enabled) && <label className={settingRowClass}><span className={settingInfoClass}><span className="block">Embedding 嵌入模型{ragEnabled && profiles.some(model => model.kind === "embedding") ? <span className="ml-1 text-red-500">*</span> : <span className="ml-1 text-xs text-slate-400">（可选）</span>}</span><span className="mt-1 block text-xs text-slate-500">{isFaq ? "可选。用于 FAQ 问题和答案的向量索引；不配置则使用系统默认向量模型。" : wiki.enabled && !ragEnabled ? "可选。配置后用于 Wiki 目录归类的相似度匹配，让新页面更好地复用已有目录；不配置则按完整目录树归类。" : "用于文本向量化；支持图片的模型会直接编码原图。"}</span></span><AppSelect aria-label="知识库Embedding模型" className="w-[55%] max-w-[400px] shrink-0" triggerClassName={inputClass} disabled={!!embeddingReason} value={value.embedding_model_id || ""} onChange={v => setValue({...value, embedding_model_id: v || null})} options={[{ value: "", label: profiles.some(model => model.kind === "embedding" ) ? "不指定，使用系统默认" : "跟随系统默认向量模型" }, ...profiles.filter(model => model.kind === "embedding").map(model => ({ value: model.id, label: `${model.name} · ${model.model_name}（${model.dimension}维）${model.input_format !== "text" ? "（支持图片）" : ""}${!model.api_key_configured ? "（未配置密钥）" : ""}` }))]} /></label>}
          <label className={settingRowClass}><span className={settingInfoClass}><span className="block">重排模型</span><span className="mt-1 block text-xs text-slate-500">检索时对候选结果进行二次排序；支持图片的模型会直接对图片内容重排。</span></span><AppSelect aria-label="知识库重排模型" className="w-[55%] max-w-[400px] shrink-0" triggerClassName={inputClass} value={value.reranker_model_id || ""} onChange={v => setValue({...value, reranker_model_id: v || null})} options={[{ value: "", label: "跟随系统默认重排模型" }, ...(value.reranker_model_id && !profiles.some(model => model.id === value.reranker_model_id && model.kind === "reranker") ? [{ value: value.reranker_model_id, label: "当前选择不可用，请检查模型配置" }] : []), ...profiles.filter(model => model.kind === "reranker").map(model => ({ value: model.id, label: `${model.name} · ${model.model_name}${model.input_format !== "text" ? "（支持图片）" : ""}${!model.api_key_configured ? "（未配置密钥）" : ""}` }))]} /></label>
          {embeddingReason && <p id="embedding-model-reason" className="text-xs text-amber-700">{embeddingReason}</p>}
        </section>
        {["models", "advanced", "images", "audio"].includes(section) && modelError && <p role="alert" className="text-red-600">{modelError}</p>}
        {value.kind !== "faq" && ["parser", "chunking", "images"].includes(section) && (
          <section data-settings-section={section}>
            {section === "images" ? <><h3 className="text-xl font-semibold">图像处理配置</h3><p className="mt-2 text-sm text-slate-500">配置图像内容理解能力，启用后支持图片等非文本内容的解析和检索</p></> : section === "chunking" ? <><h3 className="text-xl font-semibold">分块设置</h3><p className="mt-2 text-sm text-slate-500">控制上传文档在嵌入前的切分方式。默认值适用于大多数场景，仅在检索质量异常时调整。</p></> : null}
            <div className="mt-4 space-y-4">
              {section === "images" && <KnowledgeMultimodalSettings mode="image" value={value} profiles={profiles} onChange={setValue}/>}
              {section === "parser" && <><KnowledgeParserRules parserEngine={value.parser_engine} kbId={knowledgeBaseId} value={value.parser_rules} onChange={parser_rules => setValue({...value, parser_rules, xlsx_first_row_header: parser_rules.find(rule => rule.file_types.includes("xlsx"))?.xlsx_first_row_as_header ?? true})}/><KnowledgeParseOptions value={value.processing} onChange={processing => setValue({...value, processing})}/>{usesOpenDataLoader && <fieldset className="space-y-3 rounded-md border border-slate-200 p-3"><legend className="px-1 text-sm font-medium">OpenDataLoader Hybrid</legend><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.opendataloader_hybrid === "docling"} onChange={event => setValue({...value, opendataloader_hybrid: event.target.checked ? "docling" : "off"})}/>启用 Hybrid 服务</label><label className="block text-sm">Hybrid 服务地址<input className={`${inputClass} mt-2`} type="url" value={value.opendataloader_hybrid_url || ""} onChange={event => setValue({...value, opendataloader_hybrid_url: event.target.value})} placeholder="可选，例如 https://..."/></label><label className="block text-sm">Hybrid 模式<AppSelect className="mt-2 w-full" triggerClassName={inputClass} value={value.opendataloader_hybrid_mode || "auto"} onChange={v => setValue({...value, opendataloader_hybrid_mode: v as "auto" | "full"})} options={[{ value: "auto", label: "自动分流" }, { value: "full", label: "所有页面交给 Hybrid" }]} /></label><label className="block text-sm">Hybrid OCR<AppSelect className="mt-2 w-full" triggerClassName={inputClass} value={value.opendataloader_hybrid_ocr || "auto"} onChange={v => setValue({...value, opendataloader_hybrid_ocr: v as "auto" | "force"})} options={[{ value: "auto", label: "按需 OCR" }, { value: "force", label: "强制 OCR" }]} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.opendataloader_hybrid_fallback !== false} onChange={event => setValue({...value, opendataloader_hybrid_fallback: event.target.checked})}/>Hybrid 失败时回退本地解析</label></fieldset>}</>}
              {section === "chunking" && <KnowledgeChunkingSettings knowledgeBaseId={knowledgeBaseId} value={{segment_mode: value.processing.segment_mode as "auto" | "custom" | "hierarchy", max_chunk_size: value.processing.max_chunk_size || 512, min_chunk_size: value.processing.min_chunk_size || 50, chunk_overlap: value.processing.chunk_overlap ?? 80, separators: value.processing.separators || ["\n\n", "\n", "。", "！", "？", ";", "；"], enable_parent_child: value.processing.enable_parent_child ?? true, parent_chunk_size: value.processing.parent_chunk_size || 4096, child_chunk_size: value.processing.child_chunk_size || 384, strategy: value.processing.strategy || "auto", token_limit: value.processing.token_limit || 0, languages: value.processing.languages || []}} onChange={processing => { setChunkingDirty(true); setValue({...value, processing: {...value.processing, ...processing}}); }}/>}
            </div>
          </section>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        </div>
        <div className="flex shrink-0 justify-end gap-3 border-t bg-white py-4">
          {onCancel && <button type="button" className={buttonClass} disabled={busy} onClick={onCancel}>取消</button>}
          <button disabled={busy} className={primaryClass}>
            {busy ? "保存中…" : editing ? "保存设置" : "创建知识库"}
          </button>
        </div>
      </fieldset>
      </form>}
      {panels.filter(panel => visited.includes(`aux:${panel.id}`)).map(panel => <section key={panel.id} hidden={section !== `aux:${panel.id}`} aria-label={panel.label} className="h-full overflow-auto p-7"><h3 className="mb-5 text-xl font-semibold">{panel.label}</h3>{panel.content}</section>)}
      </div>
    </div>
  );
}
