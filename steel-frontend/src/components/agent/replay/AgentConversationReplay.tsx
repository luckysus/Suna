import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { AgentMessage, AgentRunEvent } from "../../../agent/types";
import AppSelect from "../../ui/AppSelect";
import { buildAgentConversationTurns } from "../../../utils/agentConversationTurns";
import { agentMessageRunId } from "../../../utils/agentTeamMessages";
import { useCanvasHub } from "../canvas/CanvasModule";
import { VideoExportButton } from "../canvas/CanvasVideoButton";
import { fetchCanvasEvents } from "../canvas/transport";
import type { VideoPlayback } from "../canvas/videoTimeline";
import DemoReplayPreview from "./DemoReplayPreview";
import NormalReplayPreview from "./NormalReplayPreview";
import { buildReplayTimeline, type ReplayTimeline } from "./replayTimeline";
import "./replay.css";

type Scope = "turn" | "conversation";
export type ReplaySelection = { index: number; messages: AgentMessage[]; sessionId: string };

async function readReplayHistory(messages: AgentMessage[], sessionId: string, signal: AbortSignal) {
  const runs = new Map<string, Promise<AgentRunEvent[] | null>>();
  let partial = false;
  const history = await Promise.all(messages.map(async message => {
    const runId = message.role === "assistant" ? agentMessageRunId(message) : "";
    if (!runId) return message;
    let request = runs.get(runId);
    if (!request) {
      request = fetchCanvasEvents(runId, 0, signal).then(result => {
        if (result.sessionId && result.sessionId !== sessionId) return null;
        return result.events;
      }).catch(error => {
        if (signal.aborted) throw error;
        return null;
      });
      runs.set(runId, request);
    }
    const events = await request;
    if (!events) { partial = true; return message; }
    const saved = message.agentEvents ?? message.response?.agentEvents ?? [];
    const byId = new Map(saved.map(event => [event.event_id, event]));
    for (const event of events) if (event.run_id === runId) byId.set(event.event_id, event);
    const agentEvents = [...byId.values()].sort((a, b) => a.run_id === b.run_id ? a.seq - b.seq : a.timestamp.localeCompare(b.timestamp));
    return { ...message, agentEvents };
  }));
  return { timeline: buildReplayTimeline(history), partial };
}

export default function AgentConversationReplay({ selection, onClose }: { selection: ReplaySelection; onClose: () => void }) {
  const [{ index, messages, sessionId }] = useState(() => selection);
  const [scope, setScope] = useState<Scope>("turn");
  const [mode, setMode] = useState<"replay" | "demo">("replay");
  const [result, setResult] = useState<{ scope: Scope; timeline: ReplayTimeline; partial: boolean } | null>(null);
  const [error, setError] = useState("");
  const [rate, setRate] = useState<VideoPlayback>(1);
  const modal = useRef<HTMLDialogElement>(null);
  const videoExport = useCanvasHub()?.videoExport;
  const ownTurn = useMemo(() => {
    const turn = buildAgentConversationTurns(messages).find(items => items.some(item => item.index === index));
    return turn?.filter(item => item.index <= index).map(item => item.message) ?? [];
  }, [messages, index]);
  const timeline = result?.scope === scope ? result.timeline : null;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => { dialog.close(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setResult(null);
    void readReplayHistory(scope === "conversation" ? messages : ownTurn, sessionId, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ scope, ...data });
    }).catch(() => {
      if (!controller.signal.aborted) setError("无法读取对话历史，请重新打开回放。");
    });
    return () => controller.abort();
  }, [scope, messages, ownTurn, sessionId]);

  const Preview = mode === "demo" ? DemoReplayPreview : NormalReplayPreview;
  return createPortal(<dialog ref={modal} className="agent-replay-dialog" aria-label="对话回放"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="canvas-workspace-header agent-replay-header">
      <strong>对话回放</strong>
      <AppSelect aria-label="回放范围" value={scope} onChange={value => setScope(value === "conversation" ? "conversation" : "turn")}
        options={[{ value: "turn", label: "本轮对话" }, { value: "conversation", label: "整段会话" }]} />
      <div className="agent-replay-header-spacer" />
      <AppSelect aria-label="回放模式" value={mode} onChange={value => setMode(value === "demo" ? "demo" : "replay")}
        options={[{ value: "replay", label: "正常" }, { value: "demo", label: "演示" }]} />
      {videoExport && <VideoExportButton videoExport={videoExport} ready={Boolean(timeline)} playback={rate} onPlaybackChange={setRate}
        speedLabel={mode === "demo" ? "画布速度" : "回放速度"}
        onStart={(preset, playback, fps) => videoExport.getState().start({
          mode, session_id: sessionId, message_index: index,
          selected_run_id: messages[index] ? agentMessageRunId(messages[index]) : "", scope,
        }, preset, playback, fps)} />}
      <button type="button" onClick={onClose} aria-label="关闭回放" title="关闭回放"><X size={19} /></button>
    </header>
    {result?.scope === scope && result.partial && <div className="agent-replay-notice" role="status">部分执行事件无法读取，已保留会话中保存的内容。</div>}
    {error ? <div className="agent-replay-notice" role="alert">{error}</div>
      : timeline ? <Preview timeline={timeline} sessionId={sessionId} rate={rate} onRateChange={setRate} />
      : <div className="agent-replay-placeholder" role="status">正在读取对话历史…</div>}
  </dialog>, document.body);
}
