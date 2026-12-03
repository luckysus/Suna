import { mountVideoCapture } from "../canvas/videoCapture";
import { encodeVideo, type VideoFrameSink } from "../canvas/videoEncoder";
import type { VideoFrameRate, VideoPreset } from "../canvas/videoTimeline";
import DemoTranscript from "./DemoTranscript";
import { advanceDemoPlayback, buildDemoPlayback, buildDemoSteps, demoFrameAt, positionDemoViewport, type DemoFrame, type DemoPosition } from "./demoTimeline";
import type { ReplayTimeline } from "./replayTimeline";
import { paintReplayFrame } from "./replayVideo";

export async function renderDemoVideo(timeline: ReplayTimeline, sessionId: string, preset: VideoPreset, fps: VideoFrameRate,
  rate: number, signal: AbortSignal, onProgress: (percentage: number) => void, sink?: VideoFrameSink) {
  const playback = buildDemoPlayback(buildDemoSteps(timeline), rate);
  if (!playback.steps.length) throw new Error("这段对话没有可导出的内容。");

  return encodeVideo(preset, fps, signal, (width, height) => mountVideoCapture(width, height, signal, "agent-replay-recording"),
    async (capture, writeFrame) => {
      const frameMs = 1000 / fps;
      let position: DemoPosition | null = { index: 0, elapsed: 0 };
      let rendered: DemoFrame | undefined;
      let scrolled = false, frame = 0;
      while (position) {
        signal.throwIfAborted();
        const view = demoFrameAt(playback, position);
        const changed = !rendered || view.index !== rendered.index || view.input !== rendered.input
          || view.eventCount !== rendered.eventCount || view.canvasSeconds !== rendered.canvasSeconds
          || view.answerLength !== rendered.answerLength || view.answerTyping !== rendered.answerTyping;
        if (changed) {
          capture.render(<div className="agent-replay-viewport">
            <DemoTranscript steps={playback.steps} index={view.index} input={view.input} eventCount={view.eventCount}
              canvasSeconds={view.canvasSeconds} answerLength={view.answerLength} answerTyping={view.answerTyping} sessionId={sessionId} />
          </div>);
          rendered = view;
        }

        const viewport = capture.stage.firstElementChild as HTMLElement;
        const moved = positionDemoViewport(viewport, view);
        const painted = await paintReplayFrame(capture, frame / fps, moved || scrolled, changed);
        await writeFrame(painted, frame === 0);
        if (frame++ % 30 === 0) {
          const time = playback.timings[position.index].at + position.elapsed;
          onProgress(Math.min(98, Math.floor(98 * time / playback.duration)));
          await new Promise<void>(resolve => window.setTimeout(resolve, 0));
        }
        const next = advanceDemoPlayback(playback, position, viewport, frameMs);
        if (next.position === position && !next.scrolled) throw new Error("无法滚动到对话内容末尾，请重试导出。");
        position = next.position;
        scrolled = next.scrolled;
      }
      onProgress(99);
    }, sink);
}
