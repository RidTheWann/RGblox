// Emoji and pictographic symbols in GUI text (ADR-013). Generated GUIs use drawn icons, never emoji or symbol
// characters standing in for icons: they render differently on every device, ignore the theme's colours and are the
// most common tell of machine-made UI.
//
// Counted: Unicode Extended_Pictographic code points except the (c), (R) and TM marks; the Miscellaneous Symbols
// (U+2600-26FF) and Dingbats (U+2700-27BF) blocks, which hold the stars, hearts, checks and crosses used as fake
// icons; the emoji presentation selector U+FE0F; the keycap mark U+20E3; regional indicators (flags); skin-tone
// modifiers; and tag characters (subdivision flags). Arrows of the Arrows block (U+2190-21FF) are typography
// ("Next ->"), so they count only with U+FE0F; arrow emoji outside it (U+27A1, U+2934, U+2935, U+2B05-2B07) always count.

const ALLOWED_MARKS = new Set([0x00a9, 0x00ae, 0x2122]);
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

function isEmojiCodePoint(cp: number, nextCp: number | undefined): boolean {
  if (ALLOWED_MARKS.has(cp)) return false;
  if (cp === 0xfe0f || cp === 0x20e3) return true;
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff) return true; // regional indicators
  if (cp >= 0x1f3fb && cp <= 0x1f3ff) return true; // skin-tone modifiers
  if (cp >= 0xe0020 && cp <= 0xe007f) return true; // tag characters
  if (cp >= 0x2600 && cp <= 0x27bf) return true; // Miscellaneous Symbols, Dingbats
  if (cp >= 0x2190 && cp <= 0x21ff) return nextCp === 0xfe0f;
  return PICTOGRAPHIC.test(String.fromCodePoint(cp));
}

function graphemeHasEmoji(g: string): boolean {
  const cps = Array.from(g, (c) => c.codePointAt(0)!);
  return cps.some((cp, i) => isEmojiCodePoint(cp, cps[i + 1]));
}

const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

/** Distinct emoji sequences (whole grapheme clusters) in `text`, in order of appearance, at most five. */
export function findEmoji(text: string): string[] {
  const found: string[] = [];
  if (!text) return found;
  for (const { segment } of segmenter.segment(text)) {
    if (graphemeHasEmoji(segment) && !found.includes(segment)) {
      found.push(segment);
      if (found.length === 5) break;
    }
  }
  return found;
}

export function hasEmoji(text: string): boolean {
  if (!text) return false;
  for (const ch of text) {
    // Cheap pre-filter: everything counted is outside ASCII.
    if (ch.codePointAt(0)! > 0x7f) return findEmoji(text).length > 0;
  }
  return false;
}
