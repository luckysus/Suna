import type { Viewport } from "@xyflow/react";
import type { PlacedScene } from "./CanvasGraph";
import { layoutCanvas } from "./layout";
import { taskElapsed, type CanvasDocument } from "./projection";
import { canvasScene, type CanvasLayout, type CanvasScene } from "./scene";
import { canvasPreferences, createCanvasStore } from "./store";
import { easeVideoViewport, fitVideoViewport, mountCanvasCapture, videoStageHeight, videoTransitionViews } from "./videoCapture";
import { encodeVideo, type VideoFrameSink } from "./videoEncoder";
import { canvasVideoTimeline, videoClock, type VideoFrameRate, type VideoPreset } from "./videoTimeline";

export async function renderCanvasVideo(document: CanvasDocument, answer: string, direction: CanvasLayout, preset: VideoPreset,
  rate: number, fps: VideoFrameRate, signal: AbortSignal, onProgress: (percentage: number) => void, sink?: VideoFrameSink,
  showHeader = true) {
  signal.throwIfAborted();
  const stageHeight = videoStageHeight(showHeader);
  const { start, end, moments } = canvasVideoTimeline(document);
  const clock = videoClock(start, end, rate, fps);
  const minuteDigits = Math.max(2, String(Math.floor((end - start) / 60_000)).length);
  const showDataFlow = canvasPreferences.getState().showDataFlow;
  const store = createCanvasStore(document.runId);
  const frameMoments = new Map([[0, moments[0]]]);
  for (const moment of moments.slice(1)) frameMoments.set(Math.max(1, clock.frameAt(moment.time)), moment);
  const layouts: { frame: number; scene: CanvasScene }[] = [];
  for (const [frame, moment] of frameMoments) {
    const scene = canvasScene(moment.document, undefined, moment.showSummary);
    if (scene.key !== layouts[layouts.length - 1]?.scene.key) layouts.push({ frame, scene });
  }
  const place = async (scene: CanvasScene) => ({ scene, direction, box: await layoutCanvas(scene, direction, "view") });
  let placed = await place(layouts[0].scene);
  signal.throwIfAborted();
  let targetView = fitVideoViewport(placed, stageHeight), entryView = targetView, sceneFrame = 0, nextLayout = 1;
  let upcoming: { frame: number; placed: PlacedScene; exit: Viewport; entry: Viewport } | undefined;
  let moment = moments[0], paintedClock = "", paintedViewport: Viewport | undefined;
  const easingFrames = Math.round(.3 * fps);
  return encodeVideo(preset, fps, signal, (width, height) => mountCanvasCapture(width, height, signal, showHeader), async (capture, writeFrame) => {
    for (let frame = 0; frame < clock.frames; frame++) {
      signal.throwIfAborted();
      const videoTime = frame / fps, time = clock.timeAt(frame);
      const following = layouts[nextLayout];
      if (!upcoming && following && frame >= following.frame - easingFrames) {
        const nextPlaced = await place(following.scene);
        signal.throwIfAborted();
        const departureFrame = Math.max(sceneFrame, following.frame - easingFrames);
        const view = easeVideoViewport(entryView, targetView, (departureFrame - sceneFrame) / easingFrames);
        upcoming = { frame: following.frame, placed: nextPlaced, ...videoTransitionViews(placed, nextPlaced, view, stageHeight) };
      }
      const layoutChanged = upcoming?.frame === frame;
      if (layoutChanged && upcoming) {
        placed = upcoming.placed;
        entryView = upcoming.entry;
        targetView = fitVideoViewport(placed, stageHeight);
        sceneFrame = frame;
        nextLayout++;
        upcoming = undefined;
      }
      let viewport = easeVideoViewport(entryView, targetView, (frame - sceneFrame) / easingFrames);
      if (upcoming) {
        const departureFrame = Math.max(sceneFrame, upcoming.frame - easingFrames);
        viewport = easeVideoViewport(viewport, upcoming.exit, (frame - departureFrame) / (upcoming.frame - departureFrame));
      }
      const newMoment = frameMoments.get(frame);
      if (newMoment) {
        moment = newMoment;
        const captain = moment.document.tasks[placed.scene.captainId];
        store.setState({ document: moment.document, answer: captain?.status === "completed" ? answer : "" });
      }
      const elapsed = Math.floor((time - start) / 1000);
      const runningClocks = moment.document.order.map(id => moment.document.tasks[id])
        .filter(task => task.startedAt && !task.endedAt)
        .map(task => taskElapsed(task, time));
      const visibleClock = [elapsed, ...runningClocks].join("|");
      const changed = Boolean(newMoment) || viewport !== paintedViewport || visibleClock !== paintedClock;
      if (changed) {
        capture.render(store, placed, viewport, time, elapsed, minuteDigits, showDataFlow);
        paintedClock = visibleClock;
        paintedViewport = viewport;
      }
      const painted = await capture.paint(placed, viewport, videoTime, changed);
      await writeFrame(painted, layoutChanged);
      if (frame % 30 === 0) {
        onProgress(Math.min(99, Math.floor((frame + 1) * 100 / clock.frames)));
        await new Promise<void>(resolve => window.setTimeout(resolve, 0));
      }
    }
    onProgress(99);
  }, sink);
}
