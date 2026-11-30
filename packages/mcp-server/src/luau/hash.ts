/**
 * Content fingerprint shared by Node and the Luau payloads (see LUAU_HASH in payloads.ts).
 * Two 32-bit hashes over the UTF-8 bytes (FNV-1a and djb2-xor) plus the byte length.
 * This is change detection, not security: collisions only matter between a file and its own previous version.
 */
export function contentHash(text: string): string {
  const bytes = Buffer.from(text, "utf8");
  let h1 = 0x811c9dc5;
  let h2 = 5381;
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i]!;
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = ((Math.imul(h2, 33) >>> 0) ^ c) >>> 0;
  }
  return hex8(h1) + hex8(h2) + ":" + bytes.length.toString(10);
}

function hex8(n: number): string {
  return (n >>> 0).toString(16).padStart(8, "0");
}
