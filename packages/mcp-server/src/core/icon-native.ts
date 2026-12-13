import { ICON_GRID, ICONS, iconRoleColor, type IconColors, type IconLayer } from "./icons.ts";
import type { IconAtlasManifest } from "./icon-atlas.ts";
import { hasPackDesign } from "./icon-pack.ts";
import { parseColor, type RojoModelNode } from "./model3d.ts";
import { numSeq } from "./seq.ts";

// Native icons (ADR-013): each layer becomes one Frame sized in scale units of the 24-unit grid inside a square
// container, so the icon scales with its parent and needs no uploaded image.
// - circle: UICorner 0.5; rect: UICorner relative to its shorter side; bar: a rotated capsule; diamond: a square
//   rotated 45 degrees;
// - half: a UIGradient whose transparency steps from 1 to 0 at the middle, turned toward the kept side;
// - knock: painted in the colour of the surface behind the icon.

export interface IconPlacement {
  /** Instance name of the container (default: the icon name in PascalCase plus "Icon"). */
  name?: string;
  /** Container size as [scaleX, scaleY] (default [1, 1]); the aspect constraint keeps it square. */
  size?: [number, number];
  pos?: [number, number];
  anchor?: [number, number];
  /** Colour of system icons. */
  ink?: string;
  /** Content-icon colour overrides. */
  colors?: Partial<IconColors>;
  /** Solid colour behind the icon; knock layers are painted in it. */
  surface?: string;
  zIndex?: number;
  layoutOrder?: number;
}

function r4(n: number): number {
  const v = Math.round(n * 10000) / 10000;
  return Object.is(v, -0) ? 0 : v;
}

function color3(hex: string): { Color3: [number, number, number] } {
  return { Color3: parseColor(hex) };
}

function u2(sx: number, sy: number): { UDim2: [[number, number], [number, number]] } {
  return { UDim2: [[r4(sx), 0], [r4(sy), 0]] };
}

function corner(scale: number): RojoModelNode {
  return { name: "UICorner", className: "UICorner", properties: { CornerRadius: { UDim: [r4(Math.min(0.5, scale)), 0] } } };
}

function halfGradient(half: number, partRotation: number): RojoModelNode {
  let rot = (half - partRotation) % 360;
  if (rot > 180) rot -= 360;
  if (rot <= -180) rot += 360;
  return {
    name: "HalfCut",
    className: "UIGradient",
    properties: {
      Rotation: r4(rot),
      Transparency: numSeq([
        [0, 1],
        [0.499, 1],
        [0.501, 0],
        [1, 0],
      ]),
    },
  };
}

function pascal(name: string): string {
  return name.replace(/(^|-)([a-z0-9])/g, (_m, _d, c: string) => c.toUpperCase());
}

/** One layer as a Frame inside the 24-unit container. */
function layerFrame(l: IconLayer, index: number, color: string, z: number): RojoModelNode {
  const g = ICON_GRID;
  const props: Record<string, unknown> = {
    BackgroundColor3: color3(color),
    BackgroundTransparency: 0,
    BorderSizePixel: 0,
    ZIndex: z,
  };
  const children: RojoModelNode[] = [];
  let rotation = 0;
  const s = l.shape;
  switch (s.k) {
    case "circle":
      props.AnchorPoint = { Vector2: [0.5, 0.5] };
      props.Position = u2(s.c[0] / g, s.c[1] / g);
      props.Size = u2((2 * s.r) / g, (2 * s.r) / g);
      children.push(corner(0.5));
      break;
    case "rect":
      props.AnchorPoint = { Vector2: [0, 0] };
      props.Position = u2(s.x / g, s.y / g);
      props.Size = u2(s.w / g, s.h / g);
      if (s.r > 0) children.push(corner(s.r / Math.min(s.w, s.h)));
      break;
    case "bar": {
      const dx = s.b[0] - s.a[0];
      const dy = s.b[1] - s.a[1];
      const len = Math.hypot(dx, dy);
      rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
      props.AnchorPoint = { Vector2: [0.5, 0.5] };
      props.Position = u2((s.a[0] + s.b[0]) / 2 / g, (s.a[1] + s.b[1]) / 2 / g);
      props.Size = u2((len + s.w) / g, s.w / g);
      children.push(corner(0.5));
      break;
    }
    case "diamond": {
      const side = s.d * Math.SQRT2;
      rotation = 45;
      props.AnchorPoint = { Vector2: [0.5, 0.5] };
      props.Position = u2(s.c[0] / g, s.c[1] / g);
      props.Size = u2(side / g, side / g);
      if (s.r > 0) children.push(corner(s.r / side));
      break;
    }
    case "poly":
      throw new Error("polygon layers have no native form");
  }
  if (rotation !== 0) props.Rotation = r4(rotation);
  if (l.half !== undefined) children.push(halfGradient(l.half, rotation));
  const role = l.role[0]!.toUpperCase() + l.role.slice(1);
  return { name: `L${index + 1}${role}`, className: "Frame", properties: props, ...(children.length ? { children } : {}) };
}

/** A native icon: a transparent square container holding one Frame per layer. */
export function nativeIcon(icon: string, opts: IconPlacement = {}): RojoModelNode {
  const def = ICONS[icon];
  if (!def) throw new Error(`unknown icon: ${icon}`);
  const z = opts.zIndex ?? 1;
  const surface = opts.surface ?? "#1B1F27";
  const parts = def.layers.map((l, i) => layerFrame(l, i, l.role === "knock" ? surface : iconRoleColor(def, l.role, opts.colors, opts.ink), z + 1 + i));
  return {
    name: opts.name ?? `${pascal(icon)}Icon`,
    className: "Frame",
    properties: {
      AnchorPoint: { Vector2: opts.anchor ?? [0.5, 0.5] },
      Position: u2(opts.pos?.[0] ?? 0.5, opts.pos?.[1] ?? 0.5),
      Size: u2(opts.size?.[0] ?? 1, opts.size?.[1] ?? 1),
      BackgroundTransparency: 1,
      BorderSizePixel: 0,
      ZIndex: z,
      ...(opts.layoutOrder !== undefined ? { LayoutOrder: opts.layoutOrder } : {}),
    },
    children: [{ name: "UIAspectRatioConstraint", className: "UIAspectRatioConstraint", properties: { AspectRatio: 1 } }, ...parts],
  };
}

/** An atlas icon: one ImageLabel showing the icon's cell of an uploaded sprite sheet. */
export function atlasIcon(icon: string, manifest: IconAtlasManifest, opts: IconPlacement = {}): RojoModelNode {
  const def = ICONS[icon];
  const cell = manifest.icons[icon];
  if (!def || !cell || !manifest.image) throw new Error(`icon ${icon} is not in an uploaded atlas`);
  // System icons, duotone and silhouette sheets are drawn in the atlas ink (white by default) so ImageColor3 can tint them;
  // the icons the pack finish draws in its own colours are not tinted.
  const own = manifest.finish === "pack" && hasPackDesign(icon);
  const tint = !own && (def.kind === "system" || manifest.finish === "duotone" || manifest.finish === "silhouette") ? (opts.ink ?? opts.colors?.base) : undefined;
  return {
    name: opts.name ?? `${pascal(icon)}Icon`,
    className: "ImageLabel",
    properties: {
      AnchorPoint: { Vector2: opts.anchor ?? [0.5, 0.5] },
      Position: u2(opts.pos?.[0] ?? 0.5, opts.pos?.[1] ?? 0.5),
      Size: u2(opts.size?.[0] ?? 1, opts.size?.[1] ?? 1),
      BackgroundTransparency: 1,
      BorderSizePixel: 0,
      ZIndex: opts.zIndex ?? 1,
      Image: manifest.image,
      ImageRectOffset: { Vector2: cell.offset },
      ImageRectSize: { Vector2: cell.size },
      ScaleType: { Enum: "Fit" },
      ...(tint ? { ImageColor3: color3(tint) } : {}),
      ...(opts.layoutOrder !== undefined ? { LayoutOrder: opts.layoutOrder } : {}),
    },
    children: [{ name: "UIAspectRatioConstraint", className: "UIAspectRatioConstraint", properties: { AspectRatio: 1 } }],
  };
}

/** Atlas when the manifest has an uploaded image for this icon, else the native form. */
export function iconNode(icon: string, opts: IconPlacement & { atlas?: IconAtlasManifest } = {}): RojoModelNode {
  if (opts.atlas?.image && opts.atlas.icons[icon]) return atlasIcon(icon, opts.atlas, opts);
  return nativeIcon(icon, opts);
}
