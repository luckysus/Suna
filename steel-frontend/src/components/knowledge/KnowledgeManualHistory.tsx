import { useEffect, useState } from "react";
import { knowledgeRequest } from "../../services/knowledgeWorkspace";
import { buttonClass } from "./KnowledgeSettingsForm";
import { formatBeijingTime } from "../../utils/date";

type Revision = { revision: number; title: string; created_at: string };
export default function KnowledgeManualHistory({
  path,
  disabled,
  onRestore,
}: {
  path: string;
  disabled: boolean;
  onRestore: (value: { title: string; content: string }) => void;
}) {
  const [revisions, setRevisions] = useState<Revision[]>([]),
    [error, setError] = useState("");
  const [selected, setSelected] = useState<
    (Revision & { content: string }) | null
  >(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    knowledgeRequest<{ revisions: Revision[] }>(`${path}/revisions`)
      .then((data) => {
        if (active) setRevisions(data.revisions);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [path]);
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm">
        文档历史版本（{revisions.length}）
      </summary>
      <p className="my-3 text-xs text-slate-500">
        载入历史内容会替换当前编辑框；点击“保存并入库”后才生效，并产生新版本。
      </p>
      <div className="flex flex-wrap gap-2">
        {revisions.map((item) => (
          <button
            key={item.revision}
            type="button"
            className={buttonClass}
            disabled={busy || disabled}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                setSelected(
                  await knowledgeRequest(`${path}/revisions/${item.revision}`),
                );
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            版本 {item.revision} · {formatBeijingTime(item.created_at)}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-red-600">
          {error}
        </p>
      )}
      {selected && (
        <div className="mt-3 space-y-3">
          <h3 className="text-sm font-semibold">{selected.title}</h3>
          <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words text-xs">
            {selected.content}
          </pre>
          <button
            type="button"
            className={buttonClass}
            disabled={busy || disabled}
            onClick={() => {
              onRestore(selected);
              setSelected(null);
            }}
          >
            载入此版本到编辑框
          </button>
        </div>
      )}
    </details>
  );
}
