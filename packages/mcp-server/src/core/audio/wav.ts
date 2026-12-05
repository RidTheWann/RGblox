/** RIFF/WAVE files for sfx_build (ADR-014): 16-bit PCM mono out; PCM 8/16/24/32-bit and float 32/64 in. */

export interface DecodedWav {
  sampleRate: number;
  channels: number;
  bits: number;
  float: boolean;
  frames: number;
  /** One Float32Array per channel, samples in [-1, 1]. */
  data: Float32Array[];
}

/** 16-bit PCM mono WAV. Samples outside [-1, 1] are clipped. */
export function encodeWav(x: Float32Array, sampleRate: number): Uint8Array {
  const dataBytes = x.length * 2;
  const buf = new Uint8Array(44 + dataBytes);
  const v = new DataView(buf.buffer);
  const ascii = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i++) buf[off + i] = s.charCodeAt(i);
  };
  ascii(0, "RIFF");
  v.setUint32(4, 36 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  ascii(36, "data");
  v.setUint32(40, dataBytes, true);
  for (let i = 0; i < x.length; i++) {
    const s = Math.max(-1, Math.min(1, x[i]!));
    v.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }
  return buf;
}

/** Parses a WAV file. Throws an Error naming what is wrong with a file it cannot read. */
export function decodeWav(bytes: Uint8Array): DecodedWav {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (off: number): string => String.fromCharCode(bytes[off]!, bytes[off + 1]!, bytes[off + 2]!, bytes[off + 3]!);
  if (bytes.length < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("not a RIFF/WAVE file");
  let off = 12;
  let fmt: { format: number; channels: number; sampleRate: number; bits: number } | undefined;
  let data: { start: number; size: number } | undefined;
  while (off + 8 <= bytes.length) {
    const id = tag(off);
    const size = v.getUint32(off + 4, true);
    const body = off + 8;
    if (id === "fmt ") {
      if (size < 16) throw new Error("fmt chunk too short");
      let format = v.getUint16(body, true);
      if (format === 0xfffe && size >= 40) format = v.getUint16(body + 24, true);
      fmt = { format, channels: v.getUint16(body + 2, true), sampleRate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    } else if (id === "data") {
      data = { start: body, size: Math.min(size, bytes.length - body) };
    }
    off = body + size + (size % 2);
  }
  if (!fmt) throw new Error("missing fmt chunk");
  if (!data) throw new Error("missing data chunk");
  const { format, channels, sampleRate, bits } = fmt;
  const isFloat = format === 3;
  if (format !== 1 && !isFloat) throw new Error(`unsupported WAV encoding ${format} (PCM or IEEE float only)`);
  if (channels < 1) throw new Error("WAV has no channels");
  if (isFloat ? bits !== 32 && bits !== 64 : ![8, 16, 24, 32].includes(bits)) throw new Error(`unsupported bit depth ${bits}`);
  const bytesPer = bits / 8;
  const frames = Math.floor(data.size / (bytesPer * channels));
  const out = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < channels; c++) {
      const p = data.start + (f * channels + c) * bytesPer;
      let s: number;
      if (isFloat) s = bits === 32 ? v.getFloat32(p, true) : v.getFloat64(p, true);
      else if (bits === 8) s = (v.getUint8(p) - 128) / 128;
      else if (bits === 16) s = v.getInt16(p, true) / 32768;
      else if (bits === 24) {
        const u = bytes[p]! | (bytes[p + 1]! << 8) | (bytes[p + 2]! << 16);
        s = ((u << 8) >> 8) / 8388608;
      } else s = v.getInt32(p, true) / 2147483648;
      out[c]![f] = s;
    }
  }
  return { sampleRate, channels, bits, float: isFloat, frames, data: out };
}
