import { useCallback, useEffect, useState } from "react";
import type { KnowledgeBase } from "../../services/knowledgeWorkspace";
import { auxiliaryTabs } from "./knowledgeNavigation";
import { graphLocationKeys, readGraphLocation, writeGraphLocation, type KnowledgeGraphLocation } from "./knowledgeGraphLocation";

export type KnowledgeLocation = {
  open: boolean;
  kbId: string | null;
  tab: string;
  documentId: string | null;
  pageId: string | null;
  graph?: KnowledgeGraphLocation | null;
};
const changed = "knowledge-location-change";
const keys = ["kb", "kbTab", "kbDocument", "kbWiki", ...graphLocationKeys];
const id = (value: string | null) => value && value.length <= 256 && !/[\u0000-\u001f\u007f]/.test(value) ? value : null;

export function readKnowledgeLocation(): KnowledgeLocation {
  const params = new URL(window.location.href).searchParams;
  return {
    open: params.get("view") === "knowledge",
    kbId: id(params.get("kb")),
    tab: params.get("kbTab") || "content",
    documentId: id(params.get("kbDocument")),
    pageId: id(params.get("kbWiki")),
    graph: params.get("kbTab") === "graph" ? readGraphLocation(params) : null,
  };
}

export function sanitizeKnowledgeLocation(location: KnowledgeLocation, bases: KnowledgeBase[]): KnowledgeLocation {
  const kb = location.open && bases.find(item => item.id === location.kbId);
  if (!kb) return { ...location, kbId: null, tab: "content", documentId: null, pageId: null, graph: null };
  const tabs = ["content", "wiki", "graph", ...(kb.kind !== "faq" ? ["gallery"] : []), ...auxiliaryTabs(kb)];
  const tab = tabs.includes(location.tab) ? location.tab : "content";
  return { ...location, tab, documentId: tab === "content" && kb.kind !== "faq" ? location.documentId : null, pageId: tab === "wiki" ? location.pageId : null, graph: tab === "graph" ? location.graph : null };
}

export function writeKnowledgeLocation(location: KnowledgeLocation, replace = false) {
  const url = new URL(window.location.href);
  keys.forEach(key => url.searchParams.delete(key));
  if (location.open) {
    url.searchParams.set("view", "knowledge");
    if (location.kbId) {
      url.searchParams.set("kb", location.kbId);
      url.searchParams.set("kbTab", location.tab);
      if (location.tab === "content" && location.documentId) url.searchParams.set("kbDocument", location.documentId);
      if (location.tab === "wiki" && location.pageId) url.searchParams.set("kbWiki", location.pageId);
      if (location.tab === "graph" && location.graph) writeGraphLocation(url.searchParams, location.graph);
    }
  } else if (url.searchParams.get("view") === "knowledge") url.searchParams.delete("view");
  if (url.href === window.location.href) return;
  window.history[replace ? "replaceState" : "pushState"](window.history.state, "", url);
  window.dispatchEvent(new Event(changed));
}

export default function useKnowledgeLocation() {
  const [location, setLocation] = useState(readKnowledgeLocation);
  useEffect(() => {
    const restore = () => setLocation(readKnowledgeLocation());
    window.addEventListener("popstate", restore);
    window.addEventListener(changed, restore);
    restore();
    return () => {
      window.removeEventListener("popstate", restore);
      window.removeEventListener(changed, restore);
    };
  }, []);
  const navigate = useCallback(writeKnowledgeLocation, []);
  return [location, navigate] as const;
}
