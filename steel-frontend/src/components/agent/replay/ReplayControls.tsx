import { useLayoutEffect, type RefObject } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import AppSelect from "../../ui/AppSelect";
import { VIDEO_PLAYBACK_RATES, type VideoPlayback } from "../canvas/videoTimeline";

/** Pause or resume SMIL SVG animations inside a replay viewport while paused. */
export function useReplayPauseSync(viewport: RefObject<HTMLElement | null>, playing: boolean) {
  useLayoutEffect(() => {
    const root = viewport.current;
    if (!root) return;
    const sync = () => {
      const svgs = new Set<SVGSVGElement>();
      for (const node of root.querySelectorAll<SVGElement>("animateMotion, animate, animateTransform")) {
        if (node.ownerSVGElement) svgs.add(node.ownerSVGElement);
      }
      for (const svg of svgs) {
        if (playing) {
          svg.unpauseAnimations();
        } else {
          svg.pauseAnimations();
          // Force Chromium SMIL to sample newly mounted animateMotion onto its path instead of leaving circles at (0, 0).
          svg.setCurrentTime(Math.max(0.01, svg.getCurrentTime()));
        }
      }
    };
    sync();
    if (playing) return;
    const observer = new MutationObserver(sync);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [viewport, playing]);
}

function elapsedLabel(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ReplayControls({ time, duration, playing, atEnd, rate, onToggle, onSeek, onRateChange }: {
  time: number;
  duration: number;
  playing: boolean;
  atEnd: boolean;
  rate: VideoPlayback;
  onToggle: () => void;
  onSeek: (time: number) => void;
  onRateChange: (rate: VideoPlayback) => void;
}) {
  return <footer className="agent-replay-controls">
    <button type="button" onClick={onToggle} aria-label={playing ? "暂停回放" : atEnd ? "重新回放" : "播放回放"}>
      {playing ? <Pause size={17} /> : atEnd ? <RotateCcw size={17} /> : <Play size={17} />}
    </button>
    <input type="range" name="replay_timeline" aria-label="回放进度" min="0" max={duration} step="any" value={time}
      onChange={event => onSeek(Number(event.target.value))} />
    <time>{elapsedLabel(time)} / {elapsedLabel(duration)}</time>
    <AppSelect aria-label="预览速度" placement="top" value={String(rate)}
      onChange={value => onRateChange(VIDEO_PLAYBACK_RATES.find(item => item === Number(value)) ?? 1)}
      options={VIDEO_PLAYBACK_RATES.map(value => ({ value: String(value), label: `${value}×` }))} />
  </footer>;
}
