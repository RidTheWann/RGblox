// Review of a mesh asset's upload files in Chromium (ADR-035): the GLBs exactly as written, with all four PBR maps
// (colour, OpenGL normal, roughness, metalness), shaded with GGX in WebGL2 from the four contact-sheet views (front,
// three-quarter, side, top), back faces culled. It checks what the offline contact sheet cannot: the GLB's own
// attributes, UV orientation, tangent handedness and the normal-map convention. A dev tool: no network, no
// dependency beyond the Playwright that drives the browser; Studio's own rendering is still the owner's check.
//
//   node scripts/mesh-review.mjs <assets/meshes folder> <asset> [--out review.png] [--html review.html] [--cell 512]
//
// Generated assets (treasure-chest, dungeon-kit, wolf) are placed by their layout; others (mesh-pipeline imports)
// at their shared origin. --html keeps the page to open in any WebGL2 browser.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const [dirArg, asset] = process.argv.slice(2);
if (!dirArg || !asset || asset.startsWith("--")) {
  console.error("usage: node scripts/mesh-review.mjs <assets/meshes folder> <asset> [--out review.png] [--html review.html] [--cell 512]");
  process.exit(2);
}
const dir = resolve(dirArg);
const cell = Number(opt("cell", "512"));
const out = resolve(opt("out", `${asset}-review.png`));
const manifestPath = join(dir, "manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`no manifest.json in ${dir} (write the asset with model_build mode=meshes first)`);
  process.exit(2);
}
const entry = JSON.parse(readFileSync(manifestPath, "utf8")).assets?.[asset];
if (!entry) {
  console.error(`${asset} is not in ${manifestPath}`);
  process.exit(2);
}

const { HIFI_ASSET_NAMES, hifiLayout } = await import(pathToFileURL(join(here, "../src/core/hifi-assets.ts")).href);
const { rotMat } = await import(pathToFileURL(join(here, "../src/core/hifi-mesh.ts")).href);
const b64 = (rel) => readFileSync(join(dir, rel)).toString("base64");
const parts = Object.fromEntries(Object.entries(entry.parts).map(([name, p]) => [name, b64(p.glb)]));
const maps = Object.fromEntries(Object.entries(entry.maps).map(([k, m]) => [k, b64(m.file)]));
const ident = { r: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };
const instances = HIFI_ASSET_NAMES.includes(asset)
  ? hifiLayout(asset).nodes.map((n) => ({ part: n.mesh.split("/")[1], r: rotMat(...(n.rot ?? [0, 0, 0])), t: n.pos ?? [0, 0, 0] }))
  : Object.keys(parts).map((part) => ({ part, ...ident }));

const page = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${asset}: mesh review</title>
<style>body{margin:0;background:#15171c;color:#ccd;font:13px system-ui}canvas{display:block;background:linear-gradient(#3a3c42,#1e2026)}p{margin:6px 10px}</style>
</head><body><canvas id="c" width="${cell * 2}" height="${cell * 2}"></canvas><p id="s">rendering</p>
<script>
const DATA = ${JSON.stringify({ parts, maps, instances, cell })};
const VIEWS = [[0, 0], [35, 24], [90, 0], [0, 89]];
const bytes = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
function glb(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB");
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
  const binAt = 20 + jsonLen + 8;
  const read = (i) => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView];
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    const off = buf.byteOffset + binAt + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    if (v.byteStride && v.byteStride !== n * T.BYTES_PER_ELEMENT) throw new Error("interleaved buffers are not supported");
    return new T(buf.buffer.slice(off, off + a.count * n * T.BYTES_PER_ELEMENT));
  };
  return json.meshes.flatMap((m) => m.primitives.map((p) => {
    for (const k of ["POSITION", "NORMAL", "TANGENT", "TEXCOORD_0"]) if (p.attributes[k] === undefined) throw new Error("missing " + k);
    return { pos: read(p.attributes.POSITION), nrm: read(p.attributes.NORMAL), tan: read(p.attributes.TANGENT), uv: read(p.attributes.TEXCOORD_0), idx: read(p.indices) };
  }));
}
const VS = \`#version 300 es
in vec3 aPos; in vec3 aNrm; in vec4 aTan; in vec2 aUv;
uniform mat4 uViewProj; uniform mat3 uRot; uniform vec3 uMove;
out vec3 vN; out vec4 vT; out vec2 vUv;
void main() { vN = uRot * aNrm; vT = vec4(uRot * aTan.xyz, aTan.w); vUv = aUv; gl_Position = uViewProj * vec4(uRot * aPos + uMove, 1.0); }\`;
const FS = \`#version 300 es
precision highp float;
in vec3 vN; in vec4 vT; in vec2 vUv;
uniform sampler2D uColor, uNormal, uRough, uMetal; uniform vec3 uEye;
out vec4 frag;
const float PI = 3.14159265;
vec3 light(vec3 N, vec3 V, vec3 L, vec3 C, vec3 diff, vec3 F0, float r) {
  vec3 H = normalize(L + V);
  float NdL = max(dot(N, L), 0.0), NdV = max(dot(N, V), 1e-3), NdH = max(dot(N, H), 0.0);
  float a = r * r, d = NdH * NdH * (a * a - 1.0) + 1.0, D = a * a / (PI * d * d);
  float k = (r + 1.0) * (r + 1.0) / 8.0, G = NdL / (NdL * (1.0 - k) + k) * NdV / (NdV * (1.0 - k) + k);
  vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  return ((1.0 - F) * diff / PI + D * G * F / max(4.0 * NdL * NdV, 1e-4)) * C * NdL;
}
void main() {
  vec3 N = normalize(vN), T = normalize(vT.xyz - N * dot(N, vT.xyz)), B = cross(N, T) * vT.w;
  vec3 t = texture(uNormal, vUv).xyz * 2.0 - 1.0; // OpenGL: green is +bitangent
  N = normalize(T * t.x + B * t.y + N * t.z);
  vec3 base = pow(texture(uColor, vUv).rgb, vec3(2.2));
  float r = clamp(texture(uRough, vUv).r, 0.05, 1.0), m = texture(uMetal, vUv).r;
  vec3 V = uEye, F0 = mix(vec3(0.04), base, m), diff = base * (1.0 - m);
  vec3 c = light(N, V, normalize(vec3(-0.55, 0.7, -0.45)), vec3(3.2, 3.0, 2.8), diff, F0, r)
         + light(N, V, normalize(vec3(0.6, 0.25, -0.5)), vec3(0.9, 1.0, 1.15), diff, F0, r)
         + light(N, V, normalize(vec3(0.2, 0.4, 0.9)), vec3(0.7), diff, F0, r);
  vec3 sky = mix(vec3(0.10, 0.09, 0.08), vec3(0.28, 0.31, 0.36), N.y * 0.5 + 0.5);
  vec3 R = reflect(-V, N), env = mix(vec3(0.10, 0.09, 0.08), vec3(0.45, 0.5, 0.58), R.y * 0.5 + 0.5);
  vec3 Fr = F0 + (max(vec3(1.0 - r), F0) - F0) * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  c += diff * sky + Fr * env * (1.0 - 0.75 * r);
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  frag = vec4(pow(c, vec3(1.0 / 2.2)), 1.0);
}\`;
async function main() {
  const gl = document.getElementById("c").getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error("no WebGL2");
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U = (n) => gl.getUniformLocation(prog, n);
  const units = ["color", "normal", "roughness", "metalness"];
  for (const [i, k] of units.entries()) {
    const bmp = await createImageBitmap(new Blob([bytes(DATA.maps[k])], { type: "image/png" }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, bmp);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(U(["uColor", "uNormal", "uRough", "uMetal"][i]), i);
  }
  const meshes = {};
  let tris = 0;
  for (const [name, data] of Object.entries(DATA.parts)) {
    meshes[name] = glb(bytes(data)).map((p) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      [["aPos", p.pos, 3], ["aNrm", p.nrm, 3], ["aTan", p.tan, 4], ["aUv", p.uv, 2]].forEach(([a, arr, n]) => {
        const loc = gl.getAttribLocation(prog, a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW);
      tris += p.idx.length / 3;
      return { vao, count: p.idx.length, type: p.idx instanceof Uint32Array ? gl.UNSIGNED_INT : p.idx instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_BYTE, pos: p.pos };
    });
  }
  const placed = DATA.instances.map((i) => ({ ...i, prims: meshes[i.part] }));
  const world = [];
  for (const i of placed) for (const p of i.prims) for (let v = 0; v < p.pos.length; v += 3) {
    const q = [p.pos[v], p.pos[v + 1], p.pos[v + 2]];
    world.push(i.r.map((row, k) => row[0] * q[0] + row[1] * q[1] + row[2] * q[2] + i.t[k]));
  }
  const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.enable(gl.SCISSOR_TEST);
  const c = DATA.cell;
  VIEWS.forEach(([yawD, pitchD], vi) => {
    const yaw = yawD * Math.PI / 180, pitch = pitchD * Math.PI / 180;
    const fwd = norm([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]);
    const right = norm(cross([0, 1, 0], fwd)), up = norm(cross(fwd, right));
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const p of world) { const q = [dot(p, right), dot(p, up), dot(p, fwd)]; lo = lo.map((x, k) => Math.min(x, q[k])); hi = hi.map((x, k) => Math.max(x, q[k])); }
    const s = 1.68 / Math.max(hi[0] - lo[0], hi[1] - lo[1], 1e-6);
    const zc = (lo[2] + hi[2]) / 2, zs = 1.8 / Math.max(hi[2] - lo[2], 1e-6);
    const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2;
    // Column-major orthographic view-projection: clip = (dot(p,right)-cx, dot(p,up)-cy, -(dot(p,fwd)-zc)) scaled.
    const m = [right[0] * s, up[0] * s, -fwd[0] * zs, 0, right[1] * s, up[1] * s, -fwd[1] * zs, 0, right[2] * s, up[2] * s, -fwd[2] * zs, 0, -cx * s, -cy * s, zc * zs, 1];
    const ox = (vi % 2) * c, oy = (1 - Math.floor(vi / 2)) * c;
    gl.viewport(ox, oy, c, c); gl.scissor(ox, oy, c, c);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(U("uViewProj"), false, m);
    gl.uniform3fv(U("uEye"), fwd);
    for (const i of placed) {
      gl.uniformMatrix3fv(U("uRot"), false, [i.r[0][0], i.r[1][0], i.r[2][0], i.r[0][1], i.r[1][1], i.r[2][1], i.r[0][2], i.r[1][2], i.r[2][2]]);
      gl.uniform3fv(U("uMove"), i.t);
      for (const p of i.prims) { gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.count, p.type, 0); }
    }
  });
  const err = gl.getError();
  if (err) throw new Error("WebGL error " + err);
  document.getElementById("s").textContent = \`${asset}: \${placed.length} placements, \${Object.keys(meshes).length} GLB parts, \${tris} triangles per set; views front, three-quarter, side, top; \${gl.getParameter(gl.RENDERER)}\`;
}
main().then(() => { window.reviewDone = "ok"; }, (e) => { document.getElementById("s").textContent = "error: " + e.message; window.reviewDone = "error: " + e.message; });
</script></body></html>
`;

const keep = opt("html", undefined);
const tmp = mkdtempSync(join(tmpdir(), "rgblox-mesh-review-"));
const html = keep ? resolve(keep) : join(tmp, "review.html");
writeFileSync(html, page);
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright")); // require: it honours NODE_PATH, import() does not
} catch {
  console.error(`playwright is not installed: open ${html} in a WebGL2 browser instead`);
  process.exit(keep ? 0 : 1);
}
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const tab = await browser.newPage({ viewport: { width: cell * 2, height: cell * 2 + 40 } });
  await tab.goto(pathToFileURL(html).href);
  await tab.waitForFunction(() => window.reviewDone, null, { timeout: 300_000 });
  const status = await tab.evaluate(() => [window.reviewDone, document.getElementById("s").textContent]);
  if (status[0] !== "ok") throw new Error(status[1]);
  await tab.locator("#c").screenshot({ path: out });
  console.log(`${status[1]}\nwrote ${out}${keep ? ` and ${html}` : ""}`);
} finally {
  await browser.close();
  rmSync(tmp, { recursive: true, force: true });
}
