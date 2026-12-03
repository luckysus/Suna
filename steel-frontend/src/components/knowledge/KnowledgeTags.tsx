import { useEffect, useState } from "react";
import {
  createKnowledgeTag,
  deleteKnowledgeTag,
  listKnowledgeTags,
  updateKnowledgeTag,
  type KnowledgeTag,
  type KnowledgeBase,
} from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import useKnowledgeChanges from './useKnowledgeChanges';
import { inputClass, buttonClass, primaryClass } from "./KnowledgeSettingsForm";

export default function KnowledgeTags({ kb }: { kb: KnowledgeBase }) {
  const [tags, setTags] = useState<KnowledgeTag[]>([]);
  const [query, setQuery] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [editor, setEditor] = useState<{
    action: "create" | "rename" | "delete";
    id: string | null;
    name: string;
    color: string;
    sortOrder: number;
  } | null>(null);
  const [name, setName] = useState(""),
    [color, setColor] = useState(""),
    [sortOrder, setSortOrder] = useState(0),
    [forceDelete, setForceDelete] = useState(false);
  const pageSize = 30;

  const loadTags = async (nextPage = page, keyword = query) => {
    setLoading(true);
    try {
      const result = await listKnowledgeTags(kb.id, {
        page: nextPage,
        page_size: pageSize,
        keyword,
      });
      const pageData = result.data;
      setTags(pageData.data.map((tag) => ({
        id: tag.id,
        seq_id: tag.seq_id,
        name: tag.name,
        color: tag.color || "",
        sort_order: Number(tag.sort_order || 0),
        count: Number(tag.count || 0),
      })));
      setTotal(pageData.total);
      setPage(pageData.page);
      setError("");
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoading(false);
    }
  };

  useKnowledgeChanges(kb.id, change => {if (change.resource === 'tag') void loadTags();});
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      if (active) void loadTags(query ? 1 : page, query);
    }, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [kb.id, query]);

  const openEditor = (tag: KnowledgeTag | null, action: "create" | "rename" | "delete") => {
    setEditor({ action, id: tag?.id || null, name: tag?.name || "", color: tag?.color || "", sortOrder: tag?.sort_order || 0 });
    setName(tag?.name || "");
    setColor(tag?.color || "");
    setSortOrder(tag?.sort_order || 0);
    setForceDelete(false);
    setError("");
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <input
          aria-label="搜索标签"
          className={`${inputClass} max-w-sm`}
          placeholder="搜索标签"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {kb.can_write && (
          <button
            className={primaryClass}
            onClick={() => {
              openEditor(null, "create");
            }}
          >
            新建标签
          </button>
        )}
      </div>
      {error && !editor && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">加载中…</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {tags.map((tag) => (
              <li
                key={tag.id || tag.name}
                className="flex items-center justify-between gap-3 rounded-lg border p-4"
              >
                <span className="flex min-w-0 items-center gap-2 break-words text-sm">
                  <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border" style={{ backgroundColor: tag.color || "#cbd5e1" }} />
                  <span>{tag.name}{" "}
                  <span className="text-slate-500">（{tag.count}）</span>
                  </span>
                </span>
                {kb.can_write && (
                  <div className="flex shrink-0 gap-2">
                    <button
                        className={buttonClass}
                        aria-label={`重命名标签${tag.name}`}
                        onClick={() => openEditor(tag, "rename")}
                      >
                        重命名
                    </button>
                    <button className={buttonClass} aria-label={`删除标签${tag.name}`} onClick={() => openEditor(tag, "delete")}>删除</button>
                  </div>
                )}
              </li>
          ))}
        </ul>
      )}
      {!loading && total > pageSize && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>共 {total} 个标签</span>
          <div className="flex gap-2">
            <button className={buttonClass} disabled={page <= 1} onClick={() => { setPage(page - 1); void loadTags(page - 1); }}>上一页</button>
            <button className={buttonClass} disabled={page * pageSize >= total} onClick={() => { setPage(page + 1); void loadTags(page + 1); }}>下一页</button>
          </div>
        </div>
      )}
      {!loading && !tags.length && (
        <p className="text-sm text-slate-500">
          暂无标签，可以先创建标签，再为文档或问答添加标签。
        </p>
      )}
      {editor && (
        <KnowledgeDialog
          title={
            editor.action === "create"
              ? "新建标签"
              : editor.action === "rename"
                ? "重命名标签"
                : "删除标签"
          }
          onClose={() => {
            if (!busy) setEditor(null);
          }}
        >
          <form
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (editor.action === "create") {
                  await createKnowledgeTag(kb.id, { name, color, sort_order: sortOrder });
                } else if (editor.id) {
                  if (editor.action === "rename") await updateKnowledgeTag(kb.id, editor.id, { name, color, sort_order: sortOrder });
                  else await deleteKnowledgeTag(kb.id, editor.id, forceDelete);
                } else {
                  throw new Error("标签记录缺少正式 ID");
                }
                await loadTags(1, query);
                setEditor(null);
              } catch (e) {
                setError(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {editor.action === "delete" ? (
              <>
                <p>删除“{editor.name}”标签及其关联？文档和问答内容会保留。</p>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={forceDelete} onChange={(event) => setForceDelete(event.target.checked)} />强制删除并移除引用</label>
              </>
            ) : (
              <>
                <label className="block text-sm">标签名称<input required autoFocus maxLength={128} className={`${inputClass} mt-2`} value={name} onChange={(e) => setName(e.target.value)} /></label>
                <label className="block text-sm">颜色<input type="color" className="ml-3 h-8 w-12" value={color || "#cbd5e1"} onChange={(e) => setColor(e.target.value)} /></label>
                <label className="block text-sm">排序<input type="number" className={`${inputClass} mt-2`} value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value) || 0)} /></label>
              </>
            )}
            {editor.action === "rename" && (
              <p className="text-sm text-slate-500">
                文档与问答中的同名标签会一起更新。
              </p>
            )}
            {error && (
              <p role="alert" className="text-red-600">
                {error}
              </p>
            )}
            <button disabled={busy} className={primaryClass}>
              {busy ? "保存中…" : "确认"}
            </button>
          </form>
        </KnowledgeDialog>
      )}
    </section>
  );
}
