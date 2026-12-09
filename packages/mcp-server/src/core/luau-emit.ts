import { isPlainObject } from "../util/json.ts";
import { canonicalSequence } from "./values.ts";
import type { RojoModelNode } from "./model3d.ts";

export type AssetFormat = "auto" | "luau" | "model.json";
export type ResolvedAssetFormat = "luau" | "model.json";

const PROP_ENUM_MAP: Record<string, string> = {
  Shape: "PartType",
  Material: "Material",
  TopSurface: "SurfaceType",
  BottomSurface: "SurfaceType",
  Style: "Style",
  Face: "NormalId",
  AlphaMode: "AlphaMode",
  DepthMode: "HighlightDepthMode",
  CollisionFidelity: "CollisionFidelity",
  RenderFidelity: "RenderFidelity",
  LevelOfDetail: "ModelLevelOfDetail",
  ModelStreamingMode: "ModelStreamingMode",
  Technology: "Technology",
  LightingStyle: "LightingStyle",
  DefaultListenerLocation: "ListenerLocation",
  DistanceAttenuationMode: "DistanceAttenuationMode",
  FilterType: "AudioFilterType",
  MeshType: "MeshType",
  KeyboardKeyCode: "KeyCode",
  ZIndexBehavior: "ZIndexBehavior",
  ScreenInsets: "ScreenInsets",
  SafeAreaCompatibility: "SafeAreaCompatibility",
  Font: "Font",
  ScaleType: "ScaleType",
  ResampleMode: "ResamplerMode",
  TextXAlignment: "TextXAlignment",
  TextYAlignment: "TextYAlignment",
  TextTruncate: "TextTruncate",
  AutomaticSize: "AutomaticSize",
  AutomaticCanvasSize: "AutomaticSize",
  ScrollingDirection: "ScrollingDirection",
  ElasticBehavior: "ElasticBehavior",
  SizeConstraint: "SizeConstraint",
  FillDirection: "FillDirection",
  HorizontalAlignment: "HorizontalAlignment",
  VerticalAlignment: "VerticalAlignment",
  SortOrder: "SortOrder",
  AspectType: "AspectType",
  DominantAxis: "DominantAxis",
  ApplyStrokeMode: "ApplyStrokeMode",
  LineJoinMode: "LineJoinMode",
  FlexMode: "UIFlexMode",
  HorizontalFlex: "UIFlexAlignment",
  VerticalFlex: "UIFlexAlignment",
  ItemLineAlignment: "ItemLineAlignment",
  EasingStyle: "EasingStyle",
  EasingDirection: "EasingDirection",
  ActuatorType: "ActuatorType",
  EmissionDirection: "NormalId",
};

/** Enum types that depend on the class (same property name, different enum). Checked before PROP_ENUM_MAP. */
const CLASS_PROP_ENUM_MAP: Record<string, Record<string, string>> = {
  Pose: { EasingStyle: "PoseEasingStyle", EasingDirection: "PoseEasingDirection" },
  NumberPose: { EasingStyle: "PoseEasingStyle", EasingDirection: "PoseEasingDirection" },
  KeyframeSequence: { Priority: "AnimationPriority" },
  Animation: { Priority: "AnimationPriority" },
  ParticleEmitter: {
    Shape: "ParticleEmitterShape",
    ShapeStyle: "ParticleEmitterShapeStyle",
    ShapeInOut: "ParticleEmitterShapeInOut",
    Orientation: "ParticleOrientation",
    FlipbookLayout: "ParticleFlipbookLayout",
    FlipbookMode: "ParticleFlipbookMode",
    EmissionDirection: "NormalId",
  },
  Beam: { TextureMode: "TextureMode" },
  Trail: { TextureMode: "TextureMode" },
  IKControl: { Type: "IKControlType" },
  Highlight: { DepthMode: "HighlightDepthMode" },
  SpotLight: { Face: "NormalId" },
  SurfaceLight: { Face: "NormalId" },
};

export function enumTypeFor(className: string | undefined, prop: string): string | undefined {
  return (className ? CLASS_PROP_ENUM_MAP[className]?.[prop] : undefined) ?? PROP_ENUM_MAP[prop];
}

function fmtNum(n: number): string {
  const r = Math.round(n * 10_000) / 10_000;
  return String(Object.is(r, -0) ? 0 : r);
}

function fmtAttr(v: unknown): string {
  if (typeof v === "boolean" || typeof v === "number") return String(v);
  if (typeof v === "string") return JSON.stringify(v);
  if (isPlainObject(v)) {
    if (typeof v.String === "string") return JSON.stringify(v.String);
    if (typeof v.Bool === "boolean") return String(v.Bool);
    if (typeof v.Float64 === "number") return fmtNum(v.Float64);
    if (typeof v.Float32 === "number") return fmtNum(v.Float32);
    if (typeof v.Int32 === "number") return String(Math.round(v.Int32));
    if (typeof v.Int64 === "number") return String(Math.round(v.Int64));
  }
  return JSON.stringify(String(v));
}

function fmtValue(prop: string, val: unknown, className?: string): string | undefined {
  if (typeof val === "boolean") return String(val);
  if (typeof val === "number") return fmtNum(val);
  if (typeof val === "string") {
    const enumType = enumTypeFor(className, prop);
    if (enumType && /^[A-Za-z0-9_]+$/.test(val)) return `Enum.${enumType}.${val}`;
    return JSON.stringify(val);
  }

  if (Array.isArray(val) && val.length >= 2) {
    if (val.length === 3 && (prop === "Color" || prop === "Color3" || prop === "BackgroundColor3" || prop === "TextColor3" || prop === "ImageColor3")) {
      return `Color3.new(${fmtNum(Number(val[0]))}, ${fmtNum(Number(val[1]))}, ${fmtNum(Number(val[2]))})`;
    }
    if (val.length === 3) return `Vector3.new(${fmtNum(Number(val[0]))}, ${fmtNum(Number(val[1]))}, ${fmtNum(Number(val[2]))})`;
    if (val.length === 2 && !Array.isArray(val[0])) return `Vector2.new(${fmtNum(Number(val[0]))}, ${fmtNum(Number(val[1]))})`;
  }

  if (!isPlainObject(val)) return undefined;
  const keys = Object.keys(val);
  if (keys.length === 0) return undefined;
  const kind = keys[0]!;
  const inner = val[kind];

  if (kind === "String" && typeof inner === "string") return JSON.stringify(inner);
  if (kind === "Bool" && typeof inner === "boolean") return String(inner);
  if ((kind === "Float64" || kind === "Float32" || kind === "Int32" || kind === "Int64") && typeof inner === "number") return fmtNum(inner);
  if (kind === "Vector3" && Array.isArray(inner) && inner.length >= 3) {
    return `Vector3.new(${fmtNum(Number(inner[0]))}, ${fmtNum(Number(inner[1]))}, ${fmtNum(Number(inner[2]))})`;
  }
  if (kind === "Vector2" && Array.isArray(inner) && inner.length >= 2) {
    return `Vector2.new(${fmtNum(Number(inner[0]))}, ${fmtNum(Number(inner[1]))})`;
  }
  if (kind === "Color3" && Array.isArray(inner) && inner.length >= 3) {
    return `Color3.new(${fmtNum(Number(inner[0]))}, ${fmtNum(Number(inner[1]))}, ${fmtNum(Number(inner[2]))})`;
  }
  if (kind === "Color3uint8" && Array.isArray(inner) && inner.length >= 3) {
    return `Color3.fromRGB(${Math.round(Number(inner[0]))}, ${Math.round(Number(inner[1]))}, ${Math.round(Number(inner[2]))})`;
  }
  if (kind === "BrickColor") return `BrickColor.new(${JSON.stringify(String(inner))})`;
  if (kind === "UDim" && Array.isArray(inner) && inner.length >= 2) {
    return `UDim.new(${fmtNum(Number(inner[0]))}, ${Math.round(Number(inner[1]))})`;
  }
  if (kind === "UDim2" && Array.isArray(inner) && inner.length >= 2 && Array.isArray(inner[0]) && Array.isArray(inner[1])) {
    return `UDim2.new(${fmtNum(Number(inner[0][0]))}, ${Math.round(Number(inner[0][1]))}, ${fmtNum(Number(inner[1][0]))}, ${Math.round(Number(inner[1][1]))})`;
  }
  if (kind === "Rect" && Array.isArray(inner)) {
    if (Array.isArray(inner[0]) && Array.isArray(inner[1])) {
      return `Rect.new(${fmtNum(Number(inner[0][0]))}, ${fmtNum(Number(inner[0][1]))}, ${fmtNum(Number(inner[1][0]))}, ${fmtNum(Number(inner[1][1]))})`;
    }
    if (inner.length >= 4) {
      return `Rect.new(${fmtNum(Number(inner[0]))}, ${fmtNum(Number(inner[1]))}, ${fmtNum(Number(inner[2]))}, ${fmtNum(Number(inner[3]))})`;
    }
  }
  if (kind === "NumberRange" && Array.isArray(inner) && inner.length >= 2) {
    return `NumberRange.new(${fmtNum(Number(inner[0]))}, ${fmtNum(Number(inner[1]))})`;
  }
  if (kind === "NumberSequence") {
    if (typeof inner === "number") return `NumberSequence.new(${fmtNum(inner)})`;
    const seq = canonicalSequence("NumberSequence", inner) as Array<{ Time: number; Value: number; Envelope: number }> | undefined;
    if (seq) {
      const kps = seq.map((k) => `NumberSequenceKeypoint.new(${fmtNum(k.Time)}, ${fmtNum(k.Value)}, ${fmtNum(k.Envelope)})`);
      return `NumberSequence.new({ ${kps.join(", ")} })`;
    }
  }
  if (kind === "ColorSequence") {
    if (isPlainObject(inner) && Array.isArray(inner.Color3)) {
      const c = inner.Color3 as number[];
      return `ColorSequence.new(Color3.new(${fmtNum(Number(c[0]))}, ${fmtNum(Number(c[1]))}, ${fmtNum(Number(c[2]))}))`;
    }
    const seq = canonicalSequence("ColorSequence", inner) as Array<{ Time: number; Color: number[] }> | undefined;
    if (seq) {
      const kps = seq.map(
        (k) => `ColorSequenceKeypoint.new(${fmtNum(k.Time)}, Color3.new(${fmtNum(Number(k.Color[0]))}, ${fmtNum(Number(k.Color[1]))}, ${fmtNum(Number(k.Color[2]))}))`,
      );
      return `ColorSequence.new({ ${kps.join(", ")} })`;
    }
  }
  if (kind === "Font" && isPlainObject(inner) && typeof inner.family === "string") {
    const weight = typeof inner.weight === "string" && /^[A-Za-z]+$/.test(inner.weight) ? inner.weight : "Regular";
    const style = typeof inner.style === "string" && /^[A-Za-z]+$/.test(inner.style) ? inner.style : "Normal";
    return `Font.new(${JSON.stringify(inner.family)}, Enum.FontWeight.${weight}, Enum.FontStyle.${style})`;
  }
  if (kind === "PhysicalProperties" && isPlainObject(inner)) {
    return `PhysicalProperties.new(${fmtNum(Number(inner.Density ?? 1))}, ${fmtNum(Number(inner.Friction ?? 0.3))}, ${fmtNum(Number(inner.Elasticity ?? 0.5))}, ${fmtNum(Number(inner.FrictionWeight ?? 1))}, ${fmtNum(Number(inner.ElasticityWeight ?? 1))})`;
  }
  if (kind === "CFrame" && isPlainObject(inner)) {
    const pos = Array.isArray(inner.position) ? (inner.position as number[]) : [0, 0, 0];
    const ori = Array.isArray(inner.orientation) ? (inner.orientation as number[][]) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const comps = [...pos, ...(ori[0] ?? [1, 0, 0]), ...(ori[1] ?? [0, 1, 0]), ...(ori[2] ?? [0, 0, 1])].map((x) => fmtNum(Number(x)));
    return `CFrame.new(${comps.join(", ")})`;
  }
  if (kind === "Enum") {
    const enumType = enumTypeFor(className, prop) ?? prop;
    if (typeof inner === "string" && /^[A-Za-z0-9_]+$/.test(inner)) {
      return `Enum.${enumType}.${inner}`;
    }
    return `Enum.${enumType}:FromValue(${Math.round(Number(inner))})`;
  }
  return undefined;
}

export function resolveAssetFormat(
  requested: AssetFormat | undefined,
  projectMode: "native" | "rojo" | "script-sync",
): ResolvedAssetFormat {
  if (requested === "luau") return "luau";
  if (requested === "model.json") return "model.json";
  if (projectMode === "script-sync") return "luau";
  return "model.json";
}

const SURFACE_MAPS = ["ColorMap", "MetalnessMap", "NormalMap", "RoughnessMap"] as const;

/** The number of an `rbxassetid://<n>` content id, or undefined. */
function assetNumber(v: unknown): string | undefined {
  const m = typeof v === "string" ? /^rbxassetid:\/\/(\d{1,20})$/.exec(v) : null;
  return m ? m[1] : undefined;
}

/** `.Name` for identifiers, `["Name"]` otherwise. */
function luauIndex(key: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`;
}

export function emitLuauBuilder(root: RojoModelNode, headerComment?: string): string {
  const lines: string[] = [
    "--!strict",
    headerComment ? `-- ${headerComment}` : "-- Generated by RGblox adaptive builder (zero external sync tool required).",
    "",
    "return function(parent: Instance?): Instance",
  ];
  const bodyStart = lines.length;

  let idx = 0;
  // Each child is built inside its own do ... end block, so the function holds one local per tree level rather than
  // one per instance: Luau allows 200 locals per function, and animation packs or icon-heavy GUIs have far more.
  // Rojo ref attributes (Rojo_Id on the target, Rojo_Target_<Prop> on the referrer) become direct assignments made at
  // the end, through a refs table that keeps the instances involved reachable after their blocks close.
  const refIds = new Map<string, string>();
  const refLinks: Array<{ varName: string; prop: string; id: string }> = [];
  const kept = new Set<string>();
  let usesAssetService = false;
  const emitNode = (node: RojoModelNode, depth: number, parentVar?: string, inMesh = false): string => {
    idx += 1;
    const varName = `n${idx}`;
    const ind = "\t".repeat(depth);
    // Recorded meshes (ADR-035): scripts cannot write MeshId or SurfaceAppearance maps, so a MeshPart tagged
    // RGbloxMesh and its SurfaceAppearance are created by AssetService from their asset ids.
    const meshNum = node.className === "MeshPart" && node.attributes?.RGbloxMesh !== undefined ? assetNumber(node.properties?.MeshId) : undefined;
    const maps = inMesh && node.className === "SurfaceAppearance" ? SURFACE_MAPS.filter((k) => assetNumber(node.properties?.[k]) !== undefined) : [];
    const skip = new Set<string>();
    if (meshNum !== undefined) {
      usesAssetService = true;
      const opts = ["CollisionFidelity", "RenderFidelity"].filter((k) => node.properties?.[k] !== undefined).map((k) => `${k} = ${fmtValue(k, node.properties![k], "MeshPart")}`);
      lines.push(`${ind}local ${varName}: any = AssetService:CreateMeshPartAsync(Content.fromAssetId(${meshNum}), { ${opts.join(", ")} })`);
      for (const k of ["MeshId", "CollisionFidelity", "RenderFidelity"]) skip.add(k);
    } else if (maps.length) {
      usesAssetService = true;
      lines.push(`${ind}local ${varName}: any = AssetService:CreateSurfaceAppearanceAsync({ ${maps.map((k) => `${k} = Content.fromAssetId(${assetNumber(node.properties![k])})`).join(", ")} })`);
      for (const k of maps) skip.add(k);
    } else {
      // Typed `any` so property writes need no cast: a line that starts with `(` after a statement is a Luau syntax
      // error ("ambiguous syntax"), which is how earlier builders failed to parse.
      lines.push(`${ind}local ${varName}: any = Instance.new(${JSON.stringify(node.className)})`);
    }
    if (node.name) lines.push(`${ind}${varName}.Name = ${JSON.stringify(node.name)}`);

    if (node.properties) {
      const propKeys = Object.keys(node.properties).filter((k) => !skip.has(k)).sort();
      for (const k of propKeys) {
        const expr = fmtValue(k, node.properties[k], node.className);
        if (expr !== undefined) {
          lines.push(`${ind}${varName}${luauIndex(k)} = ${expr}`);
        }
      }
    }

    if (node.attributes) {
      for (const k of Object.keys(node.attributes).sort()) {
        const raw = node.attributes[k];
        const str = typeof raw === "string" ? raw : isPlainObject(raw) && typeof raw.String === "string" ? raw.String : undefined;
        const isTarget = k === "Rojo_Id" && str !== undefined;
        const isReferrer = k.startsWith("Rojo_Target_") && str !== undefined;
        if (isTarget) refIds.set(str, varName);
        if (isReferrer) refLinks.push({ varName, prop: k.slice("Rojo_Target_".length), id: str });
        if ((isTarget || isReferrer) && !kept.has(varName)) {
          kept.add(varName);
          lines.push(`${ind}refs.${varName} = ${varName}`);
        }
        lines.push(`${ind}${varName}:SetAttribute(${JSON.stringify(k)}, ${fmtAttr(raw)})`);
      }
    }

    for (const child of node.children ?? []) {
      lines.push(`${ind}do`);
      emitNode(child, depth + 1, varName, meshNum !== undefined);
      lines.push(`${ind}end`);
    }

    if (parentVar) {
      lines.push(`${ind}${varName}.Parent = ${parentVar}`);
    }
    return varName;
  };

  const rootVar = emitNode(root, 1);
  const links = refLinks.filter((link) => refIds.has(link.id) && /^[A-Za-z0-9_]+$/.test(link.prop));
  for (const link of links) lines.push(`\trefs.${link.varName}${luauIndex(link.prop)} = refs.${refIds.get(link.id)}`);
  if (kept.size > 0) lines.splice(bodyStart, 0, "\tlocal refs: { [string]: any } = {}");
  if (usesAssetService) lines.splice(bodyStart, 0, '\tlocal AssetService = game:GetService("AssetService")');
  lines.push(`\t${rootVar}.Parent = parent`);
  lines.push(`\treturn ${rootVar}`);
  lines.push("end");
  lines.push("");
  return lines.join("\n");
}

/**
 * A ProceduralModel generator module (ADR-015): it rebuilds the compiled model and applies the attributes the owner
 * changes in Studio. Color1..ColorN replace the model's palette colours, Detail = false drops parts marked
 * RGbloxDetail, and a changed Size scales the model uniformly (positions, sizes, attachments, light ranges).
 */
export function emitProceduralGenerator(model: RojoModelNode, opts: { name: string; palette: Array<[number, number, number]>; baseSize: [number, number, number] }): string {
  const builder = emitLuauBuilder(model, `RGblox procedural body: ${opts.name}`).replace(/^--!strict\n/, "");
  const c3 = (rgb: [number, number, number]): string => `Color3.fromRGB(${rgb.map((v) => Math.round(v * 255)).join(", ")})`;
  const r = (n: number): number => Math.round(n * 10_000) / 10_000;
  return [
    "--!strict",
    `-- RGblox procedural generator: ${opts.name} (generated by model_build; see ADR-015).`,
    "-- Its ProceduralModel regenerates when an attribute or Size changes: Color1..ColorN each replace one of the",
    "-- model's palette colours, Detail = false drops small decorative parts, and a new Size scales the model.",
    "local Generator = {}",
    "",
    "Generator.Attributes = {",
    ...opts.palette.map((rgb, i) => `\tColor${i + 1} = ${c3(rgb)},`),
    "\tDetail = true,",
    "}",
    "",
    `local BASE_SIZE = Vector3.new(${opts.baseSize.map(r).join(", ")})`,
    `local PALETTE = { ${opts.palette.map(c3).join(", ")} }`,
    "",
    `local build = (function()\n${builder}\nend)()`,
    "",
    "local function sameColor(a: Color3, b: Color3): boolean",
    "\treturn math.abs(a.R - b.R) < 0.004 and math.abs(a.G - b.G) < 0.004 and math.abs(a.B - b.B) < 0.004",
    "end",
    "",
    "local function scaleTree(root: Instance, k: number)",
    "\tfor _, d in root:GetDescendants() do",
    '\t\tif d:IsA("BasePart") then',
    "\t\t\tlocal cf = d.CFrame",
    "\t\t\td.Size *= k",
    "\t\t\td.CFrame = (cf - cf.Position) + cf.Position * k",
    '\t\telseif d:IsA("Attachment") then',
    "\t\t\td.Position *= k",
    '\t\telseif d:IsA("Light") then',
    "\t\t\tlocal light: any = d",
    "\t\t\tlight.Range = math.min(60, light.Range * k)",
    "\t\tend",
    "\tend",
    "end",
    "",
    "function Generator.OnGenerate(params: any, container: Instance)",
    "\tlocal attrs = params.Attributes or {}",
    "\tlocal model = build(container)",
    "\tfor _, d in model:GetDescendants() do",
    '\t\tif d:IsA("BasePart") then',
    '\t\t\tif attrs.Detail == false and d:GetAttribute("RGbloxDetail") then',
    "\t\t\t\td:Destroy()",
    "\t\t\telse",
    "\t\t\t\tfor i, base in PALETTE do",
    "\t\t\t\t\tif sameColor(d.Color, base) then",
    '\t\t\t\t\t\tlocal want = attrs["Color" .. i]',
    '\t\t\t\t\t\tif typeof(want) == "Color3" then',
    "\t\t\t\t\t\t\td.Color = want",
    "\t\t\t\t\t\tend",
    "\t\t\t\t\t\tbreak",
    "\t\t\t\t\tend",
    "\t\t\t\tend",
    "\t\t\tend",
    "\t\tend",
    "\tend",
    "\tlocal size: Vector3 = params.Size or BASE_SIZE",
    "\tlocal k = math.min(size.X / BASE_SIZE.X, size.Y / BASE_SIZE.Y, size.Z / BASE_SIZE.Z)",
    "\tif k > 0 and math.abs(k - 1) > 1e-3 then",
    "\t\tscaleTree(model, k)",
    "\tend",
    "end",
    "",
    "return Generator",
    "",
  ].join("\n");
}
