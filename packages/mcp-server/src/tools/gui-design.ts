import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, posix, relative, resolve, sep } from "node:path";
import type { GuiIssue } from "../core/gui.ts";
import { bakeSeparately, checkDesign, checkMode, DesignInvalid, inspectDesign, loadDesign, resolveDesign, unusedTokens, usedOverModes, type CompileDesignOptions, type LoadedDesign } from "../core/gui-design.ts";
import { designPreviewData, designPreviewHtml } from "../core/gui-design-preview.ts";
import { emitLuauBuilder, resolveAssetFormat, type AssetFormat } from "../core/luau-emit.ts";
import type { Mode as ProjectMode } from "../project/types.ts";
import { prettyJson } from "../util/json.ts";
import { fail, ok, studioLanding, type ToolResult } from "./context.ts";
import { inside, str } from "./motion.ts";

// gui_build mode=design (ADR-037): a design document (.design.json) is validated, compiled, previewed or inspected.
// Results stay small (owner's token budget): grades, counts and the first issues, never the compiled tree; the agent
// edits the document with small patches and a write names the file again, it does not resend the document.

const MAX_ISSUES = 12;

function rel(rootAbs: string, abs: string): string {
  return relative(rootAbs, abs).split(sep).join(posix.sep);
}

function load(rootAbs: string, file: string): LoadedDesign {
  const abs = inside(rootAbs, file, ".design.json");
  if (!abs) throw new DesignInvalid([{ path: "file", message: "file must be a .design.json path inside the project" }]);
  if (!existsSync(abs)) throw new DesignInvalid([{ path: "file", message: `not found: ${file}` }]);
  const read = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));
  return loadDesign(read(abs), (lib) => {
    const libAbs = resolve(dirname(abs), lib);
    if (!libAbs.startsWith(rootAbs + sep) || !libAbs.endsWith(".design.json")) throw new Error("a library is a .design.json path inside the project");
    if (!existsSync(libAbs)) throw new Error(`not found: ${rel(rootAbs, libAbs)}`);
    return read(libAbs);
  });
}

/** The first issues, worst first, each once. */
function topIssues(issues: GuiIssue[]): { issues: string[]; more?: number } {
  const sorted = [...issues].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1));
  const lines = sorted.slice(0, MAX_ISSUES).map((i) => `${i.severity === "error" ? "E" : "W"} ${i.code} ${i.node}: ${i.message}`);
  return sorted.length > MAX_ISSUES ? { issues: lines, more: sorted.length - MAX_ISSUES } : { issues: lines };
}

export function designMode(rootAbs: string, a: Record<string, unknown>, projectMode: ProjectMode, atlas: CompileDesignOptions): ToolResult {
  const file = str(a.file);
  if (!file) return fail("mode=design requires file (a .design.json path inside the project).");
  const action = (str(a.design_action) ?? "validate") as "validate" | "compile" | "preview" | "inspect";
  try {
    const reg = load(rootAbs, file);
    const modes = reg.modes.map(([m]) => m);
    if (action === "inspect") {
      const res = resolveDesign(reg, str(a.design_mode) ?? modes[0]);
      const node = str(a.design_node);
      return ok(node ? `Design ${reg.doc.name}: ${node}.` : `Design ${reg.doc.name}: ${res.frames.length} frame(s); inspect one with design_node=<frame>[/<node>].`, inspectDesign(res, node));
    }
    if (action === "validate") {
      const checks = checkDesign(reg, atlas);
      const grades = Object.fromEntries(checks.map((c) => [c.mode, Object.fromEntries(c.screens.map((s) => [s.name, `${s.grade} ${s.score}`]))]));
      const worst = checks.flatMap((c) => c.screens).reduce((w, s) => (s.score < w.score ? s : w), { grade: "A", score: 100 } as { grade: string; score: number });
      const all = new Map<string, GuiIssue>();
      for (const c of checks) for (const i of c.issues) all.set(`${i.code}|${i.node}|${i.message}`, i);
      const frames = reg.frames.length;
      return ok(`Design ${reg.doc.name}: ${modes.length} mode(s) x ${checks[0]?.screens.length ?? 0} screen(s), lowest grade ${worst.grade} (${worst.score}/100), ${all.size} issue(s).`, {
        file,
        grades,
        ...topIssues([...all.values()]),
        counts: { frames, components: reg.components.size, collections: reg.collections.size, variables: [...reg.collections.values()].reduce((n, c) => n + Object.keys(c.variables).length, 0) },
        viewports: "each frame at the device classes it serves, and with text 35% longer",
      });
    }
    if (action === "preview") {
      const data = designPreviewData(reg);
      const html = designPreviewHtml(data);
      const outRel = str(a.output) ?? file.replace(/\.design\.json$/, ".preview.html");
      const out = inside(rootAbs, outRel, ".html");
      if (!out) return fail("output must be an .html path inside the project");
      const views = data.frames.reduce((n, f) => n + f.viewports.length, 0) * data.modes.length;
      if (!a.write) return ok(`Dry run preview: ${views} frame view(s) over ${data.modes.length} mode(s); write=true writes ${rel(rootAbs, out)} (${Math.round(html.length / 1024)} KB, offline).`, { dry_run: true, file: rel(rootAbs, out) });
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, html);
      return ok(`Wrote ${rel(rootAbs, out)}: open it in a browser (offline; an approximation of Roblox, check in Studio).`, { file: rel(rootAbs, out), views });
    }
    // compile
    const mode = str(a.design_mode) ?? modes[0]!;
    if (!modes.includes(mode)) return fail(`No mode "${mode}"; modes: ${modes.join(", ")}`);
    const docIssues = unusedTokens(reg, usedOverModes(reg));
    const { screens } = checkMode(reg, mode, docIssues, atlas);
    const fmt = resolveAssetFormat(a.format as AssetFormat | undefined, projectMode);
    const separate = bakeSeparately(screens, reg);
    const summary = screens.map((s) => ({ screen: s.name, grade: `${s.compiled.qa.grade} ${s.compiled.qa.score}`, objects: s.objects, runtime_modes: s.runtimeModes }));
    const paths = screens.map((s) => ({
      gui: fmt === "luau" ? `src/client/${s.name}Builder.luau` : `src/gui/${s.name}.model.json`,
      controller: `src/client/${s.name}Controller.client.luau`,
    }));
    const issues = topIssues(screens.flatMap((s) => s.compiled.qa.issues));
    const note = separate.length > 0 ? ` Modes ${separate.join(", ")} change more than colours: compile each with design_mode.` : "";
    if (!a.write) {
      return ok(`Dry run design ${reg.doc.name} (${mode}, ${fmt}): ${screens.map((s) => `${s.name} ${s.compiled.qa.grade}`).join(", ")}.${note}`, {
        dry_run: true,
        mode,
        format: fmt,
        screens: summary,
        ...issues,
        would_write: paths,
      });
    }
    const emoji = screens.flatMap((s) => s.compiled.qa.issues.filter((i) => i.code === "emoji-text"));
    if (emoji.length > 0) return fail(`Not written: emoji or pictographic symbols in ${emoji.map((i) => i.node).join(", ")}. Use plain words or an icon node.`);
    const written: string[] = [];
    screens.forEach((s, i) => {
      const guiAbs = resolve(rootAbs, paths[i]!.gui);
      const ctrlAbs = resolve(rootAbs, paths[i]!.controller);
      mkdirSync(dirname(guiAbs), { recursive: true });
      writeFileSync(guiAbs, fmt === "luau" ? emitLuauBuilder(s.compiled.model, `RGblox GUI builder (${reg.doc.name}, ${mode}): ${s.name}`) : prettyJson(s.compiled.model));
      mkdirSync(dirname(ctrlAbs), { recursive: true });
      writeFileSync(ctrlAbs, s.compiled.controller ?? "");
      written.push(paths[i]!.gui, paths[i]!.controller);
    });
    const land = studioLanding(rootAbs, paths[0]!.gui, fmt === "luau" ? undefined : "StarterGui");
    return ok(`Wrote ${written.length} file(s) for ${reg.doc.name} (${mode}): ${screens.map((s) => `${s.name} ${s.compiled.qa.grade}`).join(", ")}.${note}${land.note}`, {
      files: written,
      mode,
      format: fmt,
      screens: summary,
      ...land.data,
    });
  } catch (e) {
    if (e instanceof DesignInvalid) return fail(`Design document is not valid (${e.errors.length} problem(s)).`, { errors: e.errors.slice(0, MAX_ISSUES).map((x) => `${x.path}: ${x.message}`) });
    if (e instanceof SyntaxError) return fail(`Not JSON: ${e.message}`);
    throw e;
  }
}
