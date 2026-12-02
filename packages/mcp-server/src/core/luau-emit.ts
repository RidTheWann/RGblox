import { isPlainObject } from "../util/json.ts";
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
  ItemLineAlignment: "ItemLineAlignment",
  EasingStyle: "EasingStyle",
  EasingDirection: "EasingDirection",
  ActuatorType: "ActuatorType",
  EmissionDirection: "NormalId",
};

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

function fmtValue(prop: string, val: unknown): string | undefined {
  if (typeof val === "boolean") return String(val);
  if (typeof val === "number") return fmtNum(val);
  if (typeof val === "string") {
    const enumType = PROP_ENUM_MAP[prop];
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
    if (Array.isArray(inner)) {
      const kps = inner.map((kp) => {
        const k = kp as { Time: number; Value: number; Envelope?: number };
        return `NumberSequenceKeypoint.new(${fmtNum(k.Time)}, ${fmtNum(k.Value)}, ${fmtNum(k.Envelope ?? 0)})`;
      });
      return `NumberSequence.new({ ${kps.join(", ")} })`;
    }
  }
  if (kind === "ColorSequence") {
    if (isPlainObject(inner) && Array.isArray(inner.Color3)) {
      const c = inner.Color3 as number[];
      return `ColorSequence.new(Color3.new(${fmtNum(Number(c[0]))}, ${fmtNum(Number(c[1]))}, ${fmtNum(Number(c[2]))}))`;
    }
    if (Array.isArray(inner)) {
      const kps = inner.map((kp) => {
        const k = kp as { Time: number; Color: number[] };
        return `ColorSequenceKeypoint.new(${fmtNum(k.Time)}, Color3.new(${fmtNum(Number(k.Color[0]))}, ${fmtNum(Number(k.Color[1]))}, ${fmtNum(Number(k.Color[2]))}))`;
      });
      return `ColorSequence.new({ ${kps.join(", ")} })`;
    }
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
    const enumType = PROP_ENUM_MAP[prop] ?? prop;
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

export function emitLuauBuilder(root: RojoModelNode, headerComment?: string): string {
  const lines: string[] = [
    "--!strict",
    headerComment ? `-- ${headerComment}` : "-- Generated by RGblox adaptive builder (zero external sync tool required).",
    "",
    "return function(parent: Instance?): Instance",
  ];

  let idx = 0;
  const emitNode = (node: RojoModelNode, parentVar?: string): string => {
    idx += 1;
    const varName = `n${idx}`;
    lines.push(`\tlocal ${varName} = Instance.new(${JSON.stringify(node.className)})`);
    if (node.name) lines.push(`\t${varName}.Name = ${JSON.stringify(node.name)}`);

    if (node.properties) {
      const propKeys = Object.keys(node.properties).sort();
      for (const k of propKeys) {
        const expr = fmtValue(k, node.properties[k]);
        if (expr !== undefined) {
          lines.push(`\t(${varName} :: any)[${JSON.stringify(k)}] = ${expr}`);
        }
      }
    }

    if (node.attributes) {
      for (const k of Object.keys(node.attributes).sort()) {
        lines.push(`\t${varName}:SetAttribute(${JSON.stringify(k)}, ${fmtAttr(node.attributes[k])})`);
      }
    }

    for (const child of node.children ?? []) {
      emitNode(child, varName);
    }

    if (parentVar) {
      lines.push(`\t${varName}.Parent = ${parentVar}`);
    }
    return varName;
  };

  const rootVar = emitNode(root);
  lines.push(`\t${rootVar}.Parent = parent`);
  lines.push(`\treturn ${rootVar}`);
  lines.push("end");
  lines.push("");
  return lines.join("\n");
}
