import { BufferTarget, CanvasSource, Mp4OutputFormat, Output, VideoSample, VideoSampleSource, canEncodeVideo, type VideoEncodingConfig } from "mediabunny";
import { minimumAvcLevel, normalizeAvcLevel } from "./videoAvc";
import { canvasVideoColorSpace, writeVideoRangeI420 } from "./videoColor";
import { HIGH_VIDEO_FPS, VIDEO_FPS, videoPresets, type VideoFrameRate, type VideoPreset } from "./videoTimeline";

type Capture = { canvas: HTMLCanvasElement; readPixels: () => Uint8ClampedArray; close: () => void };
type WriteFrame = (painted: boolean, keyFrame?: boolean) => Promise<void>;
export type VideoFrameSink = (canvas: HTMLCanvasElement, painted: boolean) => Promise<void>;

export async function encodeVideo<C extends Capture>(preset: VideoPreset, fps: VideoFrameRate, signal: AbortSignal,
  mount: (width: number, height: number) => C, record: (capture: C, writeFrame: WriteFrame) => Promise<void>, sink?: VideoFrameSink) {
  const { width, height, bitrate } = videoPresets[preset];
  signal.throwIfAborted();
  if (sink) {
    const capture = mount(width, height);
    try {
      await record(capture, painted => sink(capture.canvas, painted));
      return null;
    } finally { capture.close(); }
  }
  let level: number | undefined;
  if (fps === HIGH_VIDEO_FPS) level = 62;
  else if (fps > VIDEO_FPS) level = minimumAvcLevel(width, height, fps);
  const fullCodecString = level ? `avc1.6400${level.toString(16)}` : undefined;
  signal.throwIfAborted();
  if (!await canEncodeVideo("avc", { width, height, bitrate, frameRate: fps, fullCodecString })) {
    throw new Error(`当前浏览器无法编码 ${preset}、${fps} 帧/秒的 MP4。`);
  }
  signal.throwIfAborted();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const capture = mount(width, height);
  const normalizeLevel = level ? normalizeAvcLevel(level, fps) : undefined;
  const useVideoRange = fps === VIDEO_FPS;
  let requestedFrames = 0, encodedFrames = 0;
  let encodingError: unknown;
  try {
    const encoding: VideoEncodingConfig = {
      codec: "avc", bitrate, fullCodecString, keyFrameInterval: fps === HIGH_VIDEO_FPS ? 1 : undefined,
      onEncodedPacket: (packet, metadata) => {
        encodedFrames++;
        if (encodingError) return;
        try {
          const config = metadata?.decoderConfig;
          if (useVideoRange && config) {
            if (config.colorSpace?.fullRange) throw new Error("当前浏览器没有按演示兼容色阶编码视频。");
            metadata.decoderConfig = { ...config, colorSpace: canvasVideoColorSpace };
          }
          normalizeLevel?.(packet, metadata);
        } catch (error) { encodingError = error; }
      },
    };
    const planes = useVideoRange ? new Uint8Array(width * height * 3 / 2) : undefined;
    const source = planes ? new VideoSampleSource(encoding) : new CanvasSource(capture.canvas, encoding);
    output.addVideoTrack(source, { frameRate: fps });
    await output.start();
    await record(capture, async (painted, keyFrame) => {
      signal.throwIfAborted();
      const videoTime = requestedFrames / fps;
      const frameOptions = keyFrame ? { keyFrame: true } : undefined;
      if (planes && source instanceof VideoSampleSource) {
        if (painted) writeVideoRangeI420(capture.readPixels(), width, height, planes);
        const sample = new VideoSample(planes, {
          format: "I420", codedWidth: width, codedHeight: height, colorSpace: canvasVideoColorSpace,
          timestamp: videoTime, duration: 1 / fps,
        });
        try { await source.add(sample, frameOptions); } finally { sample.close(); }
      } else if (source instanceof CanvasSource) {
        await source.add(videoTime, 1 / fps, frameOptions);
      }
      requestedFrames++;
      if (encodingError) throw encodingError;
    });
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    if (encodingError) throw encodingError;
    if (encodedFrames !== requestedFrames) throw new Error(`浏览器编码时丢帧，未生成完整的 ${fps} 帧/秒视频。`);
    if (!output.target.buffer) throw new Error("视频生成失败，请重试。");
    return new Blob([output.target.buffer], { type: "video/mp4" });
  } catch (error) {
    if (output.state !== "finalized") await output.cancel().catch(() => undefined);
    throw error;
  } finally { capture.close(); }
}
