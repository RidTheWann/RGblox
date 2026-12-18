// Fits a generated image to the asset type's exact output size: centre-crop to the target aspect, then resample.
// "area" averages premultiplied RGBA (no dark fringes around transparent edges); "nearest" keeps pixel art crisp.

export type RgbaImage = { width: number; height: number; rgba: Uint8Array };

/** Output pixel i covers source span [i * scale, (i + 1) * scale); returns (source index, weight) pairs. */
function spans(srcLen: number, dstLen: number): { from: number; weights: number[] }[] {
  const scale = srcLen / dstLen;
  const out: { from: number; weights: number[] }[] = [];
  for (let i = 0; i < dstLen; i++) {
    const start = i * scale;
    const end = (i + 1) * scale;
    const from = Math.floor(start);
    const weights: number[] = [];
    for (let p = from; p < Math.min(srcLen, Math.ceil(end)); p++) weights.push(Math.min(end, p + 1) - Math.max(start, p));
    const total = weights.reduce((a, b) => a + b, 0);
    out.push({ from, weights: weights.map((w) => w / total) });
  }
  return out;
}

function cropBox(width: number, height: number, tw: number, th: number): { x0: number; y0: number; cw: number; ch: number } {
  const target = tw / th;
  if (width / height > target) {
    const cw = Math.max(1, Math.min(width, Math.round(height * target)));
    return { x0: Math.floor((width - cw) / 2), y0: 0, cw, ch: height };
  }
  const ch = Math.max(1, Math.min(height, Math.round(width / target)));
  return { x0: 0, y0: Math.floor((height - ch) / 2), cw: width, ch };
}

export function fitImage(src: RgbaImage, tw: number, th: number, method: "area" | "nearest"): RgbaImage {
  if (!Number.isInteger(tw) || !Number.isInteger(th) || tw < 1 || th < 1) throw new RangeError(`invalid target ${tw}x${th}`);
  if (src.rgba.length !== src.width * src.height * 4) throw new RangeError("rgba length does not match the size");
  const { x0, y0, cw, ch } = cropBox(src.width, src.height, tw, th);
  const out = new Uint8Array(tw * th * 4);

  if (method === "nearest") {
    for (let y = 0; y < th; y++) {
      const sy = y0 + Math.min(ch - 1, Math.floor(((y + 0.5) * ch) / th));
      for (let x = 0; x < tw; x++) {
        const sx = x0 + Math.min(cw - 1, Math.floor(((x + 0.5) * cw) / tw));
        out.set(src.rgba.subarray((sy * src.width + sx) * 4, (sy * src.width + sx) * 4 + 4), (y * tw + x) * 4);
      }
    }
    return { width: tw, height: th, rgba: out };
  }

  // Horizontal pass over the crop into premultiplied floats, then vertical pass.
  const hs = spans(cw, tw);
  const vs = spans(ch, th);
  const mid = new Float32Array(tw * ch * 4);
  for (let y = 0; y < ch; y++) {
    const row = (y0 + y) * src.width;
    for (let x = 0; x < tw; x++) {
      const { from, weights } = hs[x]!;
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < weights.length; k++) {
        const i = (row + x0 + from + k) * 4;
        const w = weights[k]!;
        const al = src.rgba[i + 3]! / 255;
        r += src.rgba[i]! * al * w;
        g += src.rgba[i + 1]! * al * w;
        b += src.rgba[i + 2]! * al * w;
        a += al * w;
      }
      mid.set([r, g, b, a], (y * tw + x) * 4);
    }
  }
  for (let y = 0; y < th; y++) {
    const { from, weights } = vs[y]!;
    for (let x = 0; x < tw; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < weights.length; k++) {
        const i = ((from + k) * tw + x) * 4;
        const w = weights[k]!;
        r += mid[i]! * w;
        g += mid[i + 1]! * w;
        b += mid[i + 2]! * w;
        a += mid[i + 3]! * w;
      }
      const o = (y * tw + x) * 4;
      if (a > 0) {
        out[o] = Math.min(255, Math.round(r / a));
        out[o + 1] = Math.min(255, Math.round(g / a));
        out[o + 2] = Math.min(255, Math.round(b / a));
      }
      out[o + 3] = Math.min(255, Math.round(a * 255));
    }
  }
  return { width: tw, height: th, rgba: out };
}
