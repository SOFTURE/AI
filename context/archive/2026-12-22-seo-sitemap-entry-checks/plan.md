# Plan: seo-sitemap-entry-checks

## Approach
One phase, tests first.

## Phases
### Phase 1: field checks and escaping
- Tests first (`sitemap.test.ts`, `sitemap-xml.test.ts`): a contributor returning a string `lastModified`, a
  `changeFrequency` holding markup, a `priority` out of range or not finite, and an entry that is not an object; the
  sitemap keeps the URLs without those fields, logs one line per field, and its XML has no injected element;
  `formatSitemapXml` escapes `changefreq` and `priority`.
- `src/sitemap.ts` (per-field checks), `src/sitemap-xml.ts` (escape).
- Done when: the seo tests, typecheck and lint pass.

## Progress
- [x] Phase 1: field checks and escaping (16e281e; tests first: 2 new tests red, then green; seo 143 and blog 775 tests, typecheck and lint green locally)
