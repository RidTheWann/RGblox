import { canonicalJson, isPlainObject } from "../util/json.ts";

const EPS = 1e-4;

function numEq(a: unknown, b: unknown): boolean {
  return typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));
}

function arrEq(a: unknown, b: unknown): boolean {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((x, i) => (Array.isArray(x) ? arrEq(x, b[i]) : numEq(x, b[i]) || x === b[i]));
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
    if (type === "CFrame" && isPlainObject(lv) && isPlainObject(live.CFrame)) {
      return arrEq(lv.position, live.CFrame.position) && arrEq(lv.orientation, live.CFrame.orientation);
    }
    if (type === "NumberSequence" && Array.isArray(lv) && Array.isArray(live.NumberSequence)) {
      const b = live.NumberSequence as Array<{ Time: number; Value: number; Envelope?: number }>;
      return (
        lv.length === b.length &&
        lv.every((kp, i) => {
          const a = kp as { Time: number; Value: number; Envelope?: number };
          const o = b[i]!;
          return numEq(a.Time, o.Time) && numEq(a.Value, o.Value) && numEq(a.Envelope ?? 0, o.Envelope ?? 0);
        })
      );
    }
    if (type === "ColorSequence" && Array.isArray(lv) && Array.isArray(live.ColorSequence)) {
      const b = live.ColorSequence as Array<{ Time: number; Color: number[] }>;
      return (
        lv.length === b.length &&
        lv.every((kp, i) => {
          const a = kp as { Time: number; Color: number[] };
          const o = b[i]!;
          return numEq(a.Time, o.Time) && arrEq(a.Color, o.Color);
        })
      );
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
  return live;
}

/** True when a live value can be written back by the apply payload. */
export function isRestorable(live: unknown): boolean {
  return !(isPlainObject(live) && ("Special" in live || "Unsupported" in live || "Ref" in live || "Unreadable" in live));
}
