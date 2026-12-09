# Plan: pwa-kept-page-react19

## Approach
Three small fixes in `modules/pwa/src/worker/service-worker.ts`, each with a test that fails without it.

## Phases
1. **Whole React 19 pages are kept (TDD).** `isCompletePage` matches only a call `$RX("`. Test: a page whose runtime
   defines `$RX` and binds it in `$RR` is kept; the existing failed-boundary cases still are not.
2. **Images and the HTTP cache at install (TDD).** `findPageAssets` also reads `<img src>`; `fetchAsset` uses
   `cache: "default"` for `staticPrefixes` paths and `"reload"` for the rest. Tests: a same-origin image is kept, another
   origin's is not; the cache modes per file.
3. **Docs and version.** README §3, CHANGELOG 0.7.1.

## Done when
- The pwa suite, typecheck, lint and language gate are green; the adopting app's three failing e2e specs pass with the
  patched worker (offline-cold-start, pwa-instant-reopen, mobile-day).

## Progress
- [x] 1 Whole React 19 pages are kept (test failed before the fix, green after)
- [x] 2 Images and HTTP cache at install (tests green)
- [x] 3 Docs and version (README, CHANGELOG 0.7.1)
- [x] App check: with the patched worker the app's offline-cold-start (4/4, MR-239 7.0 s), pwa-instant-reopen (545 ms)
  and mobile-day (NFR-1 2612 ms; master 2744 ms on the same machine) specs pass

## Decisions (auto)
- Images: any same-origin `<img src>` not excluded, like scripts; `srcset` is left out (no adopting page uses it).
- HTTP cache only for `staticPrefixes`: those files are named by their content, so a cached copy is never stale.
