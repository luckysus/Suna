import { createContext } from "react";
import type { CanvasScene } from "./scene";
export const CanvasPaint = createContext<{ related: Set<string> | null; showDataFlow: boolean; focusedId: string; scene: CanvasScene | null; now?: number }>({ related: null, showDataFlow: false, focusedId: "", scene: null });
