import { useEffect, useState } from "react";
import { Images, Save } from "lucide-react";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import AppSelect from "../ui/AppSelect";

type Usage = { in_filter?: boolean | null; in_searchfield?: boolean | null; in_sortfield?: boolean | null };
type Policy = { sources: Record<string, boolean>; attributes: Record<string, Usage> };
type Attribute = { id: string; label: string; source: string; usage: Usage };

const field = "h-9 w-full rounded-lg border border-[var(--app-border)] bg-transparent px-2.5 text-sm text-[var(--app-text)] outline-none transition focus:border-[var(--app-accent)] focus:ring-2 focus:ring-[var(--app-border)]";
const usageLabels = { in_filter: "筛选", in_searchfield: "搜索", in_sortfield: "排序" } as const;

export default function KnowledgeGalleryPolicy() {
  const [policy, setPolicy] = useState<Policy>({ sources: {}, attributes: {} });
  const [catalog, setCatalog] = useState<Attribute[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    knowledgeRequest<{ policy: Partial<Policy>; attributes: Attribute[] }>("/gallery-policy", "GET", undefined, { signal: controller.signal })
      .then(result => {
        if (!controller.signal.aborted) {
          setPolicy({ sources: result.policy.sources || {}, attributes: result.policy.attributes || {} });
          setCatalog(result.attributes);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.message);
      });
    return () => controller.abort();
  }, []);

  const save = async () => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await knowledgeRequest("/gallery-policy", "PUT", policy);
      window.dispatchEvent(new Event("steel-agent:gallery-policy-changed"));
      setMessage("图库策略已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="平台图库属性策略" className="overflow-hidden rounded-2xl border border-[#eadfd2] bg-white shadow-sm">
      <div className="border-b border-[#eadfd2] bg-[#fbf7ef]/70 px-5 py-4">
        <div className="flex items-center gap-2 text-base font-bold text-[#2b2118]">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--app-surface-muted)] text-[var(--app-accent)]">
            <Images size={16} />
          </span>
          平台图库属性策略
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[#7d7065]">控制所有知识库可用的属性来源及筛选、搜索、排序用途。</p>
      </div>

      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          {(["builtin", "system"] as const).map(source => {
            const checked = policy.sources[source] !== false;
            return (
              <label
                key={source}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${checked ? "border-[var(--app-accent)] bg-[var(--app-surface-muted)] text-[var(--app-text)]" : "border-[var(--app-border)] bg-transparent text-[var(--app-text-muted)]"}`}
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[var(--app-accent)]"
                  checked={checked}
                  onChange={event => setPolicy({ ...policy, sources: { ...policy.sources, [source]: event.target.checked } })}
                />
                {source === "builtin" ? "文档与图片字段" : "图片观察属性"}
              </label>
            );
          })}
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#eadfd2]">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-[#eadfd2] bg-[#fbf7ef] text-left text-xs font-semibold uppercase tracking-wide text-[#7d7065]">
                <th className="px-3 py-2.5 font-semibold normal-case tracking-normal">属性</th>
                <th className="px-3 py-2.5 font-semibold normal-case tracking-normal">筛选</th>
                <th className="px-3 py-2.5 font-semibold normal-case tracking-normal">搜索</th>
                <th className="px-3 py-2.5 font-semibold normal-case tracking-normal">排序</th>
              </tr>
            </thead>
            <tbody>
              {catalog.map((attribute, index) => (
                <tr key={attribute.id} className={index % 2 ? "bg-[#fbf7ef]/50" : "bg-white"}>
                  <td className="px-3 py-2.5 font-medium text-[#2b2118]">{attribute.label}</td>
                  {(["in_filter", "in_searchfield", "in_sortfield"] as const).map(usage => (
                    <td key={usage} className="px-2 py-2">
                      <AppSelect
                        aria-label={`${attribute.label}${usageLabels[usage]}`}
                        disabled={busy || policy.sources[attribute.source] === false}
                        className="w-full"
                        triggerClassName={field}
                        value={policy.attributes[attribute.id]?.[usage] === undefined || policy.attributes[attribute.id]?.[usage] === null ? "default" : String(policy.attributes[attribute.id][usage])}
                        onChange={v => setPolicy({
                          ...policy,
                          attributes: {
                            ...policy.attributes,
                            [attribute.id]: {
                              ...policy.attributes[attribute.id],
                              [usage]: v === "default" ? null : v === "true",
                            },
                          },
                        })}
                        options={[
                          { value: "default", label: `默认（${attribute.usage[usage] ? "开启" : "关闭"}）` },
                          { value: "true", label: "开启" },
                          { value: "false", label: "关闭" },
                        ]}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-h-5 text-sm">
            {error ? <p role="alert" className="text-red-600">{error}</p> : null}
            {message ? <p role="status" className="text-emerald-700">{message}</p> : null}
          </div>
          <button
            type="button"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[var(--app-accent)] px-4 text-sm font-semibold text-[var(--app-bg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={busy || !catalog.length}
            onClick={() => void save()}
          >
            <Save size={15} />
            {busy ? "保存中…" : "保存图库策略"}
          </button>
        </div>
      </div>
    </section>
  );
}
