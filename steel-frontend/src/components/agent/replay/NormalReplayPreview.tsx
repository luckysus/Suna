import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { VideoPlayback } from "../canvas/videoTimeline";
import ReplayControls, { useReplayPauseSync } from "./ReplayControls";
import ReplayTranscript from "./ReplayTranscript";
import { applyReplayPlaybackRate } from "./replayAnimation";
import { advanceReplayScroll, replayScrollRemaining, type ReplayTimeline } from "./replayTimeline";

export default function NormalReplayPreview({ timeline, sessionId, rate, onRateChange }: {
  timeline: ReplayTimeline; sessionId: string; rate: VideoPlayback; onRateChange: (rate: VideoPlayback) => void;
}) {
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(true);
  const position = useRef(0), seekScroll = useRef(false);
  const viewport = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const body = viewport.current;
    if (playing || !seekScroll.current || !body?.firstElementChild) return;
    const syncScroll = () => { body.scrollTop = time > 0 ? body.scrollHeight : 0; };
    const observer = new ResizeObserver(syncScroll);
    observer.observe(body.firstElementChild);
    syncScroll();
    return () => observer.disconnect();
  }, [time, playing]);
  useEffect(() => {
    if (!playing) return;
    let frame: number, previous = performance.now();
    const tick = (now: number) => {
      const body = viewport.current;
      if (!body) return;
      const step = Math.min(70, now - previous);
      previous = now;
      advanceReplayScroll(body, step);
      const remaining = replayScrollRemaining(body);
      if (position.current === timeline.duration && remaining <= 1) { setPlaying(false); return; }
      if (remaining <= body.clientHeight) {
        position.current = Math.min(timeline.duration, position.current + step * rate);
        setTime(position.current);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [timeline, playing, rate]);

  useReplayPauseSync(viewport, playing);

  // Entrance/fade animations must follow the replay clock, including ones that mount mid-play.
  useEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const apply = () => applyReplayPlaybackRate(root, rate);
    apply();
    root.addEventListener("animationstart", apply, true);
    root.addEventListener("transitionrun", apply, true);
    return () => {
      root.removeEventListener("animationstart", apply, true);
      root.removeEventListener("transitionrun", apply, true);
    };
  }, [rate]);

  const toggle = () => {
    if (playing) { setPlaying(false); return; }
    seekScroll.current = false;
    if (position.current === timeline.duration && viewport.current && replayScrollRemaining(viewport.current) <= 1) {
      position.current = 0; setTime(0); viewport.current.scrollTop = 0;
    }
    setPlaying(true);
  };
  return <>
    <div ref={viewport} className="agent-replay-viewport" data-replay-paused={playing ? undefined : "true"}>
      <ReplayTranscript timeline={timeline} time={time} sessionId={sessionId} />
    </div>
    <ReplayControls time={time} duration={timeline.duration} playing={playing} atEnd={time === timeline.duration}
      rate={rate} onRateChange={onRateChange} onToggle={toggle} onSeek={next => {
        position.current = next;
        seekScroll.current = true;
        setPlaying(false);
        if (next === time && viewport.current) viewport.current.scrollTop = next > 0 ? viewport.current.scrollHeight : 0;
        setTime(next);
      }} />
  </>;
}
