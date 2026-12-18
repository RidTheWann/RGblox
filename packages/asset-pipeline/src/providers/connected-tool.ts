// ImageGenAdapter for images an agent made with whatever image tool is connected to its session (Claude Code or
// Antigravity running RGblox): an MCP image generator, a background remover, or a file the owner supplied. The
// pipeline pays for nothing here; the tool's own pricing and approval apply. The images are read before the run, so
// the request's identity includes their hash (fingerprint).

import fs from "node:fs";
import type { ImageGenSpec } from "../router/route.ts";
import { MAX_REFERENCE_BYTES, PipelineError, sha256 } from "../store.ts";
import type { ImageGenAdapter, ImagePlan } from "./types.ts";

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Reads the agent's image files. Only PNG is accepted (the pipeline decodes PNG without dependencies), and anything
 * else is refused before a byte is written, so a wrong path can never copy another file into the project.
 */
export function readToolImages(files: string[]): Uint8Array[] {
  if (files.length === 0) throw new PipelineError("validation_error", "--images needs at least one PNG file");
  return files.map((file) => {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) throw new PipelineError("validation_error", `image ${file} does not exist`, { path: file });
    if (stat.size > MAX_REFERENCE_BYTES) throw new PipelineError("validation_error", `image ${file} is over 50 MB`, { path: file });
    const bytes = new Uint8Array(fs.readFileSync(file));
    if (!PNG_MAGIC.every((b, i) => bytes[i] === b)) {
      throw new PipelineError("validation_error", `image ${file} is not a PNG; ask the tool for PNG output or convert it first`, { path: file });
    }
    return bytes;
  });
}

/** `source` names the tool that made the images, e.g. "3d-ai-studio:gpt-image-2.5-flare"; it is recorded as the provider. */
export function createConnectedToolAdapter(opts: { source?: string; images?: Uint8Array[] } = {}): ImageGenAdapter {
  const source = (opts.source ?? "session").trim().replace(/\s+/g, "-").slice(0, 80) || "session";
  const images = opts.images ?? [];
  return {
    id: `connected:${source}`,
    ...(images.length > 0 ? { fingerprint: sha256(images.map((b) => sha256(b)).join(",")) } : {}),
    plan(spec: ImageGenSpec): ImagePlan {
      return {
        generation_size: `${spec.width}x${spec.height}`,
        estimate: {
          usd: 0,
          basis: "Made by an image tool connected to the agent's session; that tool's own pricing and approval apply. The pipeline pays for nothing.",
          lines: [],
        },
      };
    },
    async generate() {
      if (images.length === 0) throw new Error("no images were given to the connected-tool adapter");
      return { images, cost_usd: null };
    },
  };
}
