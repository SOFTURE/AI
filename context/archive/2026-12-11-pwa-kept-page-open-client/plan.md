# Plan: pwa-kept-page-open-client

## Approach
In `serviceWorker()`, `navigate()` answers from the kept page only for an opening: not a reload and not a navigation
started by an open page of the app, read from the request's `referrer` (a URL of the worker's origin). Such a
navigation takes the network-first path with its timeout and fallbacks. README (the instant-opening section and the
`staticPrefixes` note on `/pwa/version`), CHANGELOG, version 0.10.0 (minor: no workspace package depends on pwa).

## Phases
1. **Worker, test-first.** `tests/instant-reopen-worker.test.ts`: a navigation with a same-origin referrer (the hard
   navigation after `router.refresh()`) gets the network's page, unmarked, while the kept page exists; it still falls
   back to the kept page when the network stays silent past the timeout; an opening with a referrer of another origin
   or none still gets the kept page at once. Red first, then the change in `service-worker.ts`.
2. **Docs and version.** README, CHANGELOG `## 0.10.0`, version in `package.json`, `module.json`, `src/index.ts` and the
   lockfile.

## Done when
- The new tests fail without the change and pass with it; the pwa suite, typecheck, ESLint, the language gate and the
  build are green; CI on the pull request is green.

## Progress
- [x] 1 Worker, test-first (5a5b43e): 2 of the 4 new tests failed before the change (a same-origin referrer got the kept page); pwa suite 452 green after; typecheck, ESLint, language gate green
- [x] 2 Docs and version (1b76c24): README, CHANGELOG `## 0.10.0`, version in package.json, module.json, src/index.ts and the lockfile; `npm run build -w @softure-ai/pwa` green

## Decisions (auto)
- Option 2 (worker) over option 1 (page-side version check): it removes the cause for every page and costs no request.
- The referrer decides, not `replacesClientId`, which browsers leave empty.
- Minor version (0.10.0): the opening rule changes for in-app navigations; nothing in the workspace depends on pwa.
