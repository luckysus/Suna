import { useState, type MouseEvent } from "react";
import useKnowledgeFAQ, { empty, body } from "./useKnowledgeFAQ";
import KnowledgeFAQEditor from "./KnowledgeFAQEditor";
import KnowledgeFAQBatchTags from "./KnowledgeFAQBatchTags";
import KnowledgeTransfers from "./KnowledgeTransfers";
import KnowledgeFAQJobs from "./KnowledgeFAQJobs";
import KnowledgeFAQSearchTest from "./KnowledgeFAQSearchTest";
import { Plus, Search } from "lucide-react";
import { API_BASE } from "../../services/api";
import {
  knowledgeRequest,
  type KnowledgeBase,
} from "../../services/knowledgeWorkspace";
import KnowledgeDialog from "./KnowledgeDialog";
import { buttonClass, inputClass, primaryClass } from "./KnowledgeSettingsForm";
import AppSelect from "../ui/AppSelect";
import { downloadDesktopFile, isSteelDesktop } from "../../desktop/api";
import { desktopLibraryPath } from "../../desktop/knowledge";

export default function KnowledgeFAQ({ kb }: { kb: KnowledgeBase }) {
  const [searchTest, setSearchTest] = useState(false);
  const {
    entries,
    loading,
    error,
    setError,
    search,
    setSearch,
    searchField,
    setSearchField,
    editor,
    setEditor,
    busy,
    deleting,
    setDeleting,
    selection,
    setSelection,
    batchDelete,
    setBatchDelete,
    progress,
    enabledFilter,
    setEnabledFilter,
    recommendedFilter,
    setRecommendedFilter,
    tagFilter,
    availableTags,
    setTagFilter,
    path,
    act,
    visible,
    batch,
    selected,
    updateSelected,
    updateEntry,
    page, setPage, total, totalCount, indexedCount, reload,
  } = useKnowledgeFAQ(kb);
  const tagNames = new Map(availableTags.map(tag => [tag.id, tag.name]));
  const download = (event: MouseEvent<HTMLAnchorElement>, format: "csv" | "json") => {
    if (!isSteelDesktop()) return;
    event.preventDefault();
    void downloadDesktopFile(`${desktopLibraryPath(kb.id)}/faq/export-${format}`, `faq.${format}`).catch(reason => setError(reason.message));
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative">
          <Search size={16} className="absolute left-3 top-3 text-slate-400" />
          <input
            aria-label="搜索问答"
            className={`${inputClass} pl-9`}
            placeholder="搜索问题、答案或标签"
            value={search}
            disabled={busy}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <AppSelect aria-label="FAQ搜索字段" className="w-40" triggerClassName="rounded-lg py-2.5 text-base" value={searchField} disabled={busy} onChange={setSearchField} options={[{ value: "all", label: "搜索全部字段" }, { value: "standard_question", label: "标准问题" }, { value: "similar_questions", label: "相似问法" }, { value: "answers", label: "答案" }]}/>
          <AppSelect
            aria-label="问答状态"
            className="w-36"
            triggerClassName="rounded-lg py-2.5 text-base"
            value={enabledFilter}
            disabled={busy}
            onChange={setEnabledFilter}
            options={[{ value: "", label: "全部状态" }, { value: "true", label: "已启用" }, { value: "false", label: "已停用" }]}
          />
          <AppSelect multiple aria-label="FAQ标签" className="min-w-40" triggerClassName="rounded-lg py-2.5 text-base" value={tagFilter} disabled={busy}
            onChange={setTagFilter} placeholder={availableTags.length ? "全部标签" : "暂无标签"}
            options={availableTags.map(tag => ({ value: tag.id, label: tag.name }))} />
          <AppSelect
            aria-label="推荐问题状态"
            className="w-40"
            triggerClassName="rounded-lg py-2.5 text-base"
            value={recommendedFilter}
            disabled={busy}
            onChange={setRecommendedFilter}
            options={[{ value: "", label: "全部推荐状态" }, { value: "true", label: "仅推荐" }, { value: "false", label: "非推荐" }]}
          />
          <a
            className={buttonClass}
            href={`${API_BASE}/api/knowledge-workspace${path}/export-csv`}
            onClick={event => download(event, "csv")}
            download
          >
            导出CSV
          </a>
          <a className={buttonClass} href={`${API_BASE}/api/knowledge-workspace${path}/export-json`} download onClick={event => download(event, "json")}>导出JSON</a>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => setSearchTest(true)}><Search size={16}/>检索测试</button>
          {kb.can_write && (
            <>
              <KnowledgeFAQJobs kb={kb} disabled={busy} onUpdated={reload}/>
              <button
                className={primaryClass}
                onClick={() => setEditor(empty())}
              >
                <Plus size={16} />
                添加问答
              </button>
            </>
          )}
        </div>
      </div>
      {error && (
        <p
          role="alert"
          className="whitespace-pre-wrap rounded-lg bg-red-50 p-3 text-sm text-red-700"
        >
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 p-3 text-sm">
        <p className="text-emerald-800">
          已入库{" "}
          {indexedCount} / {totalCount} 条。保存和导入后自动更新索引；失败可在后台任务重试，取消后可继续。
        </p>
        {kb.can_write && (
          <button
            disabled={busy || !entries.length}
            className={buttonClass}
            onClick={() =>
              void act(() =>
                batch(
                  entries.filter((item) => item.index_status !== "completed"),
                  (entry) =>
                    knowledgeRequest(
                      `${path}/${encodeURIComponent(entry.id!)}/index`,
                      "POST",
                    ),
                ),
              )
            }
          >
            {busy ? "处理中…" : "更新本页问答索引"}
          </button>
        )}
      </div>
      {progress && (
        <p role="status" className="text-sm text-emerald-700">
          {progress}
        </p>
      )}
      {kb.can_write && visible.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label>
            <input
              type="checkbox"
              disabled={busy}
              checked={visible.every((entry) => selection.includes(entry.id!))}
              onChange={(event) =>
                setSelection((ids) =>
                  event.target.checked
                    ? [
                        ...new Set([
                          ...ids,
                          ...visible.map((entry) => entry.id!),
                        ]),
                      ]
                    : ids.filter(
                        (id) => !visible.some((entry) => entry.id === id),
                      ),
                )
              }
            />{" "}
            全选当前结果
          </label>
          {selection.length > 0 && (
            <>
              <span>已选 {selection.length} 条</span>
              <button type="button" className="text-emerald-700 underline" disabled={busy} onClick={() => setSelection([])}>清除选择</button>
              <KnowledgeFAQBatchTags kbId={kb.id} count={selection.length} disabled={busy} save={tag_ids => updateSelected({tag_ids})}/>
              <KnowledgeTransfers kb={kb} documentIds={selection} disabled={busy} onUpdated={reload}/>
              <button
                className={buttonClass}
                disabled={busy}
                onClick={() => void updateSelected({ enabled: true })}
              >
                批量启用
              </button>
              <button
                className={buttonClass}
                disabled={busy}
                onClick={() => void updateSelected({ enabled: false })}
              >
                批量停用
              </button>
              <button
                className={buttonClass}
                disabled={busy}
                onClick={() => void updateSelected({ recommended: true })}
              >
                设为推荐
              </button>
              <button
                className={buttonClass}
                disabled={busy}
                onClick={() => void updateSelected({ recommended: false })}
              >
                取消推荐
              </button>
              <button
                className={`${buttonClass} text-red-600`}
                disabled={busy}
                onClick={() => {
                  setError("");
                  setBatchDelete(true);
                }}
              >
                批量删除
              </button>
            </>
          )}
        </div>
      )}
      <p className="kb-count">共 {total} 条匹配问答</p>
      {loading ? (
        <p role="status" className="text-base text-[var(--app-text-muted)]">加载中…</p>
      ) : visible.length === 0 ? (
        <div className="rounded-lg border border-dashed py-16 text-center text-base text-slate-500">
          暂无匹配问答
        </div>
      ) : (
        visible.map((entry) => (
          <article
            key={entry.id}
            className="rounded-lg border border-slate-200 p-5"
          >
            <div className="flex justify-between gap-4">
              <h2 className="kb-doc-title">
                {kb.can_write && (
                  <input
                    className="mr-2"
                    type="checkbox"
                    aria-label={`选择问答：${entry.question}`}
                    disabled={busy}
                    checked={selection.includes(entry.id!)}
                    onChange={(event) =>
                      setSelection((ids) =>
                        event.target.checked
                          ? [...ids, entry.id!]
                          : ids.filter((id) => id !== entry.id),
                      )
                    }
                  />
                )}
                {entry.question}
              </h2>
              {kb.can_write && (
                <div className="flex shrink-0 gap-3 text-sm">
                  <button
                    type="button"
                    disabled={busy}
                    className={entry.recommended ? "text-amber-700" : "text-slate-500"}
                    aria-label={`${entry.recommended ? "取消" : "设为"}推荐问题：${entry.question}`}
                    aria-pressed={entry.recommended}
                    onClick={() => void updateEntry(entry.id!, { recommended: !entry.recommended })}
                  >
                    {entry.recommended ? "已推荐" : "设为推荐"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className={entry.enabled ? "text-emerald-700" : "text-slate-500"}
                    aria-label={`${entry.enabled ? "停用" : "启用"}问答：${entry.question}`}
                    aria-pressed={entry.enabled}
                    onClick={() => void updateEntry(entry.id!, { enabled: !entry.enabled })}
                  >
                    {entry.enabled ? "已启用" : "已停用"}
                  </button>
                  <button
                    disabled={busy}
                    className="text-emerald-700"
                    onClick={() => setEditor(entry)}
                  >
                    编辑
                  </button>
                  <button
                    disabled={busy}
                    className="text-red-600"
                    onClick={() => setDeleting(entry)}
                  >
                    删除
                  </button>
                </div>
              )}
            </div>
            {entry.answers.map((answer, index) => <p key={index} className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">
              {entry.answers.length > 1 && <span className="block text-xs text-slate-400">答案 {index + 1}</span>}{answer}
            </p>)}
            <p className="mt-2 text-xs text-slate-500">{entry.index_status === "completed" ? "索引已就绪" : "索引未就绪，请查看后台任务进度"}</p>
            {!!entry.negative_questions?.length && <details className="mt-3 text-xs text-slate-500"><summary>反例问题（{entry.negative_questions.length}）</summary>
              <ul>{entry.negative_questions.map((q, index) => <li key={index}>{q}</li>)}</ul>
            </details>}
            <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-500">
              {entry.tag_ids.map((tag) => (
                <span key={tag} className="rounded bg-slate-100 px-2 py-1">
                  {tagNames.get(tag) || tag}
                </span>
              ))}
              <span className="py-1">
                {entry.enabled ? "已启用" : "已停用"}
                {entry.recommended ? " · 推荐问题" : ""}
              </span>
            </div>
            {entry.similar_questions.length > 0 && (
              <details className="mt-3 text-xs text-slate-500">
                <summary className="cursor-pointer">
                  相似问法（{entry.similar_questions.length}）
                </summary>
                <ul className="mt-2 space-y-1">
                  {entry.similar_questions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ul>
              </details>
            )}
          </article>
        ))
      )}
      {editor && (
        <KnowledgeFAQEditor
          kbId={kb.id}
          editor={editor}
          setEditor={setEditor}
          busy={busy}
          error={error}
          onSave={async () => {
            if (
              await act(() =>
                knowledgeRequest(
                  editor.id ? `${path}/${encodeURIComponent(editor.id)}` : path,
                  editor.id ? "PUT" : "POST",
                  body(editor),
                ),
              )
            )
              setEditor(null);
          }}
        />
      )}
      {deleting && (
        <KnowledgeDialog
          title="删除问答"
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <p className="text-sm">确定删除“{deleting.question}”？</p>
          {error && (
            <p role="alert" className="mt-3 text-red-600">
              {error}
            </p>
          )}
          <div className="mt-5 flex justify-end">
            <button
              className={`${buttonClass} text-red-600`}
              disabled={busy}
              onClick={async () => {
                if (
                  await act(() =>
                    knowledgeRequest(
                      `${path}/${encodeURIComponent(deleting.id!)}`,
                      "DELETE",
                    ),
                  )
                )
                  setDeleting(null);
              }}
            >
              确认删除
            </button>
          </div>
        </KnowledgeDialog>
      )}
      <div className="flex items-center justify-end gap-3 text-sm">
        <button className={buttonClass} disabled={busy || loading || page === 0} onClick={() => setPage(page - 1)}>上一页</button>
        <span>{page + 1} / {Math.max(1, Math.ceil(total / 20))}</span>
        <button className={buttonClass} disabled={busy || loading || (page + 1) * 20 >= total} onClick={() => setPage(page + 1)}>下一页</button>
      </div>
      {batchDelete && (
        <KnowledgeDialog
          title="批量删除问答"
          onClose={() => {
            if (!busy) setBatchDelete(false);
          }}
        >
          <p>
            确定删除所选 {selection.length} 条问答？对应内容将停止参与检索。
          </p>
          {error && (
            <p role="alert" className="mt-3 whitespace-pre-wrap text-red-600">
              {error}
            </p>
          )}
          <button
            className={`${buttonClass} mt-5 text-red-600`}
            disabled={busy || !selection.length}
            onClick={async () => {
              if (
                await act(() =>
                knowledgeRequest(
                  `${path}/entries?${selected.map((entry) => `entry_ids=${encodeURIComponent(entry.id!)}`).join("&")}`,
                  "DELETE",
                ),
                )
              )
                setBatchDelete(false);
            }}
          >
            确认批量删除
          </button>
        </KnowledgeDialog>
      )}
      {searchTest && (
        <KnowledgeFAQSearchTest kb={kb} onClose={() => setSearchTest(false)} />
      )}
    </div>
  );
}
