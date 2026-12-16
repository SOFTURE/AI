// The visible text of an HTML page, for markers: comments, scripts, styles, templates and tags dropped, the common
// entities decoded, whitespace collapsed, lowercased. Not a parser: good enough to tell a challenge page from a
// listing. The page is untrusted, so comments and hidden elements are cut with linear scans, never a backtracking
// regular expression.

const HIDDEN_ELEMENTS = ["script", "style", "noscript", "template", "svg"] as const;
const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

export function getVisibleText(html: string): string {
  let text = cutBetween(html, "<!--", "-->");
  for (const element of HIDDEN_ELEMENTS) text = cutElement(text, element);
  return text
    .replace(/<[^<>]*>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_match, name: string) => ENTITIES[name] ?? " ")
    .replace(/&#(\d+);/g, (_match, code: string) => decodeCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** `text` with every `open … close` span replaced by a space; an unclosed span runs to the end. */
function cutBetween(text: string, open: string, close: string): string {
  let result = "";
  let index = 0;
  for (;;) {
    const start = text.indexOf(open, index);
    if (start === -1) return result + text.slice(index);
    result += `${text.slice(index, start)} `;
    const end = text.indexOf(close, start + open.length);
    if (end === -1) return result;
    index = end + close.length;
  }
}

/** `html` with every `<element …>…</element>` replaced by a space, matched without regard to case. */
function cutElement(html: string, element: string): string {
  const lower = html.toLowerCase();
  const open = `<${element}`;
  const close = `</${element}`;
  let result = "";
  let index = 0;
  for (;;) {
    let start = lower.indexOf(open, index);
    // `<scripts>` or `<svgfoo>` is another tag: only a name followed by a delimiter opens the element.
    while (start !== -1 && !isTagDelimiter(lower.charAt(start + open.length))) start = lower.indexOf(open, start + open.length);
    if (start === -1) return result + html.slice(index);
    result += `${html.slice(index, start)} `;
    const end = lower.indexOf(close, start + open.length);
    if (end === -1) return result;
    const after = lower.indexOf(">", end + close.length);
    if (after === -1) return result;
    index = after + 1;
  }
}

function isTagDelimiter(character: string): boolean {
  return character === ">" || character === "/" || character === "" || /\s/.test(character);
}

function decodeCodePoint(code: number): string {
  return code > 0 && code <= 0x10_ffff ? String.fromCodePoint(code) : " ";
}
