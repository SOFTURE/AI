# Research: mcp-access-untrusted-loose-markers

- `createUntrustedWrapper` is the only consumer of the marker matching; exported from `/server` (`src/server/index.ts`).
- No other module in the repository calls it; adopting apps call `wrap` / `defuse` and read only the returned text.
- Unicode classes needed: `\p{Cf}` (zero-width space, joiners, bidi marks), `\p{Mn}` (combining marks, variation
  selectors) and the Hangul fillers U+115F, U+1160, U+3164, U+FFA0, which are letters (`Lo`) that render blank.
- Full-width ASCII forms are the ASCII code point plus 0xFEE0 (U+FF01..U+FF5E).
- Look-alike sets taken from the issue (brackets `[ < U+FF3B U+3010 U+3014 U+3016 U+301A U+27E6 U+2045 U+2772 U+FE47`,
  slashes `/ \ U+FF0F U+2044 U+2215 U+29F8`), plus their closing counterparts, angle brackets U+3008/U+27E8/U+2329,
  U+FF1C, U+FF3C, U+29F9 and colon look-alikes U+FF1A, U+FE55, U+FE13, U+2236, U+A789, U+02D0.
- CodeQL flags polynomial regexes in this repository: avoid adjacent unbounded runs over overlapping classes.
