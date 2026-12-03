import { useCallback, useEffect, useRef, useState } from "react";
import {
  kbPath,
  knowledgeRequest,
  listKnowledgeTags,
  type FAQEntry,
  type KnowledgeBase,
} from "../../services/knowledgeWorkspace";
import { pageVisible } from "../../utils/polling";
export const empty = (): FAQEntry => ({
  question: "",
  answers: [""],
  answer_strategy: "all",
  negative_questions: [],
  similar_questions: [],
  tag_ids: [],
  enabled: true,
  recommended: false,
});
export const body = ({
  question,
  answers,
  answer_strategy,
  negative_questions,
  similar_questions,
  tag_ids,
  enabled,
  recommended,
}: FAQEntry) => ({
  question,
  answers,
  answer_strategy: answer_strategy || "all",
  negative_questions: negative_questions || [],
  similar_questions,
  tag_ids,
  enabled,
  recommended,
});

export default function useKnowledgeFAQ(kb: KnowledgeBase) {
  const [entries, setEntries] = useState<FAQEntry[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [search, setSearch] = useState(""),
    [searchField, setSearchField] = useState("all"),
    [editor, setEditor] = useState<FAQEntry | null>(null),
    [busy, setBusy] = useState(false),
    [deleting, setDeleting] = useState<FAQEntry | null>(null);
  const upload = useRef<HTMLInputElement>(null);
  const [selection, setSelection] = useState<string[]>([]);
  const [batchDelete, setBatchDelete] = useState(false);
  const [progress, setProgress] = useState("");
  const [enabledFilter, setEnabledFilter] = useState(""),
    [recommendedFilter, setRecommendedFilter] = useState("");
  const [tagFilter, setTagFilter] = useState<string[]>([]), [availableTags, setAvailableTags] = useState<{id: string; name: string}[]>([]);
  const [page, setPage] = useState(0), [total, setTotal] = useState(0);
  const [totalCount, setTotalCount] = useState(0), [indexedCount, setIndexedCount] = useState(0);
  const path = `${kbPath(kb.id)}/faq`;
  const tagQuery = tagFilter.map(id => `&tag_ids=${encodeURIComponent(id)}`).join("");
  const pagePath = `${path}?offset=${page * 20}&limit=20&query=${encodeURIComponent(search)}&search_field=${searchField}${enabledFilter ? `&enabled=${enabledFilter}` : ""}${recommendedFilter ? `&recommended=${recommendedFilter}` : ""}${tagQuery}`;
  useEffect(() => { void listKnowledgeTags(kb.id).then(result => setAvailableTags(result.data.data.map(tag => ({id: tag.id, name: tag.name})))).catch(() => setAvailableTags([])); }, [kb.id]);
  type Page = {entries: FAQEntry[]; total: number; total_count: number; indexed_count: number};
  const reload = useCallback(async () => {
    const result = await knowledgeRequest<Page>(pagePath);
    setEntries(result.entries);
    setTotal(result.total); setTotalCount(result.total_count); setIndexedCount(result.indexed_count);
    if (page > 0 && !result.entries.length) setPage(Math.max(0, Math.ceil(result.total / 20) - 1));
    setSelection((ids) =>
      ids.filter((id) => result.entries.some((entry) => entry.id === id)),
    );
  }, [pagePath, page]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setSelection([]);
    knowledgeRequest<Page>(pagePath)
      .then((data) => {
        if (active) {setEntries(data.entries); setTotal(data.total); setTotalCount(data.total_count); setIndexedCount(data.indexed_count);}
      })
      .catch((e) => {
        if (active) {setError(e.message); setEntries([]);}
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pagePath]);
  useEffect(() => {
    let active = true, pending = false;
    const timer = setInterval(async () => {
      if (pending || busy || editor || !pageVisible()) return;
      pending = true;
      try {
        const data = await knowledgeRequest<Page>(pagePath);
        if (active) {setEntries(data.entries); setTotal(data.total); setTotalCount(data.total_count); setIndexedCount(data.indexed_count);}
      } catch { /* Keep existing content; explicit refresh reports failures. */ }
      finally {pending = false;}
    }, 3000);
    return () => {active = false; clearInterval(timer);};
  }, [pagePath, busy, editor]);
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      // Refresh successes even when a later item in a batch failed.
      try {
        await reload();
      } catch {
        /* Preserve the original operation error. */
      }
      return false;
    } finally {
      setBusy(false);
      setProgress("");
    }
  };
  const visible = entries;
  const batch = async (
    items: FAQEntry[],
    operation: (entry: FAQEntry) => Promise<unknown>,
  ) => {
    const failures: string[] = [];
    const succeeded: string[] = [];
    for (const [index, entry] of items.entries()) {
      setProgress(`处理 ${index + 1}/${items.length}`);
      try {
        await operation(entry);
        succeeded.push(entry.id!);
      } catch (e) {
        failures.push(
          `${entry.question}：${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
    setSelection((ids) => ids.filter((id) => !succeeded.includes(id)));
    if (failures.length)
      throw new Error(
        `成功 ${succeeded.length} 条，失败 ${failures.length} 条\n${failures.join("\n")}`,
      );
  };
  const selected = entries.filter((entry) => selection.includes(entry.id!));
  const updateSelected = (patch: Partial<FAQEntry>) =>
    act(() => knowledgeRequest(`${kbPath(kb.id)}/faq-metadata`, "PATCH", {entry_ids: selection, ...patch}));
  const updateEntry = (entryId: string, patch: Partial<FAQEntry>) =>
    act(() => knowledgeRequest(`${kbPath(kb.id)}/faq-metadata`, "PATCH", {entry_ids: [entryId], ...patch}));
  return {
    entries,
    loading,
    error,
    setError,
    search,
    setSearch: (value: string) => {setPage(0); setSearch(value);},
    searchField, setSearchField: (value: string) => {setPage(0); setSearchField(value);},
    editor,
    setEditor,
    busy,
    deleting,
    setDeleting,
    upload,
    selection,
    setSelection,
    batchDelete,
    setBatchDelete,
    progress,
    enabledFilter,
    setEnabledFilter: (value: string) => {setPage(0); setEnabledFilter(value);},
    recommendedFilter,
    setRecommendedFilter: (value: string) => {setPage(0); setRecommendedFilter(value);},
    tagFilter, availableTags,
    setTagFilter: (value: string[]) => {setPage(0); setTagFilter(value);},
    page, setPage, total, totalCount, indexedCount, reload,
    path,
    act,
    visible,
    batch,
    selected,
    updateSelected,
    updateEntry,
  };
}
