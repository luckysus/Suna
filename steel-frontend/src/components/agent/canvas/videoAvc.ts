import type { EncodedPacket } from "mediabunny";

// H.264 Annex A, table A-1. These levels cover the high-frame-rate HD and 4K presets.
const avcLevels = [
  { level: 42, frameLimit: 8_704, rateLimit: 522_240 },
  { level: 50, frameLimit: 22_080, rateLimit: 589_824 },
  { level: 51, frameLimit: 36_864, rateLimit: 983_040 },
  { level: 52, frameLimit: 36_864, rateLimit: 2_073_600 },
  { level: 60, frameLimit: 139_264, rateLimit: 4_177_920 },
  { level: 61, frameLimit: 139_264, rateLimit: 8_355_840 },
  { level: 62, frameLimit: 139_264, rateLimit: 16_711_680 },
];

export function minimumAvcLevel(width: number, height: number, fps: number) {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const match = avcLevels.find(limit => blocks <= limit.frameLimit && blocks * fps <= limit.rateLimit);
  if (!match) throw new Error("所选分辨率和帧率超出 H.264 编码范围。");
  return match.level;
}

/** The encoder can report a lower level even when all requested frames are present. */
export function normalizeAvcLevel(level: number, fps: number) {
  let lengthSize = 0;
  const invalid = () => new Error(`浏览器未生成可用于 ${fps} 帧/秒的 H.264 码流。`);
  const setSpsLevel = (bytes: Uint8Array, offset: number, length: number) => {
    if (length < 4 || offset + length > bytes.length || (bytes[offset] & 31) !== 7) throw invalid();
    const spsLevel = Math.max(bytes[offset + 3], level);
    bytes[offset + 3] = spsLevel;
    return spsLevel;
  };

  return (packet: Pick<EncodedPacket, "data">, metadata?: EncodedVideoChunkMetadata) => {
    if (metadata?.decoderConfig) {
      const config = metadata.decoderConfig;
      const { description } = config;
      if (!description || !config.codec.startsWith("avc1.")) throw invalid();
      const record = ArrayBuffer.isView(description)
        ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength).slice()
        : new Uint8Array(description).slice();
      if (record.length < 7 || record[0] !== 1 || (record[4] & 3) === 2) throw invalid();
      const count = record[5] & 31;
      if (!count) throw invalid();
      let offset = 6;
      for (let i = 0; i < count; i++) {
        if (offset + 2 > record.length) throw invalid();
        const length = record[offset] * 256 + record[offset + 1];
        offset += 2;
        record[3] = Math.max(record[3], setSpsLevel(record, offset, length));
        offset += length;
      }
      if (offset >= record.length) throw invalid();
      lengthSize = (record[4] & 3) + 1;
      const codec = "avc1." + Array.from(record.subarray(1, 4), value => value.toString(16).padStart(2, "0")).join("");
      metadata.decoderConfig = { ...config, codec, description: record };
    }
    const { data } = packet;
    if (!lengthSize || !data.length) throw invalid();
    for (let offset = 0; offset < data.length;) {
      if (offset + lengthSize > data.length) throw invalid();
      let length = 0;
      for (let i = 0; i < lengthSize; i++) length = length * 256 + data[offset++];
      if (!length || offset + length > data.length) throw invalid();
      if ((data[offset] & 31) === 7) setSpsLevel(data, offset, length);
      offset += length;
    }
  };
}
