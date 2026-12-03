import type { CanvasLayout } from "./scene";
import type { VideoFrameRate, VideoPlayback, VideoPreset } from "./videoTimeline";

export type VideoExportSource = { mode: "canvas"; run_id: string } | {
  mode: "replay" | "demo";
  session_id: string;
  message_index: number;
  selected_run_id: string;
  scope: "turn" | "conversation";
};

export type VideoExportRequest = VideoExportSource & {
  preset: VideoPreset;
  playback: VideoPlayback;
  fps: VideoFrameRate;
  layout: CanvasLayout;
  show_data_flow: boolean;
  show_header: boolean;
  theme: string;
};
