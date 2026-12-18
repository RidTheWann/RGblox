// Module 3: the asset type registry. One row per asset type: output size per aspect, background, composition
// constraints added to the prompt, whether style reference images may condition it, and which enhancer mode fits.

import type { EnhanceMode } from "../enhance/enhance-prompt.ts";

export const ASSET_TYPES = [
  "thumbnail",
  "icon_gfx",
  "cutout_ui",
  "pixel_item",
  "pixel_texture",
  "badge",
  "gamepass",
  "profile_icon",
  "uv_clothing",
] as const;
export type AssetType = (typeof ASSET_TYPES)[number];

export type Garment = "shirt" | "pants";

export type OutputSize = {
  /** Aspect label the provider adapter maps to its nearest supported generation size. */
  aspect: string;
  /** Pixels of the delivered asset (Roblox upload size where Roblox fixes one). */
  width: number;
  height: number;
};

export type AssetTypeSpec = {
  /** Allowed output sizes; the first is the default. */
  sizes: readonly OutputSize[];
  /** "transparent": the result must carry real alpha and passes the cutout check (cutout-check.ts). */
  background: "opaque" | "transparent";
  /** Composition constraints appended to every prompt of this type. */
  composition: string;
  /** Things the image must not contain, beyond the global list. */
  avoid: readonly string[];
  /** Whether style reference images may condition this type ("text_and_images"); otherwise text only. */
  styleImages: boolean;
  /** Enhancer mode that suits the type when a caller enhances before generating. */
  enhanceMode: EnhanceMode;
  /** How the generated image is scaled to the output size: area averaging, or nearest pixel for pixel art. */
  resample: "area" | "nearest";
};

const SQUARE_512: readonly OutputSize[] = [{ aspect: "1:1", width: 512, height: 512 }];
const SQUARE_1024: readonly OutputSize[] = [{ aspect: "1:1", width: 1024, height: 1024 }];

export const GLOBAL_AVOID: readonly string[] = ["watermark", "signature"];

export const ASSET_TYPE_SPECS: Readonly<Record<AssetType, AssetTypeSpec>> = {
  thumbnail: {
    sizes: [{ aspect: "16:9", width: 1920, height: 1080 }],
    background: "opaque",
    composition:
      "16:9 widescreen game thumbnail, a full-bleed scene that fills the frame edge to edge with an opaque background, one strong focal subject, readable when shown small",
    avoid: ["borders", "letterboxing", "transparent areas"],
    styleImages: true,
    enhanceMode: "thumbnail",
    resample: "area",
  },
  icon_gfx: {
    sizes: SQUARE_512,
    background: "opaque",
    composition:
      "1:1 square game icon, one bold subject filling most of the frame on a painted or clean background, clear silhouette readable at 64 px",
    avoid: ["multiple separate subjects", "busy background"],
    styleImages: true,
    enhanceMode: "icon",
    resample: "area",
  },
  cutout_ui: {
    sizes: [
      { aspect: "1:1", width: 1024, height: 1024 },
      { aspect: "3:2", width: 1536, height: 1024 },
      { aspect: "2:3", width: 1024, height: 1536 },
      { aspect: "16:9", width: 1920, height: 1080 },
      { aspect: "3:1", width: 1536, height: 512 },
      { aspect: "1:3", width: 512, height: 1536 },
    ],
    background: "transparent",
    composition:
      "one isolated game GUI element (icon, button, bar or frame) cut out on a fully transparent background, the whole element inside the frame with empty margin on every side",
    avoid: ["background scenery", "backdrop", "element cropped at the image edge", "cast shadow on the background"],
    styleImages: false,
    enhanceMode: "icon",
    resample: "area",
  },
  pixel_item: {
    sizes: SQUARE_1024,
    background: "opaque",
    composition:
      "a single item as pixel art on a coarse grid of about 32 by 32 pixels, crisp hard-edged pixels, limited palette, centered on a plain flat background",
    avoid: ["anti-aliasing", "blur", "gradients", "photographic detail"],
    styleImages: true,
    enhanceMode: "icon",
    resample: "nearest",
  },
  pixel_texture: {
    sizes: SQUARE_1024,
    background: "opaque",
    composition:
      "seamless tileable square pixel-art texture, the pattern fills the whole frame and wraps on all four edges, even lighting",
    avoid: ["single focal object", "vignette", "perspective", "visible seams", "borders"],
    styleImages: false,
    enhanceMode: "thumbnail",
    resample: "nearest",
  },
  badge: {
    sizes: SQUARE_512,
    background: "opaque",
    composition:
      "achievement badge emblem centered in a square frame, every important detail inside the central circle because the corners are cropped to a circle, bold silhouette readable at small size",
    avoid: ["detail in the corners", "thin lines"],
    styleImages: true,
    enhanceMode: "icon",
    resample: "area",
  },
  gamepass: {
    sizes: SQUARE_512,
    background: "opaque",
    composition:
      "game pass emblem, one bold symbol or item centered in a square frame, every important detail inside the central circle because the store shows it as a circle, bright and readable at small size",
    avoid: ["detail in the corners", "thin lines"],
    styleImages: true,
    enhanceMode: "icon",
    resample: "area",
  },
  profile_icon: {
    sizes: SQUARE_512,
    background: "opaque",
    composition:
      "square profile picture, one character in head-and-shoulders framing or one emblem, centered on a simple background",
    avoid: ["multiple characters", "busy background"],
    styleImages: true,
    enhanceMode: "icon",
    resample: "area",
  },
  uv_clothing: {
    sizes: [{ aspect: "585:559", width: 585, height: 559 }],
    background: "opaque",
    // The shirt layout; compositionFor() swaps in the pants layout.
    composition:
      "flat front-facing artwork laid out on the 585 by 559 Roblox classic shirt template: torso front, back, left, right, top and bottom panels and both arms, each inside its template rectangle",
    avoid: ["3D model", "mannequin", "perspective", "background scene"],
    styleImages: false,
    enhanceMode: "thumbnail",
    resample: "area",
  },
};

const PANTS_COMPOSITION =
  "flat front-facing artwork laid out on the 585 by 559 Roblox classic pants template: torso panels and both legs, each inside its template rectangle";

export function compositionFor(type: AssetType, garment: Garment | undefined): string {
  return type === "uv_clothing" && garment === "pants" ? PANTS_COMPOSITION : ASSET_TYPE_SPECS[type].composition;
}
