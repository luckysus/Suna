import { useCallback, useRef, useState } from "react";
import { Download, Film, X } from "lucide-react";
import { useStore } from "zustand";
import useDismissiblePopover from "../../../hooks/useDismissiblePopover";
import AppSelect from "../../ui/AppSelect";
import type { CanvasStore } from "./store";
import type { CanvasVideoExportStore, ExportNotice } from "./videoExportStore";
import { VIDEO_FPS, VIDEO_FRAME_RATES, VIDEO_PLAYBACK_RATES, videoPresets, type VideoFrameRate, type VideoPlayback, type VideoPreset } from "./videoTimeline";

export default function CanvasVideoButton({ store, videoExport, ready }: { store: CanvasStore; videoExport: CanvasVideoExportStore; ready: boolean }) {
  const [playback, setPlayback] = useState<VideoPlayback>(1);
  return <VideoExportButton videoExport={videoExport} ready={ready} playback={playback} onPlaybackChange={setPlayback} headerToggle
    onStart={(preset, playback, fps, showHeader) => videoExport.getState().start({
      mode: "canvas", run_id: store.getState().document.runId,
    }, preset, playback, fps, showHeader)} />;
}

type StartExport = (preset: VideoPreset, playback: VideoPlayback, fps: VideoFrameRate, showHeader?: boolean) => Promise<void>;

export function VideoExportButton({ videoExport, ready, playback, onPlaybackChange, onStart, speedLabel = "回放速度", headerToggle = false }: {
  videoExport: CanvasVideoExportStore;
  ready: boolean;
  playback: VideoPlayback;
  onPlaybackChange: (playback: VideoPlayback) => void;
  onStart: StartExport;
  speedLabel?: string;
  /** Canvas exports can drop the in-video status bar. */
  headerToggle?: boolean;
}) {
  const { task, notice, cancel, dismissNotice } = useStore(videoExport);
  const [open, setOpen] = useState(false);
  const [fps, setFps] = useState<VideoFrameRate>(VIDEO_FPS);
  const [showHeader, setShowHeader] = useState(true);
  const container = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissiblePopover(open, container, close, trigger);
  const showMenu = Boolean(open && ready && !task);
  const unavailable = !ready || Boolean(task);

  return <div className="canvas-video" ref={container} onKeyDown={event => {
    if (!open || event.defaultPrevented || event.key !== "Escape") return;
    event.preventDefault(); event.stopPropagation(); close(); trigger.current?.focus();
  }}>
    <button ref={trigger} type="button" className="canvas-video-trigger" aria-expanded={showMenu}
      disabled={unavailable} title={!ready && !task ? "本轮执行结束后可导出视频" : undefined}
      onClick={() => { dismissNotice(); setOpen(value => !value); }}>
      <Film size={15} aria-hidden="true" />{task
        ? <span role="status">{task.cancelling ? "正在取消" : task.queued ? "排队中" : `生成中 ${task.progress}%`}</span>
        : "导出视频"}
    </button>
    {task && <button type="button" disabled={task.cancelling || !task.id} onClick={cancel}>取消</button>}
    {showMenu && <div className="canvas-video-menu" role="group" aria-label="视频导出设置">
      <div className="canvas-video-speed">
        {speedLabel}
        <AppSelect aria-label={speedLabel} value={String(playback)}
          onChange={value => onPlaybackChange(VIDEO_PLAYBACK_RATES.find(rate => rate === Number(value)) ?? 1)}
          options={VIDEO_PLAYBACK_RATES.map(rate => ({ value: String(rate), label: rate === 1 ? "原速 1×" : `${rate}×` }))} />
      </div>
      <div className="canvas-video-speed">
        帧率
        <AppSelect aria-label="帧率" value={String(fps)}
          onChange={value => setFps(VIDEO_FRAME_RATES.find(rate => rate === Number(value)) ?? VIDEO_FPS)}
          options={VIDEO_FRAME_RATES.map(rate => ({ value: String(rate), label: rate === VIDEO_FPS ? "30 帧/秒 · PPT" : `${rate} 帧/秒` }))} />
      </div>
      {headerToggle && <label className="canvas-video-toggle">
        <input type="checkbox" checked={showHeader} onChange={event => setShowHeader(event.target.checked)} />
        包含顶部状态栏
      </label>}
      {(Object.keys(videoPresets) as VideoPreset[]).map(key => {
        const preset = videoPresets[key];
        return <button type="button" key={key} onClick={() => { close(); void onStart(key, playback, fps, showHeader); }}>
          <span><strong>{key} {preset.label}</strong><small>{preset.width} × {preset.height} · MP4</small></span>
          <Download size={15} aria-hidden="true" />
        </button>;
      })}
    </div>}
    {notice && <div className="canvas-video-notice"><VideoNotice notice={notice} dismiss={dismissNotice} /></div>}
  </div>;
}

function VideoNotice({ notice, dismiss }: { notice: ExportNotice; dismiss: () => void }) {
  return <>
    <span role={notice.kind === "error" ? "alert" : "status"}>{notice.message}</span>
    {notice.downloadUrl && <a href={notice.downloadUrl} download className="whitespace-nowrap underline">下载视频</a>}
    <button type="button" aria-label="关闭提示" onClick={dismiss}><X size={14} /></button>
  </>;
}

export function CanvasVideoStatus({ videoExport }: { videoExport: CanvasVideoExportStore }) {
  const { task, notice, cancel, dismissNotice } = useStore(videoExport);
  if (!task && !notice) return null;
  return <aside className="canvas-video-status" aria-label="视频导出">
    <Film size={16} aria-hidden="true" />
    {task && <>
      <span role="status">{task.cancelling ? "正在取消视频导出" : task.queued ? "视频导出排队中" : `视频生成中 ${task.progress}%`}</span>
      <button type="button" disabled={task.cancelling || !task.id} onClick={cancel}>取消</button>
    </>}
    {notice && <VideoNotice notice={notice} dismiss={dismissNotice} />}
  </aside>;
}
