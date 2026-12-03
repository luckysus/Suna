import type { Dispatch, SetStateAction } from "react";
import { BrainCircuit, Loader2, Save } from "lucide-react";
import SettingsSwitch from "../common/SettingsSwitch";
import type { QueryEnhancementConfigInfo } from "../../types/rag";

type QueryEnhancementPanelProps = {
  config: QueryEnhancementConfigInfo;
  setConfig: Dispatch<SetStateAction<QueryEnhancementConfigInfo>>;
  saveConfig: (next?: QueryEnhancementConfigInfo) => void | Promise<void>;
  saving: boolean;
};

const SWITCHES: Array<{ key: keyof QueryEnhancementConfigInfo; label: string; hint: string }> = [
  { key: "enable_contextual", label: "上下文改写", hint: "补全当前问题中的指代和省略信息" },
  { key: "enable_alias_expansion", label: "同义词扩展", hint: "为钢铁领域术语补充中英文和标准缩写检索词" },
  { key: "enable_broad_rewrite", label: "检索友好改写", hint: "把口语问题改成更适合文献检索的问法" },
  { key: "enable_multi_query", label: "Multi-query", hint: "从不同检索角度生成有限数量的查询副本" },
  { key: "enable_hyde", label: "HyDE", hint: "生成仅用于向量召回的假设性参考段落" },
  { key: "enable_step_back", label: "Step-back", hint: "补充更上位的机理或工艺背景问题" },
  { key: "enable_decomposition", label: "问题拆解", hint: "把复杂问题拆成可独立检索的子问题" },
];

const NUMBER_FIELDS: Array<{
  key: keyof QueryEnhancementConfigInfo;
  label: string;
  min: number;
  max: number;
  step?: number;
  suffix: string;
}> = [
  { key: "max_multi_queries", label: "Multi-query 最大数量", min: 1, max: 8, suffix: "个" },
  { key: "max_decomposed_queries", label: "子问题最大数量", min: 1, max: 8, suffix: "个" },
  { key: "max_variant_chars", label: "单个变体最大字符数", min: 40, max: 1000, suffix: "字符" },
  { key: "max_hyde_chars", label: "HyDE 最大字符数", min: 80, max: 3000, suffix: "字符" },
  { key: "max_total_chars", label: "总字符预算", min: 200, max: 10000, suffix: "字符" },
  { key: "stage_timeout_seconds", label: "单阶段超时时间", min: 1, max: 20, step: 0.5, suffix: "秒" },
];

export default function QueryEnhancementPanel({ config, setConfig, saveConfig, saving }: QueryEnhancementPanelProps) {
  const normalizeNumber = (value: number, min: number, max: number) => (
    Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min
  );

  const savePatch = (patch: Partial<QueryEnhancementConfigInfo>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    void saveConfig(next);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <BrainCircuit size={20} className="mt-0.5 shrink-0 text-[var(--app-accent)]" />
            <div>
              <h3 className="text-base font-bold text-slate-900">查询增强</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                管理全站 Agent 检索前的查询副本。原问题始终保留，增强失败会自动回退；普通同步 RAG 只使用确定性的术语扩展。
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void saveConfig(config)}
            disabled={saving}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--app-border)] bg-[var(--app-surface-muted)] px-3 text-sm font-semibold text-[var(--app-text)] transition-colors hover:bg-[var(--app-surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            保存设置
          </button>
        </div>

        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {SWITCHES.map(({ key, label, hint }) => (
            <div key={key} className="flex items-center justify-between gap-4 px-3 py-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-700">{label}</div>
                <div className="mt-0.5 text-xs leading-relaxed text-slate-400">{hint}</div>
              </div>
              <SettingsSwitch
                checked={Boolean(config[key])}
                onChange={(checked) => savePatch({ [key]: checked })}
                disabled={saving}
                label={`启用${label}`}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3">
          <h3 className="text-base font-bold text-slate-900">增强边界</h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">限制每次 Agent 请求的生成规模和等待时间，避免开关开启后检索成本失控。</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {NUMBER_FIELDS.map(({ key, label, min, max, step = 1, suffix }) => (
            <label key={key} className="block text-sm font-semibold text-slate-700">
              {label}
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="number"
                  min={min}
                  max={max}
                  step={step}
                  value={Number(config[key])}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setConfig((previous) => ({ ...previous, [key]: normalizeNumber(value, min, max) }));
                  }}
                  onBlur={() => void saveConfig(config)}
                  disabled={saving}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50 disabled:bg-slate-50"
                />
                <span className="w-12 shrink-0 text-xs font-normal text-slate-400">{suffix}</span>
              </div>
            </label>
          ))}
        </div>
      </section>

      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
        Multi-query、HyDE、Step-back 和问题拆解可能增加模型调用次数与费用；只有开启对应开关且模型可用时才会执行。
      </p>
    </div>
  );
}
