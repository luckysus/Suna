import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Globe } from "lucide-react";
import { stripInternalAgentBlocks } from "../../agent/agentRunDisplay";
import type { AgentMessage, AgentQueryRewrite, AgentRunEvent, AgentWebSource } from "../../agent/types";
import { desktopSourceLabel, type DesktopSource } from "../../desktop/api";
import { agentEvidenceToImageReferences, agentEvidenceToLiteratureResults } from "../../utils/agentFlow";
import { safeHttpUrl } from "../../utils/safeUrl";
import AIAnswerRenderer, { type AnswerReferenceResult } from "../answer/AnswerRenderer";
import AgentTimeline from "./AgentTimeline";
import ResearchTracePanel from "./ResearchTracePanel";
import { useTypewriter } from "../../hooks/useTypewriter";
import { recordAgentRenderDiagnostic } from "../../utils/agentRenderDiagnostics";
import type { SourceLocator } from "../../types/sourceLocations";
import { instructionTimelineEvents } from "../../utils/agentTeamMessages";
import { AgentReplayTime } from "./replay/ReplayTime";

function normalizeStreamingMarkdown(text: string) {
  let normalized = text
    .replace(/(^|\n)[ \t]{0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/u, "$1")
    .replace(/(^|\n)[ \t]*(?:[-*+]|[-=]{2,}|\d{1,9}[.)]?)[ \t]*$/u, "$1");

  // Keep an unfinished inline marker from flashing as literal punctuation or
  // changing the block shape for one frame while the next chunk arrives.
  const withoutClosedCode = normalized.replace(/```[\s\S]*?```|`[^`\n]*`/g, "");
  const trailingMarker = withoutClosedCode.match(/[*~`]+[ \t]*$/u);
  if (trailingMarker) normalized = normalized.slice(0, normalized.length - trailingMarker[0].length);

  const masked = normalized.replace(/```[\s\S]*?```|`[^`\n]*`/g, "");
  const closers: string[] = [];
  if ((masked.match(/~~/g)?.length ?? 0) % 2 === 1) closers.push("~~");
  const boldCount = masked.match(/\*\*/g)?.length ?? 0;
  if (boldCount % 2 === 1) closers.push("**");
  else if (((masked.replace(/\*\*/g, "").match(/\*/g)?.length ?? 0) % 2) === 1) closers.push("*");
  if ((masked.match(/`/g)?.length ?? 0) % 2 === 1) closers.push("`");
  if (closers.length) {
    const trailingWhitespace = normalized.match(/\s+$/u)?.[0] ?? "";
    const cut = normalized.length - trailingWhitespace.length;
    normalized = `${normalized.slice(0, cut)}${closers.join("")}${trailingWhitespace}`;
  }
  return normalized;
}

function WebSourcesBar({ sources }: { sources: AgentWebSource[] }) {
  const [open, setOpen] = useState(false);
  if (!sources.length) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1.5 rounded-full border border-[#e3d7ca] bg-[#fffaf3] px-3 py-1 text-[13px] font-medium text-[#6f6258] transition-colors hover:bg-[#f7efe5] hover:text-[#2b2118]"
      >
        <Globe size={14} className="text-[#cc785c]" />
        <span>已搜索 {sources.length} 个网页</span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      {open ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {sources.map(src => (
            <a
              key={src.index}
              href={safeHttpUrl(src.url)}
              target="_blank"
              rel="noreferrer"
              title={src.title}
              className="flex max-w-[260px] items-center gap-1.5 rounded-lg border border-[#eadfd2] bg-[#fffaf3] px-2.5 py-1.5 text-[13px] text-[#4a3f35] transition-colors hover:border-[#cc785c]/45 hover:bg-[#f7efe5]"
            >
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] bg-[#f0e5da] text-[10px] font-semibold text-[#cc785c]">{src.index}</span>
              <span className="min-w-0">
                <span className="block truncate">{src.title}</span>
                {src.author && <span className="block truncate text-xs">{src.author}</span>}
              </span>
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function QueryRewriteBar({ rewrite }: { rewrite?: AgentQueryRewrite }) {
  const [open, setOpen] = useState(false);
  const hasEnhancements = Boolean(
    rewrite?.alias_queries?.length ||
    rewrite?.multi_queries?.length ||
    rewrite?.hyde_used ||
    rewrite?.step_back_query ||
    rewrite?.decomposed_queries?.length,
  );
  if (!rewrite || (!rewrite.changed && !hasEnhancements)) return null;
  return (
    <div className="mb-2">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        className="flex items-center gap-1.5 rounded-full border border-[#e3d7ca] bg-[#fffaf3] px-3 py-1 text-[12px] text-[#6f6258] transition-colors hover:bg-[#f7efe5]"
      >
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span>检索问题已优化</span>
      </button>
      {open ? (
        <div className="mt-2 rounded-lg border border-[#eadfd2] bg-[#fffaf3] px-3 py-2 text-[12px] leading-5 text-[#6f6258]">
          <div><span className="text-[#9c593f]">用户原问：</span>{rewrite.original_query}</div>
          <div><span className="text-[#9c593f]">实际检索：</span>{rewrite.retrieval_query}</div>
          {rewrite.alias_queries?.length ? <div><span className="text-[#9c593f]">同义词扩展：</span>{rewrite.alias_queries.length} 个</div> : null}
          {rewrite.multi_queries?.length ? <div><span className="text-[#9c593f]">Multi-query：</span>{rewrite.multi_queries.length} 个</div> : null}
          {rewrite.hyde_used ? <div><span className="text-[#9c593f]">HyDE：</span>已使用</div> : null}
          {rewrite.step_back_query ? <div><span className="text-[#9c593f]">Step-back：</span>已使用</div> : null}
          {rewrite.decomposed_queries?.length ? <div><span className="text-[#9c593f]">子问题：</span>{rewrite.decomposed_queries.length} 个</div> : null}
        </div>
      ) : null}
    </div>
  );
}

export default function AgentAnswerRenderer({ message, streaming = false, sessionId, instructions = [], renderInstruction, answerOnly = false, onOpenDesktopSource }: { message: AgentMessage; streaming?: boolean; sessionId?: string; instructions?: AgentMessage[]; renderInstruction?: (messageId: string) => React.ReactNode; answerOnly?: boolean; onOpenDesktopSource?: (source: DesktopSource) => void }) {
  const replaying = useContext(AgentReplayTime) !== null;
  const response = message.response ?? null;
  const isStreaming = streaming && !response;
  const webSources = message.webSources ?? response?.web_sources ?? [];
  const agentEvents = useMemo(() => instructionTimelineEvents(message.agentEvents ?? response?.agentEvents ?? [], instructions), [message.agentEvents, response?.agentEvents, instructions]);
  const receivingAnswer = isStreaming && !message.answerTextComplete;
  const reveal = message.answerReveal;
  const animateAnswer = !replaying && (Boolean(reveal) || receivingAnswer);
  const evidenceResults = useMemo(() => {
    const sourceResponse = response;
    if (sourceResponse?.desktop_sources?.length) {
      return sourceResponse.desktop_sources.map(source => ({
        paper_name: source.file_name, header_path: desktopSourceLabel(source),
        content: source.text, similarity_score: 0,
      }));
    }
    if (sourceResponse) return agentEvidenceToLiteratureResults(sourceResponse);
    const evidence = message.streamEvidence ?? [];
    return evidence.map((item, index) => {
      const metadata = item.metadata ?? {};
      return {
        knowledge_base_id: typeof metadata.knowledge_base_id === "string" ? metadata.knowledge_base_id : undefined,
        document_id: typeof metadata.document_id === "string" ? metadata.document_id : undefined,
        source_locators: Array.isArray(metadata.source_locators) ? metadata.source_locators as SourceLocator[] : [],
        content: item.content || item.title || item.source_label || `文献${index + 1}`,
        paper_name: String(metadata.paper_name ?? metadata.paperName ?? item.source_label ?? item.title ?? `文献${index + 1}`),
        header_path: String(metadata.header_path ?? metadata.headerPath ?? item.evidence_level ?? item.type ?? ""),
        similarity_score: typeof item.score === "number" ? item.score : 0,
      } as AnswerReferenceResult;
    });
  }, [message.streamEvidence, response]);
  const { imageResults, experimentalImageResults } = useMemo(
    () => agentEvidenceToImageReferences(response, message.streamEvidence),
    [message.streamEvidence, response],
  );
  const answer = useMemo(() => {
    const content = response?.answer?.trim() ? response.answer : message.content || "";
    const cleaned = receivingAnswer ? content : stripInternalAgentBlocks(content);
    return cleaned.replace(/证据(\d+)/g, "文献$1");
  }, [message.content, response?.answer, receivingAnswer]);
  const typedAnswer = useTypewriter(answer, !animateAnswer, { revealedPrefix: reveal?.text });
  // Replay reveals text from recorded slices; keep the live streaming tail and markdown normalization.
  const answerStreaming = (animateAnswer && (receivingAnswer || typedAnswer !== answer)) || (replaying && isStreaming);
  const displayedAnswer = answerStreaming ? normalizeStreamingMarkdown(typedAnswer) : typedAnswer;
  useEffect(() => {
    if (reveal && !replaying) reveal.text = typedAnswer;
  }, [reveal, replaying, typedAnswer]);
  const answerElement = useRef<HTMLDivElement>(null);
  const timelineElement = useRef<HTMLDivElement>(null);
  const timelineRunId = message.runId || agentEvents[0]?.run_id || "";
  const hasTimelineEvents = agentEvents.length > 0;
  useEffect(() => {
    if (replaying || !timelineRunId || !hasTimelineEvents || !isStreaming) return;
    let paint = 0;
    const frame = requestAnimationFrame(() => {
      paint = requestAnimationFrame(() => recordAgentRenderDiagnostic("timeline_render", {
        runId: timelineRunId, eventCount: agentEvents.length,
        domChars: timelineElement.current?.textContent?.length ?? 0,
      }));
    });
    return () => { cancelAnimationFrame(frame); cancelAnimationFrame(paint); };
  }, [timelineRunId, hasTimelineEvents, isStreaming, replaying]);
  const lastDiagnostic = useRef("");
  useEffect(() => {
    if (replaying) return;
    const state = `${Boolean(response)}:${isStreaming}:${Boolean(displayedAnswer.trim())}`;
    if (state === lastDiagnostic.current) return;
    lastDiagnostic.current = state;
    const visibleChars = answerElement.current?.textContent?.length ?? 0;
    recordAgentRenderDiagnostic(answer.length > 0 && visibleChars === 0 ? "answer_missing" : "answer_render", {
      runId: response?.run_id || agentEvents[0]?.run_id,
      contentChars: message.content.length, finalChars: response?.answer?.length ?? 0,
      displayedChars: displayedAnswer.length, domChars: visibleChars,
      streaming: isStreaming,
    });
  }, [response, agentEvents, message.content, displayedAnswer, answer, isStreaming, replaying]);

  return (
    <>
      {!answerOnly && <>
        <QueryRewriteBar rewrite={response?.query_rewrite} />
        {agentEvents.length ? (
          <div ref={timelineElement}>
            {webSources.length ? <WebSourcesBar sources={webSources} /> : null}
            <AgentTimeline agentEvents={agentEvents} sessionId={sessionId || response?.session_id} finalAnswer={answer} finalAnswerVisible={Boolean(displayedAnswer.trim())} renderInstruction={renderInstruction} />
          </div>
        ) : (
          webSources.length ? <WebSourcesBar sources={webSources} /> : null
        )}
      </>}
      <div ref={answerElement} data-agent-answer className="relative break-words">
        <AIAnswerRenderer
          answer={displayedAnswer}
          literatureResults={evidenceResults}
          imageResults={imageResults}
          experimentalImageResults={experimentalImageResults}
          fallbackPrefix="文献"
          webSources={webSources}
          streaming={answerStreaming}
          onOpenReference={onOpenDesktopSource && response?.desktop_sources?.length
            ? index => onOpenDesktopSource(response.desktop_sources![index]) : undefined}
        />
      </div>
      {!answerOnly && response?.research ? <ResearchTracePanel snapshot={response.research} /> : null}
    </>
  );
}
