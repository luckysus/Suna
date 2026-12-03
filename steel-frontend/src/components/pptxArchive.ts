// Inspect ZIP metadata before the renderer can inflate any entry.
export function validatePptxArchive(buffer: ArrayBuffer) {
  const view = new DataView(buffer), length = buffer.byteLength;
  if (length > 50 * 1024 * 1024) throw new Error('幻灯片超过50MB预览上限');
  let end = length - 22;
  while (end >= Math.max(0, length - 65557) && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || end < length - 65557) throw new Error('幻灯片压缩结构无效');
  const count = view.getUint16(end + 10, true), size = view.getUint32(end + 12, true), offset = view.getUint32(end + 16, true);
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true) || count > 10000 || offset + size > end) throw new Error('幻灯片压缩结构超出预览范围');
  let cursor = offset, total = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > offset + size || view.getUint32(cursor, true) !== 0x02014b50) throw new Error('幻灯片压缩目录损坏');
    const compressed = view.getUint32(cursor + 20, true), expanded = view.getUint32(cursor + 24, true);
    total += expanded;
    if (view.getUint16(cursor + 8, true) & 1 || total > 128 * 1024 * 1024 || expanded > Math.max(1024 * 1024, compressed * 500)) throw new Error('幻灯片展开大小超过预览上限');
    cursor += 46 + view.getUint16(cursor + 28, true) + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  if (cursor !== offset + size) throw new Error('幻灯片压缩目录不完整');
}
