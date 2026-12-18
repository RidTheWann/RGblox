// Deterministic text-intent detection. It decides the enhancer branch before the LLM runs, so the branch, the exact
// strings to render and the font rule never depend on model output, and the router can reuse it for raw prompts.

export type TextIntent = {
  /** The user wants words rendered in the image (branch B). */
  hasTextIntent: boolean;
  /** The user explicitly asked for no text ("no text", "without words", "textless"). */
  explicitNoText: boolean;
  /** Exact strings to render, in prompt order, de-duplicated. May be empty when intent has no exact words. */
  texts: string[];
  /** A font the user named ("font: Bangers", "in Luckiest Guy font"); null when none was parsed. */
  userFont: string | null;
  /** The user talked about font or typography at all; when true the default font spec is not applied. */
  fontMentioned: boolean;
};

const MAX_TEXT_LENGTH = 60;

/** "no text", "without any words", "textless", "wordless". "no other text" is deliberately not a negation. */
export const NO_TEXT_PATTERN =
  /\b(?:no|without)\s+(?:any\s+)?(?:text|words?|letters|lettering|labels?|captions?|writing|typography)\b|\btext-?(?:less|free)\b|\bwordless\b/gi;

/** Words that, after negations are removed, mean the image should contain writing. */
const TEXT_INTENT_WORDS =
  /\b(?:text|titles?|titled|labels?|label(?:l)?ed|captions?|captioned|headings?|headlines?|says|saying|lettering|inscriptions?|inscribed|typography|font|typeface|slogan|tagline)\b/i;

/** Words after which the next quoted string, "key: value" or ALL-CAPS run is the text to render. */
const TEXT_KEYWORDS =
  /\b(?:text|titles?|titled|labels?|label(?:l)?ed|captions?|captioned|headings?|headlines?|says|saying|reads|reading|words?|wording|lettering|inscriptions?|inscribed|written|spells|spelling|spelled|slogan|tagline)\b/gi;

/** All-caps tokens of three or more letters that are jargon, not text to render. */
const ACRONYMS = new Set([
  "GUI", "HUD", "RPG", "MMO", "MMORPG", "FPS", "TPS", "PVP", "PVE", "NPC", "VFX", "SFX", "PNG", "JPG", "JPEG", "SVG",
  "GIF", "UHD", "RGB", "RGBA", "HDR", "PBR", "CGI", "LOD", "FOV", "DPS", "AOE", "UGC", "API", "UI", "UX",
]);

const QUOTED = /"([^"\n]{1,60})"|\u201c([^\u201d\n]{1,60})\u201d|(?<![\w])'([^'\n]{1,60})'(?![\w])/g;
const CAPS_RUN = /^[A-Z0-9][A-Z0-9!?&+'.-]*(?: [A-Z0-9][A-Z0-9!?&+'.-]*)*/;
const BARE_CAPS = /(?<![\w'])[A-Z][A-Z0-9!?&+'-]{2,}(?![\w'])/g;
const KEY_VALUE = /^\s*[:=]\s*(.+?)\s*(?=[,;\n]|\.(?:\s|$)|$)/;
const FILLER = /^\s*(?:(?:as|of|with|the|a|word|words|text|saying|that\s+says|reading)\s+)*/i;
const FONT_KEY_VALUE = /\b(?:font|typeface)\s*[:=]\s*([^,.;\n]+)/i;
const FONT_NAMED = /\b(?:in|using|with)\s+(?:the\s+)?([A-Z][\w-]*(?:\s+[A-Z][\w-]*){0,3})\s+(?:font|typeface)\b/;
const FONT_WORDS = /\b(?:font|typeface|typography)\b/i;

function stripQuotes(s: string): string {
  return s.replace(/^["'\u201c]+|["'\u201d]+$/g, "").trim();
}

/** Drops trailing sentence punctuation that belongs to the prompt, keeping "!" and "?" that belong to the text. */
function cleanToken(s: string): string {
  return stripQuotes(s).replace(/[\s,.;:]+$/, "").trim();
}

function isRenderable(token: string): boolean {
  return token.length > 0 && token.length <= MAX_TEXT_LENGTH && !ACRONYMS.has(token) && /[A-Za-z0-9]/.test(token);
}

export function detectTextIntent(prompt: string): TextIntent {
  const explicitNoText = new RegExp(NO_TEXT_PATTERN.source, "i").test(prompt);
  const withoutNegations = prompt.replace(NO_TEXT_PATTERN, " ");
  const found: { at: number; text: string }[] = [];
  const quotedSpans: [number, number][] = [];

  for (const m of withoutNegations.matchAll(QUOTED)) {
    const text = cleanToken(m[1] ?? m[2] ?? m[3] ?? "");
    quotedSpans.push([m.index, m.index + m[0].length]);
    if (isRenderable(text)) found.push({ at: m.index, text });
  }
  const insideQuotes = (i: number): boolean => quotedSpans.some(([a, b]) => i >= a && i < b);

  for (const m of withoutNegations.matchAll(TEXT_KEYWORDS)) {
    const end = m.index + m[0].length;
    if (insideQuotes(m.index)) continue;
    const rest = withoutNegations.slice(end);
    const kv = KEY_VALUE.exec(rest);
    if (kv?.[1] && !/^\s*["'\u201c]/.test(kv[1])) {
      const text = cleanToken(kv[1]);
      if (isRenderable(text)) found.push({ at: end, text });
      continue;
    }
    const afterFiller = rest.slice(FILLER.exec(rest)?.[0].length ?? 0);
    const caps = CAPS_RUN.exec(afterFiller)?.[0];
    if (caps && /[A-Z]/.test(caps)) {
      const text = cleanToken(caps);
      if (isRenderable(text)) found.push({ at: end, text });
    }
  }

  for (const m of withoutNegations.matchAll(BARE_CAPS)) {
    if (insideQuotes(m.index)) continue;
    const text = cleanToken(m[0]);
    if (isRenderable(text) && /[A-Z]{3,}/.test(text)) found.push({ at: m.index, text });
  }

  found.sort((a, b) => a.at - b.at);
  const texts: string[] = [];
  for (const { text } of found) {
    // A keyword capture ("title SHOP NOW") and a bare-caps capture ("SHOP") of the same span: keep the longer one.
    if (texts.some((t) => t === text || t.split(" ").includes(text))) continue;
    for (let i = texts.length - 1; i >= 0; i--) if (text.split(" ").includes(texts[i]!)) texts.splice(i, 1);
    texts.push(text);
  }

  const fontKv = FONT_KEY_VALUE.exec(withoutNegations)?.[1];
  const fontNamed = FONT_NAMED.exec(withoutNegations)?.[1];
  const userFont = fontKv ? cleanToken(fontKv) || null : fontNamed ?? null;
  const fontMentioned = userFont !== null || FONT_WORDS.test(withoutNegations);
  const hasTextIntent = texts.length > 0 || TEXT_INTENT_WORDS.test(withoutNegations);

  return { hasTextIntent, explicitNoText: explicitNoText && !hasTextIntent, texts, userFont, fontMentioned };
}
