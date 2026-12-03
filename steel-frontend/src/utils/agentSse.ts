export type ParsedSseResult = {
  payloads: Array<Record<string, any>>;
  remainder: string;
  invalidCount: number;
};

export type SseFrameResult = {
  frames: string[];
  remainder: string;
};

export function isAgentTimelineEvent(event: { phase?: string } | null | undefined) {
  return Boolean(event) && event?.phase !== "answer_delta";
}

export function shouldFlushAgentEventImmediately(phase: string | null | undefined) {
  return phase === "tool_call_requested" || phase === "tool_started" || phase === "tool_result";
}

/**
 * Schedule work on the event loop without depending on a painted frame.
 * requestAnimationFrame is paused in hidden tabs, which can make an active
 * SSE connection look frozen until the user returns to the page.
 */
export function scheduleNonVisualTask(callback: () => void, delay = 0): () => void {
  let cancelled = false;
  if (isPageHidden()) {
    const run = () => {
      if (!cancelled) callback();
    };
    if (typeof queueMicrotask === "function") queueMicrotask(run);
    else Promise.resolve().then(run);
    return () => {
      cancelled = true;
    };
  }
  if (delay > 0) {
    const timer = setTimeout(() => {
      if (!cancelled) callback();
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }
  if (typeof MessageChannel === "function") {
    const channel = new MessageChannel();
    const run = () => {
      channel.port1.onmessage = null;
      channel.port1.close();
      channel.port2.close();
      if (!cancelled) callback();
    };
    channel.port1.onmessage = run;
    channel.port2.postMessage(null);
    return () => {
      cancelled = true;
      channel.port1.close();
      channel.port2.close();
    };
  }

  const timer = setTimeout(() => {
    if (!cancelled) callback();
  }, 0);
  return () => {
    cancelled = true;
    clearTimeout(timer);
  };
}

export function yieldToBrowser(): Promise<void> {
  if (isPageHidden()) return Promise.resolve();
  return new Promise(resolve => scheduleNonVisualTask(resolve));
}

function isPageHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

async function yieldForSseConsumer(yieldControl: () => Promise<void>) {
  // Background tabs may throttle visual/timer work. That must not pause the
  // network reader; accumulated events are flushed when the page is visible.
  if (isPageHidden()) return;
  await yieldControl();
}

export async function consumeSsePayloads(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onPayload: (payload: Record<string, any>) => void | Promise<void>,
  yieldControl: () => Promise<void> = yieldToBrowser,
) {
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSsePayloads(buffer);
    buffer = parsed.remainder;
    for (const payload of parsed.payloads) {
      await onPayload(payload);
      await yieldForSseConsumer(yieldControl);
    }
    if (parsed.payloads.length === 0) {
      await yieldForSseConsumer(yieldControl);
    }
  }

  buffer += decoder.decode();
  const trailing = parseSsePayloads(buffer, true);
  for (const payload of trailing.payloads) {
    await onPayload(payload);
    await yieldForSseConsumer(yieldControl);
  }
}

export function splitSseFrames(buffer: string, flush = false): SseFrameResult {
  const normalized = buffer.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const records = normalized.split("\n\n");
  const remainder = flush ? "" : (records.pop() || "");
  return { frames: records, remainder };
}

function dataFromRecord(record: string) {
  const dataLines = record
    .split("\n")
    .filter(line => line.startsWith("data:"))
    .map(line => line.slice(5).replace(/^ /, ""));
  return dataLines.join("\n").trim();
}

export function parseSsePayloads(buffer: string, flush = false): ParsedSseResult {
  const { frames, remainder } = splitSseFrames(buffer, flush);
  const payloads: Array<Record<string, any>> = [];
  let invalidCount = 0;

  for (const record of frames) {
    const raw = dataFromRecord(record);
    if (!raw || raw === "[DONE]") continue;
    try {
      const payload = JSON.parse(raw);
      if (payload && typeof payload === "object" && !Array.isArray(payload)) {
        payloads.push(payload as Record<string, any>);
      } else {
        invalidCount += 1;
      }
    } catch {
      invalidCount += 1;
    }
  }

  return { payloads, remainder, invalidCount };
}
