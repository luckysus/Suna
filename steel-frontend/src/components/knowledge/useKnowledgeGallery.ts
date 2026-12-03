import { useCallback, useEffect, useRef, useState } from "react";
import { kbPath, knowledgeRequest, KnowledgeRequestError } from "../../services/knowledgeWorkspace";

export type GalleryImage = {
  id: string; url: string; name: string; title: string; caption: string; ocr_text: string;
  figure_type: string; source_document_id: string; source_document_name: string; header_path: string;
  attributes: Record<string, unknown>; is_enabled: boolean;
};
export type GalleryAttribute = {
  id: string; source: string; name: string; type: string; label: string;
  description: string;
  values?: {value: string; label: string; description?: string}[];
  usage: {in_filter: boolean; in_searchfield: boolean; in_sortfield: boolean};
};
export type GalleryRules = Record<string, Record<string, "off" | "on">>;
export type GalleryConfig = {attributes: GalleryAttribute[]; search_in: string[] | null};
export type GalleryFacet = {id: string; values: string[]};

type Search = {
  keyword: string; sort_by: string; sort_order: "asc" | "desc";
  search_in: string[] | null; attribute_rules: GalleryRules;
  attribute_filters: Record<string, string[]>; document_ids: string[];
};
type Result = {images: GalleryImage[]; attributes: GalleryFacet[]; total: number};

export function useGalleryConfig(kbId: string) {
  const [config, setConfig] = useState<GalleryConfig | null>(null);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const path = `${kbPath(kbId)}/gallery-config`;

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true); setError("");
    try {
      const result = await knowledgeRequest<GalleryConfig>(path, "GET", undefined, {signal: controller.signal});
      if (!controller.signal.aborted) setConfig(result);
      return controller.signal.aborted ? null : result;
    } catch (reason) {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
      return null;
    } finally {
      if (requestRef.current === controller) {requestRef.current = null; setLoading(false);}
    }
  }, [path]);

  useEffect(() => {void reload(); return () => requestRef.current?.abort();}, [reload]);
  useEffect(() => {
    const refresh = () => {void reload();};
    window.addEventListener('steel-agent:gallery-policy-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {window.removeEventListener('steel-agent:gallery-policy-changed', refresh);window.removeEventListener('focus', refresh);};
  }, [reload]);

  const saveSearchIn = async (fields: string[] | null) => {
    if (savingRef.current) return false;
    savingRef.current = true; setSaving(true); setError("");
    try {
      const result = await knowledgeRequest<GalleryConfig>(path, "PUT", {search_in: fields});
      setConfig(result);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      savingRef.current = false; setSaving(false);
    }
  };
  return {config, loading, saving, error, reload, saveSearchIn};
}

export default function useKnowledgeGallery(kbId: string, search: Search, enabled = true, onPolicyConflict?: () => Promise<boolean>, configKey = '') {
  const recoverPolicy = useRef(onPolicyConflict);
  recoverPolicy.current = onPolicyConflict;
  const [items, setItems] = useState<GalleryImage[]>([]);
  const [attributes, setAttributes] = useState<Result["attributes"]>([]);
  const [total, setTotal] = useState(0), [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const pageRef = useRef(0);
  const requestRef = useRef<AbortController | null>(null);
  const queryKey = JSON.stringify(search);
  const path = kbPath(kbId);

  const load = useCallback(async (append = false) => {
    if (!enabled) return false;
    if (append && requestRef.current) return false;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    if (!append) {
      pageRef.current = 0;
      setItems([]); setAttributes([]); setTotal(0); setHasMore(false);
    }
    const nextPage = pageRef.current + 1;
    setLoading(true); setError("");
    try {
      const result = await knowledgeRequest<Result>(`${path}/images/search`, "POST", {
        ...JSON.parse(queryKey), page: nextPage, page_size: 24,
      }, {signal: controller.signal});
      if (controller.signal.aborted) return false;
      setItems(current => {
        if (!append) return result.images;
        const known = new Set(current.map(item => item.id));
        return [...current, ...result.images.filter(item => !known.has(item.id))];
      });
      pageRef.current = nextPage;
      setAttributes(result.attributes); setTotal(result.total);
      setHasMore(result.images.length > 0 && nextPage * 24 < result.total);
      return result.images.length > 0;
    } catch (reason) {
      if (!controller.signal.aborted && reason instanceof KnowledgeRequestError && reason.status === 422 && await recoverPolicy.current?.()) return false;
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoading(false);
      }
    }
  }, [path, queryKey, enabled, configKey]);

  useEffect(() => {
    if (enabled) void load();
    else {setItems([]); setAttributes([]); setTotal(0); setHasMore(false);}
    return () => {requestRef.current?.abort();};
  }, [load, enabled]);

  const loadMore = useCallback(() => load(true), [load]);
  return {items, attributes, total, hasMore, loading, error, loadMore, reload: load};
}
