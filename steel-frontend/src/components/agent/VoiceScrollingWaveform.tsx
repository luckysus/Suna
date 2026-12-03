import { memo, useEffect, useRef } from "react";

/** 参考 ChatGPT：分段竖条、静音小圆点、有声高柱、从左到右略提亮（时间在右） */
const BAR_COUNT = 52;
const SCROLL_STEP_MS = 96;
const MIN_BAR_PX = 2;
const MAX_BAR_PX = 24;

function makeFlatHistory(): number[] {
  return Array.from({ length: BAR_COUNT }, () => 0);
}

function sampleFromPeak(raw: number): number {
  const x = Math.min(1, raw * 2.6);
  if (x < 0.04) return 0;
  return Math.pow(x, 0.68);
}

function heightPx(level: number): number {
  if (level <= 0) return MIN_BAR_PX;
  return MIN_BAR_PX + level * (MAX_BAR_PX - MIN_BAR_PX);
}

function barOpacity(index: number): number {
  return 0.36 + (index / Math.max(1, BAR_COUNT - 1)) * 0.64;
}

/**
 * 固定 DOM 柱 + 直接改 style（无 Canvas / 无 setState），时间轴左移保留历史。
 */
export const VoiceScrollingWaveform = memo(function VoiceScrollingWaveform({
  peakLevel,
  className = "",
}: {
  peakLevel: number;
  className?: string;
}) {
  const peakRef = useRef(0);
  const historyRef = useRef<number[]>(makeFlatHistory());
  const barElsRef = useRef<(HTMLSpanElement | null)[]>([]);

  peakRef.current = Math.max(0, Math.min(1, peakLevel));

  useEffect(() => {
    const history = historyRef.current;
    const applyBars = () => {
      for (let i = 0; i < BAR_COUNT; i++) {
        const el = barElsRef.current[i];
        if (!el) continue;
        el.style.height = `${heightPx(history[i])}px`;
        el.style.opacity = String(barOpacity(i));
      }
    };

    applyBars();

    const timer = window.setInterval(() => {
      history.shift();
      history.push(sampleFromPeak(peakRef.current));
      applyBars();
    }, SCROLL_STEP_MS);

    return () => {
      window.clearInterval(timer);
      historyRef.current = makeFlatHistory();
    };
  }, []);

  return (
    <div className={`relative flex min-w-0 flex-1 items-center px-2 ${className}`}>
      <div
        className="pointer-events-none absolute inset-x-3 top-1/2 h-px -translate-y-1/2 bg-[#2b2118]/12"
        aria-hidden="true"
      />
      <div
        className="relative grid h-9 w-full items-center"
        style={{ gridTemplateColumns: `repeat(${BAR_COUNT}, minmax(0, 1fr))`, columnGap: "3px" }}
        aria-hidden="true"
      >
        {Array.from({ length: BAR_COUNT }, (_, index) => (
          <span
            key={index}
            ref={(el) => {
              barElsRef.current[index] = el;
            }}
            className="mx-auto w-[3px] max-w-full justify-self-center rounded-full bg-[#2b2118]"
            style={{ height: MIN_BAR_PX, opacity: barOpacity(index) }}
          />
        ))}
      </div>
    </div>
  );
});
