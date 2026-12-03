import { useEffect, useState } from "react";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import { recommendedContextWindow, validContextWindow, type ContextWindowSettings, type ResolvedContextWindow } from "../../types/modelContext";
import AppSelect from "../ui/AppSelect";

type Props = {
  provider: string;
  modelName: string;
  baseUrl: string;
  profileId?: string;
  value: ContextWindowSettings;
  onChange: (value: ContextWindowSettings) => void;
};

export default function ModelContextWindowEditor({ provider, modelName, baseUrl, profileId, value, onChange }: Props) {
  const [resolution, setResolution] = useState<ResolvedContextWindow | null>(null);
  const [error, setError] = useState("");
  const identity = JSON.stringify([provider, modelName.trim(), baseUrl.trim(), profileId]);
  const [resolvedIdentity, setResolvedIdentity] = useState("");
  const current = resolvedIdentity === identity ? resolution : null;

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    if (!modelName.trim() || !baseUrl.trim()) return;
    const timer = window.setTimeout(() => {
      void knowledgeRequest<ResolvedContextWindow>("/model-context/resolve", "POST", {
        provider, model_name: modelName.trim(), base_url: baseUrl.trim(), profile_id: profileId ?? null,
        context_window: recommendedContextWindow(),
      }, { signal: controller.signal }).then(result => {
        if (!controller.signal.aborted) { setResolution(result); setResolvedIdentity(identity); }
      }).catch(reason => {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [provider, modelName, baseUrl, profileId, identity]);

  const effective = value.tokens ?? current?.recommended_tokens;
  const valid = validContextWindow(value);
  return <div className="space-y-1.5 text-sm text-slate-700">
    <label className="block font-semibold">上下文容量
      <AppSelect aria-label="上下文容量模式" className="mt-1.5 w-full" triggerClassName="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-normal" value={value.mode}
        onChange={v => onChange({ mode: v as ContextWindowSettings["mode"],
          tokens: v === "manual" ? effective ?? null : value.tokens })}
        options={[{ value: "recommended", label: "跟随推荐（允许个人覆盖）" }, { value: "manual", label: "手动配置", disabled: effective == null }]} />
    </label>
    <input aria-label="上下文容量 Token" aria-invalid={!valid} type="number" min={1} max={2147483647} step={1}
      value={value.tokens ?? ""} placeholder={current ? String(current.recommended_tokens) : "填写模型名称和地址后获取推荐"}
      onChange={event => onChange({ ...value, tokens: event.target.value === "" ? null : Number(event.target.value) })}
      className="h-10 w-full rounded-lg border border-slate-200 px-3 outline-none focus:border-emerald-400" />
    <p className="text-xs font-normal text-slate-500">{value.mode === "recommended" ? "留空使用推荐容量；清空个人覆盖后恢复继承。" : "容量固定为填写值；规则更新不会改变此设置。"}</p>
    <p role="status" className="text-xs font-normal text-slate-500">{!valid ? "请输入有效的正整数容量；手动模式不能为空。" : error || (current
      ? `生效容量：${effective?.toLocaleString()} Token · 推荐：${current.recommended_tokens.toLocaleString()} · 规则版本 ${current.rules_revision}`
      : "等待解析推荐容量…")}</p>
  </div>;
}
