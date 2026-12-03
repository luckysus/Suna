import { useEffect, useState } from "react";
import AppSelect from "../ui/AppSelect";
import { inputClass } from "./KnowledgeSettingsForm";
import { knowledgeInfrastructureRequest } from "../../services/knowledgeWorkspace";

type Storage = { id: string; name: string; provider: string; status: string; is_default?: boolean; config?: Record<string, unknown> };

export default function KnowledgeStorageSettings({ kbId, value, hasFiles = false, onChange, onOpenSettings }: { kbId?: string; value?: string | null; hasFiles?: boolean; onChange: (id: string | null) => void; onOpenSettings?: () => void }) {
  const [items, setItems] = useState<Storage[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    knowledgeInfrastructureRequest<{ storage_backends: Storage[] }>("/knowledge-storage?bindable=true")
      .then(result => {
        if (!active) return;
        setItems(result.storage_backends);
        if (!kbId && !value) {
          const preferred = result.storage_backends.find(item => item.is_default) || result.storage_backends[0];
          if (preferred) onChange(preferred.id);
        }
      })
      .catch(error => { if (active) setError(error instanceof Error ? error.message : "无法读取存储后端"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kbId]);
  const selected = items.find(item => item.id === value);
  return <section className="space-y-4" data-settings-section="storage">
    <header><h3 className="text-xl font-semibold">存储引擎</h3><p className="mt-2 text-sm text-slate-500">选择知识库原文和解析产物的存储位置。已有文档后不能切换，避免文件与索引不一致。</p></header>
    <div className="flex items-start justify-between gap-8 border-b border-slate-200 py-4"><div className="min-w-0 flex-1"><label className="text-sm font-medium">存储实例</label><p className="mt-1 text-xs leading-5 text-slate-500">知识库创建后，文件会固定写入选定的存储实例。</p></div><div className="w-[55%] max-w-[360px]"><AppSelect className="w-full" triggerClassName={inputClass} disabled={hasFiles} value={value || ""} onChange={v => onChange(v || null)} options={[{ value: "", label: "跟随部署默认存储" }, ...(value && !items.some(item => item.id === value) ? [{ value, label: "当前已绑定存储" }] : []), ...items.map(item => ({ value: item.id, label: `${item.name} · ${item.provider}${item.is_default ? "（默认）" : ""}` }))]} />{hasFiles && <p className="mt-2 text-xs text-amber-700">知识库已有内容，不能切换存储实例；如需迁移请创建新知识库并重新索引。</p>}</div></div>
    {loading && <p className="text-xs text-slate-500">正在加载存储实例...</p>}
    {!loading && !items.length && !error && <p className="text-xs text-amber-700">当前账号没有可绑定的活动存储实例。</p>}
    {!loading && selected && <p className="text-xs text-slate-500">{String(selected.config?.endpoint || selected.config?.bucket_name || selected.config?.path_prefix || "本地存储")}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {onOpenSettings && <button type="button" className="text-sm text-emerald-700 hover:underline" onClick={onOpenSettings}>管理存储实例</button>}
  </section>;
}
