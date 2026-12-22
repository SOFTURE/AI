// What "a path on the site" means everywhere in the module: the options, the canonical URL and the
// sitemap entries share this one rule.

/**
 * Whether the value is a path on the site: it starts with one `/`, and holds no backslash or control character
 * (a space is fine: the canonical URL encodes it). The URL parser reads `//host`, `/\\host` and `/<tab>/host` as
 * another host, so each is refused.
 */
export function isSitePath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  return ![...value].some((character) => character === "\\" || character.charCodeAt(0) < 0x20 || character === "\u007f");
}
