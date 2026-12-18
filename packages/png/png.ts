// PNG codec shared by packages/mcp-server (icons, textures, mesh maps) and packages/asset-pipeline (generated
// images). Dependency-free apart from node:zlib.

import { deflateSync, inflateSync } from "node:zlib";

function checkSize(w: number, h: number): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 0 || h < 0) throw new RangeError(`invalid size ${w}x${h}`);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function pngChunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC_TABLE[(c ^ out[i]!) & 0xff]! ^ (c >>> 8);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}

/**
 * PNG: 8-bit RGBA (color type 6), no interlace, filter type 0 on every scanline (deterministic), zlib deflateSync
 * level 9, chunks IHDR, IDAT (single), IEND with correct CRC32.
 */
export function encodePng(w: number, h: number, rgba8: Uint8Array): Buffer {
  checkSize(w, h);
  if (w === 0 || h === 0) throw new RangeError("PNG needs a non-empty image");
  if (rgba8.length !== w * h * 4) throw new RangeError(`expected ${w * h * 4} bytes, got ${rgba8.length}`);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = w * 4;
  const raw = Buffer.alloc(h * (stride + 1));
  for (let y = 0; y < h; y++) raw.set(rgba8.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(raw, { level: 9 })), pngChunk("IEND", new Uint8Array(0))]);
}

/** PNG: 8-bit greyscale (color type 0), otherwise as `encodePng` (roughness and metalness maps, ADR-035). */
export function encodePngGray(w: number, h: number, gray8: Uint8Array): Buffer {
  checkSize(w, h);
  if (w === 0 || h === 0) throw new RangeError("PNG needs a non-empty image");
  if (gray8.length !== w * h) throw new RangeError(`expected ${w * h} bytes, got ${gray8.length}`);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 0;
  const raw = Buffer.alloc(h * (w + 1));
  for (let y = 0; y < h; y++) raw.set(gray8.subarray(y * w, (y + 1) * w), y * (w + 1) + 1);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, pngChunk("IHDR", ihdr), pngChunk("IDAT", deflateSync(raw, { level: 9 })), pngChunk("IEND", new Uint8Array(0))]);
}

export interface PngInfo {
  width: number;
  height: number;
  colorType: number;
  bitDepth: number;
  /** Decoded pixels as RGBA8 (only for 8-bit images). */
  rgba?: Uint8Array;
}

/** A small PNG reader: IHDR, IDAT, all five filters, 8-bit grey/grey+alpha/RGB/RGBA, no interlace. */
export function readPng(buf: Uint8Array, decode = true): PngInfo {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let off = 8;
  let info: PngInfo | undefined;
  let interlace = 0;
  const idat: Buffer[] = [];
  while (off + 8 <= b.length) {
    const ln = b.readUInt32BE(off);
    const type = b.toString("latin1", off + 4, off + 8);
    const data = b.subarray(off + 8, off + 8 + ln);
    if (type === "IHDR") {
      info = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), bitDepth: data[8]!, colorType: data[9]! };
      interlace = data[12]!;
    } else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
    off += 12 + ln;
  }
  if (!info) throw new Error("PNG has no IHDR");
  if (!decode || info.bitDepth !== 8 || interlace !== 0) return info;
  const ch = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[info.colorType];
  if (!ch) return info;
  const raw = inflateSync(Buffer.concat(idat));
  const { width: w, height: h } = info;
  const stride = w * ch;
  const px = new Uint8Array(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!;
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[y * stride + x - ch]! : 0;
      const up = y > 0 ? px[(y - 1) * stride + x]! : 0;
      const ul = y > 0 && x >= ch ? px[(y - 1) * stride + x - ch]! : 0;
      let v = src[x]!;
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const p = a + up - ul, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - ul);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : ul;
      }
      px[y * stride + x] = v & 255;
    }
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const s = i * ch;
    if (ch === 1) rgba.set([px[s]!, px[s]!, px[s]!, 255], i * 4);
    else if (ch === 2) rgba.set([px[s]!, px[s]!, px[s]!, px[s + 1]!], i * 4);
    else if (ch === 3) rgba.set([px[s]!, px[s + 1]!, px[s + 2]!, 255], i * 4);
    else rgba.set(px.subarray(s, s + 4), i * 4);
  }
  return { ...info, rgba };
}
