import { readFileSync } from "node:fs";
import { editDistance } from "../util/edit-distance.ts";
import type { Finding } from "./ladder.ts";

/**
 * Roblox API names from the pinned luau-lsp definitions file (ADR-044). They are used for two things:
 * - "did you mean" hints on luau-lsp's findings about names that do not exist;
 * - an offline check of `Instance.new("...")`, `:GetService("...")` and `Enum.X.Y` when luau-lsp is not installed.
 * Those are the API names models most often invent. The file must already be on disk (resolveDefinitions).
 */
export interface RobloxApi {
  /** Instance classes (Instance and everything that extends it) to their own members. */
  classes: Map<string, Set<string>>;
  /** Class to the class it extends. */
  parents: Map<string, string>;
  /** Enum name (Material) to its items (Plastic, ...). */
  enums: Map<string, Set<string>>;
}

const TYPE_HEAD = /^declare (?:extern type|class) ([A-Za-z_]\w*)(?: extends ([A-Za-z_]\w*))?(?: with)?\s*(end)?\s*$/;
const MEMBER = /^\t+(?:function\s+)?([A-Za-z_]\w*)\s*[:(]/;
const ENUM_ENTRY = /^\t([A-Za-z_]\w*): ([A-Za-z_]\w*),?\s*$/;

export function parseDefinitions(text: string): RobloxApi {
  const members = new Map<string, Set<string>>();
  const parents = new Map<string, string>();
  const enumTypes = new Map<string, string>();
  let current: Set<string> | undefined;
  let inEnumList = false;
  for (const line of text.split(/\r?\n/)) {
    if (inEnumList) {
      if (line.startsWith("}")) inEnumList = false;
      else {
        const m = ENUM_ENTRY.exec(line);
        if (m) enumTypes.set(m[1]!, m[2]!);
      }
      continue;
    }
    if (current) {
      if (line === "end") current = undefined;
      else {
        const m = MEMBER.exec(line);
        if (m) current.add(m[1]!);
      }
      continue;
    }
    if (line.startsWith("type ENUM_LIST = {")) {
      inEnumList = true;
      continue;
    }
    const head = TYPE_HEAD.exec(line);
    if (head) {
      const set = new Set<string>();
      members.set(head[1]!, set);
      if (head[2]) parents.set(head[1]!, head[2]);
      if (!head[3]) current = set;
    }
  }
  const classes = new Map<string, Set<string>>();
  for (const [name, own] of members) {
    for (let c: string | undefined = name, depth = 0; c && depth < 64; c = parents.get(c), depth++) {
      if (c === "Instance") {
        classes.set(name, own);
        break;
      }
    }
  }
  const enums = new Map<string, Set<string>>();
  for (const [name, type] of enumTypes) enums.set(name, members.get(type) ?? new Set());
  return { classes, parents, enums };
}

const loaded = new Map<string, RobloxApi>();

/** The parsed definitions at `path`, once per process. Undefined when the file cannot be read or holds no classes. */
export function loadRobloxApi(path: string): RobloxApi | undefined {
  const hit = loaded.get(path);
  if (hit) return hit;
  try {
    const api = parseDefinitions(readFileSync(path, "utf8"));
    if (api.classes.size === 0) return undefined;
    loaded.set(path, api);
    return api;
  } catch {
    return undefined;
  }
}

/** The closest candidate: at most two edits, or a quarter of the name's length for long names; case is ignored. */
export function closestName(name: string, candidates: Iterable<string>): string | undefined {
  const n = name.toLowerCase();
  const limit = Math.max(2, Math.floor(name.length / 4));
  let best: string | undefined;
  let bestD = Infinity;
  for (const c of candidates) {
    if (Math.abs(c.length - name.length) > limit) continue;
    const d = editDistance(n, c.toLowerCase(), true);
    if (d <= limit && (d < bestD || (d === bestD && best !== undefined && c < best))) {
      best = c;
      bestD = d;
    }
  }
  return best;
}

/** Members of a class and every class it extends. */
function membersOf(api: RobloxApi, cls: string): Set<string> {
  const out = new Set<string>();
  for (let c: string | undefined = cls, depth = 0; c && depth < 64; c = api.parents.get(c), depth++) {
    for (const m of api.classes.get(c) ?? []) out.add(m);
  }
  return out;
}

const hint = (s: string | undefined): string => (s ? `; did you mean ${s}?` : "");

const ENUM_KEY = /^Key '(\w+)' not found in external type 'Enum\.(\w+)'$/;
const CLASS_KEY = /^Key '(\w+)' not found in external type '(\w+)'$/;
const BAD_SERVICE = /^Invalid service name '(\w+)'$/;
const BAD_CLASS = /^Invalid class name '(\w+)'$/;
const NO_KEY = /^Type '(.*)' does not have key '(\w+)'$/s;

/**
 * luau-lsp's findings with a hint where a Roblox name does not exist, and without the type dumps that tell a model
 * nothing: a missing key on `Enum` prints the whole enum list (over 500 bytes per finding).
 */
export function explainFindings(findings: Finding[], api: RobloxApi | undefined): Finding[] {
  return findings.map((f) => {
    const msg = f.message;
    let m: RegExpExecArray | null;
    let next: string | undefined;
    if ((m = NO_KEY.exec(msg))) {
      const enumList = m[1]!.includes("AccessModifierType: Enum.AccessModifierType");
      if (enumList) next = `Enum has no enum '${m[2]}'${hint(api && closestName(m[2]!, api.enums.keys()))}`;
      else if (m[1]!.length > 80) next = `Type '${m[1]!.slice(0, 60)}...' does not have key '${m[2]}'`;
    } else if (api && (m = ENUM_KEY.exec(msg))) {
      next = msg + hint(closestName(m[1]!, api.enums.get(m[2]!) ?? []));
    } else if (api && (m = BAD_SERVICE.exec(msg))) {
      next = msg + hint(closestName(m[1]!, api.classes.keys()));
    } else if (api && (m = BAD_CLASS.exec(msg))) {
      next = msg + hint(closestName(m[1]!, api.classes.keys()));
    } else if (api && (m = CLASS_KEY.exec(msg)) && api.classes.has(m[2]!)) {
      next = msg + hint(closestName(m[1]!, membersOf(api, m[2]!)));
    }
    return next && next !== msg ? { ...f, message: next } : f;
  });
}

/**
 * The source with comments blanked (and string contents too, unless `keepStrings`), keeping every offset and newline,
 * so a match in the result is at the same line and column in the source.
 */
export function maskLuau(src: string, keepStrings: boolean): string {
  const out = src.split("");
  const blank = (from: number, to: number): void => {
    for (let k = from; k < to && k < out.length; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === "-" && src[i + 1] === "-") {
      const long = /^\[(=*)\[/.exec(src.slice(i + 2, i + 2 + 64));
      const end = long ? src.indexOf(`]${long[1]}]`, i + 2 + long[0].length) : src.indexOf("\n", i);
      const stop = end < 0 ? src.length : long ? end + long[1]!.length + 2 : end;
      blank(i, stop);
      i = stop;
      continue;
    }
    if (ch === "[") {
      const long = /^\[(=*)\[/.exec(src.slice(i, i + 64));
      if (long) {
        const end = src.indexOf(`]${long[1]}]`, i + long[0].length);
        const stop = end < 0 ? src.length : end + long[1]!.length + 2;
        if (!keepStrings) blank(i + long[0].length, stop - long[1]!.length - 2);
        i = stop;
        continue;
      }
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch && src[j] !== "\n") j += src[j] === "\\" ? 2 : 1;
      if (!keepStrings) blank(i + 1, j);
      i = j + 1;
      continue;
    }
    i++;
  }
  return out.join("");
}

function lineCol(src: string, offset: number): { line: number; col: number } {
  let line = 1;
  let start = 0;
  for (let k = src.indexOf("\n"); k >= 0 && k < offset; k = src.indexOf("\n", k + 1)) {
    line++;
    start = k + 1;
  }
  return { line, col: offset - start + 1 };
}

const NEW_OR_SERVICE = /(?<![\w.:])Instance\.new\s*\(\s*(["'])(\w+)\1|:\s*(?:GetService|FindService)\s*\(\s*(["'])(\w+)\3/g;
const ENUM_PATH = /(?<![\w.:])Enum\.([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?/g;

/**
 * Roblox API names in one Luau file that are not in the definitions: a class in `Instance.new("...")`, a service in
 * `:GetService("...")` or `:FindService("...")` (any Instance class counts, since the file does not mark services),
 * and `Enum.X` or `Enum.X.Y`. Comments are skipped, and so are strings for the Enum check.
 */
export function checkApiNames(src: string, file: string, api: RobloxApi): Finding[] {
  const out: Finding[] = [];
  const at = (offset: number, code: string, message: string): void => {
    out.push({ file, ...lineCol(src, offset), severity: "error", code, message });
  };
  const code = maskLuau(src, true);
  for (const m of code.matchAll(NEW_OR_SERVICE)) {
    const isNew = m[2] !== undefined;
    const name = (isNew ? m[2] : m[4])!;
    if (api.classes.has(name)) continue;
    at(m.index, isNew ? "unknown-class" : "unknown-service", `${isNew ? "Invalid class name" : "Invalid service name"} '${name}'${hint(closestName(name, api.classes.keys()))}`);
  }
  const noStrings = maskLuau(src, false);
  for (const m of noStrings.matchAll(ENUM_PATH)) {
    const items = api.enums.get(m[1]!);
    if (!items) {
      at(m.index, "unknown-enum", `Enum has no enum '${m[1]}'${hint(closestName(m[1]!, api.enums.keys()))}`);
    } else if (m[2] !== undefined && !items.has(m[2]) && !ENUM_METHODS.has(m[2])) {
      at(m.index, "unknown-enum-item", `Enum.${m[1]} has no item '${m[2]}'${hint(closestName(m[2], items))}`);
    }
  }
  return out.sort((a, b) => a.line! - b.line! || a.col! - b.col!);
}

/** Members of an Enum object itself (`Enum.Material.GetEnumItems` read with `.`), not items. */
const ENUM_METHODS = new Set(["GetEnumItems", "FromName", "FromValue"]);
