# Plan: pwa-instant-reopen

## Approach
Move the adopting app's five worker and page differences into `@softure-ai/pwa` as options that are off by default,
with the app's tests ported, so the app can serve the package's worker with its own options.

## Phases
1. **Worker options (test after, ported tests).** `openInstalledAppFromKeptPage`, `keepLazyChunks`, `assetPrefixes`,
   `extraOrigins[].pathPattern` in `service-worker.ts` and `source.ts` (checked when resolved; `device` cache name
   refused). Tests: `tests/instant-reopen-worker.test.ts` (kept page at once on a silent network and the fresh page kept
   behind, the mark and status, unmarked network answers, reloads, browser tab, bad answers behind never replace the
   copy, the note survives a new build, off by default, refusals; lazy chunks recursive and once, best effort, dev
   worker skipped, off by default; asset prefixes; path pattern). Done when: the pwa suite is green.
2. **Page side (ported tests).** `src/react/kept-page-refresh.ts`, `use-kept-page-refresh.ts`, `src/kept-page.ts`.
   Tests: `tests/kept-page-refresh.test.ts` (the app's cases plus the app's own bounds and key),
   `tests/use-kept-page-refresh.test.tsx` (happy-dom: latest refresh, fresh render untouched, installed-app message).
3. **Docs and version.** README §3 (options, the instant opening, the tile pattern) and §10; CHANGELOG `Unreleased`,
   then `0.7.0` in the release.

## Done when
- Typecheck, lint, language gate, the pwa suite and repository tests green; CI green on the pull request.

## Progress
- [x] 1 Worker options (modules/pwa/tests/instant-reopen-worker.test.ts green)
- [x] 2 Page side (modules/pwa/tests/kept-page-refresh.test.ts and use-kept-page-refresh.test.tsx green)
- [x] 3 Docs and version (README §3 and §10, CHANGELOG; version 0.7.0)

## Decisions (auto)
- Off by default: an opening from the kept page shows old data for a moment, which an app must pair with the page-side
  refresh; the README says so.
- `keepLazyChunks` best effort (a failed chunk never fails the install), unlike the app's, which failed the install:
  a half-kept lazy chunk only costs that screen offline, a failed install keeps the old build.
- One `assetPrefixes` list rather than a per-request hook: the worker is serialised to JSON.
