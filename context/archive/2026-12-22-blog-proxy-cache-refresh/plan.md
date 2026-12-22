# Plan: blog-proxy-cache-refresh

## Approach
One phase, test first over PGlite: a Markdown read, a withdraw, the refresh route, the read again.

## Phases
### Phase 1: refresh empties the proxy caches
- Tests (`tests/next/refresh.test.ts`): after a withdraw the proxy still answers 200 from its cache; after the route
  answers 204 it answers 410; after a 401 the cache is kept.
- `src/pages/bounded-cache.ts` (registry, `clearBlogProxyCaches`), `src/next/refresh.ts`, `src/proxy/index.ts`
  (misses apart); README, CHANGELOG, version.
- Done when: the blog tests, typecheck and lint pass.

## Progress
- [x] Phase 1: refresh empties the proxy caches (dee0d2b; tests first: the refresh test red, then green; blog suite, typecheck, lint green)
