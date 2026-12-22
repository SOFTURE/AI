# Plan: blog-markdown-read-cache

## Approach
One phase, tests first: the Markdown piece's read count and bound, the decider's pass decisions kept apart; then a
bounded TTL map both pieces use.

## Phases
### Phase 1: the cache
- Tests: `article-markdown.test.ts`: two requests for one slug read once, again after the TTL; with 600 made-up slugs
  the first is read again (dropped) and the last is not; a failed read is not remembered. `redirects.test.ts`: with
  `maxEntries: 2`, a 410 decision stays cached while five unknown slugs pass.
- `src/pages/bounded-cache.ts`, `src/pages/redirects.ts`, `src/proxy/index.ts`; README, CHANGELOG, version.
- Done when: the blog tests, typecheck and lint pass.

## Progress
- [x] Phase 1: the cache (d88ac6c; tests first: 3 of 4 new tests red, then green; blog suite 785 passed, typecheck, lint green)
