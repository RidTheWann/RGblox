import { test } from "node:test";
import assert from "node:assert/strict";
import { encodePng, encodePngGray } from "../../png/png.ts";
import { ASSET_TYPE_SPECS, ASSET_TYPES } from "../src/router/asset-types.ts";
import { GenerateImageInput, routeImageRequest, RouteError, type ResolvedStyle } from "../src/router/route.ts";
import { verifyCutoutPixels, verifyCutoutPng } from "../src/router/cutout-check.ts";

const id = (n: number): string => `refs/ref-${n}.png`;
const STYLE_ID = "00000000-0000-4000-8000-000000000900";

const style = (refs = 4): ResolvedStyle => ({
  style_id: STYLE_ID,
  style_version: 3,
  detailed_brief: "Ultra dark fantasy, desaturated, gothic, blood-red accents, purple blacks",
  reference_asset_ids: Array.from({ length: refs }, (_, i) => id(100 + i)),
});

const parse = (over: Record<string, unknown>) =>
  GenerateImageInput.parse({ request_id: "gen-1", type: "thumbnail", prompt: "castle gate at dusk", ...over });

test("registry: every asset type routes, with the table's sizes, backgrounds and style channels", () => {
  const expected: Record<string, [string, number, number, "opaque" | "transparent", boolean]> = {
    thumbnail: ["16:9", 1920, 1080, "opaque", true],
    icon_gfx: ["1:1", 512, 512, "opaque", true],
    cutout_ui: ["1:1", 1024, 1024, "transparent", false],
    pixel_item: ["1:1", 1024, 1024, "opaque", true],
    pixel_texture: ["1:1", 1024, 1024, "opaque", false],
    badge: ["1:1", 512, 512, "opaque", true],
    gamepass: ["1:1", 512, 512, "opaque", true],
    profile_icon: ["1:1", 512, 512, "opaque", true],
    uv_clothing: ["585:559", 585, 559, "opaque", false],
  };
  assert.deepEqual([...ASSET_TYPES].sort(), Object.keys(expected).sort());
  for (const type of ASSET_TYPES) {
    const spec = routeImageRequest(parse({ type }), null);
    const [aspect, w, h, bg, styleImages] = expected[type]!;
    assert.deepEqual([spec.aspect, spec.width, spec.height, spec.background], [aspect, w, h, bg], type);
    assert.equal(ASSET_TYPE_SPECS[type].styleImages, styleImages, type);
    assert.equal(spec.checks.transparency, type === "cutout_ui", type);
    assert.equal(spec.resample, type.startsWith("pixel_") ? "nearest" : "area", type);
    assert.ok(spec.prompt.startsWith("castle gate at dusk.\nFormat: "), type);
  }
});

test("cutout_ui: aspect choice, and aspects of other types are rejected", () => {
  const bar = routeImageRequest(parse({ type: "cutout_ui", aspect: "3:1", prompt: "health bar" }), null);
  assert.deepEqual([bar.width, bar.height], [1536, 512]);
  assert.match(bar.prompt, /fully transparent background/);
  assert.throws(() => parse({ type: "thumbnail", aspect: "1:1" }), /aspect for thumbnail/);
});

test("cutout_ui: the icon enhancer's background phrase is dropped so it cannot contradict transparency", () => {
  const enhanced = "A single faceted ice crystal gem, subtle inner glow, centered, clean background with depth, no text";
  const cut = routeImageRequest(parse({ type: "cutout_ui", prompt: enhanced }), null);
  assert.doesNotMatch(cut.prompt, /clean background with depth/);
  assert.match(cut.prompt, /^A single faceted ice crystal gem, subtle inner glow, centered, no text\.\nFormat: .*transparent background/);
  assert.match(routeImageRequest(parse({ type: "icon_gfx", prompt: enhanced }), null).prompt, /clean background with depth/);
});

test("icon_gfx: painted by default, transparent and checked when the prompt asks for it", () => {
  const painted = routeImageRequest(parse({ type: "icon_gfx", prompt: "A single gold coin, centered, clean background with depth, no text" }), null);
  assert.deepEqual([painted.background, painted.checks.transparency], ["opaque", false]);
  assert.match(painted.prompt, /clean background with depth/);
  for (const ask of ["gold coin on a transparent background", "gold coin, no background", "gold coin, background-less", "gold coin without a background", "gold coin on transparent"]) {
    const spec = routeImageRequest(parse({ type: "icon_gfx", prompt: `${ask}, clean background with depth` }), null);
    assert.deepEqual([spec.background, spec.checks.transparency], ["transparent", true], ask);
    assert.match(spec.prompt, /Format: 1:1 square game icon.*cut out on a fully transparent background/, ask);
    assert.doesNotMatch(spec.prompt, /clean background with depth/, ask);
    assert.ok(spec.avoid.includes("backdrop") && !spec.avoid.includes("busy background"), ask);
  }
  // Only icon_gfx switches; a thumbnail stays a full-bleed opaque scene whatever its prompt says.
  assert.equal(routeImageRequest(parse({ type: "thumbnail", prompt: "castle, no background" }), null).background, "opaque");
});

test("uv_clothing: garment picks the template; garment elsewhere is rejected", () => {
  assert.match(routeImageRequest(parse({ type: "uv_clothing" }), null).prompt, /classic shirt template/);
  assert.match(routeImageRequest(parse({ type: "uv_clothing", garment: "pants" }), null).prompt, /classic pants template/);
  assert.throws(() => parse({ garment: "pants" }), /garment applies to uv_clothing only/);
});

test("prompt composition: game_style is its own line, the style guide comes last and is authoritative", () => {
  const spec = routeImageRequest(
    parse({ game_style: "cartoon simulator", style_id: STYLE_ID, style_brief: "Extra: rim light in red" }),
    style(),
  );
  const lines = spec.prompt.split("\n");
  assert.equal(lines[2], "Art style: cartoon simulator.");
  assert.match(lines[3]!, /^Style guide \(authoritative: where it conflicts with anything above, follow the style guide\): Ultra dark fantasy/);
  assert.equal(lines[4], "Style notes for this asset: Extra: rim light in red.");
  assert.equal(spec.game_style, "cartoon simulator");
});

test("avoid list: text is avoided only when the prompt does not ask for text", () => {
  assert.ok(routeImageRequest(parse({ prompt: "castle gate, no text" }), null).avoid.includes("text"));
  assert.ok(!routeImageRequest(parse({ prompt: "banner, Text: SHOP. Font: Fredoka One" }), null).avoid.includes("text"));
  assert.ok(routeImageRequest(parse({}), null).avoid.includes("watermark"));
});

test("style channels: text_and_images on a capable type sends the style images", () => {
  const spec = routeImageRequest(parse({ style_id: STYLE_ID, style_version: 3 }), style(2));
  const sa = spec.style_application!;
  assert.deepEqual([sa.requested_mode, sa.mode, sa.channels_applied], ["text_and_images", "text_and_images", ["text", "image"]]);
  assert.deepEqual(spec.style_reference_asset_ids, [id(100), id(101)]);
  assert.deepEqual([sa.unapplied_style_reference_asset_ids, sa.unapplied_reason], [[], null]);
});

test("style channels: text-only types downgrade and report the unapplied style images", () => {
  for (const type of ["cutout_ui", "pixel_texture", "uv_clothing"]) {
    const spec = routeImageRequest(parse({ type, style_id: STYLE_ID, style_application: "text_and_images" }), style(2));
    const sa = spec.style_application!;
    assert.deepEqual([sa.mode, sa.channels_applied, sa.unapplied_reason], ["text_only", ["text"], "type_text_only"], type);
    assert.deepEqual(sa.unapplied_style_reference_asset_ids, [id(100), id(101)], type);
    assert.deepEqual(spec.style_reference_asset_ids, [], type);
  }
});

test("style channels: explicit text_only and the 6-reference budget", () => {
  const textOnly = routeImageRequest(parse({ style_id: STYLE_ID, style_application: "text_only" }), style(1)).style_application!;
  assert.deepEqual([textOnly.mode, textOnly.unapplied_reason], ["text_only", "mode_text_only"]);

  // 4 content refs leave room for 2 of the saved style's 4 images.
  const content = [id(1), id(2), id(3), id(4)];
  const spec = routeImageRequest(parse({ style_id: STYLE_ID, content_reference_asset_ids: content }), style(4));
  const sa = spec.style_application!;
  assert.deepEqual(sa.style_references, [id(100), id(101)]);
  assert.deepEqual(sa.unapplied_style_reference_asset_ids, [id(102), id(103)]);
  assert.equal(sa.unapplied_reason, "reference_budget");
  assert.equal(spec.content_reference_asset_ids.length + spec.style_reference_asset_ids.length, 6);

  // Per-request style images replace the saved ones.
  const override = routeImageRequest(parse({ style_id: STYLE_ID, style_reference_asset_ids: [id(7)] }), style(4));
  assert.deepEqual(override.style_reference_asset_ids, [id(7)]);
});

test("validation: reference limits, style fields without style_id, count, unique ids", () => {
  const refs = (n: number, from = 0) => Array.from({ length: n }, (_, i) => id(from + i));
  assert.throws(() => parse({ style_id: STYLE_ID, style_reference_asset_ids: refs(5) }));
  assert.throws(() => parse({ style_id: STYLE_ID, style_reference_asset_ids: refs(3), content_reference_asset_ids: refs(4, 10) }), /may not exceed 6/);
  assert.doesNotThrow(() => parse({ style_id: STYLE_ID, style_reference_asset_ids: refs(2), content_reference_asset_ids: refs(4, 10) }));
  for (const key of ["style_brief", "style_version", "style_application", "style_reference_asset_ids"]) {
    const value = key === "style_version" ? 1 : key === "style_application" ? "text_only" : key === "style_brief" ? "dark" : [id(1)];
    assert.throws(() => parse({ [key]: value }), new RegExp(`${key} requires style_id`), key);
  }
  assert.throws(() => parse({ count: 0 }));
  assert.throws(() => parse({ count: 7 }));
  assert.throws(() => parse({ content_reference_asset_ids: [id(1), id(1)] }), /unique/);
  assert.throws(() => parse({ type: "roblox_skin_template" }));
  assert.equal(parse({}).count, 1);
  assert.equal(parse({}).quality, "medium");
  assert.throws(() => parse({ quality: "max" }));
});

test("validation: reference images are project-relative image paths", () => {
  for (const bad of ["/etc/passwd.png", "../outside.png", "a/../../b.png", "a//b.png", "./a.png", "C:/x.png", "a\\b.png", "notes.txt"]) {
    assert.throws(() => parse({ content_reference_asset_ids: [bad] }), /content_reference_asset_ids/, bad);
  }
  assert.doesNotThrow(() => parse({ content_reference_asset_ids: ["assets/ui/ref one.PNG", "refs/a.jpeg", "b.webp"] }));
});

test("routing refuses a missing or mismatched resolved style", () => {
  assert.throws(() => routeImageRequest(parse({ style_id: STYLE_ID }), null), (e: unknown) => e instanceof RouteError && e.code === "style_required");
  assert.throws(
    () => routeImageRequest(parse({ style_id: STYLE_ID, style_version: 2 }), style()),
    (e: unknown) => e instanceof RouteError && e.code === "style_mismatch",
  );
});

// --- cutout transparency check -------------------------------------------------------------------------------

function canvas(w: number, h: number, paint: (x: number, y: number) => number): Uint8Array {
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = paint(x, y);
      px.set([200, 160, 40, a], (y * w + x) * 4);
    }
  }
  return px;
}
const disc = (w: number, h: number, r: number, cx = w / 2, cy = h / 2) =>
  canvas(w, h, (x, y) => ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r ? 255 : 0));

test("cutout: a centered subject on transparency passes", () => {
  const v = verifyCutoutPng(encodePng(64, 64, disc(64, 64, 24)));
  assert.equal(v.ok, true);
  if (v.ok) assert.equal(v.metrics.edgeCoverage, 0);
});

test("cutout: opaque, empty, cropped and non-PNG outputs are rejected", () => {
  const cases: [Uint8Array, string][] = [
    [encodePng(64, 64, canvas(64, 64, () => 255)), "opaque_background"],
    [encodePngGray(64, 64, new Uint8Array(64 * 64).fill(128)), "no_alpha_channel"],
    [encodePng(64, 64, canvas(64, 64, () => 0)), "empty_image"],
    [encodePng(64, 64, disc(64, 64, 24, 8, 32)), "subject_touches_edge"],
    [new TextEncoder().encode("<html>not an image</html>"), "not_png"],
  ];
  for (const [png, reason] of cases) {
    const v = verifyCutoutPng(png);
    assert.equal(v.ok, false, reason);
    if (!v.ok) assert.equal(v.reason, reason);
  }
});

test("cutout: faint background-removal halo below the alpha threshold does not count as subject", () => {
  const haloed = canvas(64, 64, (x, y) => ((x - 31.5) ** 2 + (y - 31.5) ** 2 <= 400 ? 255 : 10));
  assert.equal(verifyCutoutPixels(64, 64, haloed).ok, true);
});
