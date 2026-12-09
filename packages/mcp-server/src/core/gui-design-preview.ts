/**
 * The offline canvas preview of a design document (ADR-037): one self-contained HTML file (no network, no scripts
 * from elsewhere) that draws every frame in every mode at the viewports it serves, from the same layout engine the
 * compiler and QA use, with an inspect panel and a contact sheet. It is an approximation of Roblox: fonts are the
 * browser's and text widths are estimates, so Studio stays the judge.
 */
import { VIEWPORT_PRESETS } from "./gui.ts";
import { drawList, resolveDesign, TEXT_EXPANSION, type DrawItem, type LoadedDesign } from "./gui-design.ts";
import { ICONS } from "./icons.ts";

interface PreviewFrame {
  id: string;
  name: string;
  screen: string;
  view: string;
  role: string;
  viewports: Array<{ key: string; size: [number, number] }>;
}

export interface PreviewData {
  name: string;
  modes: string[];
  frames: PreviewFrame[];
  /** mode -> frame -> viewport key ("phone", "phone@135") -> draw list. */
  draws: Record<string, Record<string, Record<string, { items: DrawItem[]; overflow: string[] }>>>;
  icons: Record<string, { kind: string; layers: unknown; colors?: unknown }>;
}

export function designPreviewData(reg: LoadedDesign): PreviewData {
  const data: PreviewData = { name: reg.doc.name, modes: reg.modes.map(([m]) => m), frames: [], draws: {}, icons: {} };
  const used = new Set<string>();
  for (const [mode] of reg.modes) {
    const res = resolveDesign(reg, mode);
    const perFrame: PreviewData["draws"][string] = {};
    for (const f of res.frames) {
      const vps: Array<{ key: string; size: [number, number] }> = f.serves.map((d) => ({ key: d, size: [...VIEWPORT_PRESETS[d]] as [number, number] }));
      if (!vps.some((v) => v.size[0] === f.frame.size[0] && v.size[1] === f.frame.size[1])) vps.unshift({ key: "design", size: f.frame.size });
      if (data.frames.length < res.frames.length) {
        data.frames.push({ id: f.frame.id, name: f.name, screen: f.frame.screen, view: f.frame.view ?? "main", role: f.frame.role, viewports: vps });
      }
      const out: Record<string, { items: DrawItem[]; overflow: string[] }> = {};
      for (const v of vps) {
        out[v.key] = drawList(f, v.size);
        out[`${v.key}@135`] = drawList(f, v.size, TEXT_EXPANSION);
        for (const it of out[v.key]!.items) if (it.icon) used.add(it.icon);
      }
      perFrame[f.frame.id] = out;
    }
    data.draws[mode] = perFrame;
  }
  for (const name of [...used].sort()) {
    const def = ICONS[name];
    if (def) data.icons[name] = { kind: def.kind, layers: def.layers, ...(def.colors ? { colors: def.colors } : {}) };
  }
  return data;
}

/** The preview page; `data` is embedded as JSON (with "<" escaped, so no text in it can end the script). */
export function designPreviewHtml(data: PreviewData): string {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(data.name)} - design preview</title>
<style>
  :root { color-scheme: dark; font-family: system-ui, sans-serif; }
  body { margin: 0; background: #15171c; color: #e7e9ee; }
  header { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; padding: 10px 16px; background: #1d2027; border-bottom: 1px solid #2c3039; }
  header h1 { font-size: 16px; margin: 0 12px 0 0; }
  .note { font-size: 12px; color: #f2c46b; }
  label { font-size: 13px; display: flex; gap: 6px; align-items: center; }
  select, button { background: #262a33; color: inherit; border: 1px solid #3a3f4b; border-radius: 6px; padding: 4px 8px; font: inherit; font-size: 13px; }
  main { display: flex; gap: 16px; padding: 16px; align-items: flex-start; }
  #stage { flex: 1; min-width: 0; }
  #stage canvas { display: block; max-width: 100%; height: auto; background: #3b4250; border-radius: 4px; cursor: crosshair; }
  #inspect { width: 300px; flex: none; background: #1d2027; border: 1px solid #2c3039; border-radius: 8px; padding: 12px; font-size: 12px; }
  #inspect pre { white-space: pre-wrap; word-break: break-word; margin: 0; font-family: ui-monospace, monospace; }
  #overflow { color: #ff8f8f; font-size: 12px; margin-top: 8px; }
  #sheet { display: grid; grid-template-columns: repeat(auto-fill, minmax(860px, 1fr)); gap: 16px; padding: 16px; }
  #sheet figure { margin: 0; background: #1d2027; border: 1px solid #2c3039; border-radius: 8px; padding: 8px; }
  #sheet figcaption { font-size: 12px; margin-bottom: 6px; color: #b8bdc9; }
  #sheet canvas { width: 100%; height: auto; display: block; background: #3b4250; border-radius: 4px; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(data.name)}</h1>
  <label>Mode <select id="mode"></select></label>
  <label>Frame <select id="frame"></select></label>
  <label>Viewport <select id="vp"></select></label>
  <label><input type="checkbox" id="long"> Text +35%</label>
  <button id="toggle">Contact sheet</button>
  <span class="note">Approximation: browser fonts and estimated text widths, not Roblox rendering. Check in Studio.</span>
</header>
<main id="single">
  <div id="stage"><canvas id="canvas"></canvas><div id="overflow"></div></div>
  <aside id="inspect"><pre id="info">Click a node to inspect it.</pre></aside>
</main>
<div id="sheet" class="hidden"></div>
<script>
const DATA = ${json};
const $ = (id) => document.getElementById(id);
const state = { mode: DATA.modes[0], frame: DATA.frames[0].id, vp: null, long: false, sheet: false, hit: null };
const FONTS = { display: "700 {s}px system-ui, sans-serif", body: "500 {s}px system-ui, sans-serif" };

function rgba(hex, transparency) {
  const n = parseInt(hex.slice(1), 16);
  return "rgba(" + (n >> 16 & 255) + "," + (n >> 8 & 255) + "," + (n & 255) + "," + (1 - (transparency || 0)) + ")";
}
function rounded(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function iconColor(def, role, ink) {
  if (def.kind === "system") return ink || "#ffffff";
  return (def.colors && def.colors[role]) || ink || "#ffffff";
}
function shapePath(ctx, s) {
  ctx.beginPath();
  if (s.k === "circle") ctx.arc(s.c[0], s.c[1], s.r, 0, Math.PI * 2);
  else if (s.k === "rect") { rounded(ctx, s.x, s.y, s.w, s.h, s.r); }
  else if (s.k === "bar") {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    ctx.save(); ctx.translate((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2); ctx.rotate(ang);
    rounded(ctx, -(len + s.w) / 2, -s.w / 2, len + s.w, s.w, s.w / 2); ctx.restore();
  } else if (s.k === "diamond") {
    const side = s.d * Math.SQRT2;
    ctx.save(); ctx.translate(s.c[0], s.c[1]); ctx.rotate(Math.PI / 4);
    rounded(ctx, -side / 2, -side / 2, side, side, s.r); ctx.restore();
  } else if (s.k === "poly") { s.pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); }
}
function centre(s) {
  if (s.k === "circle" || s.k === "diamond") return s.c;
  if (s.k === "rect") return [s.x + s.w / 2, s.y + s.h / 2];
  if (s.k === "bar") return [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
  return [12, 12];
}
function drawIcon(ctx, it) {
  const def = DATA.icons[it.icon];
  if (!def) return;
  const side = Math.min(it.w, it.h), k = side / 24;
  ctx.save();
  ctx.translate(it.x + (it.w - side) / 2, it.y + (it.h - side) / 2);
  ctx.scale(k, k);
  for (const l of def.layers) {
    ctx.save();
    if (l.half !== undefined) {
      const c = centre(l.shape), a = l.half * Math.PI / 180;
      ctx.beginPath();
      ctx.translate(c[0], c[1]); ctx.rotate(a); ctx.rect(0, -48, 48, 96); ctx.rotate(-a); ctx.translate(-c[0], -c[1]);
      ctx.clip();
    }
    ctx.fillStyle = l.role === "knock" ? (it.surface || "#1b1f27") : iconColor(def, l.role, it.ink);
    shapePath(ctx, l.shape);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
function wrapLines(ctx, text, maxW) {
  const words = text.split(/\\s+/), lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function drawText(ctx, it) {
  if (!it.text) return;
  const pad = it.type === "text" ? 0 : 16, padY = it.type === "text" ? 0 : 8;
  ctx.font = FONTS[it.font || "body"].replace("{s}", it.size);
  ctx.fillStyle = it.color || "#ffffff";
  ctx.textBaseline = "middle";
  const x0 = it.x + pad, w = it.w - pad * 2;
  const k = it.stretch || 1;
  const lines = it.wrap ? wrapLines(ctx, it.text, w / k) : [it.text];
  const lh = it.size * 1.2, top = it.y + padY + (it.h - padY * 2 - lh * lines.length) / 2 + lh / 2;
  lines.forEach((ln, i) => {
    ctx.textAlign = it.align === "center" ? "center" : it.align === "right" ? "right" : "left";
    const x = it.align === "center" ? x0 + w / 2 : it.align === "right" ? x0 + w : x0;
    ctx.save(); ctx.translate(x, top + i * lh); ctx.scale(k, 1); ctx.fillText(ln, 0, 0); ctx.restore();
  });
}
function draw(canvas, list, size, scale, hit) {
  canvas.width = Math.round(size[0] * scale);
  canvas.height = Math.round(size[1] * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  // A neutral stand-in for the 3D world behind the GUI.
  const g = ctx.createLinearGradient(0, 0, 0, size[1]);
  g.addColorStop(0, "#7d8ea8"); g.addColorStop(1, "#4b5568");
  ctx.fillStyle = g; ctx.fillRect(0, 0, size[0], size[1]);
  const clips = [];
  for (const it of list.items) {
    while (clips.length && clips[clips.length - 1] >= it.depth) { ctx.restore(); clips.pop(); }
    if (it.shadow) {
      ctx.save();
      ctx.shadowColor = rgba(it.shadow[0], it.shadow[1]);
      ctx.shadowBlur = it.shadow[2]; ctx.shadowOffsetX = it.shadow[3] * scale; ctx.shadowOffsetY = it.shadow[4] * scale;
      ctx.fillStyle = it.fill ? rgba(it.fill, it.alpha) : "rgba(0,0,0,0.01)";
      rounded(ctx, it.x, it.y, it.w, it.h, it.radius); ctx.fill();
      ctx.restore();
    }
    if (it.fill && (it.alpha || 0) < 1) { ctx.fillStyle = rgba(it.fill, it.alpha); rounded(ctx, it.x, it.y, it.w, it.h, it.radius); ctx.fill(); }
    if (it.stroke) {
      const sw = it.stroke[1];
      ctx.strokeStyle = rgba(it.stroke[0], it.stroke[2]); ctx.lineWidth = sw;
      rounded(ctx, it.x - sw / 2, it.y - sw / 2, it.w + sw, it.h + sw, (it.radius || 0) + sw / 2); ctx.stroke();
    }
    if (it.icon) drawIcon(ctx, it);
    drawText(ctx, it);
    if (it.clip) { ctx.save(); rounded(ctx, it.x, it.y, it.w, it.h, it.radius); ctx.clip(); clips.push(it.depth); }
  }
  while (clips.length) { ctx.restore(); clips.pop(); }
  if (hit) {
    ctx.strokeStyle = "#4fd1ff"; ctx.lineWidth = 2 / scale; ctx.setLineDash([6 / scale, 4 / scale]);
    ctx.strokeRect(hit.x, hit.y, hit.w, hit.h);
  }
}
function frameOf(id) { return DATA.frames.find((f) => f.id === id); }
function listFor(mode, frameId, vpKey, long) { return DATA.draws[mode][frameId][vpKey + (long ? "@135" : "")]; }
function fill(sel, values, current) {
  sel.innerHTML = "";
  for (const [v, t] of values) { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.appendChild(o); }
  sel.value = current;
}
function render() {
  const f = frameOf(state.frame);
  if (!state.vp || !f.viewports.some((v) => v.key === state.vp)) state.vp = f.viewports[f.viewports.length - 1].key;
  fill($("mode"), DATA.modes.map((m) => [m, m]), state.mode);
  fill($("frame"), DATA.frames.map((x) => [x.id, x.screen + " / " + x.id + " (" + x.role + ")"]), state.frame);
  fill($("vp"), f.viewports.map((v) => [v.key, v.key + " " + v.size.join("x")]), state.vp);
  $("single").classList.toggle("hidden", state.sheet);
  $("sheet").classList.toggle("hidden", !state.sheet);
  $("toggle").textContent = state.sheet ? "Single frame" : "Contact sheet";
  if (state.sheet) return renderSheet();
  const vp = f.viewports.find((v) => v.key === state.vp);
  const list = listFor(state.mode, f.id, vp.key, state.long);
  const scale = Math.min(1, 1100 / vp.size[0]);
  draw($("canvas"), list, vp.size, scale, state.hit);
  $("canvas").dataset.scale = String(scale);
  $("overflow").textContent = list.overflow.length ? "Does not fit: " + list.overflow.join("; ") : "";
}
function renderSheet() {
  const sheet = $("sheet");
  sheet.innerHTML = "";
  for (const f of DATA.frames) for (const vp of f.viewports) for (const long of [false, true]) {
    const fig = document.createElement("figure");
    const cap = document.createElement("figcaption");
    const list = listFor(state.mode, f.id, vp.key, long);
    cap.textContent = state.mode + " / " + f.screen + " / " + f.id + " / " + vp.key + " " + vp.size.join("x") + (long ? " / text +35%" : "") + (list.overflow.length ? " / does not fit: " + list.overflow.length : "");
    const c = document.createElement("canvas");
    fig.append(cap, c); sheet.appendChild(fig);
    draw(c, list, vp.size, Math.min(1, 1100 / vp.size[0]), null);
  }
}
$("mode").onchange = (e) => { state.mode = e.target.value; state.hit = null; render(); };
$("frame").onchange = (e) => { state.frame = e.target.value; state.vp = null; state.hit = null; render(); };
$("vp").onchange = (e) => { state.vp = e.target.value; state.hit = null; render(); };
$("long").onchange = (e) => { state.long = e.target.checked; render(); };
$("toggle").onclick = () => { state.sheet = !state.sheet; render(); };
$("canvas").onclick = (e) => {
  const c = $("canvas"), r = c.getBoundingClientRect(), s = Number(c.dataset.scale) * (r.width / c.width);
  const x = (e.clientX - r.left) / s, y = (e.clientY - r.top) / s;
  const list = listFor(state.mode, state.frame, state.vp, state.long);
  let hit = null;
  for (const it of list.items) if (x >= it.x && y >= it.y && x <= it.x + it.w && y <= it.y + it.h) hit = it;
  state.hit = hit;
  $("info").textContent = hit ? JSON.stringify(hit.info, null, 2) : "Nothing here.";
  render();
};
const q = new URLSearchParams(location.search);
if (q.get("mode")) state.mode = q.get("mode");
if (q.get("sheet") === "1") state.sheet = true;
render();
window.RGBLOX_READY = true;
</script>
</body>
</html>
`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
