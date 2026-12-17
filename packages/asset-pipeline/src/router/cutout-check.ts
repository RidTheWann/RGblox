// Module 3: post-generation transparency check for transparent-background types (cutout_ui). A failure means the
// provider returned something unusable (opaque full-bleed art, an empty canvas, a subject cut off at the edge), so
// the verdict carries refundable: true and the job layer releases the credit reservation instead of committing it.

// Reuses RGblox's PNG reader (8-bit grey, grey+alpha, RGB, RGBA; no interlace) rather than a second decoder.
import { readPng } from "../../../mcp-server/src/core/hifi-mesh.ts";

/** Alpha below this counts as transparent background. */
export const ALPHA_CLEAR = 16;
/** At least this share of the canvas must be transparent background. */
export const MIN_TRANSPARENT_RATIO = 0.05;
/** At least this share must be visible subject, or the image is treated as empty. */
export const MIN_SUBJECT_RATIO = 0.02;
/** At most this share of the outermost pixel ring may be visible: the whole subject must sit inside the frame. */
export const MAX_EDGE_COVERAGE = 0.03;

export type CutoutMetrics = {
  width: number;
  height: number;
  transparentRatio: number;
  subjectRatio: number;
  edgeCoverage: number;
};

export type CutoutFailure =
  | "not_png"
  | "unsupported_png"
  | "no_alpha_channel"
  | "opaque_background"
  | "empty_image"
  | "subject_touches_edge";

export type CutoutVerdict =
  | { ok: true; metrics: CutoutMetrics }
  | { ok: false; reason: CutoutFailure; refundable: true; metrics: CutoutMetrics | null };

const fail = (reason: CutoutFailure, metrics: CutoutMetrics | null = null): CutoutVerdict => ({
  ok: false,
  reason,
  refundable: true,
  metrics,
});

/** Checks decoded RGBA8 pixels. */
export function verifyCutoutPixels(width: number, height: number, rgba: Uint8Array): CutoutVerdict {
  if (width < 1 || height < 1 || rgba.length !== width * height * 4) return fail("unsupported_png");
  let clear = 0;
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < ALPHA_CLEAR) clear++;

  let ring = 0;
  let ringVisible = 0;
  const visibleAt = (x: number, y: number): void => {
    ring++;
    if (rgba[(y * width + x) * 4 + 3]! >= ALPHA_CLEAR) ringVisible++;
  };
  for (let x = 0; x < width; x++) {
    visibleAt(x, 0);
    if (height > 1) visibleAt(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    visibleAt(0, y);
    if (width > 1) visibleAt(width - 1, y);
  }

  const total = width * height;
  const metrics: CutoutMetrics = {
    width,
    height,
    transparentRatio: clear / total,
    subjectRatio: (total - clear) / total,
    edgeCoverage: ringVisible / ring,
  };
  if (metrics.transparentRatio < MIN_TRANSPARENT_RATIO) return fail("opaque_background", metrics);
  if (metrics.subjectRatio < MIN_SUBJECT_RATIO) return fail("empty_image", metrics);
  if (metrics.edgeCoverage > MAX_EDGE_COVERAGE) return fail("subject_touches_edge", metrics);
  return { ok: true, metrics };
}

/** Checks a PNG as returned by the image provider or the background-removal step. */
export function verifyCutoutPng(png: Uint8Array): CutoutVerdict {
  let info: ReturnType<typeof readPng>;
  try {
    info = readPng(png);
  } catch {
    return fail("not_png");
  }
  // Colour types 0 (grey) and 2 (RGB) carry no alpha channel. A tRNS colour key is not honoured by the reader, and
  // providers that support transparency emit RGBA, so such images are treated as opaque.
  if (info.colorType === 0 || info.colorType === 2) return fail("no_alpha_channel");
  if (info.rgba === undefined) return fail("unsupported_png"); // palette, 16-bit or interlaced
  return verifyCutoutPixels(info.width, info.height, info.rgba);
}
