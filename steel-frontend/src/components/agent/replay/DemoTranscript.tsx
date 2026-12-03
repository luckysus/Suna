import { memo, useMemo } from "react";
import { ArrowUp } from "lucide-react";
import AgentUserMessage from "../AgentUserMessage";
import AgentAnswerRenderer from "../AgentAnswerRenderer";
import AgentFollowUpForm from "../AgentFollowUpForm";
import AgentRecommendationCard from "../../../agent/AgentRecommendationCard";
import DemoAdaptiveCanvas from "./DemoAdaptiveCanvas";
import type { DemoFrame, DemoInputState, DemoStep } from "./demoTimeline";
import { AgentReplayTime } from "./ReplayTime";
import type { ReplayEntry, ReplayTimeline } from "./replayTimeline";
import { agentMessageRunId } from "../../../utils/agentTeamMessages";

export type DemoTurn = {
  turnIndex: number;
  inputIndex: number;
  inputStep: { kind: "input"; entry: ReplayEntry };
  canvasIndex?: number;
  canvasStep?: { kind: "canvas"; entry: ReplayEntry; start: number; end: number };
  answerIndex?: number;
  answerStep?: { kind: "answer"; entry: ReplayEntry };
};

export function groupDemoTurns(steps: DemoStep[]): DemoTurn[] {
  const turns: DemoTurn[] = [];
  let currentTurn: DemoTurn | null = null;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (step.kind === "input") {
      currentTurn = {
        turnIndex: turns.length,
        inputIndex: i,
        inputStep: step,
      };
      turns.push(currentTurn);
    } else if (step.kind === "canvas") {
      if (!currentTurn) {
        currentTurn = { turnIndex: 0, inputIndex: -1, inputStep: { kind: "input", entry: step.entry } };
        turns.push(currentTurn);
      }
      currentTurn.canvasIndex = i;
      currentTurn.canvasStep = step;
    } else if (step.kind === "answer") {
      if (!currentTurn) {
        currentTurn = { turnIndex: 0, inputIndex: -1, inputStep: { kind: "input", entry: step.entry } };
        turns.push(currentTurn);
      }
      currentTurn.answerIndex = i;
      currentTurn.answerStep = step;
    }
  }
  return turns;
}

const DemoInput = memo(function DemoInput({
  entry,
  state,
  sessionId,
  hero = false,
}: {
  entry: ReplayEntry;
  state: DemoInputState;
  sessionId: string;
  hero?: boolean;
}) {
  if (state === "sent" && !hero) {
    return (
      <div className="agent-demo-docked-question">
        <AgentUserMessage message={entry.source} index={entry.index} sessionId={sessionId} readOnly />
      </div>
    );
  }
  return (
    <div className={`agent-demo-hero-stage ${state === "sending" ? "is-sending" : ""}`}>
      <div className="agent-composer agent-demo-composer" data-demo-send={state}>
        <div className="agent-demo-draft">{entry.source.content}</div>
        <span className="agent-send-button agent-demo-send" aria-label="发送">
          <ArrowUp size={20} strokeWidth={2.6} />
        </span>
      </div>
    </div>
  );
});

const DemoAnswer = memo(function DemoAnswer({
  entry,
  answerLength,
  typing,
  sessionId,
  instructions,
}: {
  entry: ReplayEntry;
  answerLength: number;
  typing: boolean;
  sessionId: string;
  instructions?: ReplayTimeline["instructions"];
}) {
  const isDone = !typing && answerLength >= entry.answer.length;
  const message = useMemo(() => ({
    ...entry.source,
    content: entry.answer.slice(0, answerLength),
    agentEvents: entry.events,
    response: isDone ? entry.source.response : undefined,
  }), [entry, answerLength, isDone]);

  return (
    <article className="agent-demo-answer min-w-0 px-2 py-2">
      <AgentReplayTime.Provider value={entry.clockStart + Math.max(1000, entry.end - entry.at)}>
        <div className="ai-markdown-body text-[17px] leading-relaxed text-slate-700 relative">
          <AgentAnswerRenderer
            message={message}
            sessionId={sessionId}
            answerOnly={true}
            renderInstruction={id => {
              const instruction = instructions?.get(`${agentMessageRunId(entry.source)}:${id}`);
              return instruction ? (
                <AgentUserMessage message={instruction} sessionId={sessionId} index={entry.index} readOnly />
              ) : undefined;
            }}
          />
          {typing && <span className="agent-typewriter-cursor" aria-hidden="true" />}
        </div>
      </AgentReplayTime.Provider>
      {isDone && message.response?.follow_up_questions?.length ? (
        <div className="mt-4 animate-fade-in">
          <AgentFollowUpForm questions={message.response.follow_up_questions} disabled />
        </div>
      ) : null}
      {isDone && message.response?.recommendations?.length ? (
        <div className="mt-4 grid gap-3 animate-fade-in">
          {message.response.recommendations.map((item, index) => (
            <AgentRecommendationCard key={index} item={item} />
          ))}
        </div>
      ) : null}
    </article>
  );
});

export default memo(function DemoTranscript({
  steps,
  index,
  input,
  eventCount,
  canvasSeconds,
  answerLength = 0,
  answerTyping = false,
  sessionId,
}: {
  steps: DemoStep[];
  sessionId: string;
} & Pick<DemoFrame, "index" | "input" | "eventCount" | "canvasSeconds"> & {
  answerLength?: number;
  answerTyping?: boolean;
}) {
  const turns = useMemo(() => groupDemoTurns(steps), [steps]);
  const activeStep = steps[index];
  const activeKind = activeStep?.kind || "input";

  // Filter visible turns: only show turns whose first step has been reached
  const visibleTurns = useMemo(() => {
    return turns.filter(turn => turn.inputIndex <= index || (turn.inputIndex === -1 && index >= 0));
  }, [turns, index]);

  return (
    <div className="agent-replay-thread agent-demo-thread">
      {visibleTurns.map(turn => {
        const isCurrentTurn = turn === visibleTurns[visibleTurns.length - 1];
        const stepKindForTurn = isCurrentTurn ? activeKind : "done";
        const isInputActive = isCurrentTurn && activeKind === "input";
        const isCanvasActive = isCurrentTurn && activeKind === "canvas";
        const isAnswerActive = isCurrentTurn && activeKind === "answer";

        const hasCanvas = turn.canvasStep && (turn.canvasIndex !== undefined && index >= turn.canvasIndex);
        const hasAnswer = turn.answerStep && (turn.answerIndex !== undefined && index >= turn.answerIndex);

        return (
          <section
            key={turn.turnIndex}
            className="agent-demo-page agent-demo-turn"
            data-demo-turn={turn.turnIndex}
            data-demo-step={stepKindForTurn}
          >
            {/* User Question */}
            {turn.inputIndex >= 0 && (
              <DemoInput
                entry={turn.inputStep.entry}
                state={isInputActive ? input : "sent"}
                sessionId={sessionId}
                hero={isInputActive}
              />
            )}

            {/* Adaptive Canvas: Borderless while active; collapsed capsule when answer arrives */}
            {hasCanvas && turn.canvasStep && (
              <DemoAdaptiveCanvas
                entry={turn.canvasStep.entry}
                eventCount={isCanvasActive ? eventCount : turn.canvasStep.entry.events.length}
                seconds={isCanvasActive ? canvasSeconds : Math.floor(turn.canvasStep.end / 1000)}
                sessionId={sessionId}
                collapsed={turn.canvasIndex !== undefined && index > turn.canvasIndex}
              />
            )}

            {/* Answer: Typewriter streaming while active; full when finished */}
            {hasAnswer && turn.answerStep && (
              <DemoAnswer
                entry={turn.answerStep.entry}
                answerLength={isAnswerActive ? answerLength : turn.answerStep.entry.answer.length}
                typing={isAnswerActive ? answerTyping : false}
                sessionId={sessionId}
              />
            )}
          </section>
        );
      })}
    </div>
  );
});
