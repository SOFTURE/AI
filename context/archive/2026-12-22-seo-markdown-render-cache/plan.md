# Plan: seo-markdown-render-cache

## Approach
One phase, tests first, in `src/proxy/index.ts`.

## Phases
### Phase 1: render cache, body cap, cancelled bodies
- Tests first (`tests/page-markdown.test.ts`): two requests for `/pricing` within `cacheSeconds` render once, the
  next period renders again; concurrent requests render once; `cacheSeconds: 0` renders every time; a failed render
  is not kept; a redirect, an error page and a non-HTML page have their bodies cancelled; a page over `maxHtmlBytes`
  (by `content-length` and by streamed size) answers `null`, reports once and cancels its body; a bad `maxHtmlBytes`
  is refused.
- Implementation: a per-canonical-URL map of pending renders with expiry and insertion-order eviction; a bounded
  body reader; `body?.cancel()` on every path that does not read the body.
- README and CHANGELOG.
- Done when: the seo tests, typecheck and lint pass.

## Progress
- [x] Phase 1: render cache, body cap, cancelled bodies (69f0ad7; tests first: 10 new tests red, then green; seo 155 tests, typecheck and lint green locally)
