import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { videoPresets, type VideoPlayback } from "../canvas/videoTimeline";
import DemoTranscript from "./DemoTranscript";
import {
  advanceDemoPlayback, buildDemoPlayback, buildDemoSteps, demoFrameAt, demoPositionAt, positionDemoViewport,
  type DemoPosition,
} from "./demoTimeline";
import ReplayControls, { useReplayPauseSync } from "./ReplayControls";
import { replayScrollRemaining, type ReplayTimeline } from "./replayTimeline";

const { width, height } = videoPresets["1080p"];

export default function DemoReplayPreview({ timeline, sessionId, rate, onRateChange }: {
  timeline: ReplayTimeline; sessionId: string; rate: VideoPlayback; onRateChange: (rate: VideoPlayback) => void;
}) {
  const steps = useMemo(() => buildDemoSteps(timeline), [timeline]);
  const playback = useMemo(() => buildDemoPlayback(steps, rate), [steps, rate]);
  const [position, setPosition] = useState<DemoPosition>({ index: 0, elapsed: 0 });
  const [playing, setPlaying] = useState(true);
  const [scale, setScale] = useState(0);
  const current = useRef(position), seekScroll = useRef(false);
  const previousPlayback = useRef(playback);
  const preview = useRef<HTMLDivElement>(null), viewport = useRef<HTMLDivElement>(null);
  const timing = playback.timings[position.index];
  const view = timing ? demoFrameAt(playback, position) : null;

  useLayoutEffect(() => {
    const host = preview.current;
    if (!host) return;
    const measure = () => setScale(Math.min(host.clientWidth / width, host.clientHeight / height));
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    measure();
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const { index, elapsed } = current.current;
    const old = previousPlayback.current.timings[index], next = playback.timings[index];
    previousPlayback.current = playback;
    if (!old || !next || old.readAt === next.readAt || elapsed <= old.transition) return;
    const progress = (Math.min(elapsed, old.readAt) - old.transition) / (old.readAt - old.transition);
    current.current = { index, elapsed: next.transition + progress * (next.readAt - next.transition) + Math.max(0, elapsed - old.readAt) };
    setPosition(current.current);
  }, [playback]);
  useLayoutEffect(() => {
    const body = viewport.current;
    if (!body || !view) return;
    const sync = () => positionDemoViewport(body, view, seekScroll.current);
    sync();
    const page = body.firstElementChild?.lastElementChild;
    if (playing || !seekScroll.current || !page) return;
    const observer = new ResizeObserver(sync);
    observer.observe(page);
    return () => observer.disconnect();
  }, [view, playing]);
  useEffect(() => {
    if (!playing || !steps.length) return;
    let frame: number, previous = performance.now();
    const tick = (now: number) => {
      const body = viewport.current;
      if (!body) return;
      const milliseconds = Math.max(0, Math.min(70, now - previous));
      previous = now;
      const page = body.firstElementChild?.lastElementChild;
      if (!page?.querySelector(".canvas-loading, [data-replay-graph-pending]") || page.querySelector(".canvas-layout-error")) {
        const next = advanceDemoPlayback(playback, current.current, body, milliseconds).position;
        if (!next) { setPlaying(false); return; }
        if (next !== current.current) {
          current.current = next;
          setPosition(next);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playback, playing, steps.length]);

  useReplayPauseSync(viewport, playing);

  if (!view || !timing) return <div className="agent-replay-placeholder">这段对话没有可预览的演示内容。</div>;
  const time = Math.min(playback.duration, timing.at + position.elapsed);
  const atEnd = time === playback.duration && (!viewport.current || replayScrollRemaining(viewport.current) <= 1);
  return <>
    <div ref={preview} className="agent-demo-preview">
      <div className="agent-demo-preview-size" style={{ width: width * scale, height: height * scale }}>
        <div className="agent-replay-recording agent-demo-preview-recording" style={{ width, height, transform: `scale(${scale})` }}>
          <div ref={viewport} className="agent-replay-viewport" data-replay-paused={playing ? undefined : "true"}>
            <DemoTranscript steps={steps} index={view.index} input={view.input} eventCount={view.eventCount}
              canvasSeconds={view.canvasSeconds} answerLength={view.answerLength} answerTyping={view.answerTyping} sessionId={sessionId} />
          </div>
        </div>
      </div>
    </div>
    <ReplayControls time={time} duration={playback.duration} playing={playing} atEnd={atEnd}
      rate={rate} onRateChange={onRateChange} onToggle={() => {
        if (playing) { setPlaying(false); return; }
        seekScroll.current = false;
        if (atEnd) {
          current.current = { index: 0, elapsed: 0 };
          setPosition(current.current);
        }
        setPlaying(true);
      }} onSeek={next => {
        current.current = demoPositionAt(playback, next);
        seekScroll.current = true;
        setPosition(current.current);
        setPlaying(false);
      }} />
  </>;
}
