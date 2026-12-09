/**
 * The one layout engine of design documents (ADR-037): it places a resolved frame at a viewport the way gui_build
 * compiles it for Roblox (UIListLayout with pixel gaps, UIFlexItem fill, AutomaticSize hug, AnchorPoint/UDim2
 * constraints), so the compiler's UDim math, the design QA and the canvas preview read the same boxes. It is an
 * approximation of Roblox's layout: text is measured from average glyph widths, not from the font.
 */

export type Sizing = number | "hug" | "fill";
export type HConstraint = "left" | "right" | "both" | "center" | "scale";
export type VConstraint = "top" | "bottom" | "both" | "center" | "scale";

export interface LayoutSpec {
  dir: "row" | "column";
  gap: number;
  /** top, right, bottom, left */
  padding: [number, number, number, number];
  align: "start" | "center" | "end" | "space-between";
  cross: "start" | "center" | "end";
  wrap: boolean;
}

export interface TextLook {
  font: string;
  size: number;
  /** Display fonts run wider. */
  display: boolean;
  align: "left" | "center" | "right";
  wrap: boolean;
}

/** The part of a resolved design node the engine reads. */
export interface LayoutNode {
  id: string;
  type: string;
  w: Sizing;
  h: Sizing;
  x: number;
  y: number;
  minW?: number;
  maxW?: number;
  minH?: number;
  maxH?: number;
  /** Distance from the parent's right or bottom edge, in place of x or y (the engine works x and y out). */
  right?: number;
  bottom?: number;
  /** Centred on that axis: x or y was left out under a center constraint. */
  autoX?: boolean;
  autoY?: boolean;
  h_c: HConstraint;
  v_c: VConstraint;
  absolute: boolean;
  visible: boolean;
  layout?: LayoutSpec;
  text?: string;
  textLook?: TextLook;
  children: LayoutNode[];
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutResult {
  boxes: Map<string, Box>;
  /** What does not fit: one entry per node, in tree order. */
  overflow: Array<{ id: string; why: string }>;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;

/** Average advance of one character, in ems (an estimate: no font metrics are read). */
function glyphEm(ch: string): number {
  if (ch === " ") return 0.28;
  if (/[A-Z]/.test(ch)) return 0.64;
  if (/[0-9]/.test(ch)) return 0.56;
  if (/[a-z]/.test(ch)) return /[ilj]/.test(ch) ? 0.26 : /[mw]/.test(ch) ? 0.8 : 0.52;
  return 0.34;
}

/** Width and height of a text at its look, wrapped at `maxW` when the look wraps. `scale` lengthens the text. */
export function measureText(text: string, look: TextLook, scale = 1, maxW?: number): [number, number] {
  const em = [...text].reduce((a, ch) => a + glyphEm(ch), 0) * (look.display ? 1.06 : 1);
  const width = em * look.size * scale;
  const line = look.size * 1.2;
  if (look.wrap && maxW !== undefined && maxW > 0 && width > maxW) return [maxW, Math.ceil(width / maxW) * line];
  return [width, line];
}

/** Room a button or text field keeps around its own text: vertical, horizontal (the compiler's UIPadding). */
export const TEXT_PAD: [number, number] = [8, 16];

const clampSize = (v: number, min?: number, max?: number): number => Math.max(min ?? 0, Math.min(max ?? Infinity, v));

interface Ctx {
  scale: number;
  boxes: Map<string, Box>;
  overflow: Array<{ id: string; why: string }>;
  /** Design-pass boxes (relative to the parent), for constraint math at other viewports. */
  design?: Map<string, Box>;
}

/** The size a node asks for on its own (hug), given the width it may wrap at. */
function intrinsic(n: LayoutNode, ctx: Ctx, maxW?: number): [number, number] {
  if (n.type === "text" || ((n.type === "button" || n.type === "input") && n.text && n.children.length === 0)) {
    const look = n.textLook ?? { font: "body", size: 14, display: false, align: "left", wrap: false };
    const [tw, th] = measureText(n.text ?? "", look, ctx.scale, maxW);
    const [pv, ph] = n.type === "text" ? [0, 0] : TEXT_PAD;
    return [tw + ph * 2, th + pv * 2];
  }
  if (n.type === "icon" || n.type === "image") return [24, 24];
  const flow = n.children.filter((c) => c.visible && !c.absolute);
  if (n.layout) {
    const L = n.layout;
    const row = L.dir === "row";
    const [t, r, b, l] = L.padding;
    // A wrapping row with a known width breaks into lines as the layout pass does: its height is every line.
    const room = row && L.wrap && maxW !== undefined ? maxW - l - r : Infinity;
    let main = 0;
    let cross = 0;
    let run = 0;
    let line = 0;
    let count = 0;
    for (const c of flow) {
      const [cw, ch] = childBase(c, ctx);
      const m = row ? cw : ch;
      if (count > 0 && run + L.gap + m > room + 0.5) {
        cross += line + L.gap;
        run = 0;
        line = 0;
        count = 0;
      }
      run += (count > 0 ? L.gap : 0) + m;
      count += 1;
      main = Math.max(main, run);
      line = Math.max(line, row ? ch : cw);
    }
    cross += line;
    return row ? [main + l + r, cross + t + b] : [cross + l + r, main + t + b];
  }
  let w = 0;
  let h = 0;
  for (const c of n.children.filter((c) => c.visible)) {
    const [cw, ch] = childBase(c, ctx);
    w = Math.max(w, c.x + cw);
    h = Math.max(h, c.y + ch);
  }
  return [w, h];
}

/** A child's size before free space is shared: fixed as given, hug as measured, fill as nothing. */
function childBase(c: LayoutNode, ctx: Ctx): [number, number] {
  const fixedW = typeof c.w === "number" ? c.w : undefined;
  const hug: [number, number] = c.w === "hug" || c.h === "hug" ? intrinsic(c, ctx, fixedW) : [0, 0];
  const w = typeof c.w === "number" ? c.w : c.w === "hug" ? hug[0] : 0;
  const h = typeof c.h === "number" ? c.h : c.h === "hug" ? hug[1] : 0;
  return [clampSize(w, c.minW, c.maxW), clampSize(h, c.minH, c.maxH)];
}

/** One axis of a child outside a layout: its offset and size from its constraint, at the parent's actual size. */
function constrain(c: HConstraint | VConstraint, pos: number, size: number, designSize: number, parentDesign: number, parent: number, stretch: boolean): [number, number] {
  if (c === "both" || stretch) return [pos, Math.max(0, parent - (parentDesign - size))];
  if (c === "scale" && parentDesign > 0) return [(pos / parentDesign) * parent, (designSize / parentDesign) * parent];
  if (c === "right" || c === "bottom") return [parent - (parentDesign - pos - designSize) - size, size];
  if (c === "center") return [parent / 2 + (pos + designSize / 2 - parentDesign / 2) - size / 2, size];
  return [pos, size];
}

function place(n: LayoutNode, box: Box, ctx: Ctx): void {
  ctx.boxes.set(n.id, box);
  // Text that cannot fit its box: wider than a one-line box, or taller than a wrapping one.
  if (n.text && n.textLook && (n.type === "text" || n.children.length === 0) && n.w !== "hug") {
    const inner = n.type === "text" ? box.w : box.w - TEXT_PAD[1] * 2;
    const [tw, th] = measureText(n.text, n.textLook, ctx.scale, inner);
    if (!n.textLook.wrap && tw > inner + 0.5) ctx.overflow.push({ id: n.id, why: `text needs ${r1(tw)}px, has ${r1(inner)}px` });
    else if (n.textLook.wrap && n.h !== "hug" && th > box.h + 0.5) ctx.overflow.push({ id: n.id, why: `wrapped text needs ${r1(th)}px of height, has ${r1(box.h)}px` });
  }
  const visible = n.children.filter((c) => c.visible);
  const designParent = ctx.design?.get(n.id);
  // Children outside the flow: by constraint, against this node's own box.
  for (const c of visible.filter((c) => c.absolute || !n.layout)) {
    const [bw, bh] = childBase(c, ctx);
    const d = ctx.design?.get(c.id);
    const pw = designParent?.w ?? box.w;
    const ph = designParent?.h ?? box.h;
    const dw = d?.w ?? (c.w === "fill" ? Math.max(0, pw - c.x - (c.right ?? c.x)) : bw);
    const dh = d?.h ?? (c.h === "fill" ? Math.max(0, ph - c.y - (c.bottom ?? c.y)) : bh);
    // Where the node sits at the design size: as given, from the far edge, or centred.
    const dx = d?.x ?? (c.right !== undefined && c.w !== "fill" ? pw - c.right - dw : c.autoX ? (pw - dw) / 2 : c.x);
    const dy = d?.y ?? (c.bottom !== undefined && c.h !== "fill" ? ph - c.bottom - dh : c.autoY ? (ph - dh) / 2 : c.y);
    const [x, w] = constrain(c.h_c, dx, c.w === "hug" ? bw : dw, dw, pw, box.w, c.w === "fill");
    const [y, h] = constrain(c.v_c, dy, c.h === "hug" ? bh : dh, dh, ph, box.h, c.h === "fill");
    place(c, { x: box.x + x, y: box.y + y, w: clampSize(w, c.minW, c.maxW), h: clampSize(h, c.minH, c.maxH) }, ctx);
  }
  if (!n.layout) return;
  const L = n.layout;
  const row = L.dir === "row";
  const [pt, pr, pb, pl] = L.padding;
  const content: Box = { x: box.x + pl, y: box.y + pt, w: Math.max(0, box.w - pl - pr), h: Math.max(0, box.h - pt - pb) };
  const flow = visible.filter((c) => !c.absolute);
  const mainOf = (b: [number, number]) => (row ? b[0] : b[1]);
  const crossOf = (b: [number, number]) => (row ? b[1] : b[0]);
  const contentMain = row ? content.w : content.h;
  const contentCross = row ? content.h : content.w;
  // Lines: one, or as many as wrapping needs.
  const lines: LayoutNode[][] = [[]];
  let run = 0;
  for (const c of flow) {
    const m = mainOf(childBase(c, ctx));
    const line = lines[lines.length - 1]!;
    if (L.wrap && line.length > 0 && run + L.gap + m > contentMain + 0.5) {
      lines.push([c]);
      run = m;
    } else {
      run += (line.length > 0 ? L.gap : 0) + m;
      line.push(c);
    }
  }
  let crossAt = 0;
  for (const line of lines) {
    const fills = line.filter((c) => (row ? c.w : c.h) === "fill");
    // Fill items share everything the fixed and hug items leave; their minimum size is applied after the share.
    const fixedMain = line.reduce((a, c) => a + ((row ? c.w : c.h) === "fill" ? 0 : mainOf(childBase(c, ctx))), 0);
    const gaps = L.gap * Math.max(0, line.length - 1);
    const free = contentMain - fixedMain - gaps;
    if (free < -0.5 && fills.length === 0 && !(n.type === "scroll")) ctx.overflow.push({ id: n.id, why: `items need ${r1(fixedMain + gaps)}px, has ${r1(contentMain)}px` });
    const share = fills.length > 0 ? Math.max(0, free) / fills.length : 0;
    const sizes = line.map((c): [number, number] => {
      const base = childBase(c, ctx);
      const main = (row ? c.w : c.h) === "fill" ? share : mainOf(base);
      const crossFill = (row ? c.h : c.w) === "fill";
      const lineCross = lines.length > 1 ? Math.max(...line.map((o) => crossOf(childBase(o, ctx)))) : contentCross;
      const cross = crossFill ? lineCross : crossOf(base);
      const w = clampSize(row ? main : cross, c.minW, c.maxW);
      const h = clampSize(row ? cross : main, c.minH, c.maxH);
      return [w, h];
    });
    const used = sizes.reduce((a, s) => a + mainOf(s), 0) + gaps;
    let gap = L.gap;
    let at = 0;
    if (fills.length === 0 && free > 0) {
      if (L.align === "center") at = (contentMain - used) / 2;
      else if (L.align === "end") at = contentMain - used;
      else if (L.align === "space-between" && line.length > 1) gap = L.gap + (contentMain - used) / (line.length - 1);
    }
    const lineCross = lines.length > 1 ? Math.max(...sizes.map(crossOf)) : contentCross;
    line.forEach((c, i) => {
      const s = sizes[i]!;
      const off = L.cross === "center" ? (lineCross - crossOf(s)) / 2 : L.cross === "end" ? lineCross - crossOf(s) : 0;
      const bx = row ? content.x + at : content.x + crossAt + off;
      const by = row ? content.y + crossAt + off : content.y + at;
      place(c, { x: bx, y: by, w: s[0], h: s[1] }, ctx);
      at += mainOf(s) + gap;
    });
    crossAt += lineCross + L.gap;
  }
}

/** Boxes relative to each node's parent, for the compiler's UDim math and the constraint pass. */
function relative(root: LayoutNode, abs: Map<string, Box>): Map<string, Box> {
  const out = new Map<string, Box>();
  const walk = (n: LayoutNode, parent: Box) => {
    const b = abs.get(n.id);
    if (!b) return;
    out.set(n.id, { x: b.x - parent.x, y: b.y - parent.y, w: b.w, h: b.h });
    for (const c of n.children) walk(c, b);
  };
  walk(root, { x: 0, y: 0, w: 0, h: 0 });
  return out;
}

/**
 * Lays a frame out at `viewport`. The frame was drawn at `designSize`: children outside layouts keep their
 * constraints against that size. `textScale` lengthens every text (1.35 for the localisation check).
 */
export function layoutFrame(root: LayoutNode, viewport: [number, number], designSize: [number, number], textScale = 1): LayoutResult & { design: Map<string, Box> } {
  const designCtx: Ctx = { scale: 1, boxes: new Map(), overflow: [] };
  place(root, { x: 0, y: 0, w: designSize[0], h: designSize[1] }, designCtx);
  const design = relative(root, designCtx.boxes);
  if (viewport[0] === designSize[0] && viewport[1] === designSize[1] && textScale === 1) return { boxes: designCtx.boxes, overflow: designCtx.overflow, design };
  const ctx: Ctx = { scale: textScale, boxes: new Map(), overflow: [], design };
  place(root, { x: 0, y: 0, w: viewport[0], h: viewport[1] }, ctx);
  // Anything that leaves the screen does not fit either, except the content of a scroll, which scrolls into view.
  const scrolled = new Set<string>();
  const under = (n: LayoutNode, inScroll: boolean): void => {
    if (inScroll) scrolled.add(n.id);
    for (const c of n.children) under(c, inScroll || n.type === "scroll");
  };
  under(root, false);
  for (const [id, b] of ctx.boxes) {
    if (id === root.id || scrolled.has(id)) continue;
    if (b.x < -0.5 || b.y < -0.5 || b.x + b.w > viewport[0] + 0.5 || b.y + b.h > viewport[1] + 0.5) {
      if (!ctx.overflow.some((o) => o.id === id)) ctx.overflow.push({ id, why: `off screen at ${viewport[0]}x${viewport[1]}` });
    }
  }
  return { boxes: ctx.boxes, overflow: ctx.overflow, design };
}
