import { memo, useMemo } from "react";
import AgentConfirmDialog from "../../../agent/AgentConfirmDialog";
import AgentRecommendationCard from "../../../agent/AgentRecommendationCard";
import { formatAgentRunDurationParts } from "../../../utils/agentRunDuration";
import { agentMessageRunId } from "../../../utils/agentTeamMessages";
import AgentAnswerRenderer from "../AgentAnswerRenderer";
import AgentFollowUpForm from "../AgentFollowUpForm";
import AgentUserMessage from "../AgentUserMessage";
import { AgentReplayTime } from "./ReplayTime";
import { replayEntryAt, type ReplayEntry, type ReplayTimeline } from "./replayTimeline";

export const ReplayAnswer = memo(function ReplayAnswer({ entry, time, sessionId, instructions, answerOnly = false }: {
  entry: ReplayEntry;
  time: number;
  sessionId: string;
  instructions?: ReplayTimeline["instructions"];
  answerOnly?: boolean;
}) {
  const { done, elapsed, eventCount, answerLength } = replayEntryAt(entry, time);
  const message = useMemo(() => ({
    ...entry.source,
    content: entry.answer.slice(0, answerLength),
    agentEvents: entry.events.slice(0, eventCount),
    response: done ? entry.source.response : undefined,
  }), [entry, done, eventCount, answerLength]);
  const response = message.response;
  const seconds = Math.floor(elapsed / 1000);
  return <article className="min-w-0 px-2 py-4">
    {!answerOnly && entry.clockStart > 0 && <div className="mb-3 text-[17px] text-[var(--app-text-muted)]">
      {done ? "用时" : "正在处理"} {formatAgentRunDurationParts(seconds * 1000).label}
    </div>}
    <AgentReplayTime.Provider value={entry.clockStart + seconds * 1000}>
      <div className="ai-markdown-body text-[17px] leading-relaxed text-slate-700">
        <AgentAnswerRenderer message={message} streaming={!done && Boolean(entry.answer)} sessionId={sessionId} answerOnly={answerOnly} renderInstruction={id => {
          const instruction = instructions?.get(`${agentMessageRunId(entry.source)}:${id}`);
          return instruction ? <AgentUserMessage message={instruction} sessionId={sessionId} index={entry.index} readOnly /> : undefined;
        }} />
      </div>
    </AgentReplayTime.Provider>
    {response?.follow_up_questions?.length ? <AgentFollowUpForm questions={response.follow_up_questions} disabled /> : null}
    {response?.recommendations?.length ? <div className="mt-3 grid gap-3">
      {response.recommendations.map((item, index) => <AgentRecommendationCard key={index} item={item} />)}
    </div> : null}
    {response?.pending_confirmations?.length ? <fieldset disabled>
      <AgentConfirmDialog confirmations={response.pending_confirmations} onConfirm={() => undefined} />
    </fieldset> : null}
  </article>;
});

export default function ReplayTranscript({ timeline, time, sessionId }: { timeline: ReplayTimeline; time: number; sessionId: string }) {
  return <div className="agent-replay-thread">
    {timeline.entries.map(entry => entry.at > time ? null : entry.source.role === "user"
      ? <AgentUserMessage key={entry.index} message={entry.source} sessionId={sessionId} index={entry.index} readOnly />
      : <ReplayAnswer key={entry.index} entry={entry} sessionId={sessionId} time={Math.min(time, entry.end)} instructions={timeline.instructions} />)}
  </div>;
}
