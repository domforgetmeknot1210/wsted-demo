// A plain zip file, made in the browser without a library. Photos are already compressed, so files are only packed together.
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry { name: string; bytes: Uint8Array<ArrayBuffer> }

export function zip(entries: ZipEntry[]): Blob {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const index: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const { name, bytes } of entries) {
    const n = new TextEncoder().encode(name);
    // Shared by both headers: version 2.0, UTF-8 names, not compressed, January 1, 1980, check value, sizes, name length.
    const common = new DataView(new ArrayBuffer(26));
    common.setUint16(0, 20, true); common.setUint16(2, 0x0800, true); common.setUint16(8, 0x21, true);
    common.setUint32(10, crc32(bytes), true); common.setUint32(14, bytes.length, true); common.setUint32(18, bytes.length, true);
    common.setUint16(22, n.length, true);
    const info = new Uint8Array(common.buffer);
    parts.push(new Uint8Array([0x50, 0x4b, 3, 4]), info, n, bytes);
    const where = new DataView(new ArrayBuffer(14));
    where.setUint32(10, offset, true);
    index.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), info, new Uint8Array(where.buffer), n);
    offset += 30 + n.length + bytes.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, index.reduce((s, x) => s + x.length, 0), true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...index, new Uint8Array(end.buffer)], { type: 'application/zip' });
}
