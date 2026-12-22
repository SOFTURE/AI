# Plan: blog-slug-guard

## Approach
One phase, test first: a test over `getTextBySlug` with `next/cache` replaced by a recording fake proves the cached
read is skipped for non-slugs and still used for a slug; then the guard.

## Phases
### Phase 1: the guard
- Test (`tests/next/slug-guard.test.ts`): a 5000-character segment, `../x`, `Index-Funds` and a 101-character
  kebab segment return `null` and the cached read is never called; `index-funds` and a 100-character slug reach it
  once each.
- `src/pages/paths.ts` exports `isSlug`; `src/next/data.ts` checks it first.
- CHANGELOG `0.5.7`, version bump.
- Done when: the blog tests, typecheck and lint pass.

## Progress
- [ ] Phase 1: the guard
