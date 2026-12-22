# Plan: seo-site-path-space

## Approach
One phase, tests first.

## Phases
### Phase 1: accept a space
- Test first: `buildCanonicalUrl("/my page")` gives `.../my%20page`; the refusal list keeps backslash, tab, NUL, DEL.
- `src/site-path.ts`, hints in `options.ts` and `settings.ts`.
- Done when: the seo and blog tests, typecheck and lint pass.

## Progress
- [x] Phase 1: accept a space (c39e3ac; test red without the source change, then green; seo and blog tests, lint green locally)
