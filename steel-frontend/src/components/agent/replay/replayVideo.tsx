import { mountVideoCapture } from "../canvas/videoCapture";
import { encodeVideo, type VideoFrameSink } from "../canvas/videoEncoder";
import type { VideoFrameRate, VideoPreset } from "../canvas/videoTimeline";
import ReplayTranscript from "./ReplayTranscript";
import { advanceReplayScroll, replayScrollRemaining, type ReplayTimeline } from "./replayTimeline";

export function paintReplayFrame(capture: ReturnType<typeof mountVideoCapture>, time: number, changed: boolean, layoutChanged: boolean) {
  const { stage } = capture;
  if (layoutChanged) for (const image of stage.querySelectorAll<HTMLImageElement>("img[loading=lazy]")) image.loading = "eager";
  return capture.paint(time, changed || layoutChanged, () => {
    if (stage.querySelector(".canvas-layout-error")) throw new Error("多智能体画布布局失败，请重试导出。");
    return !stage.querySelector(".canvas-loading, [data-replay-graph-pending]")
      && Array.from(stage.querySelectorAll("img")).every(image => image.complete);
  }, layoutChanged);
}

export function renderReplayVideo(timeline: ReplayTimeline, sessionId: string, preset: VideoPreset, fps: VideoFrameRate,
  rate: number, signal: AbortSignal, onProgress: (percentage: number) => void, sink?: VideoFrameSink) {
  return encodeVideo(preset, fps, signal, (width, height) => mountVideoCapture(width, height, signal, "agent-replay-recording"),
    async (capture, writeFrame) => {
      const frameMs = 1000 / fps;
      let time = 0, renderedAt = -1, rest = 0;
      let viewport: HTMLElement | null = null;
      // Keep encoding until the last part of a long answer has scrolled into view.
      for (let frame = 0; rest < 1.5 * fps; frame++) {
        signal.throwIfAborted();
        const changed = time !== renderedAt;
        if (changed) {
          capture.render(<div className="agent-replay-viewport">
            <ReplayTranscript timeline={timeline} time={time} sessionId={sessionId} />
          </div>);
          viewport = capture.stage.firstElementChild as HTMLElement;
          renderedAt = time;
        }
        const scrollMoved = advanceReplayScroll(viewport!, frameMs);
        const painted = await paintReplayFrame(capture, frame / fps, scrollMoved, changed);
        await writeFrame(painted, frame === 0);
        const remaining = replayScrollRemaining(viewport!);
        if (time === timeline.duration) {
          rest = remaining <= 1 ? rest + 1 : 0;
        } else if (remaining <= viewport!.clientHeight) {
          time = Math.min(timeline.duration, time + frameMs * rate);
        }
        if (frame % 30 === 0) {
          onProgress(Math.min(98, Math.floor(time * 96 / timeline.duration)));
          await new Promise<void>(resolve => window.setTimeout(resolve, 0));
        }
      }
      onProgress(99);
    }, sink);
}
