import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderCellRgba, type CellSource, type IconAtlasPlan, type IconFinish } from "./icon-atlas.ts";
import type { IconColors } from "./icons.ts";
import { ensureStateDir, STATE_DIR } from "./state.ts";

// Icon cell cache (ADR-023). A finished cell is a pure function of the drawing code, the icon, the finish, the cell
// size, the ink and the icon's colours, so its bytes can be kept under a key made of exactly those: in memory for the
// life of the server process (one session), and on disk under the project's .rgblox/ (ignored by git) across sessions.
// The code is fingerprinted, not versioned by hand: any change to it changes every key. Disk entries carry their key
// and a hash of their bytes; anything that does not check out is rendered again, never used.

/** Where the disk cache lives, relative to the project root. */
export const CELL_CACHE_DIR = `${STATE_DIR}/cache/icons`;
/** Default caps: memory for one session, disk per project. A 128 px cell is 64 KB, a 64 px cell 16 KB. */
export const CELL_MEMORY_LIMIT = 32 * 1024 * 1024;
export const CELL_DISK_LIMIT = 64 * 1024 * 1024;

const MAGIC = Buffer.from("RGBXCEL1");
const HEADER = MAGIC.length + 2 + 32 + 32;

let fingerprint: string | undefined;

/**
 * sha256 of the code that draws cells. Run from the bundle, the bundle itself; run from sources, every module beside
 * this one (the whole core, a superset of the renderer). Unreadable code gives a random value: the disk cache then
 * never matches across processes, which is slow but never wrong.
 */
export function codeFingerprint(): string {
  if (fingerprint) return fingerprint;
  const hash = createHash("sha256");
  try {
    const self = fileURLToPath(import.meta.url);
    if (self.endsWith(".ts")) {
      const dir = dirname(self);
      for (const file of readdirSync(dir).filter((f) => f.endsWith(".ts")).sort()) hash.update(file).update("\0").update(readFileSync(join(dir, file)));
    } else {
      hash.update(readFileSync(self));
    }
  } catch {
    hash.update(randomBytes(32));
  }
  fingerprint = hash.digest("hex");
  return fingerprint;
}

export interface CellKeyParts {
  name: string;
  finish: IconFinish;
  cell: number;
  ink: string;
  colors?: Partial<IconColors>;
}

/** The key of one finished cell: every input of `renderCell` plus the code fingerprint. Colours come sorted from the plan. */
export function cellKey(parts: CellKeyParts, code: string = codeFingerprint()): string {
  return createHash("sha256")
    .update(JSON.stringify([code, parts.name, parts.finish, parts.cell, parts.ink, parts.colors ?? null]))
    .digest("hex");
}

/** The key of a whole sheet: its layout and every cell's key. Equal keys mean equal pixels. */
export function atlasRenderKey(plan: IconAtlasPlan, code: string = codeFingerprint()): string {
  const cells = plan.names.map((name) => cellKey({ name, finish: plan.finish, cell: plan.cell, ink: plan.ink, colors: plan.colors[name] }, code));
  return createHash("sha256").update(JSON.stringify({ size: plan.size, icons: plan.icons, cells })).digest("hex");
}

/** Finished cells in memory, least recently used first out, within a byte limit. */
export class CellMemory {
  readonly limit: number;
  #entries = new Map<string, Uint8Array>();
  #bytes = 0;

  constructor(limit: number = CELL_MEMORY_LIMIT) {
    this.limit = limit;
  }

  get bytes(): number {
    return this.#bytes;
  }

  get size(): number {
    return this.#entries.size;
  }

  get(key: string): Uint8Array | undefined {
    const v = this.#entries.get(key);
    if (v) {
      this.#entries.delete(key);
      this.#entries.set(key, v);
    }
    return v;
  }

  set(key: string, value: Uint8Array): void {
    if (value.length > this.limit) return;
    const old = this.#entries.get(key);
    if (old) {
      this.#bytes -= old.length;
      this.#entries.delete(key);
    }
    this.#entries.set(key, value);
    this.#bytes += value.length;
    for (const [k, v] of this.#entries) {
      if (this.#bytes <= this.limit) break;
      this.#entries.delete(k);
      this.#bytes -= v.length;
    }
  }

  clear(): void {
    this.#entries.clear();
    this.#bytes = 0;
  }
}

const sessionMemory = new CellMemory();
/** Disk entries this process wrote or read intact, so a write run knows which cells it still has to store. */
const knownOnDisk = new Set<string>();

/** Forgets every cell this process holds in memory (the disk cache stays). */
export function clearIconCellMemory(): void {
  sessionMemory.clear();
  knownOnDisk.clear();
}

let lastStamp = 0;
/** File times that grow with every use in this process, so the oldest-first pruning sees the true order. */
function stamp(): Date {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp);
}

export interface IconCellCacheOptions {
  /** Project root; without it the cache is memory only. */
  root?: string;
  /** Write cells to disk (write runs). A dry run reads the disk cache but writes nothing, repairs included. */
  persist?: boolean;
  memory?: CellMemory;
  diskLimitBytes?: number;
  /** Code fingerprint override (tests); the real one by default. */
  code?: string;
}

/** One gui_build call's view of the cache, with counts of where its cells came from. */
export class IconCellCache {
  readonly stats = { rendered: 0, memory: 0, disk: 0, corrupt: 0 };
  readonly #dir: string | undefined;
  readonly #root: string | undefined;
  readonly #persist: boolean;
  readonly #memory: CellMemory;
  readonly #diskLimit: number;
  readonly #code: string;

  constructor(opts: IconCellCacheOptions = {}) {
    this.#root = opts.root;
    this.#dir = opts.root ? join(opts.root, CELL_CACHE_DIR) : undefined;
    this.#persist = opts.persist === true && opts.root !== undefined;
    this.#memory = opts.memory ?? sessionMemory;
    this.#diskLimit = opts.diskLimitBytes ?? CELL_DISK_LIMIT;
    this.#code = opts.code ?? codeFingerprint();
  }

  /** This cache as a cell source for `atlasPixels` / `renderIconAtlas`. */
  get source(): CellSource {
    return (plan, name) => this.cell(plan, name);
  }

  /** The finished cell: from memory, else an intact disk entry, else rendered (and stored). */
  cell(plan: IconAtlasPlan, name: string): Uint8Array {
    const key = cellKey({ name, finish: plan.finish, cell: plan.cell, ink: plan.ink, colors: plan.colors[name] }, this.#code);
    const file = this.#dir ? join(this.#dir, `${key}.cell`) : undefined;
    const inMemory = this.#memory.get(key);
    if (inMemory) {
      this.stats.memory++;
      if (file && this.#persist && !knownOnDisk.has(file)) this.#store(file, key, plan.cell, inMemory);
      return inMemory;
    }
    if (file && existsSync(file)) {
      const fromDisk = readEntry(file, key, plan.cell);
      if (fromDisk) {
        this.stats.disk++;
        knownOnDisk.add(file);
        if (this.#persist) touch(file);
        this.#memory.set(key, fromDisk);
        return fromDisk;
      }
      this.stats.corrupt++;
      knownOnDisk.delete(file);
    }
    const rendered = renderCellRgba(plan, name);
    this.stats.rendered++;
    this.#memory.set(key, rendered);
    if (file && this.#persist) this.#store(file, key, plan.cell, rendered);
    return rendered;
  }

  /** After a write run: drops the least recently used disk entries while the cache is over its limit. */
  flush(): void {
    if (!this.#persist || !this.#dir || !existsSync(this.#dir)) return;
    const entries = readdirSync(this.#dir)
      .filter((f) => f.endsWith(".cell") || f.endsWith(".tmp"))
      .map((f) => {
        const path = join(this.#dir!, f);
        const st = statSync(path);
        return { path, size: st.size, used: st.mtimeMs };
      })
      .sort((a, b) => a.used - b.used || (a.path < b.path ? -1 : 1));
    let total = entries.reduce((n, e) => n + e.size, 0);
    if (total <= this.#diskLimit) return;
    // Prune to three quarters of the limit, so the next few writes do not prune again.
    for (const e of entries) {
      if (total <= this.#diskLimit * 0.75) break;
      rmSync(e.path, { force: true });
      knownOnDisk.delete(e.path);
      total -= e.size;
    }
  }

  #store(file: string, key: string, cell: number, rgba: Uint8Array): void {
    try {
      ensureStateDir(this.#root!);
      mkdirSync(this.#dir!, { recursive: true });
      const header = Buffer.alloc(HEADER);
      MAGIC.copy(header, 0);
      header.writeUInt16BE(cell, MAGIC.length);
      Buffer.from(key, "hex").copy(header, MAGIC.length + 2);
      createHash("sha256").update(rgba).digest().copy(header, MAGIC.length + 2 + 32);
      const tmp = `${file}.${process.pid}.tmp`;
      writeFileSync(tmp, Buffer.concat([header, rgba]));
      renameSync(tmp, file);
      touch(file);
      knownOnDisk.add(file);
    } catch {
      // A cache that cannot be written only costs a render next time.
    }
  }
}

/** A disk entry's cell bytes, or undefined unless magic, size, key and payload hash all check out. */
function readEntry(file: string, key: string, cell: number): Uint8Array | undefined {
  let buf: Buffer;
  try {
    buf = readFileSync(file);
  } catch {
    return undefined;
  }
  if (buf.length !== HEADER + cell * cell * 4) return undefined;
  if (!buf.subarray(0, MAGIC.length).equals(MAGIC)) return undefined;
  if (buf.readUInt16BE(MAGIC.length) !== cell) return undefined;
  if (buf.subarray(MAGIC.length + 2, MAGIC.length + 34).toString("hex") !== key) return undefined;
  const payload = buf.subarray(HEADER);
  if (!createHash("sha256").update(payload).digest().equals(buf.subarray(MAGIC.length + 34, HEADER))) return undefined;
  return new Uint8Array(payload);
}

function touch(file: string): void {
  try {
    const t = stamp();
    utimesSync(file, t, t);
  } catch {
    // Pruning order only.
  }
}
