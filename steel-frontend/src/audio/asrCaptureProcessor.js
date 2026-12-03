/**
 * AudioWorklet：16kHz mono int16，320 样本/帧（与 VoiceKey/cpal 一致）。
 * AudioContext 为 16k 时逐样本量化；否则线性降采样到 16k。
 */
const OUT_RATE = 16000;
const FRAME_SAMPLES = 320;

class AsrCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._native16k = Math.abs(sampleRate - OUT_RATE) < 1;
    this._ratio = sampleRate / OUT_RATE;
    this._outPending = 0;
    this._outBuf = new Int16Array(FRAME_SAMPLES);
    this.port.onmessage = (event) => {
      if (event.data === "flush") this._flushTail();
    };
  }

  _pushSample(s) {
    s = Math.max(-1, Math.min(1, s));
    this._outBuf[this._outPending] = s < 0 ? s * 0x8000 : s * 0x7fff;
    this._outPending += 1;
    if (this._outPending >= FRAME_SAMPLES) {
      this.port.postMessage({ pcm: this._outBuf.buffer }, [this._outBuf.buffer]);
      this._outBuf = new Int16Array(FRAME_SAMPLES);
      this._outPending = 0;
    }
  }

  _flushTail() {
    if (this._outPending === 0) return;
    const tail = new Int16Array(FRAME_SAMPLES);
    tail.set(this._outBuf.subarray(0, this._outPending));
    this.port.postMessage({ pcm: tail.buffer }, [tail.buffer]);
    this._outBuf = new Int16Array(FRAME_SAMPLES);
    this._outPending = 0;
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input || input.length === 0) return true;
    if (this._native16k) {
      for (let i = 0; i < input.length; i++) {
        this._pushSample(input[i] || 0);
      }
      return true;
    }
    const ratio = this._ratio;
    const outLen = Math.floor(input.length / ratio);
    for (let i = 0; i < outLen; i++) {
      this._pushSample(input[Math.floor(i * ratio)] || 0);
    }
    return true;
  }
}

registerProcessor("asr-capture-processor", AsrCaptureProcessor);
