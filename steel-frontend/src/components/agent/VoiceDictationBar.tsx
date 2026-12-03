import { memo } from "react";
import { Square, X } from "lucide-react";
import { VoiceScrollingWaveform } from "./VoiceScrollingWaveform";

export const VoiceDictationBar = memo(function VoiceDictationBar({
  voicePeak,
  onCancel,
  onStop,
  disabled,
  className = "",
}: {
  voicePeak: number;
  onCancel: () => void;
  onStop: () => void;
  disabled?: boolean;
  className?: string;
}) {

  return (
    <div className={`flex h-10 min-w-0 flex-1 items-center gap-1 ${className}`}>
      <button
        type="button"
        onClick={onCancel}
        disabled={disabled}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#6f6258] transition-colors hover:bg-[#f7efe5] hover:text-[#2b2118] disabled:opacity-50"
        aria-label="取消"
      >
        <X size={20} strokeWidth={2} />
      </button>
      <VoiceScrollingWaveform peakLevel={voicePeak} />
      <button
        type="button"
        onClick={onStop}
        disabled={disabled}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#2b2118] transition-colors hover:bg-[#f7efe5] disabled:opacity-50"
        aria-label="结束听写"
      >
        <Square size={16} fill="currentColor" strokeWidth={0} />
      </button>
    </div>
  );
});
