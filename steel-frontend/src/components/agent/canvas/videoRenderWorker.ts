import type { AgentRunEvent } from "../../../agent/types";
import { normalizeAgentConversation } from "../../../services/agentConversations";
import { buildAgentConversationTurns } from "../../../utils/agentConversationTurns";
import { agentMessageRunId } from "../../../utils/agentTeamMessages";
import { buildReplayTimeline } from "../replay/replayTimeline";
import "../replay/replay.css";
import { projectCanvas } from "./projection";
import { canvasPreferences } from "./store";
import type { VideoFrameSink } from "./videoEncoder";
import type { VideoExportRequest } from "./videoExportRequest";
import { VIDEO_FPS } from "./videoTimeline";

type RenderInput = {
  request: VideoExportRequest;
  events?: AgentRunEvent[];
  answer?: string;
  conversation?: unknown;
};

declare global {
  interface Window {
    reportAgentVideoProgress: (progress: number) => void;
  }
}

const writeServerFrame: VideoFrameSink = async (canvas, painted) => {
  const png = painted ? await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png")) : null;
  if (painted && !png) throw new Error("无法读取服务端浏览器绘制的画布帧。");
  const response = await fetch("/__agent_video_frame", { method: "POST", body: png });
  if (!response.ok) throw new Error("服务端视频编码失败，请重试。");
};

async function render({ request, events, answer, conversation }: RenderInput, report: (value: number) => void) {
  const { mode, preset, playback: rate, fps, layout, theme } = request;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.scheme = ["charcoal", "ink-blue"].includes(theme) ? "dark" : "light";
  root.style.colorScheme = root.dataset.scheme;
  canvasPreferences.setState({ layout, showDataFlow: request.show_data_flow });
  const signal = new AbortController().signal;
  const safeId = (id: string) => id.replace(/[^a-z0-9-]/gi, "").slice(0, 32) || "历史";

  if (mode === "canvas") {
    const doc = projectCanvas(events ?? []);
    if (!doc.order.length) throw new Error("这次运行没有可导出的画布。");
    const { renderCanvasVideo } = await import("./videoExport");
    await renderCanvasVideo(doc, answer ?? "", layout, preset, rate, fps, signal, report, writeServerFrame, request.show_header);
    const frameRate = fps === VIDEO_FPS ? "" : `-${fps}fps`;
    return `多智能体流程-${safeId(doc.runId)}-${rate}x${frameRate}-${preset}.mp4`;
  }

  const saved = normalizeAgentConversation(conversation);
  if (!saved || saved.sessionId !== request.session_id) throw new Error("无法读取这段对话的历史记录。");
  const { sessionId, messages } = saved;
  let index = request.message_index;
  const selected = messages[index];
  if (request.selected_run_id && (!selected || agentMessageRunId(selected) !== request.selected_run_id)) {
    const matches = messages.flatMap((message, pos) => message.role === "assistant" && agentMessageRunId(message) === request.selected_run_id ? [pos] : []);
    index = matches.length === 1 ? matches[0] : -1;
  }
  if (messages[index]?.role !== "assistant") throw new Error("对话记录已更新，请重新打开这条回复的回放。");
  const turns = buildAgentConversationTurns(messages);
  const turn = turns.findIndex(items => items.some(item => item.index === index));
  const selectedMessages = request.scope === "conversation" ? messages : turns[turn].filter(item => item.index <= index).map(item => item.message);
  const timeline = buildReplayTimeline(selectedMessages);
  const renderVideo = mode === "demo" ? (await import("../replay/demoVideo")).renderDemoVideo : (await import("../replay/replayVideo")).renderReplayVideo;
  await renderVideo(timeline, sessionId, preset, fps, rate, signal, report, writeServerFrame);
  const range = request.scope === "turn" ? `第${turn + 1}轮` : "全会话";
  const title = mode === "demo" ? "对话演示" : "对话回放";
  return `${title}-${safeId(sessionId)}-${range}-${rate}x-${fps}fps-${preset}.mp4`;
}

Object.assign(window, {
  async renderAgentVideo(input: RenderInput) {
    return render(input, window.reportAgentVideoProgress);
  },
});
