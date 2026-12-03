import { canonicalJson, isPlainObject } from "../util/json.ts";

const EPS = 1e-4;

function numEq(a: unknown, b: unknown): boolean {
  return typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));
}

function arrEq(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((x, i) => (Array.isArray(x) ? arrEq(x, b[i]) : numEq(x, b[i]) || x === b[i]));
}

/**
 * Colors compare per 8-bit channel when the live value is quantized: Studio stores BasePart.Color (and other
 * Color3uint8-backed properties) in 1/255 steps, so 0.369 reads back as 94/255 = 0.3686.
 */
function colorEq(a: unknown, b: unknown): boolean {
  if (arrEq(a, b)) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== 3 || b.length !== 3) return false;
  const byte = (x: unknown) => Math.round(Number(x) * 255);
  const quantized = b.every((x) => typeof x === "number" && Math.abs(x * 255 - Math.round(x * 255)) < 1e-3);
  return quantized && a.every((x, i) => typeof x === "number" && byte(x) === byte(b[i]));
}

const WRAPPERS = ["String", "Bool", "Float64", "Float32", "Int32", "Int64"] as const;

/** Unwrap Rojo attribute wrappers ({ "String": "x" } -> "x"). */
export function unwrapScalar(v: unknown): unknown {
  if (isPlainObject(v)) {
    const keys = Object.keys(v);
    if (keys.length === 1 && (WRAPPERS as readonly string[]).includes(keys[0]!)) return v[keys[0]!];
  }
  return v;
}

/**
 * Normalize a local NumberSequence/ColorSequence value to the live array form. Accepts the legacy RGblox array
 * (`[{ Time, Value }]`) and Rojo's canonical object (`{ keypoints: [{ time, value, envelope }] }`).
 */
export function canonicalSequence(type: "NumberSequence" | "ColorSequence", v: unknown): unknown[] | undefined {
  const list = Array.isArray(v) ? v : isPlainObject(v) && Array.isArray(v.keypoints) ? v.keypoints : undefined;
  if (!list) return undefined;
  return list.map((kp) => {
    const k = (isPlainObject(kp) ? kp : {}) as Record<string, unknown>;
    const time = Number(k.Time ?? k.time ?? 0);
    if (type === "NumberSequence") return { Time: time, Value: Number(k.Value ?? k.value ?? 0), Envelope: Number(k.Envelope ?? k.envelope ?? 0) };
    return { Time: time, Color: (k.Color ?? k.color ?? [0, 0, 0]) as number[] };
  });
}

/** Convert any sequence form to Rojo's canonical `{ keypoints: [...] }` JSON (what `rojo build` accepts). */
export function toRojoSequence(type: "NumberSequence" | "ColorSequence", v: unknown): { keypoints: Array<Record<string, unknown>> } {
  const kps = canonicalSequence(type, v) ?? [];
  return {
    keypoints: kps.map((kp) => {
      const k = kp as { Time: number; Value?: number; Envelope?: number; Color?: number[] };
      return type === "NumberSequence" ? { time: k.Time, value: k.Value ?? 0, envelope: k.Envelope ?? 0 } : { time: k.Time, color: k.Color ?? [0, 0, 0] };
    }),
  };
}

/**
 * Compare a local Rojo-style value (explicit or implicit) with a live value as encoded by the probe's `enc`.
 * Implicit forms are matched against the live type, mirroring how the apply payload coerces them.
 */
export function valuesEqual(localRaw: unknown, live: unknown): boolean {
  const local = unwrapScalar(localRaw);
  if (live === undefined) return false;
  if (typeof local === "number") {
    if (isPlainObject(live) && "Enum" in live) return live.Enum === local;
    if (isPlainObject(live) && "BrickColor" in live) return live.BrickColor === local;
    return numEq(local, live);
  }
  if (typeof local === "boolean") return local === live;
  if (typeof local === "string") {
    if (isPlainObject(live) && "EnumName" in live) return live.EnumName === local;
    return local === live;
  }
  if (Array.isArray(local)) {
    if (!isPlainObject(live)) return false;
    const [type] = Object.keys(live).filter((k) => k !== "EnumName");
    if (!type) return false;
    const lv = live[type];
    if (type === "CFrame" && isPlainObject(lv)) {
      const flat = [...(lv.position as number[]), ...(lv.orientation as number[][]).flat()];
      return arrEq(local, flat);
    }
    if (type === "Color3") return colorEq(local, lv);
    return arrEq(local, lv);
  }
  if (isPlainObject(local)) {
    const keys = Object.keys(local);
    const type = keys[0];
    if (keys.length !== 1 || !type) return canonicalJson(local) === canonicalJson(live);
    const lv = local[type];
    if (!isPlainObject(live)) return false;
    if (type === "Enum") return live.Enum === lv || live.EnumName === lv;
    if (type === "Color3uint8" && "Color3" in live && Array.isArray(lv)) {
      return arrEq(
        lv.map((x) => (x as number) / 255),
        live.Color3,
      ) || arrEq(lv, (live.Color3 as number[]).map((x) => Math.round(x * 255)));
    }
    if (type === "Color3" && Array.isArray(lv) && Array.isArray(live.Color3)) return colorEq(lv, live.Color3);
    if (type === "CFrame" && isPlainObject(lv) && isPlainObject(live.CFrame)) {
      return arrEq(lv.position, live.CFrame.position) && arrEq(lv.orientation, live.CFrame.orientation);
    }
    const seq = type === "NumberSequence" || type === "ColorSequence" ? canonicalSequence(type, lv) : undefined;
    if (type === "NumberSequence" && seq && Array.isArray(live.NumberSequence)) {
      const lvs = seq as Array<{ Time: number; Value: number; Envelope?: number }>;
      const b = live.NumberSequence as Array<{ Time: number; Value: number; Envelope?: number }>;
      return (
        lvs.length === b.length &&
        lvs.every((kp, i) => {
          const a = kp;
          const o = b[i]!;
          return numEq(a.Time, o.Time) && numEq(a.Value, o.Value) && numEq(a.Envelope ?? 0, o.Envelope ?? 0);
        })
      );
    }
    if (type === "ColorSequence" && seq && Array.isArray(live.ColorSequence)) {
      const lvs = seq as Array<{ Time: number; Color: number[] }>;
      const b = live.ColorSequence as Array<{ Time: number; Color: number[] }>;
      return (
        lvs.length === b.length &&
        lvs.every((kp, i) => {
          const a = kp;
          const o = b[i]!;
          return numEq(a.Time, o.Time) && arrEq(a.Color, o.Color);
        })
      );
    }
    if (type === "Font" && isPlainObject(lv)) {
      const b = live.Font;
      return isPlainObject(b) && lv.family === b.family && (lv.weight ?? "Regular") === b.weight && (lv.style ?? "Normal") === b.style;
    }
    if (type === "PhysicalProperties" && isPlainObject(lv) && isPlainObject(live.PhysicalProperties)) {
      const a = lv as Record<string, number | undefined>;
      const b = live.PhysicalProperties as Record<string, number | undefined>;
      return (
        numEq(a.Density, b.Density) &&
        numEq(a.Friction, b.Friction) &&
        numEq(a.Elasticity, b.Elasticity) &&
        numEq(a.FrictionWeight ?? 1, b.FrictionWeight ?? 1) &&
        numEq(a.ElasticityWeight ?? 1, b.ElasticityWeight ?? 1)
      );
    }
    if (!(type in live)) return false;
    const other = live[type];
    if (Array.isArray(lv)) return arrEq(lv, other);
    return numEq(lv, other) || canonicalJson(lv) === canonicalJson(other);
  }
  return canonicalJson(local) === canonicalJson(live);
}

/** Convert a live-encoded value to Rojo's explicit JSON form for files written by pull. */
export function liveToRojo(live: unknown): unknown {
  if (!isPlainObject(live)) return live;
  if ("Enum" in live) return { Enum: live.Enum };
  if ("Special" in live || "Unsupported" in live || "Ref" in live || "Unreadable" in live) return undefined;
  if (Array.isArray(live.NumberSequence)) return { NumberSequence: toRojoSequence("NumberSequence", live.NumberSequence) };
  if (Array.isArray(live.ColorSequence)) return { ColorSequence: toRojoSequence("ColorSequence", live.ColorSequence) };
  return live;
}

/** True when a live value can be written back by the apply payload. */
export function isRestorable(live: unknown): boolean {
  return !(isPlainObject(live) && ("Special" in live || "Unsupported" in live || "Ref" in live || "Unreadable" in live));
}
