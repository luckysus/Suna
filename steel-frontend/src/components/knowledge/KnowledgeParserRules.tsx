import type { KnowledgeParserRule } from "../../services/knowledgeWorkspace";
import { useState } from "react";
import AppSelect from "../ui/AppSelect";
import KnowledgeParserStatus, { type ParserStatus } from "./KnowledgeParserStatus";
const inputClass = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";

type Group = { key: string; label: string; fileTypes: string[]; engines: KnowledgeParserRule["engine"][]; fallback: KnowledgeParserRule["engine"] };
const groups: Group[] = [
  {key: "pdf", label: "PDF", fileTypes: ["pdf"], engines: ["builtin", "markitdown", "anydoc", "mineru", "paddleocr_vl_cloud", "opendataloader"], fallback: "mineru"},
  {key: "image", label: "图片", fileTypes: ["png", "jpg", "jpeg"], engines: ["builtin", "mineru", "paddleocr_vl_cloud"], fallback: "mineru"},
  {key: "other_image", label: "其他图片格式", fileTypes: ["gif", "bmp", "tif", "tiff", "webp"], engines: ["builtin"], fallback: "builtin"},
  {key: "word", label: "Word", fileTypes: ["doc", "docx"], engines: ["builtin", "markitdown", "anydoc", "mineru"], fallback: "builtin"},
  {key: "docm", label: "启用宏的 Word 文件", fileTypes: ["docm"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "rtf", label: "RTF 富文本", fileTypes: ["rtf"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "odt", label: "OpenDocument 文本文档", fileTypes: ["odt"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "slides", label: "PPT", fileTypes: ["ppt", "pptx"], engines: ["builtin", "markitdown", "anydoc", "mineru"], fallback: "builtin"},
  {key: "pptm", label: "启用宏的 PPT 文件", fileTypes: ["pptm"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "odp", label: "OpenDocument 演示文稿", fileTypes: ["odp"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "xls", label: "旧版 Excel", fileTypes: ["xls"], engines: ["builtin", "markitdown", "anydoc"], fallback: "builtin"},
  {key: "sheet", label: "Excel", fileTypes: ["xlsx"], engines: ["builtin", "markitdown", "anydoc", "mineru"], fallback: "builtin"},
  {key: "xlsm", label: "启用宏的 Excel 文件", fileTypes: ["xlsm"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "xlsb", label: "Excel 二进制工作簿", fileTypes: ["xlsb"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "ods", label: "OpenDocument 电子表格", fileTypes: ["ods"], engines: ["builtin", "anydoc"], fallback: "builtin"},
  {key: "csv", label: "CSV", fileTypes: ["csv"], engines: ["builtin", "markitdown", "anydoc"], fallback: "builtin"},
  {key: "epub", label: "EPUB", fileTypes: ["epub"], engines: ["builtin", "markitdown", "anydoc"], fallback: "builtin"},
  {key: "text", label: "文本、Markdown、JSON、HTML", fileTypes: ["txt", "md", "markdown", "json", "html", "htm", "mhtml"], engines: ["builtin", "markitdown"], fallback: "builtin"},
  {key: "xmind", label: "思维导图", fileTypes: ["xmind"], engines: ["builtin"], fallback: "builtin"},
  {key: "audio", label: "音频", fileTypes: ["mp3", "wav", "m4a", "flac", "ogg"], engines: ["asr"], fallback: "asr"},
];
const labels: Record<KnowledgeParserRule["engine"], string> = {builtin: "内置解析", markitdown: "MarkItDown", anydoc: "AnyDoc", mineru: "MinerU", paddleocr_vl_cloud: "PaddleOCR-VL Cloud", opendataloader: "OpenDataLoader", asr: "语音识别"};

function ruleFor(rules: KnowledgeParserRule[], group: Group) {
  return rules.find(rule => group.fileTypes.every(type => rule.file_types.includes(type))) || rules.find(rule => rule.file_types.some(type => group.fileTypes.includes(type)));
}
const spreadsheetHeaders: Record<string, string> = {xls: '旧版 Excel（XLS）第一行作为表头', xlsx: '电子表格第一行作为表头', xlsb: 'Excel 二进制（XLSB）第一行作为表头', ods: 'OpenDocument（ODS）第一行作为表头'};

export default function KnowledgeParserRules({value, onChange, kbId, parserEngine = "mineru"}: {value?: KnowledgeParserRule[]; onChange: (value: KnowledgeParserRule[]) => void; kbId?: string; parserEngine?: string}) {
  const [status, setStatus] = useState<ParserStatus | null>(null);
  const rules = value || [];
  const update = (group: Group, engine: KnowledgeParserRule["engine"]) => {
    const kept = rules.map(rule => ({...rule, file_types: rule.file_types.filter(type => !group.fileTypes.includes(type))})).filter(rule => rule.file_types.length > 0);
    onChange([...kept, {...ruleFor(rules, group), file_types: group.fileTypes, engine, xlsx_first_row_as_header: ruleFor(rules, group)?.xlsx_first_row_as_header ?? true}]);
  };
  const updateHeader = (group: Group, checked: boolean) => {
    const current = ruleFor(rules, group);
    const kept = rules.map(rule => ({...rule, file_types: rule.file_types.filter(type => !group.fileTypes.includes(type))})).filter(rule => rule.file_types.length > 0);
    const engine = current && group.engines.includes(current.engine) ? current.engine : group.fallback;
    onChange([...kept, {...current, file_types: group.fileTypes, engine, xlsx_first_row_as_header: checked}]);
  };
  const updateOption = (group: Group, key: 'xlsx_percentages_as_text' | 'html_main_content_only', checked: boolean) => {
    const current = ruleFor(rules, group);
    const kept = rules.map(rule => ({...rule, file_types: rule.file_types.filter(type => !group.fileTypes.includes(type))})).filter(rule => rule.file_types.length);
    onChange([...kept, {...current, file_types: group.fileTypes, engine: 'builtin', [key]: checked}]);
  };
  return <section className="space-y-5" data-settings-section="parser">
    <header><h2 className="text-xl font-semibold">解析引擎</h2><p className="mt-2 text-sm text-slate-500">按文件类型配置；默认项由实际处理路由计算，不可用引擎无法选择。</p></header>
    <KnowledgeParserStatus kbId={kbId} settings={{parser_engine: parserEngine, parser_rules: rules}} onResult={setStatus}/>
    {groups.flatMap(group => group.fileTypes.map(type => ({...group, key: type, label: group.fileTypes.length > 1 ? `${group.label} · .${type}` : group.label, fileTypes: [type]}))).map(group => {
      const rule = ruleFor(rules, group);
      const routed = status?.file_types[`.${group.key}`];
      const engine = rule?.engine || routed?.engine || "";
      const engineOptions = [
        ...(!engine ? [{ value: "", label: "正在检测实际路由…" }] : []),
        ...group.engines.map(option => {
          const state = option === routed?.engine ? routed : option === "builtin" ? (["doc", "ppt", "rtf"].includes(group.key) ? status?.libreoffice : ["xlsx", "xlsm"].includes(group.key) ? status?.xlsx_builtin : group.key === "xls" ? status?.xls_builtin : group.key === "xlsb" ? status?.xlsb_builtin : status?.engines.builtin) : status?.engines[option];
          return { value: option, label: `${labels[option]}${state?.status === "unavailable" ? "（不可用）" : !rule && engine === option ? "（默认）" : ""}`, disabled: state?.status === "unavailable" };
        }),
      ];
      return <div key={group.key} className="flex items-start justify-between gap-8 border-b border-slate-200 py-4">
        <div className="min-w-0 flex-1"><p className="text-sm font-medium">{group.label}</p><p className="mt-1 text-xs text-slate-500">{group.fileTypes.map(type => `.${type}`).join("、")}</p></div>
        <div className="w-[55%] max-w-[280px] space-y-2"><AppSelect aria-label={`${group.label}解析引擎`} className="w-full" triggerClassName={inputClass} value={engine} disabled={!status} onChange={v => update(group, v as KnowledgeParserRule["engine"])} options={engineOptions} />
          {routed && <p className="text-xs text-slate-500">{routed.message}</p>}
          {group.fileTypes.some(type => ["xls", "xlsx", "xlsb", "ods"].includes(type)) && engine === "builtin" && <label className="flex gap-2 text-xs"><input type="checkbox" checked={rule?.xlsx_first_row_as_header ?? true} onChange={event => updateHeader(group, event.target.checked)}/>{spreadsheetHeaders[group.key]}</label>}
          {['xlsx', 'xlsm'].includes(group.key) && engine === 'builtin' && <label className="flex gap-2 text-xs"><input type="checkbox" checked={rule?.xlsx_percentages_as_text ?? false} onChange={event => updateOption(group, 'xlsx_percentages_as_text', event.target.checked)}/>将百分比显示值写入索引（如 12.5%）</label>}
          {['html', 'htm', 'mhtml'].includes(group.key) && engine === 'builtin' && <label className="flex gap-2 text-xs"><input type="checkbox" checked={rule?.html_main_content_only ?? false} onChange={event => updateOption(group, 'html_main_content_only', event.target.checked)}/>优先提取正文（过短时保留全文）</label>}
        </div>
      </div>;
    })}
  </section>;
}
