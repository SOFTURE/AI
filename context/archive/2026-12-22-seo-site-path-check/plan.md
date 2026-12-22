# Plan: seo-site-path-check

## Approach
One phase, tests first.

## Phases
### Phase 1: one path check
- Tests first: `buildCanonicalUrl`, a contributor entry and the options refuse `/\evil.example`, `/\t/evil.example`
  and a path with a space; `createPageMarkdown` answers `null` for `/pricing//` without rendering.
- `src/site-path.ts` used by `options.ts`, `settings.ts`, `sitemap.ts`; the proxy's trailing-slash guard.
- Done when: the seo and blog tests, typecheck and lint pass.

## Progress
- [x] Phase 1: one path check (cf7a359; tests first: 4 tests red, then green; seo 161 and blog tests, typecheck and lint green locally)
