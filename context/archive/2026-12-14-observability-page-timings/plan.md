# Plan: observability-page-timings

## Approach
- `src/browser/route-pattern.ts`: `matchRoutePattern(pathname, patterns)`: `[name]` matches one segment,
  `[...name]` one or more; the pattern with fewer dynamic segments wins; trailing slash ignored; `null` when none.
- `src/browser/page-timings.ts`: `startPageTimings({ url, routes, phoneQuery?, isSettled?, settleTimeoutMs?,
  maxBatch?, flushIntervalMs? })` → `{ shown(pathname), markNavigation(pathname?), flush(), stop() }`. Hard load once
  per document (ttfb, fcp, load); a same-origin link click (left button, no modifier, no target or download) or
  `popstate` starts a screen change; `shown` of that path waits for `isSettled` (per frame, timeout 30 s) and records
  `screen` after a second frame. Batches flush at 20 entries, every 60 s, on `visibilitychange` to hidden and on
  `pagehide`, by `sendBeacon`, else `fetch` keepalive.
- `src/page-timings.ts` (shared, no imports): `PageTimingEntry`, `PAGE_TIMINGS`, `PAGE_DEVICES`, limits.
- `src/next/page-timings-route.ts`: `createPageTimingsRoute({ routes, isAllowed, limit?, meter? })` → `{ POST }`:
  401 not allowed, 413 over 16 KB, 400 not JSON or not the schema, 429 with `retry-after` from `limit`, 204 recorded;
  always `no-store`. Histogram `browser.page.timing` (s), buckets 0.05 to 60 s; `PAGE_TIMING_METRIC_NAME`.
- `package.json` export `./browser`; README section "Browser page timings"; CHANGELOG; patch version.

## Phases
1. **Route patterns and the reporter, test-first** (`tests/page-timings-browser.test.ts`, happy-dom): pattern
   matching cases; hard load entries from stubbed performance entries; click → shown → settled → one `screen` entry;
   unsettled until timeout → none; other path, modifier key, other origin → none; popstate; batch at max, on hidden,
   on pagehide, interval; beacon refused → fetch keepalive; device from `matchMedia`; route not in the list → none;
   stop removes listeners.
2. **Route, test-first** (`tests/page-timings-route.test.ts`): each answer, the recorded histogram points by labels,
   unknown route refused, no meter provider → 204, empty route list throws.
3. **Docs and version.**

## Done when
- New tests fail without the code and pass with it; typecheck, lint, the package suite and the PR's CI are green;
  the release publishes the version.

## Progress
- [x] 1 Route patterns and the reporter (4fe82dd): `tests/page-timings-browser.test.ts`, 54 tests (patterns, hard load once, screen change settled and painted, timeout, ignored clicks, popstate, markNavigation, cap, batches, beacon fallback, stop); 100 % statements and branches of `src/browser/`
- [x] 2 Route (4fe82dd): `tests/page-timings-route.test.ts`, 19 tests (204 and the histogram by labels, buckets and unit, 401, ten 400 cases, 50 entries and range edges, 413 by header and by text, 429 with retry-after, limit asked only for a valid report, global meter, no provider, empty route list); 100 % of the route; package suite 340 green, typecheck and lint green
- [x] 1b Hard load labelled by the document's own URL (`PerformanceNavigationTiming.name`), found while wiring the
  adopting app (a sign-in page that routes into the app): 55 browser tests, 100 % branches
- [x] 1c A first contentful paint after `load` (a phone's launch screen; seen in the adopting app's e2e at 390 px) is
  taken from a `PerformanceObserver` (`paint`, buffered), disconnected on stop: 57 browser tests, 100 % branches
- [x] 3 Docs and version (4fe82dd, 629d2ea): README "Browser page timings" and the Limitations line, CHANGELOG, version 0.8.13

## Decisions (auto)
- Patch bump (0.8.13), as 0.8.12: additive, a new entry point and an export; a minor would make the dependents widen
  `^0.8`.
- `tests/repo/deploy-workflows.test.ts` needs `ssh-keygen`, which the cloud container lacked: installed
  `openssh-client`, then the pre-push suite passed.
- Screen end = the app's `isSettled` after the path changed, not the path change itself: with `loading.tsx` the path
  changes when the skeleton shows, which would measure the skeleton.
- The browser sends the route pattern, the server checks it against the same list: no id ever reaches a label.
