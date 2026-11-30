import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isPlainObject } from "../util/json.ts";

export interface PushRecord {
  h?: string;
  c: string;
}

export interface PlaceState {
  updatedAt: string;
  lastPlan?: string;
  nodes: Record<string, PushRecord>;
}

export interface RgbloxState {
  version: 1;
  places: Record<string, PlaceState>;
}

export const STATE_DIR = ".rgblox";

export function stateDir(root: string): string {
  return join(root, STATE_DIR);
}

export function readState(root: string): RgbloxState {
  const file = join(stateDir(root), "state.json");
  if (!existsSync(file)) return { version: 1, places: {} };
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    if (isPlainObject(raw) && raw.version === 1 && isPlainObject(raw.places)) return raw as unknown as RgbloxState;
  } catch {
    // corrupt state is treated as empty; diff then reports unmanaged/conflicts conservatively
  }
  return { version: 1, places: {} };
}

export function writeState(root: string, state: RgbloxState): void {
  const dir = stateDir(root);
  ensureStateDir(root);
  const file = join(dir, "state.json");
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n");
  renameSync(tmp, file);
}

export function ensureStateDir(root: string): string {
  const dir = stateDir(root);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, ".gitignore"), "*\n");
  }
  return dir;
}

export function placeKey(placeId: number, studioName: string | undefined): string {
  return placeId > 0 ? `place:${placeId}` : `studio:${studioName ?? "unknown"}`;
}
