/**
 * Design documents (ADR-037): one JSON file per interface, in the format rgblox-design/1, holding variables with
 * modes, text and effect styles, spacing and radius scales, components with properties, variants and states, and
 * pages of frames laid out with auto layout and constraints. This module checks a document, resolves it for one mode
 * and compiles each screen to a GuiBlueprint for compileGui, so the output goes through the same builder, controller
 * and QA as every other gui_build screen. The layout engine (gui-design-layout.ts) is shared with the QA and preview.
 */
import { z } from "zod";
import { contrastRatio, hexToOklch, normalizeHex } from "./color.ts";
import { compileGui, GUI_STYLES, GUI_THEMES, resolveTheme, VIEWPORT_PRESETS, type CompiledGui, type CompileGuiOptions, type GuiIssue, type GuiLayoutSpec, type GuiNode, type GuiThemeSpec, type GuiThemeTokens } from "./gui.ts";
import { layoutFrame, TEXT_PAD, type Box, type HConstraint, type LayoutNode, type LayoutSpec, type Sizing, type TextLook, type VConstraint } from "./gui-design-layout.ts";
import { ICONS, isIconName } from "./icons.ts";
import type { RojoModelNode } from "./model3d.ts";
import { GUI_PALETTES } from "./palette.ts";

export const DESIGN_FORMAT = "rgblox-design/1";
/** The design rules: each reports into the same A-F grade as the compiler's own QA. */
export const DESIGN_QA_RULES = [
  "design-raw-value",
  "near-duplicate-token",
  "unused-token",
  "one-off-component",
  "spacing-scale",
  "text-style-count",
  "contrast",
  "semantic-color",
  "radius-scale",
  "elevation-count",
  "missing-states",
  "primary-actions",
  "hud-center",
  "text-expansion",
  "motion-token",
  "instance-budget",
] as const;
export const DESIGN_STATES = ["default", "hover", "pressed", "disabled", "selected", "focused"] as const;
type StateName = (typeof DESIGN_STATES)[number];
/** States the controller shows as the player points, presses or moves gamepad focus; the others are baked. */
const LIVE_STATES = ["hover", "pressed", "focused"] as const;
const DEVICES = ["phone", "tablet", "desktop"] as const;
type Device = (typeof DEVICES)[number];
const BUILTIN: Record<string, readonly string[]> = { theme: Object.keys(GUI_THEMES), style: GUI_STYLES, palette: Object.keys(GUI_PALETTES) };
const TIER_RANK = { primitive: 0, semantic: 1, component: 2 } as const;
const DEFAULT_SPACING = [0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64];
const DEFAULT_RADII = [0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 999];
const EASINGS = ["Linear", "Quad", "Cubic", "Quart", "Quint", "Sine", "Back", "Exponential", "Circular"];
const MAX_TEXT_STYLES = 8;
const MAX_ELEVATIONS = 4;
const MAX_FRAME_OBJECTS = 150;
/** Text grows by this much in other languages (German, French, Portuguese): the expansion check lays it out so. */
export const TEXT_EXPANSION = 1.35;
const ALIAS = /^\{([A-Za-z][\w-]*)\.([A-Za-z][\w.-]*)\}$/;
const PROP_REF = /^@([A-Za-z][\w-]*)$/;

// ---------------------------------------------------------------------------------------------------------------
// Schema

const Val = z.union([z.string(), z.number(), z.boolean()]);
const Num = z.union([z.number(), z.string()]);
const SizeVal = z.union([z.number(), z.string()]);
const Id = z.string().regex(/^[A-Za-z][\w-]*$/, "ids are letters, digits, _ and -, starting with a letter");

const VariableSchema = z
  .object({ type: z.enum(["color", "number", "string", "boolean"]), value: Val.optional(), values: z.record(z.string(), Val).optional(), description: z.string().optional() })
  .strict();
const CollectionSchema = z.object({ tier: z.enum(["primitive", "semantic", "component"]), modes: z.array(z.string()).min(1).optional(), variables: z.record(z.string(), VariableSchema) }).strict();
const TextStyleSchema = z.object({ font: z.string(), size: Num }).strict();
const EffectStyleSchema = z.object({ kind: z.enum(["elevation", "glow"]), color: z.string(), transparency: Num, blur: Num, offset: z.tuple([Num, Num]).optional() }).strict();
const MotionSchema = z.object({ seconds: z.number(), easing: z.string() }).strict();
const LayoutSchema = z
  .object({
    dir: z.enum(["row", "column"]),
    gap: Num.optional(),
    padding: z.union([Num, z.tuple([Num, Num, Num, Num])]).optional(),
    align: z.enum(["start", "center", "end", "space-between"]).optional(),
    cross: z.enum(["start", "center", "end"]).optional(),
    wrap: z.boolean().optional(),
  })
  .strict();
const ActionSchema = z.object({ do: z.enum(["open", "close", "navigate", "mode"]), target: z.string().optional(), motion: z.string().optional() }).strict();

const fieldShape = {
  name: z.string().optional(),
  x: Num.optional(),
  y: Num.optional(),
  right: Num.optional(),
  bottom: Num.optional(),
  w: SizeVal.optional(),
  h: SizeVal.optional(),
  minW: z.number().optional(),
  maxW: z.number().optional(),
  minH: z.number().optional(),
  maxH: z.number().optional(),
  constraints: z.object({ h: z.enum(["left", "right", "both", "center", "scale"]).optional(), v: z.enum(["top", "bottom", "both", "center", "scale"]).optional() }).strict().optional(),
  absolute: z.boolean().optional(),
  layout: LayoutSchema.optional(),
  fill: z.string().optional(),
  fillAlpha: Num.optional(),
  radius: Num.optional(),
  stroke: z.object({ color: z.string(), width: Num, alpha: Num.optional() }).strict().optional(),
  effect: z.string().optional(),
  textStyle: z.string().optional(),
  text: z.string().optional(),
  textColor: z.string().optional(),
  textAlign: z.enum(["left", "center", "right"]).optional(),
  wrap: z.boolean().optional(),
  icon: z.string().optional(),
  iconColor: z.string().optional(),
  image: z.string().optional(),
  placeholder: z.string().optional(),
  visible: z.union([z.boolean(), z.string()]).optional(),
  clip: z.boolean().optional(),
  action: ActionSchema.optional(),
  component: z.string().optional(),
  props: z.record(z.string(), Val).optional(),
  overrides: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  state: z.enum(["disabled", "selected"]).optional(),
};
const OverrideSchema = z.object(fieldShape).partial().strict();
type Override = z.infer<typeof OverrideSchema>;
const NODE_TYPES = ["frame", "surface", "button", "text", "icon", "image", "input", "scroll", "instance"] as const;
export type DesignNode = Override & { id: string; type: (typeof NODE_TYPES)[number]; children?: DesignNode[] };
const NodeSchema: z.ZodType<DesignNode> = z.lazy(() => z.object({ ...fieldShape, id: Id, type: z.enum(NODE_TYPES), children: z.array(NodeSchema).optional() }).strict());

const PropSchema = z.object({ type: z.enum(["variant", "boolean", "text", "icon", "instance"]), options: z.array(z.string()).optional(), default: Val }).strict();
const StateMap = z.record(z.string(), z.record(z.string(), OverrideSchema));
const ComponentSchema = z
  .object({
    description: z.string().optional(),
    props: z.record(z.string(), PropSchema).optional(),
    root: NodeSchema,
    variants: z.array(z.object({ when: z.record(z.string(), Val), set: z.record(z.string(), OverrideSchema).optional(), states: StateMap.optional() }).strict()).optional(),
    states: StateMap.optional(),
  })
  .strict();
const FrameSchema = z
  .object({
    id: Id,
    name: z.string().optional(),
    screen: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/, "screen names are letters, digits and _"),
    view: z.string().optional(),
    role: z.enum(["hud", "menu", "overlay"]),
    serves: z.array(z.enum(DEVICES)).min(1).optional(),
    size: z.tuple([z.number().positive(), z.number().positive()]),
    displayOrder: z.number().int().optional(),
    fill: z.string().optional(),
    fillAlpha: Num.optional(),
    layout: LayoutSchema.optional(),
    children: z.array(NodeSchema).optional(),
  })
  .strict();
export const DesignDocSchema = z
  .object({
    format: z.literal(DESIGN_FORMAT),
    name: z.string().min(1),
    description: z.string().optional(),
    libraries: z.array(z.string()).optional(),
    collections: z.record(z.string(), CollectionSchema).optional(),
    modes: z.record(z.string(), z.record(z.string(), z.string())).optional(),
    textStyles: z.record(z.string(), TextStyleSchema).optional(),
    effectStyles: z.record(z.string(), EffectStyleSchema).optional(),
    spacing: z.array(z.number()).optional(),
    radii: z.array(z.number()).optional(),
    motion: z.record(z.string(), MotionSchema).optional(),
    components: z.record(z.string(), ComponentSchema).optional(),
    pages: z.array(z.object({ name: z.string(), frames: z.array(FrameSchema) }).strict()).optional(),
  })
  .strict();
export type DesignDoc = z.infer<typeof DesignDocSchema>;
type Collection = z.infer<typeof CollectionSchema>;
type Component = z.infer<typeof ComponentSchema>;
type Frame = z.infer<typeof FrameSchema>;

export interface DesignError {
  path: string;
  message: string;
}

/** A document that cannot be resolved: every problem found, with its path. */
export class DesignInvalid extends Error {
  readonly errors: DesignError[];
  constructor(errors: DesignError[]) {
    super(`Design document is not valid: ${errors.length} problem(s); first: ${errors[0]?.path}: ${errors[0]?.message}`);
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Loading: the document and its libraries, merged into one registry

export interface LoadedDesign {
  doc: DesignDoc;
  collections: Map<string, Collection>;
  /** Names defined by the document itself, not by a library (the unused-token rule checks these). */
  own: { collections: Set<string>; components: Set<string> };
  textStyles: Map<string, z.infer<typeof TextStyleSchema>>;
  effectStyles: Map<string, z.infer<typeof EffectStyleSchema>>;
  motion: Map<string, z.infer<typeof MotionSchema>>;
  components: Map<string, Component>;
  spacing: number[];
  radii: number[];
  /** Document modes in order (the first is the default) and the collection modes each selects. */
  modes: Array<[string, Record<string, string>]>;
  frames: Frame[];
}

function zodErrors(err: z.ZodError, prefix: string): DesignError[] {
  return err.issues.slice(0, 20).map((i) => ({ path: [prefix, ...i.path.map(String)].filter(Boolean).join("."), message: i.message }));
}

/**
 * Parses a document and the libraries it names. `readLibrary` returns a library's JSON (paths are the document's own,
 * relative to it). Libraries share collections, styles, motion and components; their pages are ignored.
 */
export function loadDesign(raw: unknown, readLibrary: (path: string) => unknown = () => {
  throw new Error("no libraries can be read here");
}): LoadedDesign {
  const parsed = DesignDocSchema.safeParse(raw);
  if (!parsed.success) throw new DesignInvalid(zodErrors(parsed.error, ""));
  const doc = parsed.data;
  const errors: DesignError[] = [];
  const reg: LoadedDesign = {
    doc,
    collections: new Map(),
    own: { collections: new Set(), components: new Set() },
    textStyles: new Map(),
    effectStyles: new Map(),
    motion: new Map(),
    components: new Map(),
    spacing: doc.spacing ?? DEFAULT_SPACING,
    radii: doc.radii ?? DEFAULT_RADII,
    modes: [],
    frames: (doc.pages ?? []).flatMap((p) => p.frames),
  };
  const merge = (src: DesignDoc, from: string, own: boolean) => {
    const add = <T>(map: Map<string, T>, rec: Record<string, T> | undefined, kind: string) => {
      for (const [k, v] of Object.entries(rec ?? {})) {
        if (map.has(k) || (kind === "collection" && k in BUILTIN)) errors.push({ path: `${from}.${kind}s.${k}`, message: `${kind} "${k}" is defined twice (or is a built-in name)` });
        else map.set(k, v);
      }
    };
    add(reg.collections, src.collections, "collection");
    add(reg.textStyles, src.textStyles, "textStyle");
    add(reg.effectStyles, src.effectStyles, "effectStyle");
    add(reg.motion, src.motion, "motion");
    add(reg.components, src.components, "component");
    if (own) {
      for (const k of Object.keys(src.collections ?? {})) reg.own.collections.add(k);
      for (const k of Object.keys(src.components ?? {})) reg.own.components.add(k);
    }
  };
  for (const path of doc.libraries ?? []) {
    let libRaw: unknown;
    try {
      libRaw = readLibrary(path);
    } catch (e) {
      errors.push({ path: `libraries.${path}`, message: (e as Error).message });
      continue;
    }
    const lib = DesignDocSchema.safeParse(libRaw);
    if (!lib.success) {
      errors.push(...zodErrors(lib.error, `libraries.${path}`));
      continue;
    }
    if (lib.data.libraries?.length) errors.push({ path: `libraries.${path}`, message: "a library imports no libraries of its own" });
    merge(lib.data, `libraries.${path}`, false);
    if (doc.spacing === undefined && lib.data.spacing) reg.spacing = lib.data.spacing;
    if (doc.radii === undefined && lib.data.radii) reg.radii = lib.data.radii;
  }
  merge(doc, "", true);
  const modeEntries = Object.entries(doc.modes ?? {});
  reg.modes = modeEntries.length > 0 ? modeEntries : [["default", {}]];
  for (const [mode, sel] of reg.modes) {
    for (const [coll, m] of Object.entries(sel)) {
      const valid = BUILTIN[coll] ?? reg.collections.get(coll)?.modes ?? (reg.collections.has(coll) ? ["default"] : undefined);
      if (!valid) errors.push({ path: `modes.${mode}.${coll}`, message: `no collection "${coll}"` });
      else if (!valid.includes(m)) errors.push({ path: `modes.${mode}.${coll}`, message: `"${m}" is not a mode of ${coll}; modes: ${valid.slice(0, 12).join(", ")}` });
    }
  }
  const ids = new Set<string>();
  for (const f of reg.frames) {
    if (ids.has(f.id)) errors.push({ path: `frames.${f.id}`, message: "frame ids must be unique" });
    ids.add(f.id);
  }
  if (reg.frames.length === 0) errors.push({ path: "pages", message: "the document has no frames" });
  if (errors.length > 0) throw new DesignInvalid(errors);
  return reg;
}

// ---------------------------------------------------------------------------------------------------------------
// Variables

interface Paint {
  hex: string;
  /** The variable it came from ("semantic.surface"), when it came from one. */
  token?: string;
}

interface Resolved<T> {
  value: T;
  token?: string;
  /** The variable the value is finally defined in, at the end of any aliases. */
  root?: string;
}

interface ModeCtx {
  reg: LoadedDesign;
  mode: string;
  sel: Record<string, string>;
  theme: { name: string; tokens: GuiThemeTokens };
  errors: DesignError[];
  /** Every variable read, alias targets included. */
  used: Set<string>;
  /** Colour fields given as raw values: frame-relative node paths. */
  raw: string[];
}

function modeCtx(reg: LoadedDesign, mode: string): ModeCtx {
  const entry = reg.modes.find(([m]) => m === mode);
  if (!entry) throw new DesignInvalid([{ path: "design_mode", message: `no mode "${mode}"; modes: ${reg.modes.map(([m]) => m).join(", ")}` }]);
  const sel: Record<string, string> = {};
  for (const [name, c] of reg.collections) sel[name] = c.modes?.[0] ?? "default";
  Object.assign(sel, entry[1]);
  return { reg, mode, sel, theme: resolveTheme(themeSpecOf(sel)), errors: [], used: new Set(), raw: [] };
}

/** The GuiThemeSpec a mode selects through the built-in theme, style and palette collections. */
function themeSpecOf(sel: Record<string, string>): GuiThemeSpec {
  const spec: GuiThemeSpec = {};
  if (sel.theme) spec.base = sel.theme;
  if (sel.style) spec.style = sel.style;
  if (sel.palette) spec.palette = sel.palette;
  return spec;
}

function readVar(ctx: ModeCtx, coll: string, name: string, path: string, from: number, seen: string[]): Resolved<unknown> | undefined {
  const key = `${coll}.${name}`;
  if (seen.includes(key)) {
    ctx.errors.push({ path, message: `alias cycle: ${[...seen, key].join(" -> ")}` });
    return undefined;
  }
  ctx.used.add(key);
  if (coll in BUILTIN) {
    const v = (ctx.theme.tokens as unknown as Record<string, unknown>)[name];
    if (v === undefined) ctx.errors.push({ path, message: `the ${coll} collection has no variable "${name}"` });
    return v === undefined ? undefined : { value: v, token: key, root: key };
  }
  const c = ctx.reg.collections.get(coll);
  const v = c?.variables[name];
  if (!c || !v) {
    ctx.errors.push({ path, message: c ? `${coll} has no variable "${name}"` : `no collection "${coll}"` });
    return undefined;
  }
  const rank = TIER_RANK[c.tier];
  if (rank > from) ctx.errors.push({ path, message: `${key} is a ${c.tier} variable; a lower tier cannot alias it (primitive -> semantic -> component)` });
  const m = ctx.sel[coll] ?? "default";
  const val = v.values?.[m] ?? v.value;
  if (val === undefined) {
    ctx.errors.push({ path, message: `${key} has no value for mode "${m}"` });
    return undefined;
  }
  const alias = typeof val === "string" ? ALIAS.exec(val) : null;
  const out = alias ? readVar(ctx, alias[1]!, alias[2]!, `${path} -> ${key}`, rank, [...seen, key]) : { value: val, root: key };
  if (!out) return undefined;
  if (!typeMatches(v.type, out.value)) ctx.errors.push({ path, message: `${key} is a ${v.type} variable but resolves to ${JSON.stringify(out.value)}` });
  return { value: out.value, token: key, root: out.root };
}

function typeMatches(type: string, v: unknown): boolean {
  if (type === "color") return typeof v === "string" && hexOf(v) !== undefined;
  return typeof v === type;
}

function hexOf(v: string): string | undefined {
  try {
    return normalizeHex(v);
  } catch {
    return undefined;
  }
}

/** A value as written: a raw value, or "{collection.variable}" read in this mode. */
function resolveVal(ctx: ModeCtx, v: unknown, path: string): Resolved<unknown> | undefined {
  if (typeof v === "string") {
    const m = ALIAS.exec(v);
    if (m) return readVar(ctx, m[1]!, m[2]!, path, 2, []);
    if (PROP_REF.test(v)) {
      ctx.errors.push({ path, message: `${v} names a component property outside a component` });
      return undefined;
    }
  }
  return { value: v };
}

function num(ctx: ModeCtx, v: unknown, path: string, fallback: number): number {
  if (v === undefined) return fallback;
  const r = resolveVal(ctx, v, path);
  if (r && typeof r.value === "number" && Number.isFinite(r.value)) return r.value;
  if (r) ctx.errors.push({ path, message: `expected a number, got ${JSON.stringify(r.value)}` });
  return fallback;
}

function paint(ctx: ModeCtx, v: string | undefined, path: string): Paint | undefined {
  if (v === undefined) return undefined;
  const r = resolveVal(ctx, v, path);
  if (!r) return undefined;
  const hex = typeof r.value === "string" ? hexOf(r.value) : undefined;
  if (!hex) {
    ctx.errors.push({ path, message: `expected a colour (#RRGGBB or a colour variable), got ${JSON.stringify(r.value)}` });
    return undefined;
  }
  if (!r.token) ctx.raw.push(path);
  return r.token ? { hex, token: r.token } : { hex };
}

// ---------------------------------------------------------------------------------------------------------------
// Components: instances expand into plain nodes (ids prefixed with the instance's id)

interface Expanded extends Omit<DesignNode, "children"> {
  children: Expanded[];
  /** On the root of an expanded instance. */
  instance?: { component: string; props: Record<string, unknown>; states: Partial<Record<StateName, Override>> };
}

const PLACEMENT_KEYS = ["name", "x", "y", "right", "bottom", "w", "h", "minW", "maxW", "minH", "maxH", "constraints", "absolute", "visible", "action"] as const;

function substitute(v: unknown, props: Record<string, unknown>, path: string, errors: DesignError[]): unknown {
  if (typeof v === "string") {
    const m = PROP_REF.exec(v);
    if (!m) return v;
    if (!(m[1]! in props)) {
      errors.push({ path, message: `no component property "${m[1]}"` });
      return undefined;
    }
    return props[m[1]!];
  }
  if (Array.isArray(v)) return v.map((x, i) => substitute(x, props, `${path}.${i}`, errors));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, substitute(x, props, `${path}.${k}`, errors)]));
  return v;
}

function findById(n: DesignNode, id: string): DesignNode | undefined {
  if (n.id === id) return n;
  for (const c of n.children ?? []) {
    const f = findById(c, id);
    if (f) return f;
  }
  return undefined;
}

function applySet(root: DesignNode, set: Record<string, Override> | undefined, path: string, errors: DesignError[]): void {
  for (const [id, ov] of Object.entries(set ?? {})) {
    const target = id === "root" ? root : findById(root, id);
    if (!target) {
      errors.push({ path: `${path}.${id}`, message: `no node "${id}" in the component` });
      continue;
    }
    const parsed = OverrideSchema.safeParse(ov);
    if (!parsed.success) {
      errors.push(...zodErrors(parsed.error, `${path}.${id}`));
      continue;
    }
    Object.assign(target, parsed.data);
  }
}

function expand(n: DesignNode, reg: LoadedDesign, path: string, prefix: string, errors: DesignError[], depth: number): Expanded {
  const id = prefix ? `${prefix}/${n.id}` : n.id;
  if (n.type !== "instance") {
    const { children, ...rest } = n;
    return { ...rest, id, children: (children ?? []).map((c) => expand(c, reg, `${path}.${c.id}`, prefix, errors, depth)) };
  }
  if (depth > 8) {
    errors.push({ path, message: "instances nest deeper than 8: is a component inside itself?" });
    return { id, type: "frame", children: [] };
  }
  const name = n.component;
  const comp = name ? reg.components.get(name) : undefined;
  if (!comp) {
    errors.push({ path, message: name ? `no component "${name}"` : "an instance names its component" });
    return { id, type: "frame", children: [] };
  }
  const props: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(comp.props ?? {})) props[k] = p.default;
  for (const [k, v] of Object.entries(n.props ?? {})) {
    const p = comp.props?.[k];
    if (!p) errors.push({ path: `${path}.props.${k}`, message: `${name} has no property "${k}"` });
    else if (p.type === "variant" && p.options && !p.options.includes(String(v))) errors.push({ path: `${path}.props.${k}`, message: `${k} is one of ${p.options.join(", ")}` });
    else if (p.type === "boolean" && typeof v !== "boolean") errors.push({ path: `${path}.props.${k}`, message: `${k} is a boolean` });
    else if (p.type === "icon" && !isIconName(v)) errors.push({ path: `${path}.props.${k}`, message: `"${String(v)}" is not an RGblox icon` });
    else if (p.type === "instance" && !reg.components.has(String(v))) errors.push({ path: `${path}.props.${k}`, message: `no component "${String(v)}"` });
    props[k] = v;
  }
  const root = structuredClone(comp.root);
  const states: Partial<Record<StateName, Override>> = {};
  const addStates = (map: Record<string, Record<string, Override>> | undefined, at: string) => {
    for (const [state, set] of Object.entries(map ?? {})) {
      if (!(DESIGN_STATES as readonly string[]).includes(state)) {
        errors.push({ path: `${at}.${state}`, message: `states are ${DESIGN_STATES.join(", ")}` });
        continue;
      }
      for (const [nid, ov] of Object.entries(set)) {
        if (nid !== "root" && nid !== comp.root.id) errors.push({ path: `${at}.${state}.${nid}`, message: "a state changes the component's root node only" });
        else states[state as StateName] = { ...states[state as StateName], ...ov };
      }
    }
  };
  addStates(comp.states, `components.${name}.states`);
  for (const v of comp.variants ?? []) {
    if (Object.entries(v.when).every(([k, val]) => props[k] === val)) {
      applySet(root, v.set, `components.${name}.variants`, errors);
      addStates(v.states, `components.${name}.variants.states`);
    }
  }
  if (n.state) Object.assign(root, states[n.state] ?? {});
  applySet(root, n.overrides as Record<string, Override> | undefined, `${path}.overrides`, errors);
  const filled = substitute(root, props, `components.${name}`, errors) as DesignNode;
  for (const k of PLACEMENT_KEYS) if (n[k] !== undefined) (filled as Record<string, unknown>)[k] = n[k];
  filled.id = n.id;
  const liveStates = substitute(states, props, `components.${name}.states`, errors) as Partial<Record<StateName, Override>>;
  const out = expand(filled, reg, path, prefix, errors, depth + 1);
  // The root keeps the instance's own id; nodes inside get it as a prefix.
  const inner = (e: Expanded, p: string): Expanded => ({ ...e, id: p, children: e.children.map((c) => inner(c, `${p}/${c.id.split("/").pop()}`)) });
  const done = inner(out, id);
  done.instance = { component: name!, props, states: { ...liveStates, ...(n.state ? { [n.state]: undefined } : {}) } };
  if (n.state) done.instance.props.state = n.state;
  return done;
}

// ---------------------------------------------------------------------------------------------------------------
// Resolved nodes: every value concrete for one mode

export interface RNode extends LayoutNode {
  name: string;
  path: string;
  children: RNode[];
  fill?: Paint;
  fillAlpha: number;
  radius?: number;
  stroke?: { paint: Paint; width: number; alpha: number };
  effect?: { name: string; kind: "elevation" | "glow"; color: Paint; transparency: number; blur: number; offset: [number, number] };
  textStyle?: string;
  textColor?: Paint;
  icon?: string;
  iconColor?: Paint;
  image?: string;
  placeholder?: string;
  clip: boolean;
  action?: string;
  actionRaw?: z.infer<typeof ActionSchema>;
  component?: string;
  props?: Record<string, unknown>;
  states?: Partial<Record<"hover" | "pressed" | "focused", Record<string, string>>>;
  /** Gaps, paddings and radii as written, for the scale rules. */
  spacingUsed: number[];
  /** Icons: the colour of the surface they sit on, for their cut-outs. */
  surface?: Paint;
}

function pascal(id: string): string {
  const out = id
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
  return out || "Node";
}

function sizing(ctx: ModeCtx, v: unknown, path: string, fallback: Sizing): Sizing {
  if (v === undefined) return fallback;
  if (v === "hug" || v === "fill") return v;
  return num(ctx, v, path, 0);
}

function resolveLayout(ctx: ModeCtx, l: z.infer<typeof LayoutSchema>, path: string, spacing: number[]): LayoutSpec {
  const gap = num(ctx, l.gap, `${path}.gap`, 0);
  const pad = l.padding === undefined ? [0, 0, 0, 0] : Array.isArray(l.padding) ? l.padding.map((p, i) => num(ctx, p, `${path}.padding.${i}`, 0)) : Array(4).fill(num(ctx, l.padding, `${path}.padding`, 0));
  if (l.gap !== undefined) spacing.push(gap);
  if (l.padding !== undefined) spacing.push(...pad);
  return { dir: l.dir, gap, padding: pad as [number, number, number, number], align: l.align ?? "start", cross: l.cross ?? "start", wrap: l.wrap ?? false };
}

function textLook(ctx: ModeCtx, styleName: string | undefined, align: "left" | "center" | "right", wrap: boolean, path: string): TextLook {
  const st = styleName ? ctx.reg.textStyles.get(styleName) : undefined;
  if (styleName && !st) ctx.errors.push({ path, message: `no text style "${styleName}"` });
  const fontRaw = st ? resolveVal(ctx, st.font, `textStyles.${styleName}.font`) : undefined;
  const font = typeof fontRaw?.value === "string" ? fontRaw.value : "body";
  const size = st ? num(ctx, st.size, `textStyles.${styleName}.size`, 16) : 16;
  return { font, size, display: font === "display" || font === ctx.theme.tokens.font, align, wrap };
}

function actionString(a: z.infer<typeof ActionSchema>): string {
  return a.do === "close" ? "close" : `${a.do}:${a.target ?? ""}`;
}

function resolveNode(ctx: ModeCtx, e: Expanded, framePath: string, parentFill: Paint | undefined): RNode {
  const path = `${framePath}/${e.id}`;
  const spacingUsed: number[] = [];
  const text = typeof e.text === "string" ? e.text : undefined;
  const textual = e.type === "text" || e.type === "input" || (e.type === "button" && text !== undefined && text !== "");
  const fill = paint(ctx, e.fill, `${path}.fill`);
  const radius = e.radius === undefined ? undefined : num(ctx, e.radius, `${path}.radius`, 0);
  const visibleRaw = e.visible === undefined ? true : resolveVal(ctx, e.visible, `${path}.visible`)?.value;
  const effectName = e.effect;
  const eff = effectName ? ctx.reg.effectStyles.get(effectName) : undefined;
  if (effectName && !eff) ctx.errors.push({ path: `${path}.effect`, message: `no effect style "${effectName}"` });
  if (e.icon !== undefined && !isIconName(e.icon)) ctx.errors.push({ path: `${path}.icon`, message: `"${e.icon}" is not an RGblox icon (gui_build mode=icons lists them)` });
  if (e.type === "icon" && e.icon === undefined) ctx.errors.push({ path, message: "an icon node names its icon" });
  const surface = fill && (e.fillAlpha === undefined || num(ctx, e.fillAlpha, `${path}.fillAlpha`, 0) < 0.5) ? fill : parentFill;
  const defaultText = e.type === "button" ? "center" : "left";
  const r: RNode = {
    id: e.id,
    type: e.type,
    name: e.name ?? pascal(e.id.split("/").pop()!),
    path,
    w: sizing(ctx, e.w, `${path}.w`, e.type === "icon" ? 24 : e.type === "image" ? 64 : "hug"),
    h: sizing(ctx, e.h, `${path}.h`, e.type === "icon" ? 24 : e.type === "image" ? 64 : "hug"),
    x: num(ctx, e.x, `${path}.x`, 0),
    y: num(ctx, e.y, `${path}.y`, 0),
    ...(e.minW !== undefined ? { minW: e.minW } : {}),
    ...(e.maxW !== undefined ? { maxW: e.maxW } : {}),
    ...(e.minH !== undefined ? { minH: e.minH } : {}),
    ...(e.maxH !== undefined ? { maxH: e.maxH } : {}),
    ...(e.right !== undefined ? { right: num(ctx, e.right, `${path}.right`, 0) } : {}),
    ...(e.bottom !== undefined ? { bottom: num(ctx, e.bottom, `${path}.bottom`, 0) } : {}),
    ...(e.x === undefined && e.constraints?.h === "center" ? { autoX: true } : {}),
    ...(e.y === undefined && e.constraints?.v === "center" ? { autoY: true } : {}),
    h_c: (e.constraints?.h ?? (e.right !== undefined ? "right" : "left")) as HConstraint,
    v_c: (e.constraints?.v ?? (e.bottom !== undefined ? "bottom" : "top")) as VConstraint,
    absolute: e.absolute ?? false,
    visible: visibleRaw !== false,
    ...(e.layout ? { layout: resolveLayout(ctx, e.layout, `${path}.layout`, spacingUsed) } : {}),
    ...(textual ? { text: text ?? "", textLook: textLook(ctx, e.textStyle, e.textAlign ?? defaultText, e.wrap ?? false, `${path}.textStyle`) } : {}),
    children: [],
    ...(fill ? { fill } : {}),
    fillAlpha: fill ? num(ctx, e.fillAlpha, `${path}.fillAlpha`, 0) : 1,
    ...(radius !== undefined ? { radius } : {}),
    clip: e.clip ?? false,
    spacingUsed,
  };
  if (e.stroke) {
    const p = paint(ctx, e.stroke.color, `${path}.stroke.color`);
    if (p) r.stroke = { paint: p, width: num(ctx, e.stroke.width, `${path}.stroke.width`, 1), alpha: num(ctx, e.stroke.alpha, `${path}.stroke.alpha`, 0) };
  }
  if (eff) {
    const color = paint(ctx, eff.color, `effectStyles.${effectName}.color`);
    if (color) {
      r.effect = {
        name: effectName!,
        kind: eff.kind,
        color,
        transparency: num(ctx, eff.transparency, `effectStyles.${effectName}.transparency`, 0.5),
        blur: num(ctx, eff.blur, `effectStyles.${effectName}.blur`, 8),
        offset: eff.offset ? [num(ctx, eff.offset[0], `effectStyles.${effectName}.offset`, 0), num(ctx, eff.offset[1], `effectStyles.${effectName}.offset`, 0)] : [0, 0],
      };
    }
  }
  if (textual) {
    r.textStyle = e.textStyle;
    r.textColor = paint(ctx, e.textColor, `${path}.textColor`) ?? { hex: normalizeHex(ctx.theme.tokens.text), token: "theme.text" };
    if (e.textColor === undefined) ctx.used.add("theme.text");
  }
  if (e.type === "icon" && e.icon) {
    r.icon = e.icon;
    r.iconColor = paint(ctx, e.iconColor, `${path}.iconColor`) ?? { hex: normalizeHex(ctx.theme.tokens.text), token: "theme.text" };
  }
  if (e.type === "image") r.image = e.image ?? "";
  if (e.type === "input") r.placeholder = e.placeholder ?? "";
  if (e.action) {
    r.action = actionString(e.action);
    r.actionRaw = e.action;
  }
  if (e.instance) {
    r.component = e.instance.component;
    r.props = e.instance.props;
    for (const s of LIVE_STATES) {
      const ov = e.instance.states[s];
      if (!ov) continue;
      const binds: Record<string, string> = {};
      const fillP = ov.fill !== undefined ? paint(ctx, ov.fill, `${path}.states.${s}.fill`) : undefined;
      const strokeP = ov.stroke ? paint(ctx, ov.stroke.color, `${path}.states.${s}.stroke`) : undefined;
      const textP = ov.textColor !== undefined ? paint(ctx, ov.textColor, `${path}.states.${s}.textColor`) : undefined;
      if (fillP?.token) binds.BackgroundColor3 = fillP.token;
      if (strokeP?.token) binds["UIStroke.Color"] = strokeP.token;
      if (textP?.token) binds.TextColor3 = textP.token;
      (r.states ??= {})[s] = binds;
    }
  }
  r.children = e.children.map((c) => resolveNode(ctx, c, framePath, surface));
  if (r.icon && surface) r.surface = surface;
  return r;
}

/** The layout id of every frame's root node. */
export const FRAME_ROOT = "@frame";

export interface ResolvedFrame {
  frame: Frame;
  root: RNode;
  /** Device classes the frame serves (all three when it names none). */
  serves: Device[];
  /** Name of the screen root child (the frame's view layer). */
  name: string;
}

export interface ResolvedDesign {
  reg: LoadedDesign;
  mode: string;
  ctx: ModeCtx;
  frames: ResolvedFrame[];
}

/** Resolves every frame for one document mode. Errors (unknown variables, components, icons, cycles) throw. */
export function resolveDesign(reg: LoadedDesign, mode = reg.modes[0]![0]): ResolvedDesign {
  const ctx = modeCtx(reg, mode);
  const errors: DesignError[] = [];
  const frames = reg.frames.map((f): ResolvedFrame => {
    const exp = (f.children ?? []).map((c) => expand(c, reg, `frames.${f.id}.${c.id}`, "", errors, 0));
    const fill = paint(ctx, f.fill, `${f.id}.fill`);
    const ids = new Set<string>();
    const walk = (e: Expanded) => {
      if (ids.has(e.id)) errors.push({ path: `${f.id}/${e.id}`, message: "node ids must be unique within a frame" });
      ids.add(e.id);
      e.children.forEach(walk);
    };
    exp.forEach(walk);
    const root: RNode = {
      // Node ids start with a letter, so the frame's own id in the layout maps cannot meet one of them.
      id: FRAME_ROOT,
      type: "frame",
      name: f.name ?? pascal(f.id),
      path: f.id,
      w: f.size[0],
      h: f.size[1],
      x: 0,
      y: 0,
      h_c: "both",
      v_c: "both",
      absolute: false,
      visible: true,
      ...(f.layout ? { layout: resolveLayout(ctx, f.layout, `${f.id}.layout`, []) } : {}),
      children: exp.map((c) => resolveNode(ctx, c, f.id, fill)),
      ...(fill ? { fill } : {}),
      fillAlpha: fill ? num(ctx, f.fillAlpha, `${f.id}.fillAlpha`, 0) : 1,
      clip: false,
      spacingUsed: [],
    };
    return { frame: f, root, serves: f.serves ? [...f.serves] : [...DEVICES], name: root.name };
  });
  errors.push(...ctx.errors);
  if (errors.length > 0) throw new DesignInvalid(errors.slice(0, 40));
  return { reg, mode, ctx, frames };
}

// ---------------------------------------------------------------------------------------------------------------
// Compile: resolved frames to a GuiBlueprint per screen

const round = (n: number): number => Math.round(n);

function listSpec(l: LayoutSpec): GuiLayoutSpec {
  const row = l.dir === "row";
  const main = { start: row ? "Left" : "Top", center: "Center", end: row ? "Right" : "Bottom", "space-between": row ? "Left" : "Top" }[l.align];
  const cross = { start: row ? "Top" : "Left", center: "Center", end: row ? "Bottom" : "Right" }[l.cross];
  return {
    kind: "list",
    direction: row ? "Horizontal" : "Vertical",
    horizontalAlignment: (row ? main : cross) as GuiLayoutSpec["horizontalAlignment"],
    verticalAlignment: (row ? cross : main) as GuiLayoutSpec["verticalAlignment"],
    gap: l.gap,
    ...(l.align === "space-between" ? { spaceBetween: true } : {}),
    ...(l.wrap ? { wraps: true } : {}),
  };
}

const TEXT_X = { left: "Left", center: "Center", right: "Right" } as const;

/** One axis outside a layout: scale and offset of position and size, and the anchor, from the constraint. */
function axis(c: HConstraint | VConstraint, pos: number, size: number, parent: number): { pS: number; pO: number; sS: number; sO: number; a: number } {
  if (c === "both") return { pS: 0, pO: pos, sS: 1, sO: size - parent, a: 0 };
  if (c === "scale" && parent > 0) return { pS: pos / parent, pO: 0, sS: size / parent, sO: 0, a: 0 };
  if (c === "right" || c === "bottom") return { pS: 1, pO: -(parent - pos - size), sS: 0, sO: size, a: 1 };
  if (c === "center") return { pS: 0.5, pO: pos + size / 2 - parent / 2, sS: 0, sO: size, a: 0.5 };
  return { pS: 0, pO: pos, sS: 0, sO: size, a: 0 };
}

interface CompileCtx {
  rel: Map<string, Box>;
  /** Attributes for the runtime: colour bindings and states only when the screen runs design modes or states. */
  binds: boolean;
}

function placement(n: RNode, parent: RNode, ctx: CompileCtx, order: number): Partial<GuiNode> {
  // Hidden nodes are not laid out: they keep their own fixed size, and a hug or fill size takes the box of a shown
  // sibling sized the same way (the size it gets once shown), so a hidden tab is not a zero-width button.
  const twin = parent.children.find((c) => c !== n && c.w === n.w && c.h === n.h && ctx.rel.has(c.id));
  const tb = twin ? ctx.rel.get(twin.id) : undefined;
  const box = ctx.rel.get(n.id) ?? { x: n.x, y: n.y, w: typeof n.w === "number" ? n.w : (tb?.w ?? 0), h: typeof n.h === "number" ? n.h : (tb?.h ?? 0) };
  const pBox = ctx.rel.get(parent.id) ?? box;
  const inFlow = parent.layout !== undefined && !n.absolute;
  const auto = (n.w === "hug" ? "X" : "") + (n.h === "hug" ? "Y" : "");
  const out: Partial<GuiNode> = {};
  if (auto) out.autoSize = (auto === "XY" ? "XY" : auto) as GuiNode["autoSize"];
  if (n.minW !== undefined || n.minH !== undefined || n.maxW !== undefined || n.maxH !== undefined) {
    out.minSize = [n.minW ?? 0, n.minH ?? 0];
    out.maxSize = [n.maxW ?? 100000, n.maxH ?? 100000];
  }
  if (inFlow) {
    const row = parent.layout!.dir === "row";
    const mainFill = (row ? n.w : n.h) === "fill";
    const crossFill = (row ? n.h : n.w) === "fill";
    // A fill item starts from its size at the design viewport, then UIFlexItem grows or shrinks it.
    const w = row ? [0, round(box.w)] : crossFill ? [1, 0] : [0, round(box.w)];
    const h = row ? (crossFill ? [1, 0] : [0, round(box.h)]) : [0, round(box.h)];
    out.size = [w[0]!, h[0]!];
    out.sizeOffset = [w[1]!, h[1]!];
    out.pos = [0, 0];
    out.layoutOrder = order;
    if (mainFill) out.flexFill = true;
    return out;
  }
  const ax = axis(n.w === "fill" ? "both" : n.h_c, box.x, box.w, pBox.w);
  const ay = axis(n.h === "fill" ? "both" : n.v_c, box.y, box.h, pBox.h);
  out.pos = [ax.pS, ay.pS];
  out.posOffset = [round(ax.pO), round(ay.pO)];
  out.size = [ax.sS, ay.sS];
  out.sizeOffset = [round(ax.sO), round(ay.sO)];
  if (ax.a !== 0 || ay.a !== 0) out.anchor = [ax.a, ay.a];
  return out;
}

function shadowOf(n: RNode): GuiNode["shadow"] | undefined {
  if (!n.effect) return undefined;
  return { color: n.effect.color.hex, transparency: n.effect.transparency, blur: n.effect.blur, offset: n.effect.kind === "glow" ? [0, 0] : n.effect.offset };
}

function bindsOf(n: RNode): Record<string, string> {
  const b: Record<string, string> = {};
  if (n.fill?.token) b.BackgroundColor3 = n.fill.token;
  if (n.textColor?.token && n.text !== undefined) b.TextColor3 = n.textColor.token;
  if (n.stroke?.paint.token) b["UIStroke.Color"] = n.stroke.paint.token;
  if (n.icon && n.iconColor?.token && ICONS[n.icon]?.kind === "system") b.Ink = n.iconColor.token;
  const surface = n.surface;
  if (n.icon && surface?.token) b.Knock = surface.token;
  return b;
}

function toGui(n: RNode, parent: RNode, ctx: CompileCtx, order: number): GuiNode {
  const g: GuiNode = { name: n.name, ...placement(n, parent, ctx, order) };
  if (!n.visible) g.visible = false;
  if (n.clip) g.clipsDescendants = true;
  if (n.fill) {
    g.bg = n.fill.hex;
    g.bgAlpha = n.fillAlpha;
  } else g.bgAlpha = 1;
  if (n.radius !== undefined) g.cornerRadius = n.radius;
  if (n.stroke) {
    g.strokeColor = n.stroke.paint.hex;
    g.strokeThickness = n.stroke.width;
    if (n.stroke.alpha) g.strokeTransparency = n.stroke.alpha;
  }
  const sh = shadowOf(n);
  if (sh) g.shadow = sh;
  if (n.text !== undefined && n.textLook) {
    g.text = n.text;
    g.textColor = n.textColor?.hex;
    g.font = n.textLook.font;
    g.textScaled = false;
    g.textSize = n.textLook.size;
    g.textX = TEXT_X[n.textLook.align];
    g.textWrapped = n.textLook.wrap;
  }
  const attrs: Record<string, string | number | boolean> = {};
  if (ctx.binds) {
    const b = bindsOf(n);
    if (Object.keys(b).length > 0) attrs.RGbloxBind = JSON.stringify(b);
    if (n.states && Object.keys(n.states).length > 0) attrs.RGbloxStates = JSON.stringify(n.states);
  }
  if (n.action) attrs.RGbloxAction = n.action;
  if (n.props?.state === "disabled") attrs.RGbloxDisabled = true;
  if (Object.keys(attrs).length > 0) g.attributes = attrs;
  switch (n.type) {
    case "button":
      g.kind = "button";
      g.plain = true;
      g.text ??= "";
      g.cornerRadius ??= 0;
      break;
    case "text":
      g.kind = "label";
      break;
    case "icon":
      g.kind = "icon";
      g.icon = n.icon;
      g.iconColor = n.iconColor?.hex;
      g.bg = n.surface?.hex;
      break;
    case "image":
      g.kind = "image";
      g.image = n.image;
      g.scaleType = "Fit";
      break;
    case "input":
      g.kind = "input";
      g.plain = true;
      g.placeholder = n.placeholder;
      g.cornerRadius ??= 0;
      break;
    case "scroll":
      g.kind = "scroll";
      g.autoCanvasSize = n.layout?.dir === "row" ? "X" : "Y";
      break;
    default:
      g.kind = "frame";
  }
  const flow = n.children.filter((c) => !(n.layout && c.absolute));
  const free = n.layout ? n.children.filter((c) => c.absolute) : [];
  if ((n.type === "button" || n.type === "input") && n.text !== undefined && n.children.length === 0 && !n.layout) {
    // The room the layout engine keeps around a button's own text.
    g.paddingPx = [TEXT_PAD[0], TEXT_PAD[1], TEXT_PAD[0], TEXT_PAD[1]];
  }
  if (n.layout && free.length > 0) {
    // A UIListLayout places every child, so free children sit beside a Flow frame that holds the layout.
    const flowNode: RNode = { ...n, id: `${n.id}#flow`, name: "Flow", children: flow, absolute: false };
    ctx.rel.set(flowNode.id, { x: 0, y: 0, w: ctx.rel.get(n.id)?.w ?? 0, h: ctx.rel.get(n.id)?.h ?? 0 });
    const hugX = n.w === "hug";
    const hugY = n.h === "hug";
    const own = ctx.rel.get(n.id) ?? { x: 0, y: 0, w: 0, h: 0 };
    const inner: GuiNode = {
      kind: "frame",
      name: "Flow",
      size: [hugX ? 0 : 1, hugY ? 0 : 1],
      sizeOffset: [hugX ? round(own.w) : 0, hugY ? round(own.h) : 0],
      ...(hugX || hugY ? { autoSize: (hugX && hugY ? "XY" : hugX ? "X" : "Y") as GuiNode["autoSize"] } : {}),
      bgAlpha: 1,
      layout: listSpec(n.layout),
      paddingPx: n.layout.padding,
      children: flow.map((c, i) => toGui(c, flowNode, ctx, i + 1)),
    };
    const noLayout: RNode = { ...n, layout: undefined };
    g.children = [inner, ...free.map((c, i) => toGui(c, noLayout, ctx, i + 1))];
  } else {
    if (n.layout) {
      g.layout = listSpec(n.layout);
      if (n.layout.padding.some((p) => p !== 0)) g.paddingPx = n.layout.padding;
    }
    if (n.children.length > 0) g.children = n.children.map((c, i) => toGui(c, n, ctx, i + 1));
  }
  return g;
}

export interface DesignScreen {
  name: string;
  frames: ResolvedFrame[];
  compiled: CompiledGui;
  /** Document modes the compiled screen switches to at run time (colours only). */
  runtimeModes: string[];
  /** GuiObjects per frame (its view layer included). */
  objects: Record<string, number>;
}

function countObjects(n: RojoModelNode): number {
  const isGui = !n.className.startsWith("UI") && n.className !== "Folder";
  return (isGui ? 1 : 0) + (n.children ?? []).reduce((a, c) => a + countObjects(c), 0);
}

/** Every colour a mode gives the variables a screen binds, as hex, for the runtime switch. */
function modeColors(reg: LoadedDesign, mode: string, tokens: Set<string>): Record<string, string> {
  const ctx = modeCtx(reg, mode);
  const out: Record<string, string> = {};
  for (const t of [...tokens].sort()) {
    const m = ALIAS.exec(`{${t}}`);
    const r = m ? readVar(ctx, m[1]!, m[2]!, t, 2, []) : undefined;
    const hex = r && typeof r.value === "string" ? hexOf(r.value) : undefined;
    if (hex) out[t] = hex;
  }
  return out;
}

/** A frame's resolved tree with its colours left out: two modes that differ only in colour switch at run time. */
function shapeSignature(res: ResolvedDesign): string {
  const strip = (n: RNode): unknown => {
    const { fill: _f, textColor: _t, iconColor: _i, children, stroke, effect, path: _p, ...rest } = n as RNode & { surface?: Paint };
    delete (rest as { surface?: unknown }).surface;
    return { ...rest, stroke: stroke ? { width: stroke.width, alpha: stroke.alpha } : undefined, effect: effect ? { ...effect, color: undefined } : undefined, states: undefined, children: children.map(strip) };
  };
  const t = res.ctx.theme.tokens;
  return JSON.stringify([res.frames.map((f) => strip(f.root)), t.style, t.cornerRadius, t.strokeThickness, t.font, t.bodyFont]);
}

export interface CompileDesignOptions extends Pick<CompileGuiOptions, "atlas" | "atlasStale" | "atlasError"> {
  /** Findings to add to every screen's grade (document-wide and per-frame design rules). */
  issues?: (screen: string) => GuiIssue[];
}

/** Compiles each screen of a resolved design: one ScreenGui per screen, its frames as view layers. */
export function compileDesign(res: ResolvedDesign, opts: CompileDesignOptions = {}): DesignScreen[] {
  const { reg } = res;
  const sig = shapeSignature(res);
  const runtime = reg.modes.map(([m]) => m).filter((m) => m === res.mode || shapeSignature(resolveDesign(reg, m)) === sig);
  const screens = [...new Set(res.frames.map((f) => f.frame.screen))];
  return screens.map((screen): DesignScreen => {
    const frames = res.frames.filter((f) => f.frame.screen === screen);
    const views = [...new Set(frames.filter((f) => f.frame.role !== "overlay").map((f) => f.frame.view ?? "main"))];
    const firstView = views[0];
    // Views switch when there are several, or when one view has a frame per device class.
    const viewed = views.length > 1 || views.some((v) => frames.filter((f) => f.frame.role !== "overlay" && (f.frame.view ?? "main") === v).length > 1);
    let hasStates = false;
    for (const f of frames) walkR(f.root, (n) => (hasStates ||= n.states !== undefined));
    const binds = runtime.length > 1 || hasStates;
    const children = frames.map((f): GuiNode => {
      const { design } = layoutFrame(f.root, f.frame.size, f.frame.size);
      const ctx: CompileCtx = { rel: design, binds };
      const holder: RNode = { ...f.root, id: `${f.root.id}#screen`, layout: undefined };
      ctx.rel.set(holder.id, { x: 0, y: 0, w: f.frame.size[0], h: f.frame.size[1] });
      const { fill, ...bare } = f.root;
      const layer = toGui({ ...bare, fillAlpha: 1 }, holder, ctx, 0);
      // The frame's own fill is a Backdrop child, so the layer itself draws nothing and may stretch.
      if (fill) {
        const backdrop: GuiNode = { kind: "frame", name: "Backdrop", size: [1, 1], bg: fill.hex, bgAlpha: f.root.fillAlpha, ...(binds && fill.token ? { attributes: { RGbloxBind: JSON.stringify({ BackgroundColor3: fill.token }) } } : {}) };
        layer.children = [backdrop, ...(layer.children ?? [])];
      }
      layer.size = [1, 1];
      layer.sizeOffset = [0, 0];
      layer.pos = [0, 0];
      layer.posOffset = [0, 0];
      delete layer.anchor;
      delete layer.layoutOrder;
      if (f.frame.displayOrder !== undefined) layer.zIndex = f.frame.displayOrder;
      const attrs = { ...(layer.attributes ?? {}) };
      if (f.frame.role === "overlay") layer.visible = false;
      else if (viewed) {
        attrs.RGbloxView = f.frame.view ?? "main";
        attrs.RGbloxViewports = f.serves.join(",");
        // Baked for the desktop: the controller shows the right frame for the device as soon as it runs.
        layer.visible = (f.frame.view ?? "main") === firstView && f.serves.includes("desktop");
      }
      if (Object.keys(attrs).length > 0) layer.attributes = attrs;
      return layer;
    });
    const usesMenu = frames.some((f) => f.frame.role === "menu");
    const compiled = compileGui(
      {
        name: screen,
        theme: themeSpecOf(res.ctx.sel),
        displayOrder: Math.max(0, ...frames.map((f) => f.frame.displayOrder ?? 0)),
        children,
        emitController: true,
        designRuntime: true,
        focusOnStart: usesMenu,
      },
      { atlas: opts.atlas, atlasStale: opts.atlasStale, ...(opts.atlasError ? { atlasError: opts.atlasError } : {}), extraIssues: opts.issues?.(screen) ?? [] },
    );
    // Screen attributes the controller reads: modes (colours per variable), the current mode, the first view, motion.
    const attrs: Record<string, string | number | boolean> = { RGbloxMode: res.mode };
    if (binds) {
      const tokens = new Set<string>();
      for (const f of frames) {
        if (f.root.fill?.token) tokens.add(f.root.fill.token);
        walkR(f.root, (n) => {
          for (const t of Object.values(bindsOf(n))) tokens.add(t);
          for (const b of Object.values(n.states ?? {})) for (const t of Object.values(b)) tokens.add(t);
        });
      }
      attrs.RGbloxModes = JSON.stringify(Object.fromEntries(runtime.map((m) => [m, modeColors(reg, m, tokens)])));
    }
    if (viewed) attrs.RGbloxView = firstView ?? "main";
    const motion = reg.motion.get("default") ?? [...reg.motion.values()][0];
    if (motion) attrs.RGbloxMotion = JSON.stringify(motion);
    compiled.model.attributes = { ...(compiled.model.attributes ?? {}), ...attrs };
    const objects: Record<string, number> = {};
    for (const f of frames) {
      const layer = (compiled.model.children ?? []).find((c) => c.name === f.name);
      objects[f.frame.id] = layer ? countObjects(layer) : 0;
    }
    return { name: screen, frames, compiled, runtimeModes: runtime, objects };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Design QA (16 rules)

function walkR(n: RNode, fn: (n: RNode, parent: RNode | undefined) => void, parent?: RNode): void {
  fn(n, parent);
  for (const c of n.children) walkR(c, fn, n);
}

function list(items: string[], max = 4): string {
  return items.length > max ? `${items.slice(0, max).join(", ")} and ${items.length - max} more` : items.join(", ");
}

function oklab(hex: string): [number, number, number] {
  const [l, c, h] = hexToOklch(hex);
  const rad = (h * Math.PI) / 180;
  return [l, c * Math.cos(rad), c * Math.sin(rad)];
}

const SEMANTIC_HUES: Array<[RegExp, Array<[number, number]>, string]> = [
  [/danger|error|destructive|negative|critical/i, [[0, 45], [330, 360]], "red"],
  [/success|positive|confirm/i, [[100, 175]], "green"],
  [/warning|caution/i, [[45, 110]], "amber"],
  [/info/i, [[190, 270]], "blue"],
];

/** Document-wide rules, for one mode, given the resolved design. */
function docRules(res: ResolvedDesign): GuiIssue[] {
  const { reg, ctx } = res;
  const out: GuiIssue[] = [];
  const warn = (code: (typeof DESIGN_QA_RULES)[number], node: string, message: string) => out.push({ severity: "warning", code, node, message });
  // near-duplicate-token: two colour variables of one collection that look the same in this mode.
  for (const [cname, c] of reg.collections) {
    if (!reg.own.collections.has(cname)) continue;
    const colors: Array<[string, string, string | undefined]> = [];
    for (const [vname, v] of Object.entries(c.variables)) {
      if (v.type !== "color") continue;
      const r = readVar({ ...ctx, errors: [], used: new Set() }, cname, vname, "", 2, []);
      const hex = r && typeof r.value === "string" ? hexOf(r.value) : undefined;
      if (hex) colors.push([vname, hex, r?.root]);
    }
    const pairs: string[] = [];
    for (let i = 0; i < colors.length; i++) {
      for (let j = i + 1; j < colors.length; j++) {
        const [a, ha, ra] = colors[i]!;
        const [b, hb, rb] = colors[j]!;
        // One source, or two colours of a built-in theme (its own palette, not this document's drift).
        if (ra === rb || (ra && rb && ra.split(".")[0]! in BUILTIN && rb.split(".")[0]! in BUILTIN)) continue;
        const [l1, a1, b1] = oklab(ha);
        const [l2, a2, b2] = oklab(hb);
        // Exactly equal roles (on-accent and bg) are a choice; nearly equal ones, or equal primitives, are drift.
        const d = Math.hypot(l1 - l2, a1 - a2, b1 - b2);
        if (d < 0.02 && (d > 1e-4 || c.tier === "primitive")) pairs.push(`${a} ~ ${b}`);
      }
    }
    if (pairs.length > 0) warn("near-duplicate-token", `collections.${cname}`, `${pairs.length} pair(s) of ${cname} colours look the same in mode ${res.mode} (${list(pairs)}); merge them or alias one to the other`);
  }
  // semantic-color: a variable named for a meaning whose colour says something else.
  for (const [cname, c] of reg.collections) {
    if (!reg.own.collections.has(cname)) continue;
    const bad: string[] = [];
    for (const [vname, v] of Object.entries(c.variables)) {
      if (v.type !== "color") continue;
      // "on-danger" is the text on the danger colour, not the danger colour.
      const rule = vname.startsWith("on-") ? undefined : SEMANTIC_HUES.find(([re]) => re.test(vname));
      if (!rule) continue;
      const r = readVar({ ...ctx, errors: [], used: new Set() }, cname, vname, "", 2, []);
      const hex = r && typeof r.value === "string" ? hexOf(r.value) : undefined;
      if (!hex) continue;
      const [, chroma, hue] = hexToOklch(hex);
      if (chroma < 0.06 || !rule[1].some(([lo, hi]) => hue >= lo && hue <= hi)) bad.push(`${vname} ${hex} (want ${rule[2]})`);
    }
    if (bad.length > 0) warn("semantic-color", `collections.${cname}`, `${list(bad)}: a colour named for a meaning should look like it in every mode`);
  }
  // text-style-count and elevation-count: across the document.
  const textStyles = new Set<string>();
  const effects = new Set<string>();
  for (const f of res.frames) walkR(f.root, (n) => {
    if (n.textStyle) textStyles.add(n.textStyle);
    if (n.effect) effects.add(n.effect.name);
  });
  if (textStyles.size > MAX_TEXT_STYLES) warn("text-style-count", "textStyles", `${textStyles.size} text styles in use (${list([...textStyles].sort())}); keep ${MAX_TEXT_STYLES} at most so the type scale reads`);
  if (effects.size > MAX_ELEVATIONS) warn("elevation-count", "effectStyles", `${effects.size} effect styles in use (${list([...effects].sort())}); keep ${MAX_ELEVATIONS} levels at most`);
  // missing-states: an interactive component without its states.
  for (const [name, comp] of reg.components) {
    if (!reg.own.components.has(name)) continue;
    if (comp.root.type !== "button" && comp.root.type !== "input") continue;
    const has = new Set([...Object.keys(comp.states ?? {}), ...(comp.variants ?? []).flatMap((v) => Object.keys(v.states ?? {}))]);
    const missing = ["hover", "pressed", "focused", "disabled"].filter((s) => !has.has(s));
    if (missing.length > 0) warn("missing-states", `components.${name}`, `${name} is interactive but has no ${missing.join(", ")} state; players on mouse, touch and gamepad need each`);
  }
  // motion-token: bounded durations and calm easings.
  for (const [name, m] of reg.motion) {
    if (m.seconds < 0.05 || m.seconds > 0.6 || !EASINGS.includes(m.easing)) warn("motion-token", `motion.${name}`, `motion ${name} is ${m.seconds}s ${m.easing}; UI motion stays within 0.05-0.6 s with one of ${EASINGS.join(", ")}`);
  }
  for (const f of res.frames) walkR(f.root, (n) => {
    if (n.actionRaw?.motion && !reg.motion.has(n.actionRaw.motion)) warn("motion-token", n.path, `action motion "${n.actionRaw.motion}" is not a motion token`);
  });
  return out;
}

/** Variables the document defines but nothing reads, over every mode. */
export function unusedTokens(reg: LoadedDesign, used: Set<string>): GuiIssue[] {
  const unused: string[] = [];
  for (const [cname, c] of reg.collections) {
    if (!reg.own.collections.has(cname)) continue;
    for (const v of Object.keys(c.variables)) if (!used.has(`${cname}.${v}`)) unused.push(`${cname}.${v}`);
  }
  return unused.length > 0 ? [{ severity: "warning", code: "unused-token", node: "collections", message: `${unused.length} variable(s) nothing reads: ${list(unused, 6)}; remove them or use them` }] : [];
}

/** Reads every variable that text styles, effect styles and components mention, so their tokens count as used. */
function readStyleTokens(res: ResolvedDesign): void {
  const { reg, ctx } = res;
  const scan = (v: unknown) => {
    if (typeof v === "string") {
      const m = ALIAS.exec(v);
      if (m) readVar({ ...ctx, errors: [] }, m[1]!, m[2]!, "", 2, []);
    } else if (v && typeof v === "object") Object.values(v).forEach(scan);
  };
  for (const s of reg.textStyles.values()) scan(s);
  for (const s of reg.effectStyles.values()) scan(s);
  for (const [name, comp] of reg.components) if (reg.own.components.has(name)) scan(comp);
}

function structure(n: RNode): string {
  return `${n.type}(${n.layout ? n.layout.dir : ""}:${n.children.map(structure).join(",")})`;
}

/** Per-frame rules at one mode: raw values, scales, contrast, primary actions, repeated structures. */
function frameRules(res: ResolvedDesign, f: ResolvedFrame): GuiIssue[] {
  const { reg } = res;
  const out: GuiIssue[] = [];
  const warn = (code: (typeof DESIGN_QA_RULES)[number], node: string, message: string) => out.push({ severity: "warning", code, node, message });
  const raw = res.ctx.raw.filter((p) => p.startsWith(`${f.frame.id}/`) || p.startsWith(`${f.frame.id}.`));
  if (raw.length > 0) warn("design-raw-value", f.frame.id, `${raw.length} colour(s) given as raw values (${list(raw.map((p) => p.slice(f.frame.id.length + 1)))}); use variables so modes can change them`);
  const offScale: string[] = [];
  const offRadius: string[] = [];
  const lowContrast: string[] = [];
  const primaries: string[] = [];
  const shapes = new Map<string, string[]>();
  const { design } = layoutFrame(f.root, f.frame.size, f.frame.size);
  const fills: Paint[] = [];
  const visit = (n: RNode, parent: RNode | undefined) => {
    for (const s of n.spacingUsed) if (!reg.spacing.includes(s)) offScale.push(`${n.id} ${s}px`);
    if (n.radius !== undefined && n !== f.root) {
      const b = design.get(n.id);
      const pill = b !== undefined && n.radius * 2 >= Math.min(b.w, b.h) - 0.5;
      if (!reg.radii.includes(n.radius) && !pill) offRadius.push(`${n.id} ${n.radius}px off the scale`);
      const pr = parent?.radius;
      const inset = parent?.layout ? Math.min(...parent.layout.padding) : 0;
      // Corners only meet when the inset is smaller than the outer radius: then the inner one is that much smaller.
      if (pr !== undefined && pr > 0 && inset < pr && !pill && n.radius > pr - inset + 2) offRadius.push(`${n.id} ${n.radius}px inside ${parent!.id} ${pr}px (want <= ${pr - inset})`);
    }
    // Disabled controls are exempt from WCAG contrast.
    if (n.text && n.textColor && n.textLook && n.props?.state !== "disabled") {
      const own = n.fill && n.fillAlpha <= 0.35 ? n.fill : undefined;
      const bg = own ?? [...fills].reverse()[0];
      if (bg) {
        const ratio = contrastRatio(n.textColor.hex, bg.hex);
        const need = n.textLook.size >= 24 ? 3 : 4.5;
        if (ratio < need) lowContrast.push(`${n.id} ${ratio.toFixed(2)}:1`);
      }
    }
    if (n.props?.variant === "primary" && n.visible) primaries.push(n.id);
    if (!n.component && !n.id.includes("/") && n.children.length >= 2) {
      const k = structure(n);
      shapes.set(k, [...(shapes.get(k) ?? []), n.id]);
    }
    const pushed = n.fill && n.fillAlpha <= 0.35;
    if (pushed) fills.push(n.fill!);
    for (const c of n.children) if (c.visible) visit(c, n);
    if (pushed) fills.pop();
  };
  visit(f.root, undefined);
  if (offScale.length > 0) warn("spacing-scale", f.frame.id, `${offScale.length} gap(s) or padding(s) off the spacing scale ${reg.spacing.join("/")}: ${list(offScale)}`);
  if (offRadius.length > 0) warn("radius-scale", f.frame.id, `${list(offRadius)}; radii come from the scale ${reg.radii.join("/")} and an inner corner is the outer one minus the padding`);
  if (lowContrast.length > 0) warn("contrast", f.frame.id, `text below WCAG AA in mode ${res.mode} (4.5:1, 3:1 from 24px): ${list(lowContrast)}`);
  if (primaries.length > 1) warn("primary-actions", f.frame.id, `${primaries.length} primary actions (${list(primaries)}); one per frame tells the player what to do next`);
  const repeated = [...shapes.values()].filter((ids) => ids.length >= 3);
  if (repeated.length > 0) warn("one-off-component", f.frame.id, `the same structure is built by hand ${repeated[0]!.length} times (${list(repeated[0]!)}); make it a component and place instances`);
  return out;
}

/** Layout rules at every viewport the frame serves: fit at 100 % and 135 % text, and a clear centre on HUDs. */
function viewportRules(f: ResolvedFrame): GuiIssue[] {
  const out: GuiIssue[] = [];
  const seen = new Set<string>();
  for (const device of f.serves) {
    const vp: [number, number] = [...VIEWPORT_PRESETS[device]];
    for (const scale of [1, TEXT_EXPANSION]) {
      const res = layoutFrame(f.root, vp, f.frame.size, scale);
      for (const o of res.overflow) {
        const key = `${o.id}@${scale}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
          severity: scale === 1 ? "error" : "warning",
          code: "text-expansion",
          node: o.id === FRAME_ROOT ? f.frame.id : `${f.frame.id}/${o.id}`,
          message: scale === 1 ? `does not fit at ${device} ${vp.join("x")}: ${o.why}` : `does not fit with text ${Math.round((TEXT_EXPANSION - 1) * 100)}% longer (translations) at ${device} ${vp.join("x")}: ${o.why}`,
        });
      }
      if (scale !== 1 || f.frame.role !== "hud") continue;
      const zone = { x: vp[0] * 0.35, y: vp[1] * 0.35, w: vp[0] * 0.3, h: vp[1] * 0.3 };
      for (const c of f.root.children) {
        const b = res.boxes.get(c.id);
        if (!c.visible || !b) continue;
        const hit = b.x < zone.x + zone.w && b.x + b.w > zone.x && b.y < zone.y + zone.h && b.y + b.h > zone.y;
        if (hit && !seen.has(`${c.id}@center`)) {
          seen.add(`${c.id}@center`);
          out.push({ severity: "warning", code: "hud-center", node: `${f.frame.id}/${c.id}`, message: `covers the middle of the screen at ${device} ${vp.join("x")}, where the player looks; move it to an edge or corner` });
        }
      }
    }
  }
  return out;
}

export interface DesignCheck {
  mode: string;
  screens: Array<{ name: string; grade: string; score: number; objects: Record<string, number>; issues: number }>;
  issues: GuiIssue[];
}

/**
 * Runs the design rules for one mode, compiles every screen with them counted in, and returns the per-screen grades.
 * `docIssues` are the rules that span modes (unused tokens), added to every screen.
 */
export function checkMode(reg: LoadedDesign, mode: string, docIssues: GuiIssue[], opts: CompileDesignOptions = {}): { check: DesignCheck; screens: DesignScreen[]; resolved: ResolvedDesign } {
  const resolved = resolveDesign(reg, mode);
  const common = [...docRules(resolved), ...docIssues];
  const perFrame = new Map(resolved.frames.map((f) => [f.frame.id, [...frameRules(resolved, f), ...viewportRules(f)]]));
  const issuesFor = (screen: string) => [...common, ...resolved.frames.filter((f) => f.frame.screen === screen).flatMap((f) => perFrame.get(f.frame.id) ?? [])];
  let screens = compileDesign(resolved, { ...opts, issues: issuesFor });
  // instance-budget needs the compiled count, so a frame over it compiles its screen once more with the finding.
  const over = new Map<string, GuiIssue[]>();
  for (const s of screens) {
    for (const [fid, count] of Object.entries(s.objects)) {
      if (count > MAX_FRAME_OBJECTS) over.set(s.name, [...(over.get(s.name) ?? []), { severity: "warning", code: "instance-budget", node: fid, message: `${count} GuiObjects in one frame (budget ${MAX_FRAME_OBJECTS}); page lists, pool slots or simplify components` }]);
    }
  }
  // First, so the compiler's cap on listed issues never drops it.
  if (over.size > 0) screens = compileDesign(resolved, { ...opts, issues: (s) => [...(over.get(s) ?? []), ...issuesFor(s)] });
  const issues = new Map<string, GuiIssue>();
  for (const s of screens) for (const i of s.compiled.qa.issues) issues.set(`${i.code}|${i.node}|${i.message}`, i);
  return {
    check: {
      mode,
      screens: screens.map((s) => ({ name: s.name, grade: s.compiled.qa.grade, score: s.compiled.qa.score, objects: s.objects, issues: s.compiled.qa.issues.length })),
      issues: [...issues.values()],
    },
    screens,
    resolved,
  };
}

/** Variables read over every mode, by nodes, styles and components alike. */
export function usedOverModes(reg: LoadedDesign): Set<string> {
  const used = new Set<string>();
  for (const [m] of reg.modes) {
    const r = resolveDesign(reg, m);
    readStyleTokens(r);
    for (const t of r.ctx.used) used.add(t);
  }
  return used;
}

/** Every mode checked, the document-wide unused-token rule included. */
export function checkDesign(reg: LoadedDesign, opts: CompileDesignOptions = {}): DesignCheck[] {
  const docIssues = unusedTokens(reg, usedOverModes(reg));
  return reg.modes.map(([m]) => checkMode(reg, m, docIssues, opts).check);
}

/** The modes a compile in `mode` cannot switch to at run time: they change more than colours. */
export function bakeSeparately(screens: DesignScreen[], reg: LoadedDesign): string[] {
  const live = new Set(screens.flatMap((s) => s.runtimeModes));
  return reg.modes.map(([m]) => m).filter((m) => !live.has(m));
}

// ---------------------------------------------------------------------------------------------------------------
// Inspect: one frame or node, small enough to page through

export function inspectDesign(res: ResolvedDesign, nodeId?: string): Record<string, unknown> {
  if (!nodeId) {
    return {
      mode: res.mode,
      modes: res.reg.modes.map(([m]) => m),
      frames: res.frames.map((f) => {
        let nodes = 0;
        walkR(f.root, () => (nodes += 1));
        return { id: f.frame.id, screen: f.frame.screen, view: f.frame.view ?? "main", role: f.frame.role, size: f.frame.size, serves: f.serves, nodes, children: f.root.children.map((c) => c.id) };
      }),
      components: [...res.reg.components.keys()],
    };
  }
  const [frameId, ...rest] = nodeId.split("/");
  const f = res.frames.find((x) => x.frame.id === frameId);
  if (!f) throw new DesignInvalid([{ path: "design_node", message: `no frame "${frameId}"; frames: ${res.frames.map((x) => x.frame.id).join(", ")}` }]);
  const want = rest.join("/");
  let found: RNode | undefined;
  walkR(f.root, (n) => {
    if ((want === "" && n === f.root) || n.id === want) found = n;
  });
  if (!found) throw new DesignInvalid([{ path: "design_node", message: `no node "${want}" in ${frameId}` }]);
  const n = found;
  const boxes: Record<string, Box> = {};
  for (const d of f.serves) {
    const b = layoutFrame(f.root, [...VIEWPORT_PRESETS[d]], f.frame.size).boxes.get(n.id);
    if (b) boxes[d] = { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) };
  }
  const MAX = 40;
  return {
    node: `${frameId}${n === f.root ? "" : `/${n.id}`}`,
    type: n.type,
    name: n.name,
    ...(n.component ? { component: n.component, props: n.props } : {}),
    size: [n.w, n.h],
    boxes,
    ...(n.layout ? { layout: n.layout } : {}),
    ...(n.fill ? { fill: n.fill, fillAlpha: n.fillAlpha } : {}),
    ...(n.radius !== undefined ? { radius: n.radius } : {}),
    ...(n.stroke ? { stroke: n.stroke } : {}),
    ...(n.effect ? { effect: n.effect.name } : {}),
    ...(n.text !== undefined ? { text: n.text, textStyle: n.textStyle, textColor: n.textColor } : {}),
    ...(n.icon ? { icon: n.icon, iconColor: n.iconColor } : {}),
    ...(n.action ? { action: n.action } : {}),
    ...(n.states ? { states: n.states } : {}),
    children: n.children.slice(0, MAX).map((c) => ({ id: c.id, type: c.type, name: c.name })),
    ...(n.children.length > MAX ? { more_children: n.children.length - MAX } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Preview data: draw lists for the offline canvas preview (gui-design-preview.ts)

export interface DrawItem {
  id: string;
  type: string;
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  fill?: string;
  alpha?: number;
  radius?: number;
  stroke?: [string, number, number];
  shadow?: [string, number, number, number, number];
  text?: string;
  color?: string;
  font?: string;
  size?: number;
  align?: string;
  wrap?: boolean;
  /** Text drawn this much wider: the preview's stand-in for longer translations. */
  stretch?: number;
  icon?: string;
  ink?: string;
  surface?: string;
  clip?: boolean;
  /** What the inspect panel shows. */
  info: Record<string, unknown>;
}

export function drawList(f: ResolvedFrame, viewport: [number, number], textScale = 1): { items: DrawItem[]; overflow: string[] } {
  const res = layoutFrame(f.root, viewport, f.frame.size, textScale);
  const items: DrawItem[] = [];
  const visit = (n: RNode, depth: number) => {
    const b = res.boxes.get(n.id);
    if (!b || !n.visible) return;
    const it: DrawItem = {
      id: n.id,
      type: n.type,
      depth,
      x: Math.round(b.x * 10) / 10,
      y: Math.round(b.y * 10) / 10,
      w: Math.round(b.w * 10) / 10,
      h: Math.round(b.h * 10) / 10,
      info: { node: n.path, type: n.type, ...(n.component ? { component: n.component, props: n.props } : {}), box: [Math.round(b.x), Math.round(b.y), Math.round(b.w), Math.round(b.h)] },
    };
    if (n.fill) {
      it.fill = n.fill.hex;
      it.alpha = n.fillAlpha;
      it.info.fill = n.fill.token ?? n.fill.hex;
    }
    if (n.radius !== undefined) it.radius = n.radius;
    if (n.stroke) {
      it.stroke = [n.stroke.paint.hex, n.stroke.width, n.stroke.alpha];
      it.info.stroke = `${n.stroke.paint.token ?? n.stroke.paint.hex} ${n.stroke.width}px`;
    }
    if (n.effect) {
      it.shadow = [n.effect.color.hex, n.effect.transparency, n.effect.blur, n.effect.kind === "glow" ? 0 : n.effect.offset[0], n.effect.kind === "glow" ? 0 : n.effect.offset[1]];
      it.info.effect = n.effect.name;
    }
    if (n.text !== undefined && n.textLook) {
      it.text = n.text;
      it.color = n.textColor?.hex;
      it.font = n.textLook.display ? "display" : "body";
      it.size = n.textLook.size;
      if (textScale !== 1) it.stretch = textScale;
      it.align = n.textLook.align;
      it.wrap = n.textLook.wrap;
      it.info.textStyle = n.textStyle;
      it.info.textColor = n.textColor?.token ?? n.textColor?.hex;
    }
    if (n.icon) {
      it.icon = n.icon;
      it.ink = n.iconColor?.hex;
      it.surface = n.surface?.hex;
      it.info.icon = n.icon;
    }
    if (n.clip) it.clip = true;
    if (n.action) it.info.action = n.action;
    if (n.states) it.info.states = Object.keys(n.states).join(", ");
    items.push(it);
    for (const c of n.children) visit(c, depth + 1);
  };
  visit(f.root, 0);
  return { items, overflow: res.overflow.map((o) => `${o.id}: ${o.why}`) };
}
