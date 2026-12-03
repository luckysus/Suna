import { useState } from "react";
import { ThumbsUp, ThumbsDown } from "lucide-react";

/**
 * P3-4: 用户反馈机制
 * 每条 agent 回复下方显示 👍/👎 按钮。点踩先选原因，提交时只写入一次。
 */

type Rating = "up" | "down";

/** 负反馈原因选项 */
const DOWN_REASONS: { value: string; label: string }[] = [
  { value: "intent_error", label: "理解错问题" },
  { value: "not_answered", label: "没回答到点上" },
  { value: "incorrect", label: "内容有误" },
  { value: "unsupported", label: "依据不相关" },
  { value: "incomplete", label: "任务没完成" },
  { value: "impractical", label: "方案不实用" },
  { value: "verbose", label: "太啰嗦/格式差" },
  { value: "other", label: "其他" },
];

interface AgentFeedbackProps {
  /** 提交反馈；返回是否成功，失败时保留按钮供重试 */
  onFeedback: (rating: Rating, reason?: string) => Promise<boolean>;
}

export default function AgentFeedback({ onFeedback }: AgentFeedbackProps) {
  const [rating, setRating] = useState<Rating | null>(null);
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (next: Rating, nextReason?: string) => {
    if (sending) return;
    setSending(true);
    setFailed(false);
    let ok = false;
    try {
      ok = (await onFeedback(next, nextReason)) === true;
    } catch {
      ok = false;
    }
    setSending(false);
    if (ok) {
      setRating(next);
      setShowReason(false);
      setReason("");
    } else {
      setFailed(true);
    }
  };

  // 记录正面反馈；重复点击也重新提交，便于失败时给出提示（后端按消息幂等）
  const handleUp = () => {
    void submit("up");
  };

  // 负反馈：先展开原因，提交原因时才写入，避免点击与提交各写一条
  const handleDown = () => {
    if (rating === "down") {
      setShowReason((v) => !v);
      return;
    }
    setShowReason(true);
    setReason("");
  };

  const submitReason = () => {
    void submit("down", reason || "other");
  };

  const downActive = rating === "down" || showReason;

  return (
    <div className="agent-feedback flex items-center gap-1">
      <button
        type="button"
        onClick={handleUp}
        disabled={sending}
        aria-label="有用"
        aria-pressed={rating === "up"}
        title="有用"
        className={`agent-feedback-button flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
          rating === "up" ? "agent-feedback-up" : ""
        } ${
          rating === "up"
            ? "bg-emerald-50 text-emerald-600"
            : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <ThumbsUp size={16} strokeWidth={2} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={handleDown}
        disabled={sending}
        aria-label="无用"
        aria-pressed={rating === "down"}
        title="无用"
        className={`agent-feedback-button flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors ${
          rating === "down" ? "agent-feedback-down" : ""
        } ${
          downActive
            ? "bg-red-50 text-red-600"
            : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <ThumbsDown size={16} strokeWidth={2} aria-hidden="true" />
      </button>

      {showReason && (
        <div className="ml-1 flex flex-wrap items-center gap-1.5">
          <span className="agent-feedback-reason-label text-xs text-slate-500">原因：</span>
          {DOWN_REASONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setReason(opt.value)}
              disabled={sending}
              className={`agent-feedback-option rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                reason === opt.value
                  ? "border-red-300 bg-red-50 text-red-700"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              } disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={submitReason}
            disabled={sending}
            className="agent-feedback-submit rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? "提交中…" : "提交"}
          </button>
        </div>
      )}

      {failed && (
        <span role="status" className="agent-feedback-error text-xs text-red-600">
          提交失败，请重试
        </span>
      )}
    </div>
  );
}
