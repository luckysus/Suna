import { Gauge } from "lucide-react";
import type { PlatformModelInfo, PlatformModelsSnapshot } from "../../hooks/usePlatformModels";

function formatTokens(value: number) {
  return value.toLocaleString("zh-CN");
}

const KIND_LABELS: Record<string, string> = {
  chat: "对话",
  embedding: "Embedding",
  reranker: "ReRank",
  vision: "视觉",
  asr: "语音",
};

const KIND_ORDER = ["chat", "embedding", "reranker", "vision", "asr"];

function groupByKind(models: PlatformModelInfo[]) {
  const groups = new Map<string, PlatformModelInfo[]>();
  for (const model of models) {
    const list = groups.get(model.kind);
    if (list) list.push(model);
    else groups.set(model.kind, [model]);
  }
  const ordered = KIND_ORDER.filter((kind) => groups.has(kind))
    .concat([...groups.keys()].filter((kind) => !KIND_ORDER.includes(kind)));
  return ordered.map((kind) => ({ kind, models: groups.get(kind) ?? [] }));
}

/**
 * 平台公共模型的授权状态与今日额度。
 * 数据由 usePlatformModels 在应用层统一维护（SSE 实时更新），这里只负责展示。
 */
export default function PlatformUsagePanel({ snapshot }: { snapshot: PlatformModelsSnapshot | null }) {
  const authorized = Boolean(snapshot?.grantEnabled);
  const dailyTokens = snapshot?.dailyTokens ?? 0;
  const remaining = snapshot?.remainingTokensToday ?? null;
  const used = remaining == null ? null : Math.max(0, dailyTokens - remaining);
  const usedPercent = used == null || dailyTokens <= 0 ? null : Math.min(100, Math.round((used / dailyTokens) * 1000) / 10);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-4">
        <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Gauge size={20} className="text-[var(--app-accent)]" aria-hidden="true" />
          平台模型用量
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          平台公共模型由管理员授权使用，额度按自然日重置；个人模型请在「模型配置」中维护，不消耗平台额度。
        </p>
      </div>

      {!snapshot ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
          暂时无法读取平台模型配额，请稍后刷新页面。
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  authorized ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${authorized ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden="true" />
                {authorized ? "已授权" : "未授权"}
              </span>
              {authorized && <span className="text-xs text-slate-500">每日 00:00 重置</span>}
            </div>

            {authorized ? (
              <>
                <div className="mt-3 flex flex-wrap items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums text-slate-900">
                    {remaining == null ? "暂不可知" : formatTokens(remaining)}
                  </span>
                  {remaining != null && (
                    <span className="text-xs text-slate-500">/ {formatTokens(dailyTokens)} Token（今日剩余）</span>
                  )}
                </div>
                {usedPercent != null ? (
                  <>
                    <div
                      className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={usedPercent}
                      aria-label="今日平台额度已用比例"
                    >
                      <div className="h-full rounded-full bg-[var(--app-accent)]" style={{ width: `${usedPercent}%` }} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                      <span>今日已用 {formatTokens(used ?? 0)} Token（{usedPercent}%）</span>
                      <span>并发上限 {snapshot.concurrency}</span>
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">今日剩余额度暂不可知，额度会在下一次结算后更新。</p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                当前账号未获得平台模型授权。请联系管理员开通，或在「模型配置」中填写自己的模型。
              </p>
            )}
          </div>

          {authorized && snapshot.models.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-slate-900">可用平台模型</h4>
              <div className="mt-2 space-y-3">
                {groupByKind(snapshot.models).map(({ kind, models }) => (
                  <div key={kind}>
                    <div className="text-xs font-semibold text-slate-500">{KIND_LABELS[kind] ?? kind}</div>
                    <ul className="mt-1.5 flex flex-wrap gap-2">
                      {models.map((model) => (
                        <li
                          key={model.id}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600"
                        >
                          {model.name || model.model_name || model.id}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
