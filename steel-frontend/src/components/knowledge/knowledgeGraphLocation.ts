import type { GraphDirection, GraphSourceMode, GraphViewMode } from "../../services/knowledgeGraphApi";

export type KnowledgeGraphLocation = {
  source: GraphSourceMode;
  view: GraphViewMode;
  center: string;
  selected: string;
  reader: boolean;
  depth: number;
  direction: GraphDirection;
  folder: {id: string; name: string; path: string} | null;
};
export const emptyGraphLocation = (): KnowledgeGraphLocation => ({source: "wiki", view: "page", center: "", selected: "", reader: false, depth: 1, direction: "both", folder: null});
export const graphLocationKeys = ["graphSource", "graphView", "graphCenter", "graphSelected", "graphReader", "graphDepth", "graphDirection", "graphFolder", "graphFolderPath", "graphFolderName"];
const value = (params: URLSearchParams, key: string) => {
  const text = params.get(key) || "";
  return text.length <= 500 && !/[\u0000-\u001f\u007f]/.test(text) ? text : "";
};
export function readGraphLocation(params: URLSearchParams): KnowledgeGraphLocation {
  const source = params.get("graphSource") === "entity" ? "entity" : "wiki";
  const folderId = value(params, "graphFolder");
  return {
    source, view: source === "wiki" && params.get("graphView") === "folder" ? "folder" : "page",
    center: value(params, "graphCenter"), selected: value(params, "graphSelected"),
    reader: params.get("graphReader") === "1",
    depth: Math.max(1, Math.min(3, Math.trunc(Number(params.get("graphDepth"))) || 1)),
    direction: params.get("graphDirection") === "in" ? "in" : params.get("graphDirection") === "out" ? "out" : "both",
    folder: source === "wiki" && folderId ? {id: folderId, path: value(params, "graphFolderPath"), name: value(params, "graphFolderName")} : null,
  };
}
export function writeGraphLocation(params: URLSearchParams, graph: KnowledgeGraphLocation) {
  const fields = {graphSource: graph.source, graphView: graph.view, graphCenter: graph.center, graphSelected: graph.selected,
    graphReader: graph.reader ? "1" : "",
    graphDepth: String(graph.depth), graphDirection: graph.direction, graphFolder: graph.folder?.id,
    graphFolderPath: graph.folder?.path, graphFolderName: graph.folder?.name};
  Object.entries(fields).forEach(([key, text]) => {if (text) params.set(key, text);});
}
