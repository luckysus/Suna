import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "../services/api";

/**
 * 千问听写：16k AudioContext + AudioWorklet（640B/20ms）+ 浏览器端 lead（10×20ms 静音，
 * 与 VoiceKey audio::lead 同序：lead 期间采音先入缓冲，lead 结束后再入发送队列）。
 */

const FRAME_SAMPLES = 320;
const FRAME_BYTES = FRAME_SAMPLES * 2;
const SEND_INTERVAL_MS = 20;
const LEAD_FRAMES = 10;
const OUT_SAMPLE_RATE = 16000;
const WORKLET_URL = new URL("../audio/asrCaptureProcessor.js", import.meta.url);
const METER_BAR_COUNT = 28;
/** 说完后静音多久自动结束本轮并请求定稿（千问 complete → final） */
const SILENCE_END_MS = 2000;
const VOICE_PEAK_THRESHOLD = 0.14;
/** 已发 end 后仍未收到 final 的最长等待 */
const FINAL_FALLBACK_MS = 4500;

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** 整帧时域峰值 + RMS，用于波纹（比 28 段平均更跟嘴型）。 */
function measureVoicePeak(analyser: AnalyserNode): number {
  const wave = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(wave);
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < wave.length; i++) {
    const amp = Math.abs((wave[i] ?? 128) - 128) / 128;
    peak = Math.max(peak, amp);
    sumSq += amp * amp;
  }
  const rms = Math.sqrt(sumSq / wave.length);
  return Math.min(1, Math.max(rms * 4, peak * 3.2));
}

/** 时域 RMS 分段（静音检测等仍可用）。 */
function sampleMeterLevels(analyser: AnalyserNode): number[] {
  const wave = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(wave);
  const segment = Math.max(1, Math.floor(wave.length / METER_BAR_COUNT));
  const levels: number[] = [];
  for (let i = 0; i < METER_BAR_COUNT; i++) {
    const start = i * segment;
    let sumSq = 0;
    let peak = 0;
    for (let j = start; j < Math.min(start + segment, wave.length); j++) {
      const amp = Math.abs((wave[j] ?? 128) - 128) / 128;
      peak = Math.max(peak, amp);
      sumSq += amp * amp;
    }
    const rms = Math.sqrt(sumSq / segment);
    const level = Math.max(rms * 4, peak * 3);
    levels.push(Math.min(1, level));
  }
  return levels;
}

async function ensureContextRunning(ctx: AudioContext): Promise<void> {
  if (ctx.state === "closed") return;
  if (ctx.state === "suspended") {
    await ctx.resume();
  }
  if (ctx.state === "suspended") {
    throw new Error("音频上下文未能启动，请再点一次麦克风");
  }
}

interface AsrStatus {
  enabled: boolean;
  provider?: string;
  scene?: string;
}

interface UseSpeechToTextOptions {
  enabled?: boolean;
  onText: (text: string) => void;
  onFinal?: (text: string) => void;
}

function resolveWsUrl(): string {
  const base = (API_BASE || "").trim();
  if (base) {
    return base.replace(/^http/i, "ws").replace(/\/$/, "") + "/api/asr/stream";
  }
  // 本地 npm run dev：HTTP 走 Vite 代理，但 WebSocket 经 5173 代理易握手超时；
  // 与 /api 相同会话 cookie（同 host、不同端口）会随升级请求带到 8000。
  if (import.meta.env.DEV) {
    const host = window.location.hostname || "127.0.0.1";
    const apiPort = (import.meta.env.VITE_API_PORT as string | undefined) || "8000";
    return `ws://${host}:${apiPort}/api/asr/stream`;
  }
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/api/asr/stream`;
}

function createCaptureContext(): AudioContext {
  const Ctor: typeof AudioContext =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  try {
    return new Ctor({ sampleRate: OUT_SAMPLE_RATE });
  } catch {
    return new Ctor();
  }
}

export function useSpeechToText({ enabled = true, onText, onFinal }: UseSpeechToTextOptions) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState<string>("");
  const [voicePeak, setVoicePeak] = useState(0);
  const meterUiLastRef = useRef(0);

  const wsRef = useRef<WebSocket | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const muteRef = useRef<GainNode | null>(null);
  const queueRef = useRef<Uint8Array[]>([]);
  const pcmPendingRef = useRef<Uint8Array>(new Uint8Array(0));
  const captureHoldRef = useRef<Uint8Array[]>([]);
  const captureGateOpenRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const finalizeTimeoutRef = useRef<number | null>(null);
  const endingRef = useRef(false);
  const heardSpeechRef = useRef(false);
  const lastVoiceAtRef = useRef(0);
  const requestEndRef = useRef<() => void>(() => {});
  const onTextRef = useRef(onText);
  const onFinalRef = useRef(onFinal);
  onTextRef.current = onText;
  onFinalRef.current = onFinal;

  const clearFinalizeTimeout = useCallback(() => {
    if (finalizeTimeoutRef.current !== null) {
      window.clearTimeout(finalizeTimeoutRef.current);
      finalizeTimeoutRef.current = null;
    }
  }, []);

  const leaveRecordingUi = useCallback(() => {
    clearFinalizeTimeout();
    endingRef.current = false;
    heardSpeechRef.current = false;
    lastVoiceAtRef.current = 0;
    setRecording(false);
  }, [clearFinalizeTimeout]);

  const handleServerFinal = useCallback((text: string) => {
    onTextRef.current(text);
    onFinalRef.current?.(text);
    leaveRecordingUi();
  }, [leaveRecordingUi]);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch(`${API_BASE}/api/asr/status`, { credentials: "include" })
      .then(async (r) => {
        if (r.status === 401) return { enabled: false, needsLogin: true } as AsrStatus & { needsLogin?: boolean };
        if (!r.ok) return { enabled: false };
        return (await r.json()) as AsrStatus;
      })
      .then((s: AsrStatus) => {
        if (alive) setAvailable(!!s.enabled);
      })
      .catch(() => {
        if (alive) setAvailable(false);
      });
    return () => {
      alive = false;
    };
  }, [enabled]);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    try {
      analyserRef.current?.disconnect();
    } catch {
      /* ignore */
    }
    analyserRef.current = null;
    setVoicePeak(0);
    meterUiLastRef.current = 0;
  }, []);

  const teardownAudio = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMeter();
    captureGateOpenRef.current = false;
    captureHoldRef.current = [];
    try {
      workletRef.current?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      processorRef.current?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      muteRef.current?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      sourceRef.current?.disconnect();
    } catch {
      /* ignore */
    }
    try {
      void ctxRef.current?.close();
    } catch {
      /* ignore */
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    workletRef.current = null;
    processorRef.current = null;
    muteRef.current = null;
    sourceRef.current = null;
    ctxRef.current = null;
    streamRef.current = null;
    queueRef.current = [];
    pcmPendingRef.current = new Uint8Array(0);
  }, [stopMeter]);

  const startMeter = useCallback((analyser: AnalyserNode) => {
    analyserRef.current = analyser;
    const tick = () => {
      const node = analyserRef.current;
      if (!node) return;
      const peak = measureVoicePeak(node);
      const now = performance.now();
      if (now - meterUiLastRef.current >= 40) {
        meterUiLastRef.current = now;
        setVoicePeak(peak);
      }
      if (captureGateOpenRef.current && !endingRef.current) {
        if (peak > VOICE_PEAK_THRESHOLD) {
          heardSpeechRef.current = true;
          lastVoiceAtRef.current = performance.now();
        } else if (
          heardSpeechRef.current
          && lastVoiceAtRef.current > 0
          && performance.now() - lastVoiceAtRef.current >= SILENCE_END_MS
        ) {
          requestEndRef.current();
        }
      }
      meterRafRef.current = requestAnimationFrame(tick);
    };
    meterRafRef.current = requestAnimationFrame(tick);
  }, []);

  const enqueueFullFrames = useCallback((pcm: Uint8Array) => {
    let merged = pcm;
    const pending = pcmPendingRef.current;
    if (pending.length > 0) {
      const next = new Uint8Array(pending.length + pcm.length);
      next.set(pending);
      next.set(pcm, pending.length);
      merged = next;
      pcmPendingRef.current = new Uint8Array(0);
    }
    let offset = 0;
    while (offset + FRAME_BYTES <= merged.length) {
      queueRef.current.push(merged.slice(offset, offset + FRAME_BYTES));
      offset += FRAME_BYTES;
    }
    if (offset < merged.length) {
      pcmPendingRef.current = merged.slice(offset);
    }
  }, []);

  const flushPendingPcm = useCallback(() => {
    const pending = pcmPendingRef.current;
    if (pending.length === 0) return;
    const padded = new Uint8Array(FRAME_BYTES);
    padded.set(pending);
    queueRef.current.push(padded);
    pcmPendingRef.current = new Uint8Array(0);
  }, []);

  const ingestPcm = useCallback(
    (buffer: ArrayBuffer) => {
      const frame = new Uint8Array(buffer);
      if (!captureGateOpenRef.current) {
        captureHoldRef.current.push(new Uint8Array(frame));
        return;
      }
      enqueueFullFrames(frame);
    },
    [enqueueFullFrames],
  );

  const releaseCaptureHold = useCallback(() => {
    for (const frame of captureHoldRef.current) {
      enqueueFullFrames(frame);
    }
    captureHoldRef.current = [];
  }, [enqueueFullFrames]);

  const runClientLead = useCallback(async () => {
    const silent = new Uint8Array(FRAME_BYTES);
    for (let i = 0; i < LEAD_FRAMES; i++) {
      queueRef.current.push(silent.slice());
      await sleep(SEND_INTERVAL_MS);
    }
  }, []);

  const connectScriptProcessorFallback = useCallback(
    (ctx: AudioContext, source: MediaStreamAudioSourceNode, mute: GainNode) => {
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;
      const native16k = Math.abs(ctx.sampleRate - OUT_SAMPLE_RATE) < 1;
      processor.onaudioprocess = (e) => {
        const input = e.inputBuffer.getChannelData(0);
        let bytes: Uint8Array;
        if (native16k) {
          const view = new DataView(new ArrayBuffer(input.length * 2));
          for (let i = 0; i < input.length; i++) {
            let s = input[i] || 0;
            s = Math.max(-1, Math.min(1, s));
            view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
          }
          bytes = new Uint8Array(view.buffer);
        } else {
          const ratio = ctx.sampleRate / OUT_SAMPLE_RATE;
          const outLen = Math.floor(input.length / ratio);
          const view = new DataView(new ArrayBuffer(outLen * 2));
          for (let i = 0; i < outLen; i++) {
            let s = input[Math.floor(i * ratio)] || 0;
            s = Math.max(-1, Math.min(1, s));
            view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
          }
          bytes = new Uint8Array(view.buffer);
        }
        ingestPcm(bytes.buffer);
      };
      source.connect(processor);
      processor.connect(mute);
    },
    [ingestPcm],
  );

  const requestEndSession = useCallback(() => {
    if (endingRef.current) return;
    endingRef.current = true;
    workletRef.current?.port.postMessage("flush");
    window.setTimeout(() => {
      flushPendingPcm();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        while (queueRef.current.length > 0) {
          const frame = queueRef.current.shift();
          if (frame) ws.send(frame);
        }
        try {
          ws.send(JSON.stringify({ type: "end" }));
        } catch {
          /* ignore */
        }
      }
      teardownAudio();
      clearFinalizeTimeout();
      finalizeTimeoutRef.current = window.setTimeout(() => {
        leaveRecordingUi();
      }, FINAL_FALLBACK_MS);
    }, 0);
  }, [teardownAudio, flushPendingPcm, clearFinalizeTimeout, leaveRecordingUi]);

  requestEndRef.current = requestEndSession;

  const stop = useCallback(() => {
    requestEndSession();
  }, [requestEndSession]);

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    clearFinalizeTimeout();
    endingRef.current = false;
    heardSpeechRef.current = false;
    teardownAudio();
    const ws = wsRef.current;
    wsRef.current = null;
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
    setRecording(false);
  }, [teardownAudio, clearFinalizeTimeout]);

  const start = useCallback(async () => {
    if (recording) return;
    setError("");
    endingRef.current = false;
    heardSpeechRef.current = false;
    lastVoiceAtRef.current = 0;
    captureGateOpenRef.current = false;
    captureHoldRef.current = [];
    try {
      const ws = new WebSocket(resolveWsUrl());
      ws.binaryType = "arraybuffer";
      wsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === "partial") {
            onTextRef.current(msg.text || "");
          } else if (msg.type === "final") {
            handleServerFinal(msg.text || "");
          } else if (msg.type === "error") {
            setError(msg.message || "语音识别错误");
            cancel();
            return;
          }
        } catch {
          /* ignore */
        }
      };
      ws.onerror = () => {
        setError("语音连接失败");
        cancel();
      };
      ws.onclose = () => {
        if (endingRef.current) {
          leaveRecordingUi();
        } else {
          setError("语音连接已断开");
          cancel();
        }
      };

      const wsOpenPromise = new Promise<void>((resolve, reject) => {
        let settled = false;
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          reject(err);
        };
        ws.onopen = () => {
          settled = true;
          resolve();
        };
        ws.onclose = (ev) => {
          if (!settled) fail(new Error(ev.code === 4401 ? "请先登录后再使用语音输入" : "语音连接已断开"));
        };
        window.setTimeout(() => fail(new Error("语音服务连接超时，请确认后端已在 8000 端口运行")), 15000);
      });

      const mediaPromise = navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      let stream: MediaStream;
      try {
        [stream] = await Promise.all([mediaPromise, wsOpenPromise]);
      } catch (error) {
        // If the WebSocket failed while the microphone prompt succeeded, the
        // stream would otherwise stay live with no owner able to stop it.
        void mediaPromise.then(media => media.getTracks().forEach(track => track.stop())).catch(() => undefined);
        throw error;
      }
      streamRef.current = stream;

      const ctx = createCaptureContext();
      ctxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      sourceRef.current = source;
      const mute = ctx.createGain();
      mute.gain.value = 0;
      muteRef.current = mute;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.35;
      source.connect(analyser);
      analyser.connect(mute);

      let captureReady = false;
      if (typeof ctx.audioWorklet?.addModule === "function") {
        try {
          await ctx.audioWorklet.addModule(WORKLET_URL);
          const node = new AudioWorkletNode(ctx, "asr-capture-processor");
          workletRef.current = node;
          node.port.onmessage = (event: MessageEvent<{ pcm?: ArrayBuffer }>) => {
            const pcm = event.data?.pcm;
            if (pcm) ingestPcm(pcm);
          };
          source.connect(node);
          node.connect(mute);
          captureReady = true;
        } catch {
          workletRef.current = null;
        }
      }
      if (!captureReady) {
        connectScriptProcessorFallback(ctx, source, mute);
      }
      mute.connect(ctx.destination);
      await ensureContextRunning(ctx);

      startMeter(analyser);
      setRecording(true);

      timerRef.current = window.setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const frame = queueRef.current.shift();
        if (frame) ws.send(frame);
      }, SEND_INTERVAL_MS);

      await runClientLead();
      await ensureContextRunning(ctx);
      captureGateOpenRef.current = true;
      releaseCaptureHold();
    } catch (err) {
      const name = (err as { name?: string })?.name;
      const message = err instanceof Error ? err.message : "";
      if (name === "NotAllowedError") {
        setError("麦克风权限被拒绝");
      } else if (message) {
        setError(message);
      } else {
        setError("无法启动麦克风");
      }
      teardownAudio();
      try { wsRef.current?.close(); } catch { /* ignore */ }
      wsRef.current = null;
      setRecording(false);
    }
  }, [recording, teardownAudio, ingestPcm, connectScriptProcessorFallback, runClientLead, releaseCaptureHold, startMeter, handleServerFinal, leaveRecordingUi]);

  const toggle = useCallback(() => {
    if (recording) stop();
    else void start();
  }, [recording, start, stop]);

  useEffect(
    () => () => {
      teardownAudio();
      try {
        wsRef.current?.close();
      } catch {
        /* ignore */
      }
    },
    [teardownAudio],
  );

  return { available, recording, error, voicePeak, start, stop, cancel, toggle };
}
