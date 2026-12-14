import { toRgba8, type Image } from "./raster.ts";

// Look metrics (ADR-019): the measurements behind docs/research/2026-12-07-forgegui-icons.md, as RGblox's own code,
// so tests can hold the offline renderer (`icon-render.ts`) to the measured bands. Pixels are read as an 8-bit PNG would store them.

export interface LookMetrics {
  /** Longer side of the subject's box (alpha >= 128), as a share of the canvas side. */
  longSide: number;
  /** Centre of that box minus the canvas centre, as shares of the canvas (x right, y down). */
  offset: [number, number];
  /** Anti-aliased pixels (alpha 9..249) per pixel of opaque edge: about 1 for a crisp edge. */
  edge: number;
  /** Share of the canvas with alpha above 8 more than 6 px outside the subject: shadows, glows, residue. */
  halo: number;
  /** Mean luminance 1-2 px inside the edge over the interior's (12 px and deeper); an outline reads well below 1. */
  ring: number;
  /** Share of that outer ring darker than luminance 0.12. */
  ringDark: number;
  /** Over the subject 4 px and deeper: luminance spread, mean saturation, share of near-white specular pixels. */
  lumStd: number;
  sat: number;
  specular: number;
  /** Where the specular pixels sit, from the subject's top (0) to its bottom (1). */
  specularY: number | undefined;
  /** Direction the light comes from, by the luminance gradient (degrees; 0 = right, 90 = up). */
  lightFrom: number | undefined;
}

/** Keeps a pixel when it and its 4 neighbours (8 with `square`) are set; outside the canvas counts as unset. */
function erode(m: Uint8Array, w: number, h: number, square: boolean): Uint8Array {
  const out = new Uint8Array(w * h);
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < w && y < h ? m[y * w + x]! : 0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!m[y * w + x] || !at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1)) continue;
      if (square && (!at(x - 1, y - 1) || !at(x + 1, y - 1) || !at(x - 1, y + 1) || !at(x + 1, y + 1))) continue;
      out[y * w + x] = 1;
    }
  }
  return out;
}

function dilate4(m: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (m[i] || (x > 0 && m[i - 1]) || (x < w - 1 && m[i + 1]) || (y > 0 && m[i - w]) || (y < h - 1 && m[i + w])) out[i] = 1;
    }
  }
  return out;
}

/** Octagonal distance from outside, in px (1 on the edge), capped at max + 1. */
function depthInside(m: Uint8Array, w: number, h: number, max: number): Uint8Array {
  const d = new Uint8Array(w * h);
  let cur: Uint8Array = m;
  for (let i = 1; i <= max; i++) {
    let any = false;
    for (let k = 0; k < cur.length; k++) {
      if (cur[k]) {
        d[k] = i;
        any = true;
      }
    }
    if (!any) return d;
    cur = erode(cur, w, h, i % 2 === 0);
  }
  for (let k = 0; k < cur.length; k++) if (cur[k]) d[k] = max + 1;
  return d;
}

export function lookMetrics(img: Image): LookMetrics {
  const { w, h } = img;
  const px = toRgba8(img);
  const n = w * h;
  const alpha = new Uint8Array(n);
  const L = new Float64Array(n);
  const S = new Float64Array(n);
  const V = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const r = px[i * 4]! / 255;
    const g = px[i * 4 + 1]! / 255;
    const b = px[i * 4 + 2]! / 255;
    alpha[i] = px[i * 4 + 3]!;
    L[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    V[i] = mx;
    S[i] = mx > 0 ? (mx - mn) / mx : 0;
  }
  const solid = new Uint8Array(n);
  const opaque = new Uint8Array(n);
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (alpha[i]! >= 250) opaque[i] = 1;
      if (alpha[i]! < 128) continue;
      solid[i] = 1;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) throw new Error("the image has no opaque subject");
  const longSide = Math.max((x1 - x0 + 1) / w, (y1 - y0 + 1) / h);
  const offset: [number, number] = [(x0 - (w - 1 - x1)) / 2 / w, (y0 - (h - 1 - y1)) / 2 / h];

  const inner = erode(opaque, w, h, false);
  let boundary = 0;
  let semi = 0;
  for (let i = 0; i < n; i++) {
    if (opaque[i] && !inner[i]) boundary++;
    if (alpha[i]! > 8 && alpha[i]! < 250) semi++;
  }
  const edge = semi / Math.max(boundary, 1);

  let grow: Uint8Array = solid;
  for (let k = 0; k < 6; k++) grow = dilate4(grow, w, h);
  let faint = 0;
  for (let i = 0; i < n; i++) if (alpha[i]! > 8 && !grow[i]) faint++;
  const halo = faint / n;

  const depth = depthInside(opaque, w, h, 40);
  let ringSum = 0;
  let ringN = 0;
  let ringDarkN = 0;
  let inSum = 0;
  let inN = 0;
  let m = 0;
  let mean = 0;
  let sq = 0;
  let sat = 0;
  let spec = 0;
  let specY = 0;
  let my0 = h;
  let my1 = -1;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const d = depth[i]!;
    if (d >= 1 && d <= 2) {
      ringSum += L[i]!;
      ringN++;
      if (L[i]! < 0.12) ringDarkN++;
    }
    if (d >= 12) {
      inSum += L[i]!;
      inN++;
    }
    if (d < 4) continue;
    const y = Math.floor(i / w);
    m++;
    mean += L[i]!;
    sq += L[i]! * L[i]!;
    sat += S[i]!;
    cx += i % w;
    cy += y;
    my0 = Math.min(my0, y);
    my1 = Math.max(my1, y);
    if (V[i]! > 0.92 && S[i]! < 0.2) {
      spec++;
      specY += y;
    }
  }
  const ring = inN > 0 && ringN > 0 ? ringSum / ringN / Math.max(inSum / inN, 1e-6) : Number.NaN;
  const ringDark = ringN > 0 ? ringDarkN / ringN : 0;
  const lmean = m > 0 ? mean / m : 0;
  const lumStd = m > 0 ? Math.sqrt(Math.max(sq / m - lmean * lmean, 0)) : 0;

  // Light direction: the luminance gradient over the subject, normalised per axis.
  let lightFrom: number | undefined;
  if (m >= 50) {
    cx /= m;
    cy /= m;
    let gx = 0;
    let gy = 0;
    let ax = 0;
    let ay = 0;
    for (let i = 0; i < n; i++) {
      if (depth[i]! < 4) continue;
      const dx = (i % w) - cx;
      const dy = -(Math.floor(i / w) - cy);
      const wv = L[i]! - lmean;
      gx += wv * dx;
      gy += wv * dy;
      ax += Math.abs(dx) * Math.abs(wv);
      ay += Math.abs(dy) * Math.abs(wv);
    }
    if (ax > 0 && ay > 0) lightFrom = (Math.atan2(gy / ay, gx / ax) * 180) / Math.PI;
  }
  return {
    longSide,
    offset,
    edge,
    halo,
    ring,
    ringDark,
    lumStd,
    sat: m > 0 ? sat / m : 0,
    specular: m > 0 ? spec / m : 0,
    specularY: spec > 0 ? (specY / spec - my0) / Math.max(my1 - my0, 1) : undefined,
    lightFrom,
  };
}
