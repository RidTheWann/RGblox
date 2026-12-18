// Module 3: validates a generate-image request and routes it to a provider-agnostic ImageGenSpec: output size,
// background, composed prompt, things to avoid, the reference images to send, and how the style was applied.

import { z } from "zod";
import { PROMPT_MAX, RequestId } from "../enhance/enhance-prompt.ts";
import { detectTextIntent } from "../enhance/text-intent.ts";
import { ASSET_TYPE_SPECS, ASSET_TYPES, compositionFor, GLOBAL_AVOID, type AssetType } from "./asset-types.ts";

export const MAX_COUNT = 6;
export const MAX_STYLE_REFERENCES = 4;
export const MAX_TOTAL_REFERENCES = 6;
export const STYLE_BRIEF_MAX = 4000;

/**
 * A reference image: a project-relative path with forward slashes, inside the project, to a PNG, JPEG or WebP file.
 * Existence and containment after symlinks are checked when the file is read (src/store.ts).
 */
export const AssetPath = z
  .string()
  .min(1)
  .max(512)
  .refine((p) => !p.includes("\\") && !p.startsWith("/") && !/^[A-Za-z]:/.test(p), "use a project-relative path with / separators")
  .refine((p) => p.split("/").every((seg) => seg !== "" && seg !== "." && seg !== ".."), "path segments may not be empty, . or ..")
  .refine((p) => /\.(png|jpe?g|webp)$/i.test(p), "reference images must be .png, .jpg, .jpeg or .webp");
export const AssetPathList = (max: number) =>
  z.array(AssetPath).max(max).refine((ids) => new Set(ids).size === ids.length, "reference paths must be unique");

export const QUALITIES = ["low", "medium", "high"] as const;
export type Quality = (typeof QUALITIES)[number];

export const GenerateImageInput = z
  .strictObject({
    request_id: RequestId,
    type: z.enum(ASSET_TYPES),
    prompt: z.string().trim().min(1).max(PROMPT_MAX),
    game_style: z.string().trim().min(1).max(80).optional(),
    count: z.int().min(1).max(MAX_COUNT).default(1),
    /** Provider rendering quality; drives cost. */
    quality: z.enum(QUALITIES).default("medium"),
    /** One of the type's aspects (ASSET_TYPE_SPECS[type].sizes); defaults to the first. */
    aspect: z.string().optional(),
    /** uv_clothing only. */
    garment: z.enum(["shirt", "pants"]).optional(),
    style_id: z.uuid().optional(),
    style_version: z.int().min(1).optional(),
    /** Per-request style notes added to the saved style's brief; only with style_id. */
    style_brief: z.string().trim().min(1).max(STYLE_BRIEF_MAX).optional(),
    style_application: z.enum(["text_only", "text_and_images"]).optional(),
    /** Overrides the saved style's reference images for this request; only with style_id. */
    style_reference_asset_ids: AssetPathList(MAX_STYLE_REFERENCES).optional(),
    content_reference_asset_ids: AssetPathList(MAX_TOTAL_REFERENCES).optional(),
  })
  .superRefine((r, ctx) => {
    if (r.style_id === undefined) {
      for (const key of ["style_version", "style_brief", "style_application", "style_reference_asset_ids"] as const) {
        if (r[key] !== undefined) ctx.addIssue({ code: "custom", path: [key], message: `${key} requires style_id` });
      }
    }
    const total = (r.content_reference_asset_ids?.length ?? 0) + (r.style_reference_asset_ids?.length ?? 0);
    if (total > MAX_TOTAL_REFERENCES) {
      ctx.addIssue({
        code: "custom",
        path: ["content_reference_asset_ids"],
        message: `content and style reference images together may not exceed ${MAX_TOTAL_REFERENCES} (got ${total})`,
      });
    }
    const aspects = ASSET_TYPE_SPECS[r.type].sizes.map((s) => s.aspect);
    if (r.aspect !== undefined && !aspects.includes(r.aspect)) {
      ctx.addIssue({ code: "custom", path: ["aspect"], message: `aspect for ${r.type} must be one of ${aspects.join(", ")}` });
    }
    if (r.garment !== undefined && r.type !== "uv_clothing") {
      ctx.addIssue({ code: "custom", path: ["garment"], message: "garment applies to uv_clothing only" });
    }
  });
export type GenerateImageInput = z.infer<typeof GenerateImageInput>;

/** A saved style version, as the style system (Module 2) resolves it from style_id and style_version. */
export type ResolvedStyle = {
  style_id: string;
  style_version: number;
  detailed_brief: string;
  reference_asset_ids: readonly string[];
};

export type StyleApplicationMode = "text_only" | "text_and_images";

export type StyleApplication = {
  style_id: string;
  style_version: number;
  requested_mode: StyleApplicationMode;
  /** The mode actually applied: text_and_images only when at least one style image was sent. */
  mode: StyleApplicationMode;
  channels_applied: ("text" | "image")[];
  style_references: string[];
  content_references: string[];
  unapplied_style_reference_asset_ids: string[];
  unapplied_reason: "type_text_only" | "mode_text_only" | "reference_budget" | null;
};

export type ImageGenSpec = {
  type: AssetType;
  count: number;
  aspect: string;
  width: number;
  height: number;
  background: "opaque" | "transparent";
  /** Subject, format, art style and style guide, ready for a prompt-only image model. */
  prompt: string;
  /** For providers with a negative-prompt channel; prompt-only adapters decide how to express it. */
  avoid: string[];
  content_reference_asset_ids: string[];
  style_reference_asset_ids: string[];
  game_style: string | null;
  style_application: StyleApplication | null;
  /** Post-generation checks the job must run before it may succeed. */
  checks: { transparency: boolean };
  /** How the generated image is scaled to width x height. */
  resample: "area" | "nearest";
};

/** A request for a transparent result in the prompt itself ("transparent background", "no background", ...). */
const TRANSPARENT_ASK =
  /\b(?:transparent|clear|alpha|no|without(?:\s+a)?)\s+(?:background|bg|backdrop)\b|\bbackground[- ]?less\b|\bon\s+(?:a\s+)?transparent\b/i;

/** icon_gfx is painted by default and transparent when the prompt asks for it; other types keep their background. */
const ICON_GFX_TRANSPARENT = {
  composition:
    "1:1 square game icon, one bold subject filling most of the frame, cut out on a fully transparent background with a small empty margin on every side, clear silhouette readable at 64 px",
  avoid: ["multiple separate subjects", "backdrop", "subject cropped at the image edge", "cast shadow on the background"],
};

export class RouteError extends Error {
  readonly code: "style_required" | "style_mismatch";
  constructor(code: RouteError["code"], message: string) {
    super(message);
    this.name = "RouteError";
    this.code = code;
  }
}

function resolveStyleApplication(
  type: AssetType,
  req: GenerateImageInput,
  style: ResolvedStyle,
  content: string[],
): StyleApplication {
  const spec = ASSET_TYPE_SPECS[type];
  const candidates = [...(req.style_reference_asset_ids ?? style.reference_asset_ids)].slice(0, MAX_STYLE_REFERENCES);
  const requested: StyleApplicationMode = req.style_application ?? (spec.styleImages ? "text_and_images" : "text_only");
  const budget = Math.max(0, MAX_TOTAL_REFERENCES - content.length);

  let applied: string[] = [];
  let reason: StyleApplication["unapplied_reason"] = null;
  if (requested === "text_only") reason = "mode_text_only";
  else if (!spec.styleImages) reason = "type_text_only";
  else {
    applied = candidates.slice(0, budget);
    if (applied.length < candidates.length) reason = "reference_budget";
  }
  const unapplied = candidates.filter((id) => !applied.includes(id));

  return {
    style_id: style.style_id,
    style_version: style.style_version,
    requested_mode: requested,
    mode: applied.length > 0 ? "text_and_images" : "text_only",
    channels_applied: applied.length > 0 ? ["text", "image"] : ["text"],
    style_references: applied,
    content_references: content,
    unapplied_style_reference_asset_ids: unapplied,
    unapplied_reason: unapplied.length > 0 ? reason : null,
  };
}

function sentence(s: string): string {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/**
 * Routes a validated request. `style` must be the version Module 2 resolved for `req.style_id` (null without one).
 * The style guide is placed last and marked authoritative, so it wins where it conflicts with prompt adjectives.
 */
export function routeImageRequest(req: GenerateImageInput, style: ResolvedStyle | null): ImageGenSpec {
  if (req.style_id !== undefined && style === null) {
    throw new RouteError("style_required", `style ${req.style_id} was not resolved`);
  }
  if (style !== null && (style.style_id !== req.style_id || (req.style_version !== undefined && style.style_version !== req.style_version))) {
    throw new RouteError("style_mismatch", "resolved style does not match the requested style_id and style_version");
  }

  const spec = ASSET_TYPE_SPECS[req.type];
  const size = spec.sizes.find((s) => s.aspect === req.aspect) ?? spec.sizes[0]!;
  const transparentIcon = req.type === "icon_gfx" && TRANSPARENT_ASK.test(req.prompt);
  const background = transparentIcon ? "transparent" : spec.background;
  const content = [...(req.content_reference_asset_ids ?? [])];
  const styleApplication = style === null ? null : resolveStyleApplication(req.type, req, style, content);

  // The icon enhancer always adds "clean background with depth"; on a transparent type that contradicts the format
  // line and pulls the tool towards a backdrop, so it is dropped there.
  const subject = background === "transparent" ? req.prompt.replace(/,?\s*clean background with depth\b/gi, "") : req.prompt;
  const composition = transparentIcon ? ICON_GFX_TRANSPARENT.composition : compositionFor(req.type, req.garment);
  const lines = [sentence(subject), `Format: ${sentence(composition)}`];
  if (req.game_style !== undefined) lines.push(`Art style: ${sentence(req.game_style)}`);
  if (style !== null) {
    lines.push(`Style guide (authoritative: where it conflicts with anything above, follow the style guide): ${sentence(style.detailed_brief)}`);
    if (req.style_brief !== undefined) lines.push(`Style notes for this asset: ${sentence(req.style_brief)}`);
  }

  const avoid = [...GLOBAL_AVOID, ...(transparentIcon ? ICON_GFX_TRANSPARENT.avoid : spec.avoid)];
  if (!detectTextIntent(req.prompt).hasTextIntent) avoid.push("text", "letters", "numbers");

  return {
    type: req.type,
    count: req.count,
    aspect: size.aspect,
    width: size.width,
    height: size.height,
    background,
    prompt: lines.join("\n"),
    avoid,
    content_reference_asset_ids: content,
    style_reference_asset_ids: styleApplication?.style_references ?? [],
    game_style: req.game_style ?? null,
    style_application: styleApplication,
    checks: { transparency: background === "transparent" },
    resample: spec.resample,
  };
}

/**
 * The single prompt for an image tool: the routed prompt, the role of each reference image by position (content to
 * keep, or style to follow), and what to avoid. Used by the OpenAI adapter and shown to the agent for connected tools.
 */
export function providerPrompt(spec: ImageGenSpec, references: { role: "content" | "style" }[]): string {
  const lines = [spec.prompt];
  if (references.length > 0) {
    const nums = (role: "content" | "style") =>
      references.flatMap((r, i) => (r.role === role ? [i + 1] : [])).join(", ");
    const content = nums("content");
    const style = nums("style");
    const parts: string[] = [];
    const label = (list: string) => (list.includes(",") ? `images ${list} show` : `image ${list} shows`);
    if (content) parts.push(`${label(content)} the subject and content to keep`);
    if (style) parts.push(`${label(style)} the visual style to follow, not the subject`);
    lines.push(`Reference images: ${parts.join("; ")}.`);
  }
  if (spec.avoid.length > 0) lines.push(`Avoid: ${spec.avoid.join(", ")}.`);
  return lines.join("\n");
}
