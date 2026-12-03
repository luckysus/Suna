import { useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import useDismissiblePopover from "../../hooks/useDismissiblePopover";
import { ChevronDown, Play, Plus, X } from "lucide-react";
import AppSelect from "../ui/AppSelect";
import { kbPath, knowledgeRequest } from "../../services/knowledgeWorkspace";

export type KnowledgeChunkingConfig = {
  segment_mode: "auto" | "custom" | "hierarchy";
  max_chunk_size: number;
  min_chunk_size: number;
  chunk_overlap: number;
  separators: string[];
  enable_parent_child: boolean;
  parent_chunk_size: number;
  child_chunk_size: number;
  strategy: "auto" | "heading" | "heuristic" | "recursive";
  token_limit: number;
  languages: string[];
};

type Props = {
  value: KnowledgeChunkingConfig;
  onChange: (value: KnowledgeChunkingConfig) => void;
  knowledgeBaseId?: string;
};

const inputClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";
const strategyLabels: Record<KnowledgeChunkingConfig["strategy"], string> = {
  auto: "自动",
  heading: "按标题切分",
  heuristic: "结构感知",
  recursive: "按长度切分",
};
const strategyInfo: Record<KnowledgeChunkingConfig["strategy"], string> = {
  auto: "文档分析器根据内容结构自动在「按标题切分」「结构感知」「按长度切分」之间选择。",
  heading: "在 Markdown 标题边界处切分，并保留所在标题路径。",
  heuristic: "识别分页符、章节编号和多语言标题等结构信号。",
  recursive: "忽略结构，按字符数和分隔符递归切分。",
};
const separatorChoices = [
  ["\n\n", "双换行 (\\n\\n)"],
  ["\n", "单换行 (\\n)"],
  ["。", "中文句号 (。)"],
  ["！", "感叹号 (！)"],
  ["？", "问号 (？)"],
  [";", "英文分号 (;)"],
  ["；", "中文分号 (；)"],
  [" ", "空格"],
] as const;
const previewContent = "# 耐磨钢热处理\n\n回火温度与保温时间共同影响碳化物析出和基体组织，进而改变材料的硬度、韧性及耐磨性能。\n\n## 试验方法\n\n在相同成分条件下对比不同回火工艺，记录硬度、冲击吸收能量与磨损失重。";

type PreviewChunk = { content: string; header_path?: string; length: number };
type PreviewResult = {
  chunks: PreviewChunk[];
  total: number;
  characters: number;
  diagnostics: {
    selected_strategy: KnowledgeChunkingConfig["strategy"];
    attempts: { strategy: KnowledgeChunkingConfig["strategy"]; accepted: boolean; reason: string }[];
    profile: { total_chars: number; total_lines: number; avg_line_len: number; md_heading_total: number; numbered_section_count: number; repeated_footer_count: number; detected_langs: string[] };
  };
};

export default function KnowledgeChunkingSettings({ value, onChange, knowledgeBaseId }: Props) {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [separatorOpen, setSeparatorOpen] = useState(false);
  const separatorRef = useRef<HTMLDivElement>(null);
  useDismissiblePopover(separatorOpen, separatorRef, () => setSeparatorOpen(false));
  const [customSeparator, setCustomSeparator] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [previewMessage, setPreviewMessage] = useState("");
  const [previewChunks, setPreviewChunks] = useState<PreviewChunk[]>([]);
  const [previewDiagnostics, setPreviewDiagnostics] = useState<PreviewResult["diagnostics"] | null>(null);
  const [previewText, setPreviewText] = useState(previewContent);

  const set = <K extends keyof KnowledgeChunkingConfig>(key: K, next: KnowledgeChunkingConfig[K]) => onChange({ ...value, [key]: next });
  const overlapEnabled = value.segment_mode === "custom";
  const changeSegmentMode = (segment_mode: KnowledgeChunkingConfig["segment_mode"]) => onChange({
    ...value,
    segment_mode,
    chunk_overlap: segment_mode === "custom" ? value.chunk_overlap : 0,
  });
  const updateMaxChunkSize = (event: ChangeEvent<HTMLInputElement>) => {
    const maxChunkSize = Number(event.target.value);
    onChange({ ...value, max_chunk_size: maxChunkSize, chunk_overlap: Math.min(value.chunk_overlap, Math.max(0, maxChunkSize - 1)) });
  };
  const toggleSeparator = (separator: string) => {
    const separators = value.separators.includes(separator)
      ? value.separators.filter(item => item !== separator)
      : [...value.separators, separator];
    set("separators", separators.length ? separators : ["\n\n"]);
  };
  const addCustomSeparator = () => {
    const separator = customSeparator.trim();
    if (!separator || value.separators.includes(separator)) return;
    set("separators", [...value.separators, separator]);
    setCustomSeparator("");
  };
  const handleCustomSeparatorKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addCustomSeparator();
    }
  };
  const runPreview = async () => {
    setPreviewOpen(true);
    setPreviewError("");
    setPreviewMessage("");
    setPreviewChunks([]);
    setPreviewDiagnostics(null);
    setPreviewBusy(true);
    try {
      const result = await knowledgeRequest<PreviewResult>(knowledgeBaseId ? `${kbPath(knowledgeBaseId)}/chunk-preview` : "/chunker/preview", "POST", {
        content: previewText,
        processing: value,
      });
      setPreviewChunks(result.chunks);
      setPreviewDiagnostics(result.diagnostics);
      setPreviewMessage(`已生成 ${result.total} 个分块，共 ${result.characters} 字符。`);
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : String(error));
    } finally {
      setPreviewBusy(false);
    }
  };

  return <section className="space-y-0" data-knowledge-chunking-settings>
    <div className="flex flex-col gap-3 border-b border-slate-200 py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800">分块模式</p>
        <p className="mt-2 max-w-xl text-xs leading-5 text-slate-500">自动和层级模式按文档结构切分；自定义模式按长度和分隔符切分，并支持分块重叠。</p>
      </div>
      <AppSelect aria-label="分块模式" className="w-full shrink-0 sm:w-[280px]" triggerClassName={inputClass} value={value.segment_mode} onChange={v => changeSegmentMode(v as KnowledgeChunkingConfig["segment_mode"])} options={[{ value: "auto", label: "自动结构化" }, { value: "hierarchy", label: "层级结构" }, { value: "custom", label: "自定义长度" }]} />
    </div>
    <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800">分块策略</p>
        <p className="mt-2 max-w-xl text-xs leading-5 text-slate-500">选择文档的分块方式。自动模式会分析每个文档的结构并选择最佳策略。</p>
      </div>
      <div className="w-full shrink-0 sm:w-[280px]">
        <AppSelect aria-label="分块策略" className="w-full" triggerClassName={inputClass} value={value.strategy} onChange={v => set("strategy", v as KnowledgeChunkingConfig["strategy"])} options={[{ value: "auto", label: "自动" }, { value: "heading", label: "按标题切分" }, { value: "heuristic", label: "结构感知" }, { value: "recursive", label: "按长度切分" }]} />
        <button type="button" className="mt-2 ml-auto inline-flex items-center gap-1 text-sm font-medium text-emerald-600 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={previewBusy} onClick={() => void runPreview()}>
          <Play size={14} fill="currentColor" aria-hidden="true" />
          测试分块效果
        </button>
      </div>
    </div>

    <p className="border-l-2 border-emerald-500 bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-600">
      <strong className="font-semibold text-slate-800">{strategyLabels[value.strategy]}:</strong>{" "}{strategyInfo[value.strategy]}
    </p>

    <div className="grid gap-4 border-b border-slate-200 py-5 sm:grid-cols-[minmax(0,1fr)_280px] sm:gap-8">
      <div>
        <p className="text-sm font-medium text-slate-800">分块大小</p>
        <p className="mt-2 max-w-xl text-xs leading-5 text-slate-500">每个分块的最大字符数（100-4000）。默认 512 ≈ 中文 300 tokens / 英文 100-130 tokens。FAQ 用 200-400，叙述性长文档用 1000-2000。</p>
      </div>
      <div>
        <div className="flex justify-end text-sm text-slate-700">{value.max_chunk_size} 字符</div>
        <input aria-label="分块大小" className="mt-4 h-2 w-full cursor-pointer accent-emerald-500" type="range" min={100} max={4000} step={50} value={value.max_chunk_size} onChange={updateMaxChunkSize} />
        <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>100</span><span>1000</span><span>2000</span><span>4000</span></div>
      </div>
    </div>

    <div className="grid gap-4 border-b border-slate-200 py-5 sm:grid-cols-[minmax(0,1fr)_280px] sm:gap-8">
      <div>
        <p className="text-sm font-medium text-slate-800">分块重叠</p>
        <p className="mt-2 max-w-xl text-xs leading-5 text-slate-500">{overlapEnabled ? "相邻分块之间共享的字符数（0-500）。长篇叙述可使用 80-200。" : "当前模式按文档结构切分，不使用分块重叠；切换到自定义长度后可设置。"}</p>
      </div>
      <div>
        <div className="flex justify-end text-sm text-slate-700">{overlapEnabled ? value.chunk_overlap : 0} 字符</div>
        {overlapEnabled && value.chunk_overlap > 0 && value.chunk_overlap >= value.max_chunk_size / 2 && <p className="mt-2 text-xs text-amber-700">重叠相对于分块大小较大，分块之间会共享大部分内容。</p>}
        <input aria-label="分块重叠" disabled={!overlapEnabled} className="mt-4 h-2 w-full cursor-pointer accent-emerald-500 disabled:cursor-not-allowed disabled:opacity-50" type="range" min={0} max={500} step={20} value={overlapEnabled ? value.chunk_overlap : 0} onChange={e => set("chunk_overlap", Number(e.target.value))} />
        <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>0</span><span>250</span><span>500</span></div>
      </div>
    </div>

    <div className="flex flex-col gap-3 border-b border-slate-200 py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800">分隔符</p>
        <p className="mt-2 max-w-xl text-xs leading-5 text-slate-500">切分时优先使用的字符或字符串。优先级高的分隔符先尝试；默认顺序优先段落 → 句子 → 标点。</p>
      </div>
      <div ref={separatorRef} className="relative w-full shrink-0 sm:w-[280px]">
        <div role="combobox" aria-expanded={separatorOpen} tabIndex={0} className="flex min-h-[76px] cursor-pointer flex-wrap items-start gap-1.5 rounded-md border border-slate-300 bg-white p-1.5 pr-9 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" onClick={() => setSeparatorOpen(open => !open)} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") setSeparatorOpen(open => !open); }}>
          {value.separators.map(separator => <span key={separator} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
            {separatorChoices.find(([item]) => item === separator)?.[1] || separator.replace(/\n/g, "\\n")}
            <button type="button" aria-label={`移除分隔符 ${separator}`} className="text-slate-400 hover:text-slate-700" onClick={event => { event.stopPropagation(); toggleSeparator(separator); }}><X size={12} /></button>
          </span>)}
          <ChevronDown className="absolute right-2 top-3 text-slate-400" size={16} aria-hidden="true" />
        </div>
        {separatorOpen && <div className="absolute z-20 mt-1 w-full rounded-md border border-slate-200 bg-white p-2 shadow-lg">
          <div className="grid grid-cols-1 gap-1">
            {separatorChoices.map(([separator, label]) => <button type="button" key={separator} className="flex items-center justify-between rounded px-2 py-1.5 text-left text-xs hover:bg-slate-50" onClick={() => toggleSeparator(separator)}><span>{label}</span><span className={`h-3 w-3 rounded-sm border ${value.separators.includes(separator) ? "border-emerald-500 bg-emerald-500" : "border-slate-300"}`} /></button>)}
          </div>
          <div className="mt-2 flex gap-1 border-t border-slate-100 pt-2"><input aria-label="自定义分隔符" className={`${inputClass} py-1.5 text-xs`} value={customSeparator} placeholder="添加自定义分隔符" onChange={event => setCustomSeparator(event.target.value)} onKeyDown={handleCustomSeparatorKeyDown} /><button type="button" aria-label="添加分隔符" className="rounded border border-slate-300 px-2 text-slate-600 hover:bg-slate-50" onClick={addCustomSeparator}><Plus size={14} /></button></div>
        </div>}
      </div>
    </div>

    <label className="flex items-start justify-between gap-8 border-b border-slate-200 py-5 text-sm"><span className="min-w-0 flex-1"><span className="block font-medium text-slate-800">父子分块</span><span className="mt-2 block text-xs leading-5 text-slate-500">小的子块用于向量匹配，大的父块返回给模型。建议用于长文档。</span></span><input className="mt-1 h-4 w-4 accent-emerald-500" type="checkbox" checked={value.enable_parent_child} onChange={e => set("enable_parent_child", e.target.checked)} /></label>
    {value.enable_parent_child && <div className="space-y-5 border-b border-slate-200 py-5"><div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_280px] sm:gap-8"><div><p className="text-sm font-medium text-slate-800">父块大小</p><p className="mt-2 text-xs leading-5 text-slate-500">返回给模型的上下文块大小（512-8192）。默认 4096 ≈ 1000 英文 tokens，适合现代模型上下文窗口。</p></div><div><div className="flex justify-end text-sm text-slate-700">{value.parent_chunk_size} 字符</div><input aria-label="父块大小" className="mt-4 h-2 w-full cursor-pointer accent-emerald-500" type="range" min={512} max={8192} step={64} value={value.parent_chunk_size} onChange={e => set("parent_chunk_size", Number(e.target.value))}/><div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>512</span><span>2048</span><span>4096</span><span>8192</span></div></div></div><div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_280px] sm:gap-8"><div><p className="text-sm font-medium text-slate-800">子块大小</p><p className="mt-2 text-xs leading-5 text-slate-500">用于向量匹配的嵌入块大小（64-2048）。默认 384 ≈ 80 tokens，是常见嵌入模型的适配值。</p></div><div><div className="flex justify-end text-sm text-slate-700">{value.child_chunk_size} 字符</div><input aria-label="子块大小" className="mt-4 h-2 w-full cursor-pointer accent-emerald-500" type="range" min={64} max={2048} step={32} value={value.child_chunk_size} onChange={e => set("child_chunk_size", Number(e.target.value))}/><div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>64</span><span>384</span><span>1024</span><span>2048</span></div></div></div></div>}

    <button type="button" className="flex w-full items-center justify-between border-b border-slate-200 py-5 text-left text-sm font-medium text-slate-700" aria-expanded={advancedOpen} onClick={() => setAdvancedOpen(open => !open)}><span>高级选项</span><ChevronDown size={16} className={`transition-transform ${advancedOpen ? "rotate-180" : ""}`} aria-hidden="true" /></button>
    {advancedOpen && <div className={`space-y-4 border-b border-slate-200 py-5 ${value.strategy === "recursive" ? "opacity-50" : ""}`}><label className="block space-y-2 text-sm"><span>每块 Token 上限</span><span className="block text-xs text-slate-500">0 表示关闭，仅按字符数限制（0-8192）。</span><input className={inputClass} disabled={value.strategy === "recursive"} type="number" min={0} max={8192} value={value.token_limit} onChange={e => set("token_limit", Number(e.target.value))} /></label><div className="block space-y-2 text-sm"><span>语言提示</span><span className="block text-xs text-slate-500">留空时自动检测。</span><AppSelect multiple className="w-full" triggerClassName={inputClass} disabled={value.strategy === "recursive"} value={value.languages} onChange={languages => set("languages", languages)} placeholder="自动检测" options={[{ value: "de", label: "德语" }, { value: "en", label: "英语" }, { value: "zh", label: "中文" }]} /></div></div>}

    {previewOpen && <div className="mt-5 rounded-md border border-emerald-200 bg-emerald-50/50 p-4" role="status"><div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-800">分块效果预览</p><button type="button" aria-label="关闭分块预览" className="text-slate-500 hover:text-slate-800" onClick={() => setPreviewOpen(false)}><X size={16} /></button></div><textarea aria-label="测试正文" className={`${inputClass} mt-3`} rows={6} maxLength={200000} value={previewText} onChange={e => setPreviewText(e.target.value)} /> <button type="button" className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-emerald-600 disabled:opacity-50" disabled={previewBusy || !previewText.trim()} onClick={() => void runPreview()}><Play size={14} fill="currentColor" />{previewBusy ? "处理中…" : "运行预览"}</button>{previewMessage && <p className="mt-2 text-xs text-emerald-700">{previewMessage}</p>}{previewError && <p className="mt-2 text-xs text-red-600">{previewError}</p>}{previewDiagnostics && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-emerald-200 pt-3 text-xs text-slate-600"><span>采用策略：{strategyLabels[previewDiagnostics.selected_strategy]}</span><span>画像：{previewDiagnostics.profile.total_chars} 字符，{previewDiagnostics.profile.total_lines} 行</span><span>标题 {previewDiagnostics.profile.md_heading_total} 个，编号章节 {previewDiagnostics.profile.numbered_section_count} 个</span>{previewDiagnostics.profile.detected_langs.length > 0 && <span>语言：{previewDiagnostics.profile.detected_langs.join("、")}</span>}{previewDiagnostics.attempts.filter(item => !item.accepted).map((item, index) => <span key={`${item.strategy}-${index}`} className="text-amber-700">{strategyLabels[item.strategy]}回退：{item.reason}</span>)}</div>}{previewChunks.length > 0 && <div className="mt-3 space-y-2">{previewChunks.map((chunk, index) => <article key={index} className="rounded border border-emerald-100 bg-white p-3"><p className="text-[11px] text-slate-500">#{index + 1} · {chunk.length} 字符{chunk.header_path ? ` · ${chunk.header_path}` : ""}</p><p className="mt-1 whitespace-pre-wrap text-xs text-slate-700">{chunk.content}</p></article>)}</div>}</div>}
  </section>;
}
