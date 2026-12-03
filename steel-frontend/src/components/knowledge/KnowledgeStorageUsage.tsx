import { useEffect, useState } from "react";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";

type Usage = {
  scope_type: "account" | "space" | "local";
  scope_id: string;
  quota_bytes: number | null;
  used_bytes: number;
  reserved_bytes: number;
  available_bytes: number;
  revision: number;
  can_manage: boolean;
  measurement: "active_originals_and_source_history";
};
const gib = 1024 ** 3;
const bytes = (size: number) =>
  size >= gib
    ? `${(size / gib).toFixed(2)} GiB`
    : size >= 1024 ** 2
      ? `${(size / 1024 ** 2).toFixed(1)} MiB`
      : `${size.toLocaleString()} B`;

const STORAGE_NOTE =
  "统计活动文档的原文与历史版本；共享空间按本空间知识库汇总。删除文档释放活动用量，保留的归档文件不代表磁盘已清理。";

export default function KnowledgeStorageUsage({ spaceId }: { spaceId?: string }) {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState("");
  const path = spaceId ? `/spaces/${encodeURIComponent(spaceId)}/storage-usage` : "/storage-usage";

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setUsage(null);
    setError("");
    const load = async () => {
      try {
        const result = await knowledgeRequest<Usage>(path);
        if (active) {
          setUsage(result);
          setError("");
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (active) timer = setTimeout(load, 10000);
      }
    };
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [path]);

  const filled = usage ? usage.used_bytes + usage.reserved_bytes : 0;
  const quota = usage?.quota_bytes ?? null;
  const ratio = quota === null ? 0 : Math.min(100, (filled / Math.max(1, quota)) * 100);
  const usageText = usage ? `${bytes(usage.used_bytes)}${quota === null ? "" : ` / ${bytes(quota)}`}` : "加载中…";

  return (
    <>
      <div
        aria-label="存储用量"
        title={usage?.scope_type === "local" ? "统计当前本地知识库中活动文档的原文大小。" : STORAGE_NOTE}
        className="hidden min-w-0 flex-1 items-center justify-end gap-3 md:flex"
      >
        <span className="hidden shrink-0 text-sm font-medium text-[var(--app-text-muted)] xl:inline">
          {usage?.scope_type === "local" ? "本地" : spaceId ? "空间" : "账户"}原文存储
        </span>
        <span className="kb-count shrink-0">{usageText}</span>
        {quota !== null && <div
          className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-[var(--app-surface-muted)] lg:block"
          role="progressbar"
          aria-label="原文存储使用比例"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio)}
        >
          <div
            className="h-full rounded-full bg-[var(--app-accent)] transition-[width] duration-300 ease-out motion-reduce:transition-none"
            style={{ width: `${ratio}%` }}
          />
        </div>}
        {usage && usage.reserved_bytes > 0 ? (
          <span className="kb-count hidden shrink-0 xl:inline">预留 {bytes(usage.reserved_bytes)}</span>
        ) : null}
        {error ? (
          <span role="alert" className="shrink-0 text-sm text-red-600">
            用量加载失败
          </span>
        ) : null}
      </div>
    </>
  );
}
