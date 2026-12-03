import { useState } from "react";
import type { MemorySettings } from "../../services/memory";
import AppSelect from "../ui/AppSelect";
import SettingsSwitch from "../common/SettingsSwitch";

type Config = MemorySettings["config"];
type Props = {
  config: Config; canManage: boolean; busy: boolean;
  models: Array<{ id: string; name: string; kind: string }>;
  configure: (changes: Partial<Config>) => void;
};
const numberFields = [
  { key: "extract_delay_seconds", label: "提取等待（秒）", min: 5, max: 3600 },
  { key: "extract_min_interval_seconds", label: "同会话提取间隔（秒）", min: 0, max: 86400 },
  { key: "interest_threshold", label: "形成兴趣所需会话数", min: 2, max: 20 },
  { key: "max_items", label: "生效和待确认的条数上限（各自计算）", min: 1, max: 2000 },
] as const;
const fieldClass = "mt-2 w-full rounded-lg border border-[var(--app-border)] bg-transparent p-2";

export default function MemoryLearningSettings({ config, canManage, busy, models, configure }: Props) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const automatic = config.write_mode === "auto";
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
      <span>记忆写入方式</span>
      {canManage ? <AppSelect aria-label="记忆写入方式" value={config.write_mode} disabled={busy}
        options={[{ value: "explicit_only", label: "仅明确记住" }, { value: "auto", label: "自动提取" }]}
        onChange={value => configure({ write_mode: value === "auto" ? "auto" : "explicit_only" })}/>
        : <span>{automatic ? "自动提取" : "仅明确记住"}</span>}
    </div>
    {canManage && <details className="py-4 text-sm">
      <summary className="cursor-pointer">提取与管理设置</summary>
      <div className="mt-4 space-y-4">
        {(automatic || Boolean(config.extract_model_id)) && <div className="flex flex-wrap items-center justify-between gap-3">
          <span>提取模型</span>
          <AppSelect aria-label="提取模型" className="w-56 sm:w-64" value={config.extract_model_id || ""} disabled={busy}
            placeholder="已绑定模型"
            options={[{ value: "", label: "跟随对话模型" }, ...models.filter(row => row.kind === "chat").map(row => ({ value: row.id, label: row.name }))]}
            onChange={extract_model_id => configure({ extract_model_id })}/>
        </div>}
        <div className="flex items-center justify-between gap-3">
          <span>使用文档偏好排序</span>
          <SettingsSwitch label="使用文档偏好排序" checked={config.retrieval_conditioning ?? true} disabled={busy}
            onChange={retrieval_conditioning => configure({ retrieval_conditioning })}/>
        </div>
        <form className="space-y-3" onSubmit={event => {
          event.preventDefault();
          const values = Object.fromEntries(Object.entries(draft).map(([key, value]) =>
            [key, key === "extraction_instructions" ? value.trim() : Number(value)]));
          configure(values);
        }}>
          <div className="grid gap-3 sm:grid-cols-2">{numberFields.filter(row => automatic || row.key === "max_items").map(field =>
            <label key={field.key}>{field.label}
              <input className={fieldClass} type="number" min={field.min} max={field.max} required
                value={draft[field.key] ?? config[field.key] ?? field.min} disabled={busy}
                onChange={event => setDraft(previous => ({ ...previous, [field.key]: event.target.value }))}/>
            </label>)}</div>
          {automatic && <label className="block">补充提取规则
            <textarea className={fieldClass} rows={2} maxLength={1000} disabled={busy}
              value={draft.extraction_instructions ?? config.extraction_instructions ?? ""}
              onChange={event => setDraft(previous => ({ ...previous, extraction_instructions: event.target.value }))}/>
          </label>}
          <button type="submit" disabled={busy || !Object.keys(draft).length}
            className="rounded-lg border border-[var(--app-border)] px-3 py-2 hover:bg-[var(--app-surface-hover)] disabled:opacity-40">保存设置</button>
        </form>
      </div>
    </details>}
  </>;
}
