// Module 2: versioned style identities, one JSON file per style in assets/images/styles/<style_id>.json. Versions
// are append-only and never edited; a revision must name the version it builds on (expected_version), so two
// sessions revising the same style cannot overwrite each other silently.

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { RequestId } from "./enhance/enhance-prompt.ts";
import { AssetPathList, MAX_STYLE_REFERENCES, type ResolvedStyle } from "./router/route.ts";
import {
  canonicalJson,
  findRequest,
  parseInput,
  PipelineError,
  readJson,
  readReference,
  saveRequest,
  sha256,
  withLock,
  writeJsonAtomic,
  type Operation,
  type ProjectPaths,
} from "./store.ts";

export const STYLE_NAME_MAX = 120;
export const DETAILED_BRIEF_MAX = 8000;

const Name = z.string().trim().min(1).max(STYLE_NAME_MAX);
const Brief = z.string().trim().min(1).max(DETAILED_BRIEF_MAX);

export const StyleCreateInput = z.strictObject({
  request_id: RequestId,
  name: Name,
  detailed_brief: Brief,
  reference_asset_ids: AssetPathList(MAX_STYLE_REFERENCES).default([]),
});

export const StyleReviseInput = z
  .strictObject({
    request_id: RequestId,
    style_id: z.uuid(),
    expected_version: z.int().min(1),
    name: Name.optional(),
    detailed_brief: Brief.optional(),
    reference_asset_ids: AssetPathList(MAX_STYLE_REFERENCES).optional(),
  })
  .refine((r) => r.name !== undefined || r.detailed_brief !== undefined || r.reference_asset_ids !== undefined, {
    message: "a revision changes at least one of name, detailed_brief, reference_asset_ids",
  });

export type StyleVersion = {
  version: number;
  name: string;
  detailed_brief: string;
  reference_asset_ids: string[];
  created_at: string;
};

export type StyleFile = { style_id: string; created_at: string; versions: StyleVersion[] };

export type StyleSummary = { style_id: string; version: number; name: string };

const styleFile = (paths: ProjectPaths, id: string) => path.join(paths.styles, `${id}.json`);

function loadStyle(paths: ProjectPaths, rawId: string): StyleFile {
  // A uuid, so an id from the command line can never name a path outside styles/.
  const id = parseInput(z.uuid(), rawId);
  const file = readJson<StyleFile>(styleFile(paths, id));
  if (file === null) throw new PipelineError("style_not_found", `style ${id} does not exist`, { style_id: id });
  return file;
}

function checkReferences(paths: ProjectPaths, refs: string[]): void {
  for (const ref of refs) readReference(paths, ref);
}

/** Runs a style mutation once per request_id: a replay returns the stored result without writing anything. */
async function once(
  paths: ProjectPaths,
  operation: Operation,
  input: { request_id: string },
  apply: () => StyleSummary,
): Promise<StyleSummary & { replayed: boolean }> {
  const payloadHash = sha256(canonicalJson({ operation, input }));
  return withLock(paths, () => {
    const earlier = findRequest(paths, operation, input.request_id, payloadHash);
    if (earlier !== null) return { ...(earlier.response as StyleSummary), replayed: true };
    const result = apply();
    const now = new Date().toISOString();
    saveRequest(paths, {
      request_id: input.request_id,
      operation,
      payload_hash: payloadHash,
      status: "done",
      job_id: null,
      response: result,
      created_at: now,
      updated_at: now,
    });
    return { ...result, replayed: false };
  });
}

export async function createStyle(paths: ProjectPaths, raw: unknown): Promise<StyleSummary & { replayed: boolean }> {
  const input = parseInput(StyleCreateInput, raw);
  return once(paths, "style_create", input, () => {
    checkReferences(paths, input.reference_asset_ids);
    const now = new Date().toISOString();
    const style: StyleFile = {
      style_id: randomUUID(),
      created_at: now,
      versions: [{ version: 1, name: input.name, detailed_brief: input.detailed_brief, reference_asset_ids: input.reference_asset_ids, created_at: now }],
    };
    writeJsonAtomic(styleFile(paths, style.style_id), style);
    return { style_id: style.style_id, version: 1, name: input.name };
  });
}

export async function reviseStyle(paths: ProjectPaths, raw: unknown): Promise<StyleSummary & { replayed: boolean }> {
  const input = parseInput(StyleReviseInput, raw);
  return once(paths, "style_revise", input, () => {
    const style = loadStyle(paths, input.style_id);
    const current = style.versions[style.versions.length - 1]!;
    if (current.version !== input.expected_version) {
      throw new PipelineError(
        "version_conflict",
        `style ${input.style_id} is at version ${current.version}, not ${input.expected_version}; read it again and revise from the current version`,
        { style_id: input.style_id, current_version: current.version, expected_version: input.expected_version },
      );
    }
    const refs = input.reference_asset_ids ?? current.reference_asset_ids;
    checkReferences(paths, refs);
    const next: StyleVersion = {
      version: current.version + 1,
      name: input.name ?? current.name,
      detailed_brief: input.detailed_brief ?? current.detailed_brief,
      reference_asset_ids: refs,
      created_at: new Date().toISOString(),
    };
    writeJsonAtomic(styleFile(paths, input.style_id), { ...style, versions: [...style.versions, next] });
    return { style_id: input.style_id, version: next.version, name: next.name };
  });
}

/** The given version, or the latest; the shape the router takes. */
export function getStyle(paths: ProjectPaths, styleId: string, version?: number): ResolvedStyle & { name: string; created_at: string } {
  const style = loadStyle(paths, styleId);
  const v = version === undefined ? style.versions[style.versions.length - 1] : style.versions.find((x) => x.version === version);
  if (v === undefined) {
    throw new PipelineError("style_not_found", `style ${styleId} has no version ${version}`, {
      style_id: styleId,
      versions: style.versions.map((x) => x.version),
    });
  }
  return {
    style_id: styleId,
    style_version: v.version,
    name: v.name,
    detailed_brief: v.detailed_brief,
    reference_asset_ids: v.reference_asset_ids,
    created_at: v.created_at,
  };
}

export function listStyles(paths: ProjectPaths): StyleSummary[] {
  const dir = paths.styles;
  let files: string[];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson<StyleFile>(path.join(dir, f))!)
    .map((s) => {
      const v = s.versions[s.versions.length - 1]!;
      return { style_id: s.style_id, version: v.version, name: v.name };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.style_id.localeCompare(b.style_id));
}
