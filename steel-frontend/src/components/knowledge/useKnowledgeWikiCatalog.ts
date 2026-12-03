import { useCallback, useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest } from "../../services/knowledgeWorkspace";
import type { WikiPage } from "./KnowledgeWikiEditor";

export type WikiPageSummary = Omit<WikiPage, "content">;
type Catalog = {pages: WikiPageSummary[]; total: number; next_offset: number | null};

export default function useKnowledgeWikiCatalog(kbId: string, {query = "", regex = true, pageType = "", folder = null, archived = false}: {
  query?: string; regex?: boolean; pageType?: string; folder?: string | null; archived?: boolean;
} = {}) {
  const params = new URLSearchParams({limit: "50"});
  if (query.trim()) {params.set("q", query.trim());params.set("regex", String(regex));}
  for (const type of pageType.split(',').filter(Boolean)) params.append('types', type);
  if (folder !== null) params.set("folder", folder);
  if (archived) params.set("archived", "true");
  const path = `${kbPath(kbId)}/${query.trim() ? "wiki-search" : "wiki"}?${params}`;
  const [catalog, setCatalog] = useState<Catalog>({pages: [], total: 0, next_offset: null});
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const request = useRef(0), currentPath = useRef(path), loadingRef = useRef(false);
  currentPath.current = path;
  const load = useCallback(async (offset = 0) => {
    const version = ++request.current;
    loadingRef.current = true;setLoading(true);setError("");
    try {
      const result = await knowledgeRequest<Catalog>(`${path}&offset=${offset}`);
      if (currentPath.current !== path || request.current !== version) return;
      setCatalog(previous => ({...result, pages: offset ? [...previous.pages, ...result.pages] : result.pages}));
    } catch (reason) {
      if (currentPath.current === path && request.current === version) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (currentPath.current === path && request.current === version) {loadingRef.current = false;setLoading(false);}
    }
  }, [path]);
  useEffect(() => {
    request.current++;loadingRef.current = false;
    setCatalog({pages: [], total: 0, next_offset: null});setError("");setLoading(true);
    const timer = window.setTimeout(() => {void load();}, query.trim() ? 250 : 0);
    return () => {window.clearTimeout(timer);request.current++;};
  }, [load, query]);
  const loadRef = useRef(load);loadRef.current = load;
  const reload = useCallback(async () => {await loadRef.current();setRevision(value => value + 1);}, []);
  const loadMore = () => catalog.next_offset !== null && !loadingRef.current ? load(catalog.next_offset) : Promise.resolve();
  return {...catalog, loading, error, revision, reload, loadMore};
}
