import { isPlainObject } from "../util/json.ts";
import { pathKey } from "../project/types.ts";

export interface LiveNode {
  p: string[];
  c: string;
  h?: string;
  rc?: string;
  m?: boolean;
  a?: Record<string, unknown>;
  pr?: Record<string, unknown>;
  dup?: number;
  cut?: boolean;
  src?: string;
}

export interface LiveState {
  nodes: LiveNode[];
  missingRoots: string[][];
  truncated: boolean;
  placeId: number;
  errors: Array<{ p: string[]; err: string }>;
}

/** Lune/Studio JSON encoders turn empty Luau tables into {} or []; normalize to arrays. */
export function asArray<T>(v: unknown): T[] {
  if (Array.isArray(v)) return v as T[];
  return [];
}

export function asRecord(v: unknown): Record<string, unknown> | undefined {
  return isPlainObject(v) && Object.keys(v).length > 0 ? v : undefined;
}

function normalizeNode(raw: unknown): LiveNode | undefined {
  if (!isPlainObject(raw) || !Array.isArray(raw.p) || typeof raw.c !== "string") return undefined;
  const n: LiveNode = { p: raw.p.map(String), c: raw.c };
  if (typeof raw.h === "string") n.h = raw.h;
  if (typeof raw.rc === "string") n.rc = raw.rc;
  if (raw.m === true) n.m = true;
  const a = asRecord(raw.a);
  if (a) n.a = a;
  const pr = asRecord(raw.pr);
  if (pr) n.pr = pr;
  if (typeof raw.dup === "number") n.dup = raw.dup;
  if (raw.cut === true) n.cut = true;
  if (typeof raw.src === "string") n.src = raw.src;
  return n;
}

export function parseLiveState(result: unknown): LiveState {
  if (!isPlainObject(result) || (result.kind !== "probe" && result.kind !== "capture")) {
    throw new Error("Not an RGblox probe result");
  }
  return {
    nodes: asArray<unknown>(result.nodes).map(normalizeNode).filter((n): n is LiveNode => n !== undefined),
    missingRoots: asArray<string[]>(result.missingRoots ?? result.missing),
    truncated: result.truncated === true,
    placeId: typeof result.placeId === "number" ? result.placeId : 0,
    errors: asArray(result.errors),
  };
}

export function indexLive(state: LiveState): Map<string, LiveNode> {
  const m = new Map<string, LiveNode>();
  for (const n of state.nodes) m.set(pathKey(n.p), n);
  return m;
}
