# Plan: db-request-scope-external-2083

## Approach
`@softure-ai/db/request-scope` gains `createRequestScope(cache)`: given React's `cache` it returns a
`findRequestScope` built on it. The default `findRequestScope` is `createRequestScope(cache)` with the `cache` the
package imports, as today. An app on the VPS build makes its own finder in app code
(`export const findRequestScope = createRequestScope(cache)`), which is bundled in the server layer and so gets the
real `cache`. The default finder warns once when it runs in a Next.js server on React's client build (Next sets
`NEXT_RUNTIME`), naming `createRequestScope`, so the silent `null` becomes visible. README ("One store per server
render"), auth README note on `serverExternalPackages`, CHANGELOG `## 0.1.22`, version 0.1.22 in this PR.

## Decisions (auto)
- D1 The app hands in `cache` (issue option 2), not a separately bundled entry (option 1): `serverExternalPackages`
  cannot split one package, and a new package is the owner's call.
- D2 A factory with no global registration: a global slot could be overwritten by a copy of the app module bundled
  in another layer (SSR) with the client `cache`.
- D3 The warning fires only under Next.js (`NEXT_RUNTIME`) and only once: scripts and tests run React's client build
  on purpose and must stay quiet.
- D4 The real-build test lives in `examples/next-app` (vps build, packed packages, e2e on `next start`) instead of a
  new Next build inside the package tests: the harness already exists and CI runs it.

## Phase 1
- Red first: `tests/request-scope.test.ts` renders (child process, `react-server`) with a finder made from React's
  client `cache` (loaded by file path) and asserts `null`, and with `createRequestScope` and the server `cache`, one
  shared store; the warning test asserts one `console.warn` under `NEXT_RUNTIME` on the client build and none
  without it.
- Implement, README, CHANGELOG, version.
- Example: `lib/request-scope.ts` (app-made finder), `app/request-scope/page.tsx` with two server components sharing
  through it, `e2e/request-scope.spec.ts` asserting one store.
- Done when: db suite, typecheck, lint (incl. language gate), db build green; e2e green in CI.

## Risks and rollback
- An app keeps getting `null` until it switches to its own finder; the warning and the README tell it. Rollback:
  revert the PR.

## Progress
- [x] Phase 1 (f42fd27): red first (the warning was missing; `createRequestScope` did not exist), then green. db suite
  289 passed (5 skipped); typecheck, ESLint, language gate clean; db build green (`dist/request-scope.js`). Example
  e2e `request-scope.spec.ts` runs in CI on the vps production build. Version 0.1.22 in this change.
