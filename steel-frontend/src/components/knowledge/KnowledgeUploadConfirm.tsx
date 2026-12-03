import { useEffect, useState } from "react";
import { SUPPORTED_UPLOAD_ACCEPT } from "../../services/literatureFormats";
import { emptySettings, kbPath, knowledgeRequest, settingsOf, type KnowledgeBase } from "../../services/knowledgeWorkspace";
import { processingOverrides } from "../../services/knowledgeProcessing";
import KnowledgeMultimodalSettings from "./KnowledgeMultimodalSettings";
import type { KnowledgeModelProfile } from "../../types/knowledgeModels";
import type { LiteratureProcessingOptions } from "../../services/literatureTypes";
import KnowledgeDialog from "./KnowledgeDialog";
import KnowledgeParserStatus from "./KnowledgeParserStatus";
import KnowledgeTagPicker from "./KnowledgeTagPicker";
import KnowledgeChunkingSettings, { type KnowledgeChunkingConfig } from "./KnowledgeChunkingSettings";
import AppSelect from "../ui/AppSelect";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import { desktopDocumentTypes, isSteelDesktop } from "../../desktop/api";

export default function KnowledgeUploadConfirm({kb, files, urls, folder, folders, busy, error, progress, onFiles, onUrls, onClose, onSubmit}: {
  kb: KnowledgeBase; files: File[]; folder: string; folders: string[]; busy: boolean; error: string; progress: string;
  urls: string[]; onUrls: (urls: string[]) => void;
  onFiles: (files: File[]) => void; onClose: () => void;
  onSubmit: (options: {folder: string; tag_ids: string[]; processing: LiteratureProcessingOptions; urls: string[]}) => Promise<void>;
}) {
  const desktop = isSteelDesktop();
  const [destination, setDestination] = useState(folder);
  const [tag_ids, setTagIds] = useState<string[]>([]);
  const [processing, setProcessing] = useState<LiteratureProcessingOptions>({separators: [], enable_parent_child: false, parent_chunk_size: 2048, child_chunk_size: 512, strategy: "auto", token_limit: 0, languages: [], ...emptySettings().processing, ...kb.processing});
  const [validation, setValidation] = useState("");
  const [settings, setSettings] = useState(() => settingsOf(kb));
  const [profiles, setProfiles] = useState<KnowledgeModelProfile[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    knowledgeRequest<{models: KnowledgeModelProfile[]}>(`${kbPath(kb.id)}/model-profiles`, "GET", undefined, {signal: controller.signal})
      .then(result => setProfiles(result.models)).catch(error => {if (!controller.signal.aborted) setValidation(error.message);});
    return () => controller.abort();
  }, [kb.id]);
  const [urlInput, setUrlInput] = useState("");
  const [newFolder, setNewFolder] = useState<string | null>(null), [createdFolders, setCreatedFolders] = useState<string[]>([]), [creatingFolder, setCreatingFolder] = useState(false);
  const append = (next: File[]) => {
    const key = (file: File) => `${file.webkitRelativePath || file.name}:${file.size}:${file.lastModified}`;
    onFiles([...new Map([...files, ...next].map(file => [key(file), file])).values()]);
  };
  return <KnowledgeDialog title="确认上传" wide onClose={() => {if (!busy && !creatingFolder) onClose();}}>
    <form onSubmit={async event => {
      event.preventDefault(); setValidation("");
      if ((processing.chunk_overlap ?? 0) >= (processing.max_chunk_size ?? 800) || (processing.min_chunk_size ?? 0) > (processing.max_chunk_size ?? 800)) {
        setValidation("最小分块和重叠长度必须小于最大分块长度。"); return;
      }
      try {await onSubmit({folder: destination, tag_ids, processing: {...processing, process_config: processingOverrides({...settings, processing}, false, "")}, urls});}
      catch (error) {setValidation(error instanceof Error ? error.message : String(error));}
    }} className="space-y-4">
      <details><summary className="cursor-pointer font-medium">本次图片处理配置</summary><fieldset disabled={desktop || busy || creatingFolder}>
        <KnowledgeMultimodalSettings mode="image" value={{...settings, processing}} profiles={profiles} onChange={value => {setSettings(value);setProcessing(value.processing);}}/>
      </fieldset></details>
      <fieldset disabled={busy || creatingFolder} className="grid gap-5 md:grid-cols-2">
        <div className="min-w-0 space-y-3">
          <p className="font-medium">待上传文件（{files.length}）</p>
          <label className={`${buttonClass} cursor-pointer`}>继续添加文件<input type="file" multiple accept={desktop ? desktopDocumentTypes : SUPPORTED_UPLOAD_ACCEPT} className="sr-only" onChange={event => {append(Array.from(event.target.files || []));event.target.value = "";}}/></label>
          <label className="block text-sm">网页地址（每行一个）<textarea className={inputClass} rows={2} value={urlInput} disabled={desktop} onChange={event => setUrlInput(event.target.value)}/></label>
          <button type="button" className={buttonClass} disabled={desktop || !urlInput.trim()} onClick={() => {
            try {
              const next = [...new Set([...urls, ...urlInput.split(/\r?\n/).map(value => value.trim()).filter(Boolean)])];
              if (next.length > 20) throw new Error("每次最多导入20个网页");
              for (const value of next) {const parsed = new URL(value);if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || value.length > 2048) throw new Error("请输入不含认证信息的HTTP或HTTPS网页地址");}
              onUrls(next);setUrlInput("");setValidation("");
            } catch (error) {setValidation(error instanceof Error ? error.message : "网页地址格式无效");}
          }}>添加网页</button>
          <p className="text-xs text-slate-500">{desktop ? "桌面端当前支持导入本地文件。" : "支持公开HTML、纯文本和Markdown网页；确认后读取并入库，应用本次分块设置。"}</p>
          <ul className="max-h-64 space-y-2 overflow-auto">{files.map((file, index) => <li key={`${file.webkitRelativePath || file.name}:${index}`} className="flex items-center justify-between gap-2 rounded border p-2 text-sm">
            <span className="min-w-0 break-all">{file.webkitRelativePath || file.name}<span className="block text-xs text-slate-500">{(file.size / 1024).toFixed(1)} KB</span></span>
            <button type="button" className={buttonClass} aria-label={`移除上传文件 ${file.name}`} onClick={() => onFiles(files.filter((_, item) => item !== index))}>移除</button>
          </li>)}</ul>
          {urls.length > 0 && <ul className="max-h-48 space-y-2 overflow-auto">{urls.map(url => <li key={url} className="flex items-center justify-between gap-2 rounded border p-2 text-sm"><span className="min-w-0 break-all">{url}</span><button type="button" className={buttonClass} aria-label={`移除网页 ${url}`} onClick={() => onUrls(urls.filter(value => value !== url))}>移除</button></li>)}</ul>}
          <label className="block text-sm">上传目标目录<AppSelect aria-label="上传目标目录" className="w-full" triggerClassName={inputClass} value={destination} onChange={setDestination} options={[{ value: "", label: "未分类" }, ...[...new Set([...folders, ...createdFolders, folder].filter(Boolean))].map(path => ({ value: path, label: path }))]} /></label>
          <button type="button" className={buttonClass} onClick={() => setNewFolder(destination ? `${destination}/` : "")}>新建上传目录</button>
          {newFolder !== null && <div className="space-y-2 rounded border p-3">
            <label className="block text-sm">新目录完整路径<input className={inputClass} maxLength={500} value={newFolder} onChange={event => setNewFolder(event.target.value)}/></label>
            <div className="flex gap-2"><button type="button" className={buttonClass} disabled={!newFolder.trim()} onClick={async () => {
              setCreatingFolder(true);setValidation("");
              try {const path = newFolder.trim();await knowledgeRequest(`${kbPath(kb.id)}/folders`, "POST", {action: "create", path});setCreatedFolders(items => [...items, path]);setDestination(path);setNewFolder(null);}
              catch (error) {setValidation(error instanceof Error ? error.message : String(error));}
              finally {setCreatingFolder(false);}
            }}>创建并选择</button><button type="button" className={buttonClass} onClick={() => setNewFolder(null)}>取消新建目录</button></div>
          </div>}
          <p className="text-xs text-slate-500">文件夹上传会在目标目录下保留原有相对路径。</p>
          <KnowledgeTagPicker kbId={kb.id} value={tag_ids} onChange={setTagIds}/>
        </div>
        <div className="space-y-3">
          <h3 className="font-medium">本次处理设置</h3>
          <KnowledgeParserStatus kbId={kb.id} filenames={files.map(file => file.name)}/>
          <p className="text-xs text-slate-500">{desktop ? "桌面端使用内置解析与分块规则。" : "仅用于本次上传，不修改知识库默认配置。"}</p>
          <fieldset className="space-y-3" disabled={desktop}>
          <label className="block text-sm">解析模式<AppSelect className="w-full" triggerClassName={inputClass} value={processing.parse_mode || "precise"} onChange={v => setProcessing({...processing, parse_mode: v})} options={[{ value: "precise", label: "精确解析" }, { value: "fast", label: "快速解析" }]} /></label>
          {([['extract_images', '提取图片'], ['extract_ocr', '图片文字识别'], ['extract_tables', '提取表格'], ['enable_formula', '识别公式']] as const).map(([field, label]) => <label key={field} className="flex gap-2 text-sm"><input type="checkbox" checked={!!processing[field]} onChange={event => setProcessing({...processing, [field]: event.target.checked})}/>{label}</label>)}
          <label className="block text-sm">页码范围<input className={inputClass} value={processing.page_ranges || ""} placeholder="例如 1-5,8" onChange={event => setProcessing({...processing, page_ranges: event.target.value})}/></label>
          <KnowledgeChunkingSettings value={processing as KnowledgeChunkingConfig} onChange={value => setProcessing({...processing, ...value})}/>
          </fieldset>
        </div>
      </fieldset>
      {progress && busy && <p role="status" className="text-sm">{progress}</p>}
      {(validation || error) && <p role="alert" className="whitespace-pre-wrap text-sm text-red-600">{validation || error}</p>}
      <div className="flex justify-end gap-2"><button type="button" disabled={busy || creatingFolder} className={buttonClass} onClick={onClose}>取消</button><button type="submit" disabled={busy || creatingFolder || (!files.length && !urls.length)} className={primaryClass}>{busy ? "正在上传…" : "确认上传并解析"}</button></div>
    </form>
  </KnowledgeDialog>;
}
