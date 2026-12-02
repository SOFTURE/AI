# Plan: pwa-soft-pull-to-refresh

## Approach
One new hook in `@softure-ai/pwa/react`: `useTransitionRefresh(refresh)` returns a stable `() => Promise<void>` that
runs `refresh` in a React transition and settles when the transition has committed. An app passes it to
`usePullToRefresh({ onRefresh })`; a Next.js app hands it `router.refresh`. The default of `usePullToRefresh` stays.

## Phases
1. **Hook (TDD).** `modules/pwa/src/react/use-transition-refresh.ts` and its export. Tests
   (`modules/pwa/tests/use-transition-refresh.test.tsx`, happy-dom, real React): the promise stays pending while the
   transition's suspended work is pending and resolves once it commits; the refresh runs inside a transition (a state
   update it makes does not show before the promise resolves); a throwing refresh rejects with that error; two calls
   in a row both resolve; the callback is the same across renders and calls the latest `refresh`; unmount settles a
   pending promise; together with `usePullToRefresh` a release past the threshold shows `refreshing` until the
   transition commits, then idle, and never calls `location.reload()`. Done when: the tests pass.
2. **Docs and version.** README §4 "Pull to refresh" and §10 Hooks: the soft refresh for a Next.js app;
   CHANGELOG `0.6.0`; version bump `npm run release:version -- pwa minor` after merge (release pipeline). Done when:
   repository tests (links, package shape) green.

## Done when
- Typecheck, lint, language gate, the pwa suite and repository tests green; CI green on the pull request.

## Progress
- [x] 1 Hook (modules/pwa/tests/use-transition-refresh.test.tsx, 8 tests green)
- [x] 2 Docs and version (README §4 and §10, CHANGELOG Unreleased; the version bump follows in the release)

## Decisions (auto)
- Framework free (takes the refresh function) rather than a Next-only hook: `./react` imports no Next module today.
- Name `useTransitionRefresh`: says what it does (a refresh in a transition) and works for any refresh that updates
  React state, not only the router's.
- `usePullToRefresh`'s default stays `location.reload()` so 0.5.0 apps see no change; the README recommends the soft
  refresh for Next.js apps.
