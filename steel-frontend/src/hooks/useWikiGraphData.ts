import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NEIGHBOR_PAGE_SIZE,
  entityGraphPath,
  requestGraph,
  wikiFolderGraphPath,
  wikiGraphNeighborsPath,
  wikiGraphPath,
  wikiPageListPath,
  type GraphDirection,
  type GraphSourceMode,
  type GraphViewMode,
  type WikiFolderGraphMeta,
  type WikiFolderGraphPayload,
  type WikiGraphNeighborsPayload,
  type WikiGraphPayload,
  type WikiPageListPayload,
} from "../services/knowledgeGraphApi";
import { createGraphRequestRunner, isAbortError, requestMessage } from "../utils/graphRequestCache";
import {
  folderScopedSnapshot,
  folderSnapshot,
  mergeBloomGraph,
  type GraphSnapshot,
} from "../utils/wikiGraphModel";

/** 目录下钻时锁定的目录；path 为空串表示 __uncategorized__。 */
export type WikiFolderFocus = {id: string; name: string; path: string};

export type WikiGraphQuery = {
  kbId: string;
  mode: GraphSourceMode;
  viewMode: GraphViewMode;
  center: string;
  depth: number;
  direction: GraphDirection;
  types: string[];
  folder: WikiFolderFocus | null;
  revision: number;
};

export type NeighborPageState = {
  cursor: string | null;
  truncated: boolean;
  loaded: number;
  total: number;
  busy: boolean;
  started: boolean;
};

export type WikiGraphData = {
  /** 查询身份；变化时调用方可重置选中项等局部状态。 */
  queryKey: string;
  snapshot: GraphSnapshot | null;
  folderMeta: WikiFolderGraphMeta | null;
  busy: boolean;
  error: string;
  setError: (value: string) => void;
  growFrontier: () => Promise<void>;
  neighbors: Record<string, NeighborPageState>;
  loadNeighbors: (slug: string) => void;
};

const blankNeighborPage = (): NeighborPageState => ({
  cursor: "",
  truncated: false,
  loaded: 0,
  total: 0,
  busy: false,
  started: false,
});

/** 目录下钻需要完整候选集，远大于 SVG 渲染上限，交由前端裁剪。 */
const FOLDER_SCOPE_LIMIT = 2000;

export function useWikiGraphData(query: WikiGraphQuery): WikiGraphData {
  const {kbId, mode, viewMode, center, depth, direction, folder, revision} = query;
  const typesKey = useMemo(() => [...new Set(query.types)].sort().join("\u0000"), [query.types]);
  const types = useMemo(() => (typesKey ? typesKey.split("\u0000") : []), [typesKey]);
  const folderKey = folder ? `${folder.id}\u0000${folder.path}` : "";
  const runner = useMemo(() => createGraphRequestRunner(), []);

  const [snapshot, setSnapshot] = useState<GraphSnapshot | null>(null);
  const [folderMeta, setFolderMeta] = useState<WikiFolderGraphMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [neighbors, setNeighbors] = useState<Record<string, NeighborPageState>>({});

  const token = useRef(0);
  const surfaceKey = `${kbId}|${mode}|${viewMode}`;
  const previousSurface = useRef(surfaceKey);
  const lastRevision = useRef(revision);
  const neighborsRef = useRef(neighbors);
  neighborsRef.current = neighbors;
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;
  const frontierBusyRef = useRef(false);
  const bloomGeneration = useRef(0);

  const queryKey = `${kbId}|${mode}|${viewMode}|${center}|${depth}|${direction}|${typesKey}|${folderKey}|${revision}`;

  useEffect(() => () => runner.invalidate(), [runner]);

  useEffect(() => {
    let active = true;
    token.current += 1;
    const sameSurface = previousSurface.current === surfaceKey;
    previousSurface.current = surfaceKey;
    if (lastRevision.current !== revision) {
      lastRevision.current = revision;
      runner.invalidate();
    }
    if (!sameSurface) {
      setSnapshot(null);
      bloomGeneration.current = 0;
    }
    setNeighbors({});
    setError("");
    setBusy(true);
    const fail = (reason: unknown) => {
      if (active && !isAbortError(reason)) setError(requestMessage(reason));
    };
    const finish = () => {
      if (active) setBusy(false);
    };

    if (mode === "wiki" && viewMode === "folder") {
      const path = wikiFolderGraphPath(kbId);
      runner
        .run(path, signal => requestGraph<WikiFolderGraphPayload>(path, signal))
        .then(result => {
          if (!active) return;
          setFolderMeta(result.meta);
          setSnapshot(folderSnapshot(result));
        })
        .catch(fail)
        .finally(finish);
      return () => {
        active = false;
        runner.abortPending();
      };
    }

    setFolderMeta(null);
    if (mode === "wiki" && !types.length) {
      setSnapshot(null);
      setBusy(false);
      return () => {
        active = false;
      };
    }

    const scoped = mode === "wiki" ? folder : null;
    const graphPath = mode === "wiki"
      ? wikiGraphPath(kbId, {center, depth, direction, types, limit: scoped ? FOLDER_SCOPE_LIMIT : 500})
      : entityGraphPath(kbId, {center, depth, direction, types});
    const load = async () => {
      const result = await runner.run(graphPath, signal => requestGraph<WikiGraphPayload>(graphPath, signal));
      if (!active) return;
      if (!scoped) {
        bloomGeneration.current = 0;
        setSnapshot({...result, kind: "page", preserve: false});
        return;
      }
      const pages: WikiPageListPayload["pages"] = [];
      let offset: number | null = 0;
      while (offset !== null && active) {
        const listPath = wikiPageListPath(kbId, scoped.path, offset);
        const batch: WikiPageListPayload = await runner.run(listPath, signal => requestGraph<WikiPageListPayload>(listPath, signal));
        pages.push(...batch.pages);
        offset = batch.next_offset;
      }
      if (!active) return;
      bloomGeneration.current = 0;
      setSnapshot(folderScopedSnapshot(result, pages, scoped.path));
    };
    load().catch(fail).finally(finish);
    return () => {
      active = false;
      runner.abortPending();
    };
  }, [runner, kbId, mode, viewMode, center, depth, direction, types, folder, revision, surfaceKey]);

  const growFrontier = useCallback(async () => {
    if (mode !== "wiki" || viewMode === "folder" || busy || frontierBusyRef.current) return;
    const currentSnapshot = snapshotRef.current;
    if (!currentSnapshot || currentSnapshot.meta.mode !== "ego") return;
    const visibleNeighbors = new Map<string, Set<string>>();
    const addVisibleNeighbor = (slug: string, neighborSlug: string) => {
      const neighbors = visibleNeighbors.get(slug) ?? new Set<string>();
      neighbors.add(neighborSlug);
      visibleNeighbors.set(slug, neighbors);
    };
    currentSnapshot.edges.forEach(edge => {
      if (edge.source !== edge.target) {
        if (direction !== "in") addVisibleNeighbor(edge.source, edge.target);
        if (direction !== "out") addVisibleNeighbor(edge.target, edge.source);
      }
    });
    const centerSlug = currentSnapshot.meta.center || "";
    const frontier = currentSnapshot.nodes
      .filter(node => node.slug !== centerSlug && node.page_type !== "index" &&
        (node.neighbor_count ?? 0) > (visibleNeighbors.get(node.slug)?.size ?? 0))
      .sort((left, right) => (right.link_count ?? 0) - (left.link_count ?? 0))
      .slice(0, 12)
      .map(node => node.slug);
    if (!frontier.length) return;
    frontierBusyRef.current = true;
    const tokenAtStart = token.current;
    setBusy(true);
    setError("");
    try {
      for (const slug of frontier) {
        const path = wikiGraphPath(kbId, {center: slug, depth, direction, types});
        const incoming = await runner.run(path, signal => requestGraph<WikiGraphPayload>(path, signal));
        if (token.current !== tokenAtStart) return;
        bloomGeneration.current += 1;
        const generation = bloomGeneration.current;
        setSnapshot(old => {
          if (!old) return {...incoming, kind: "page", preserve: false};
          const merged = mergeBloomGraph(old, incoming, generation, [
            old.meta.center || "",
            slug,
            center,
          ]);
          return {
            ...merged,
            kind: "page",
            preserve: true,
            anchorSlug: slug,
          };
        });
      }
    } catch (reason) {
      if (!isAbortError(reason)) setError(requestMessage(reason));
    } finally {
      frontierBusyRef.current = false;
      if (token.current === tokenAtStart) setBusy(false);
    }
  }, [runner, kbId, mode, viewMode, depth, direction, types, busy]);

  const loadNeighbors = useCallback((slug: string) => {
    if (mode !== "wiki" || viewMode === "folder") return;
    const state = neighborsRef.current[slug];
    if (state?.busy) return;
    if (state?.started && state.cursor === null) return;
    const current = token.current;
    const path = wikiGraphNeighborsPath(kbId, {
      center: slug,
      direction,
      cursor: state?.cursor || "",
      limit: NEIGHBOR_PAGE_SIZE,
      types,
    });
    setNeighbors(old => ({...old, [slug]: {...(old[slug] ?? blankNeighborPage()), busy: true}}));
    setError("");
    runner
      .run(path, signal => requestGraph<WikiGraphNeighborsPayload>(path, signal))
      .then(page => {
        if (token.current !== current) return;
        bloomGeneration.current += 1;
        const generation = bloomGeneration.current;
        setSnapshot(old => {
          if (!old) return old;
          const merged = mergeBloomGraph(
            old,
            {nodes: [page.center, ...page.nodes], edges: page.edges, meta: old.meta},
            generation,
            [old.meta.center || "", slug, center],
          );
          return {
            ...merged,
            kind: "page",
            preserve: true,
            anchorSlug: slug,
          };
        });
        setNeighbors(old => ({
          ...old,
          [slug]: {
            cursor: page.next_cursor,
            truncated: page.truncated,
            loaded: (old[slug]?.loaded ?? 0) + page.nodes.length,
            total: page.meta.total,
            busy: false,
            started: true,
          },
        }));
      })
      .catch(reason => {
        if (token.current !== current) return;
        if (!isAbortError(reason)) setError(requestMessage(reason));
        setNeighbors(old => ({...old, [slug]: {...(old[slug] ?? blankNeighborPage()), busy: false}}));
      });
  }, [runner, kbId, mode, viewMode, direction, types]);

  return {queryKey, snapshot, folderMeta, busy, error, setError, growFrontier, neighbors, loadNeighbors};
}
