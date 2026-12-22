# Plan: seo-markdown-cache-key

## Approach
One phase, tests first, in `src/proxy/index.ts`.

## Phases
### Phase 1: cache key, selfOrigin, rejected render
- Tests first: a fetch that answers 308 to `/pricing` for `/pricing/` and the page otherwise; `/pricing/` then
  `/pricing` answers 200 Markdown for the second; an invalid `selfOrigin` is refused at creation; a render that
  rejects answers `null`, is reported, and the next request renders again.
- Key the cache on the pathname; resolve and check `selfOrigin` once; catch a rejected render in the cache.
- README limitation line, CHANGELOG, bump.
- Done when: the seo tests, typecheck and lint pass.

## Progress
- [x] Phase 1: cache key, selfOrigin, rejected render (d7a8c2d; tests first: 5 new tests red, then green; seo 160 tests, typecheck and lint green locally)
