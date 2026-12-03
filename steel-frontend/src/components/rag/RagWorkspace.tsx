import { useState, type Dispatch, type SetStateAction } from "react";
import {
  BrainCircuit,
  FileText,
  Gauge,
  KeyRound,
  SearchCode,
  X,
  type LucideIcon,
} from "lucide-react";
import SettingsSwitch from "../common/SettingsSwitch";
import AppSelect from "../ui/AppSelect";
import QueryEnhancementPanel from "../profile/QueryEnhancementPanel";
import EvaluationDashboard from "../profile/EvaluationDashboard";
import type { EvaluationDashboardState } from "../../types/evaluation";
import type {
  MinerUProcessingConfigInfo,
  MinerUUsageInfo,
  QueryEnhancementConfigInfo,
  RetrievalModelsConfigInfo,
} from "../../types/rag";

type RagTab = "mineru" | "retrieval" | "query-enhancements" | "evaluations";

type RagWorkspaceProps = {
  showRag: boolean;
  setShowRag: Dispatch<SetStateAction<boolean>>;
  isSecurityAdmin: boolean;
  queryEnhancementConfig: QueryEnhancementConfigInfo;
  setQueryEnhancementConfig: Dispatch<SetStateAction<QueryEnhancementConfigInfo>>;
  saveQueryEnhancementConfig: (next?: QueryEnhancementConfigInfo) => void | Promise<void>;
  mineruProcessingConfig: MinerUProcessingConfigInfo;
  mineruUsage: MinerUUsageInfo | null;
  setMineruProcessingConfig: Dispatch<SetStateAction<MinerUProcessingConfigInfo>>;
  mineruApiKey: string;
  setMineruApiKey: Dispatch<SetStateAction<string>>;
  saveMineruProcessingConfig: (next?: MinerUProcessingConfigInfo, apiKey?: string) => void | Promise<void>;
  retrievalModelsConfig: RetrievalModelsConfigInfo;
  setRetrievalModelsConfig: Dispatch<SetStateAction<RetrievalModelsConfigInfo>>;
  retrievalApiKey: string;
  setRetrievalApiKey: Dispatch<SetStateAction<string>>;
  saveRetrievalModelsConfig: (next?: RetrievalModelsConfigInfo, apiKey?: string) => void | Promise<void>;
  securitySaving: boolean;
  evaluationDashboard: EvaluationDashboardState;
};

const RAG_TABS: Array<{ id: RagTab; label: string; icon: LucideIcon }> = [
  { id: "mineru", label: "文献解析", icon: FileText },
  { id: "retrieval", label: "检索模型", icon: SearchCode },
  { id: "query-enhancements", label: "查询增强", icon: BrainCircuit },
  { id: "evaluations", label: "RAG 对比实验", icon: Gauge },
];

export default function RagWorkspace({
  showRag,
  setShowRag,
  isSecurityAdmin,
  queryEnhancementConfig,
  setQueryEnhancementConfig,
  saveQueryEnhancementConfig,
  mineruProcessingConfig,
  mineruUsage,
  setMineruProcessingConfig,
  mineruApiKey,
  setMineruApiKey,
  saveMineruProcessingConfig,
  retrievalModelsConfig,
  setRetrievalModelsConfig,
  retrievalApiKey,
  setRetrievalApiKey,
  saveRetrievalModelsConfig,
  securitySaving,
  evaluationDashboard,
}: RagWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<RagTab>("mineru");

  if (!showRag || !isSecurityAdmin) return null;

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-slate-50 text-base text-slate-950" role="dialog" aria-modal="true" aria-label="RAG 工作台">
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-4 max-md:px-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <SearchCode size={22} className="shrink-0 text-indigo-600" />
            <span>RAG 工作台</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowRag(false)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          aria-label="关闭 RAG 工作台"
          title="关闭 RAG 工作台"
        >
          <X size={20} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/80 p-2 md:w-60 md:flex-col md:gap-1 md:overflow-y-auto md:border-b-0 md:border-r md:p-3" aria-label="RAG 设置分区">
          {RAG_TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`flex min-w-max items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors max-md:shrink-0 md:min-w-0 ${
                  active
                    ? "border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-bg)] shadow-sm"
                    : "border-transparent text-[var(--app-text-muted)] hover:bg-[var(--app-surface-muted)] hover:text-[var(--app-text)]"
                }`}
              >
                <Icon size={20} className={`shrink-0 ${active ? "text-[var(--app-bg)]" : "text-[var(--app-text-muted)]"}`} />
                <span className="min-w-0">
                  <span className="block text-base font-semibold">{label}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <main className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          <div className="mx-auto max-w-6xl">
            {activeTab === "mineru" && (
              <MinerUConfigPanel
                config={mineruProcessingConfig}
                usage={mineruUsage}
                setConfig={setMineruProcessingConfig}
                apiKey={mineruApiKey}
                setApiKey={setMineruApiKey}
                saveConfig={saveMineruProcessingConfig}
              />
            )}
            {activeTab === "retrieval" && (
              <RetrievalConfigPanel
                config={retrievalModelsConfig}
                setConfig={setRetrievalModelsConfig}
                apiKey={retrievalApiKey}
                setApiKey={setRetrievalApiKey}
                saveConfig={saveRetrievalModelsConfig}
              />
            )}
            {activeTab === "query-enhancements" && (
              <QueryEnhancementPanel
                config={queryEnhancementConfig}
                setConfig={setQueryEnhancementConfig}
                saveConfig={saveQueryEnhancementConfig}
                saving={securitySaving}
              />
            )}
            {activeTab === "evaluations" && <EvaluationDashboard dashboard={evaluationDashboard} />}
          </div>
        </main>
      </div>
    </div>
  );
}

function MinerUConfigPanel({
  config,
  usage,
  setConfig,
  apiKey,
  setApiKey,
  saveConfig,
}: {
  config: MinerUProcessingConfigInfo;
  usage: MinerUUsageInfo | null;
  setConfig: Dispatch<SetStateAction<MinerUProcessingConfigInfo>>;
  apiKey: string;
  setApiKey: Dispatch<SetStateAction<string>>;
  saveConfig: (next?: MinerUProcessingConfigInfo, apiKey?: string) => void | Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-lg font-bold text-slate-900">
              <KeyRound size={20} className="text-indigo-600" />
              <span>文献解析后端</span>
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-600">云端 API</span>
            </div>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-base">
            <div className="font-semibold text-slate-700">处理后端</div>
            <div className="mt-2 flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-slate-900">MinerU 官方云端 API</div>
          </div>
          <label className="block text-base font-semibold text-slate-700">
            API 地址
            <input
              value={config.api_base}
              onChange={(event) => setConfig((prev) => ({ ...prev, api_base: event.target.value }))}
              onBlur={() => void saveConfig()}
              placeholder="https://mineru.net"
              className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          <label className="block text-base font-semibold text-slate-700">
            模型版本
            <AppSelect
              className="mt-2 w-full"
              triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
              value={config.model_version}
              onChange={(v) => setConfig((prev) => { const next = { ...prev, model_version: v }; void saveConfig(next); return next; })}
              options={[{ value: "vlm", label: "vlm" }, { value: "pipeline", label: "pipeline" }]}
            />
          </label>
          <label className="block text-base font-semibold text-slate-700">
            批量文件数
            <input
              type="number"
              min={1}
              max={200}
              value={config.batch_size}
              onChange={(event) => setConfig((prev) => ({ ...prev, batch_size: Math.max(1, Math.min(200, Number(event.target.value) || 1)) }))}
              onBlur={() => void saveConfig()}
              className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          <MinerUSwitch
            title="默认启用 OCR"
            hint="图片型 PDF 或扫描页可识别文字。"
            checked={config.file_is_ocr !== false}
            onChange={(checked) => setConfig((prev) => { const next = { ...prev, file_is_ocr: checked }; void saveConfig(next); return next; })}
          />
          <MinerUSwitch
            title="默认识别公式"
            hint="保留论文中的行内公式和公式内容。"
            checked={config.enable_formula !== false}
            onChange={(checked) => setConfig((prev) => { const next = { ...prev, enable_formula: checked }; void saveConfig(next); return next; })}
          />
          <MinerUSwitch
            title="默认识别表格"
            hint="解析表格结构，供后续 Markdown 和入库使用。"
            checked={config.enable_table !== false}
            onChange={(checked) => setConfig((prev) => { const next = { ...prev, enable_table: checked }; void saveConfig(next); return next; })}
          />
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-base leading-6 text-slate-600">
            <div className="font-semibold text-slate-800">线上服务限制</div>
            <div>单文件 ≤ {usage?.limits?.max_file_size_mb ?? 200}MB</div>
            <div>单文件 ≤ {usage?.limits?.max_pages ?? 200} 页</div>
            <div>单批次 ≤ {usage?.limits?.max_batch_files ?? 200} 个文件</div>
          </div>
          <label className="block text-base font-semibold text-slate-700 md:col-span-2">
            MinerU API Key
            <input
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              onBlur={() => { if (apiKey.trim()) void saveConfig(undefined, apiKey); }}
              type="password"
              placeholder={config.api_key_configured ? "留空则保留已保存的 API Key" : "请输入 MinerU API Key"}
              className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
            />
            <span className="mt-2 block text-sm leading-relaxed text-slate-400">{config.api_key_configured ? `已配置：${config.api_key_preview || "******"}` : "未配置 API Key，请先填写后再提交解析任务。"}</span>
          </label>
        </div>
      </section>
    </div>
  );
}

function MinerUSwitch({ title, hint, checked, onChange }: { title: string; hint: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
      <div className="min-w-0">
        <div className="text-base font-semibold text-slate-800">{title}</div>
        <div className="mt-0.5 text-sm leading-relaxed text-slate-500">{hint}</div>
      </div>
      <SettingsSwitch label={title} checked={checked} onChange={onChange} />
    </div>
  );
}

function RetrievalConfigPanel({
  config,
  setConfig,
  apiKey,
  setApiKey,
  saveConfig,
}: {
  config: RetrievalModelsConfigInfo;
  setConfig: Dispatch<SetStateAction<RetrievalModelsConfigInfo>>;
  apiKey: string;
  setApiKey: Dispatch<SetStateAction<string>>;
  saveConfig: (next?: RetrievalModelsConfigInfo, apiKey?: string) => void | Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-lg font-bold text-slate-900">
              <KeyRound size={20} className="text-indigo-600" />
              <span>检索模型后端</span>
              <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-600">云端 API</span>
            </div>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-base">
            <div className="font-semibold text-slate-700">检索后端</div>
            <div className="mt-2 flex h-10 items-center rounded-lg border border-slate-200 bg-white px-3 text-slate-900">硅基流动云端 API</div>
          </div>
          <label className="block text-base font-semibold text-slate-700">
            API 地址
            <input
              value={config.api_base}
              onChange={(event) => setConfig((prev) => ({ ...prev, api_base: event.target.value }))}
              onBlur={() => void saveConfig()}
              placeholder="https://api.siliconflow.cn"
              className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          <label className="block text-base font-semibold text-slate-700">
            Embedding 模型
            <AppSelect
              className="mt-2 w-full"
              triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
              value={config.embedding_model}
              onChange={(v) => setConfig((prev) => { const next = { ...prev, embedding_model: v }; void saveConfig(next); return next; })}
              options={[{ value: "BAAI/bge-m3", label: "免费版 · BGE-M3" }, { value: "Pro/BAAI/bge-m3", label: "Pro 版 · BGE-M3" }]}
            />
            <span className="mt-2 block text-sm font-normal leading-relaxed text-slate-400">免费版固定限流；Pro 版按量计费，可随账户用量等级提升限额。</span>
          </label>
          <label className="block text-base font-semibold text-slate-700">
            Rerank 模型
            <AppSelect
              className="mt-2 w-full"
              triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
              value={config.rerank_model}
              onChange={(v) => setConfig((prev) => { const next = { ...prev, rerank_model: v }; void saveConfig(next); return next; })}
              options={[{ value: "BAAI/bge-reranker-v2-m3", label: "免费版 · BGE Reranker v2 M3" }, { value: "Pro/BAAI/bge-reranker-v2-m3", label: "Pro 版 · BGE Reranker v2 M3" }]}
            />
            <span className="mt-2 block text-sm font-normal leading-relaxed text-slate-400">两个模型档位可独立选择；仅带 Pro/ 前缀的模型产生费用。</span>
          </label>
          <label className="block text-base font-semibold text-slate-700 md:col-span-2">
            硅基流动 API Key
            <input
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              onBlur={() => { if (apiKey.trim()) void saveConfig(undefined, apiKey); }}
              type="password"
              placeholder={config.api_key_configured ? "留空则保留已保存的 API Key" : "请输入硅基流动 API Key"}
              className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
            />
            <span className="mt-2 block text-sm leading-relaxed text-slate-400">{config.api_key_configured ? `已配置：${config.api_key_preview || "******"}` : "未配置 API Key，请先填写后再执行文献检索。"}</span>
          </label>
        </div>
      </section>
    </div>
  );
}
