# Plan: example-terser-5-51

## Approach
One phase: add a scoped `overrides` entry for `terser` under `@node-minify/terser` in `examples/next-app/package.json`,
regenerate the lockfile with `npm install --package-lock-only`, then verify and run the gates.

## Decisions (auto)
- D1 Scoped override (`@node-minify/terser` -> `terser`) instead of a global `terser` override: it moves only the
  pinned edge, and it can be dropped once `@node-minify/terser` releases a fixed pin inside `@opennextjs/aws`'s range.
- D2 Range `^5.51.3` (the advisory's fixed version) rather than an exact pin, so later patches flow in.
- D3 The `ws` advisory reported by `npm audit` stays out of scope (one issue = one change).

## Phase 1: override (test-after)
- Files: `examples/next-app/package.json`, `examples/next-app/package-lock.json`.
- Done when: the lockfile has no `terser` below 5.51.3; the lockfile diff touches only the `terser` entry;
  `npm ci --dry-run` in `examples/next-app/` resolves; `npm audit --package-lock-only` no longer lists `terser`;
  typecheck and lint pass; CI's example-app job is green on the pull request.

## Progress
- [ ] Phase 1
