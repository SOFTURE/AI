// The visible text of an HTML page, for markers: scripts, styles, templates and tags dropped, the common entities
// decoded, whitespace collapsed, lowercased. Not a parser: good enough to tell a challenge page from a listing.

const HIDDEN_ELEMENTS = /<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const COMMENTS = /<!--[\s\S]*?-->/g;
const TAGS = /<[^>]+>/g;
const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function getVisibleText(html: string): string {
  return html
    .replace(COMMENTS, " ")
    .replace(HIDDEN_ELEMENTS, " ")
    .replace(TAGS, " ")
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_match, name: string) => ENTITIES[name] ?? " ")
    .replace(/&#(\d+);/g, (_match, code: string) => decodeCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function decodeCodePoint(code: number): string {
  return code > 0 && code <= 0x10_ffff ? String.fromCodePoint(code) : " ";
}
