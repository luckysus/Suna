import { createStore } from "zustand/vanilla";
import type { AgentRunEvent } from "../../../agent/types";
import { emptyCanvasDocument, projectCanvas, type CanvasDocument } from "./projection";
import type { CanvasLayout } from "./scene";

const preferenceKey = "steel-agent.canvas.view";
function readPreferences(): { layout: CanvasLayout; showDataFlow: boolean } {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey) || "{}");
    return { layout: saved.layout === "tree" ? "tree" : "horizontal", showDataFlow: saved.showDataFlow === true };
  } catch { return { layout: "horizontal", showDataFlow: false }; }
}
export const canvasPreferences = createStore(() => readPreferences());
canvasPreferences.subscribe(value => {
  try { localStorage.setItem(preferenceKey, JSON.stringify(value)); } catch { /* View preferences are optional. */ }
});

export type CanvasState = {
  document: CanvasDocument; selectedId: string; collapsed: boolean;
  answer: string;
  ingest: (events: AgentRunEvent[]) => void;
  select: (id: string) => void; collapse: () => void;
  setAnswer: (answer: string) => void;
};
export function createCanvasStore(runId: string) {
  return createStore<CanvasState>((set, get) => ({
    document: emptyCanvasDocument(runId), selectedId: "", collapsed: false, answer: "",
    ingest: incoming => {
      const old = get().document;
      const byId = new Map(old.events.map(event => [event.event_id, event]));
      for (const event of incoming) if (event.run_id === runId) byId.set(event.event_id, event);
      const document = projectCanvas([...byId.values()], old);
      if (document !== old) set({ document });
    },
    select: selectedId => set({ selectedId }), collapse: () => set({ collapsed: !get().collapsed }),
    setAnswer: answer => { if (get().answer !== answer) set({ answer }); },
  }));
}
export type CanvasStore = ReturnType<typeof createCanvasStore>;
