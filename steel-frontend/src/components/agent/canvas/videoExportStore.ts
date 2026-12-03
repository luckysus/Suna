import { createStore } from "zustand/vanilla";
import { API_BASE } from "../../../services/api";
import { canvasPreferences } from "./store";
import type { VideoExportRequest, VideoExportSource } from "./videoExportRequest";
import type { VideoFrameRate, VideoPlayback, VideoPreset } from "./videoTimeline";

type Job = { id: string; status: "queued" | "running" | "cancelling" | "completed" | "failed" | "cancelled"; progress: number; error: string };
type Task = { id: string; progress: number; queued: boolean; cancelling: boolean };
export type ExportNotice = { kind: "done" | "error"; message: string; downloadUrl?: string };
type ExportState = {
  task: Task | null;
  notice: ExportNotice | null;
  start: (source: VideoExportSource, preset: VideoPreset, playback: VideoPlayback, fps: VideoFrameRate, showHeader?: boolean) => Promise<void>;
  cancel: () => Promise<void>;
  observe: () => () => void;
  dismissNotice: () => void;
};

const endpoint = API_BASE + "/api/agent/video-exports";

async function requestJob(suffix = "", init: RequestInit = {}): Promise<Job | null> {
  const response = await fetch(endpoint + suffix, {
    credentials: "include", cache: "no-store", signal: AbortSignal.timeout(15000), ...init,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.detail === "string" ? data.detail : "无法同步视频导出，请重试。");
  return data;
}

export type CanvasVideoExportStore = ReturnType<typeof createCanvasVideoExportStore>;

export function createCanvasVideoExportStore() {
  let refresh: (() => void) | undefined;
  let mutation = 0;
  let mutating = false;
  let startedHere = "";
  let shownResult = "";
  let noticeTimer: number | undefined;
  return createStore<ExportState>((set, get) => {
    const apply = (job: Job | null) => {
      if (!job) {
        const { task, notice } = get();
        if (task?.id) set({ task: null, notice: { kind: "error", message: "这次导出的任务已失效，请重新发起。" } });
        else if (notice?.downloadUrl) set({ notice: null });
        return;
      }
      if (["queued", "running", "cancelling"].includes(job.status)) {
        const task = { id: job.id, progress: job.progress, queued: job.status === "queued", cancelling: job.status === "cancelling" };
        set({ task, notice: get().task?.id === job.id ? get().notice : null });
        return;
      }
      const downloadUrl = endpoint + "/" + encodeURIComponent(job.id) + "/file";
      // Jobs started on this page download themselves; keep the link only when that cannot happen
      // (page reloaded, hidden, or resumed elsewhere).
      const autoDownload = job.status === "completed" && job.id === startedHere && Boolean(refresh) && !document.hidden;
      if (job.id !== shownResult) {
        shownResult = job.id;
        if (autoDownload) startedHere = "";
        const notice = job.status === "completed"
          ? { kind: "done" as const, message: autoDownload ? "视频已生成，已开始下载" : "视频已生成", ...(autoDownload ? {} : { downloadUrl }) }
          : job.status === "failed" ? { kind: "error" as const, message: job.error || "视频导出失败，请重试。" } : null;
        set({ task: null, notice });
        if (notice?.kind === "done" && !notice.downloadUrl) {
          // Auto-download notice is purely informational; the fallback link one stays until dismissed.
          window.clearTimeout(noticeTimer);
          noticeTimer = window.setTimeout(() => {
            if (get().notice === notice) set({ notice: null });
          }, 5000);
        }
        if (autoDownload) {
          const download = document.createElement("a");
          download.href = downloadUrl;
          download.download = "";
          download.click();
        }
      } else if (get().task?.id === job.id) {
        set({ task: null });
      }
    };

    return {
      task: null,
      notice: null,
      start: async (source, preset, playback, fps, showHeader = true) => {
        if (mutating || get().task) return;
        const { layout, showDataFlow } = canvasPreferences.getState();
        const body: VideoExportRequest = {
          ...source, preset, playback, fps, layout, show_data_flow: showDataFlow, show_header: showHeader,
          theme: document.documentElement.dataset.theme || "warm-white",
        };
        mutation++;
        mutating = true;
        set({ task: { id: "", progress: 0, queued: true, cancelling: false }, notice: null });
        try {
          const job = await requestJob("", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          if (!job) throw new Error("未收到视频导出任务，请重试。");
          startedHere = job.id;
          apply(job);
        } catch (error) {
          set({ task: null, notice: { kind: "error", message: error instanceof Error ? error.message : "视频导出失败，请重试。" } });
        } finally {
          mutating = false;
          refresh?.();
        }
      },
      cancel: async () => {
        const { task } = get();
        if (mutating || !task?.id || task.cancelling) return;
        mutation++;
        mutating = true;
        set({ task: { ...task, cancelling: true } });
        try {
          apply(await requestJob("/" + encodeURIComponent(task.id), { method: "DELETE" }));
        } catch (error) {
          set({ task, notice: { kind: "error", message: error instanceof Error ? error.message : "无法取消视频导出，请重试。" } });
        } finally {
          mutating = false;
          refresh?.();
        }
      },
      observe: () => {
        const controller = new AbortController();
        let inFlight = false;
        let timer: number | undefined;
        const poll = async () => {
          if (inFlight || mutating || controller.signal.aborted) return;
          clearTimeout(timer);
          inFlight = true;
          const version = mutation;
          try {
            const job = await requestJob("", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
            if (!controller.signal.aborted && version === mutation) apply(job);
          } catch {
            // The server keeps rendering across network disconnects.
          } finally {
            inFlight = false;
            if (!controller.signal.aborted && get().task) timer = window.setTimeout(poll, 1500);
          }
        };
        const visible = () => { if (!document.hidden) void poll(); };
        refresh = poll;
        document.addEventListener("visibilitychange", visible);
        window.addEventListener("online", poll);
        void poll();
        return () => {
          refresh = undefined;
          controller.abort();
          clearTimeout(timer);
          document.removeEventListener("visibilitychange", visible);
          window.removeEventListener("online", poll);
        };
      },
      dismissNotice: () => { window.clearTimeout(noticeTimer); set({ notice: null }); },
    };
  });
}
