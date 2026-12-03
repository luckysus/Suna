import { useEffect, useMemo, useState } from "react";
import {
  entityGraphSearchPath,
  requestGraph,
  wikiGraphSearchPath,
  type GraphDirection,
  type GraphSourceMode,
  type WikiGraphPayload,
  type WikiGraphSearchPayload,
} from "../services/knowledgeGraphApi";
import { createGraphRequestRunner, isAbortError, requestMessage } from "../utils/graphRequestCache";
import type { GraphNodeData } from "../utils/wikiGraphModel";

export type WikiGraphSearchState = {
  results: GraphNodeData[];
  searching: boolean;
  nextOffset: number | null;
  error: string;
};

/** 全库 Wiki / 实体搜索：防抖 + AbortController + 同参数去重缓存。 */
export function useWikiGraphSearch({
  kbId,
  query,
  types,
  offset,
  enabled,
  mode = "wiki",
  direction = "both",
}: {
  kbId: string;
  query: string;
  types: string[];
  offset: number;
  enabled: boolean;
  mode?: GraphSourceMode;
  direction?: GraphDirection;
}): WikiGraphSearchState {
  const typesKey = useMemo(() => [...new Set(types)].sort().join("\u0000"), [types]);
  const runner = useMemo(() => createGraphRequestRunner({ttlMs: 15_000}), []);
  const [state, setState] = useState<WikiGraphSearchState>({
    results: [],
    searching: false,
    nextOffset: null,
    error: "",
  });

  useEffect(() => () => runner.invalidate(), [runner]);

  useEffect(() => {
    let active = true;
    const trimmed = query.trim();
    const selected = typesKey ? typesKey.split("\u0000") : [];
    if (!enabled || !trimmed || (mode === "wiki" && !selected.length)) {
      setState({results: [], searching: false, nextOffset: null, error: ""});
      return;
    }
    setState(old => ({...old, searching: true, error: ""}));
    const timer = window.setTimeout(() => {
      if (mode === "entity") {
        const path = entityGraphSearchPath(kbId, {
          q: trimmed, types: selected, limit: 40, direction,
        });
        runner
          .run(path, signal => requestGraph<WikiGraphPayload>(path, signal))
          .then(result => {
            if (!active) return;
            const pages = result.nodes.map(node => ({...node, link_count: node.link_count ?? 0}));
            const slice = pages.slice(offset, offset + 20);
            setState({
              results: slice,
              searching: false,
              nextOffset: offset + 20 < pages.length ? offset + 20 : null,
              error: "",
            });
          })
          .catch(reason => {
            if (!active || isAbortError(reason)) return;
            setState({results: [], searching: false, nextOffset: null, error: requestMessage(reason)});
          });
        return;
      }
      const path = wikiGraphSearchPath(kbId, {q: trimmed, types: selected, offset, limit: 20});
      runner
        .run(path, signal => requestGraph<WikiGraphSearchPayload>(path, signal))
        .then(result => {
          if (!active) return;
          setState({
            results: result.pages.map(page => ({...page, link_count: page.link_count ?? 0})),
            searching: false,
            nextOffset: result.next_offset,
            error: "",
          });
        })
        .catch(reason => {
          if (!active || isAbortError(reason)) return;
          setState({results: [], searching: false, nextOffset: null, error: requestMessage(reason)});
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
      runner.abortPending();
    };
  }, [runner, kbId, query, typesKey, offset, enabled, mode, direction]);

  return state;
}
