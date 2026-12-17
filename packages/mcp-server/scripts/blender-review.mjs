// Path-traced lookdev review in headless Blender (ADR-039): writes a scene file and runs blender-review.py, which
// renders a contact sheet with Cycles (studio lights, shadow-catching floor, AgX, denoised). Two subjects:
//
//   node scripts/blender-review.mjs <assets/meshes folder> <asset> [--out review.png] [--cell 512] [--samples 64]
//   node scripts/blender-review.mjs --vfx <mesh|all> [--out review.png] [--cell 512] [--samples 64]
//
// The first renders an asset's GLBs exactly as written with its PBR maps (and emissive mask), placed by its layout like
// mesh-review.mjs. The second renders the generated VFX meshes (ADR-032) as glowing bands with the `swoosh` sheet on
// a night background with glow. A dev tool for judging assets: needs `blender` on PATH (or RGBLOX_BLENDER), no
// network. Studio's renderer is still the owner's check.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const usage = () => {
  console.error("usage: node scripts/blender-review.mjs <assets/meshes folder> <asset> | --vfx <mesh|all>  [--out review.png] [--cell 512] [--samples 64]");
  process.exit(2);
};
const ident = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const tmp = mkdtempSync(join(tmpdir(), "rgblox-blender-review-"));
const scene = { cell: Number(opt("cell", "512")), samples: Number(opt("samples", "64")), objects: [] };

const vfx = opt("vfx", undefined);
if (vfx) {
  const { GEN_MESH_NAMES, meshObj } = await import(pathToFileURL(join(here, "../src/core/vfx-meshes.ts")).href);
  const { renderTextureSheet } = await import(pathToFileURL(join(here, "../src/core/vfx-textures.ts")).href);
  const names = vfx === "all" ? GEN_MESH_NAMES : vfx.split(",");
  for (const n of names) if (!GEN_MESH_NAMES.includes(n)) usage();
  const sheet = renderTextureSheet("swoosh");
  const texture = join(tmp, "swoosh.png");
  writeFileSync(texture, sheet.png);
  // One row per mesh, three studs apart, seen from the front, above and at three-quarter.
  const hues = [[0.2, 0.6, 1], [0.6, 0.3, 1], [1, 0.45, 0.1], [0.2, 1, 0.5], [1, 0.25, 0.6], [1, 0.8, 0.2], [0.3, 0.85, 1]];
  names.forEach((n, i) => {
    const file = join(tmp, `${n}.obj`);
    writeFileSync(file, meshObj(n));
    scene.objects.push({ file, glow: { texture, color: hues[i % hues.length], strength: 2.5 }, instances: [{ r: ident, t: [0, 0, 0] }] });
  });
  scene.background = "night";
  scene.glare = true;
  scene.alone = true;
  scene.views = [[0, 0], [30, 35], [0, 89], [70, 15]];
  scene.out = resolve(opt("out", "vfx-meshes-review.png"));
} else {
  const [dirArg, asset] = process.argv.slice(2);
  if (!dirArg || !asset || dirArg.startsWith("--") || asset.startsWith("--")) usage();
  const dir = resolve(dirArg);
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
  const maps = Object.fromEntries(Object.entries(entry.maps).map(([k, m]) => [k, join(dir, m.file)]));
  const nodes = HIFI_ASSET_NAMES.includes(asset)
    ? hifiLayout(asset).nodes.map((n) => ({ part: n.mesh.split("/")[1], r: rotMat(...(n.rot ?? [0, 0, 0])), t: n.pos ?? [0, 0, 0] }))
    : Object.keys(entry.parts).map((part) => ({ part, r: ident, t: [0, 0, 0] }));
  for (const [part, p] of Object.entries(entry.parts)) {
    const instances = nodes.filter((n) => n.part === part).map(({ r, t }) => ({ r, t }));
    scene.objects.push({ file: join(dir, p.glb), maps, instances });
  }
  scene.out = resolve(opt("out", `${asset}-blender.png`));
}

const scenePath = join(tmp, "scene.json");
writeFileSync(scenePath, JSON.stringify(scene));
const blender = process.env.RGBLOX_BLENDER || "blender";
const r = spawnSync(blender, ["--background", "--factory-startup", "--python", join(here, "blender-review.py"), "--", scenePath], { encoding: "utf8", maxBuffer: 64 << 20 });
rmSync(tmp, { recursive: true, force: true });
if (r.error) {
  console.error(`could not run ${blender}: ${r.error.message} (install Blender or set RGBLOX_BLENDER)`);
  process.exit(1);
}
const line = (r.stdout ?? "").split("\n").find((l) => l.startsWith("blender-review:"));
if (r.status !== 0 || !line) {
  console.error((r.stdout ?? "").split("\n").slice(-25).join("\n"), r.stderr);
  process.exit(1);
}
console.log(line);
