# Plan: testing-isolated-server-1640

## Approach
- `src/playwright/isolated-server.ts`: `startIsolatedServer(options, worker)` checks the port is free, runs
  `prepare`, spawns `start` (argv, no shell) detached with `PORT`, `HOSTNAME`-free env merged from `env` and
  `prepare`'s result, polls `healthPath` until a non-5xx answer (redirects not followed), fails early when the
  process exits (with its output tail) and returns `{ baseURL, port, parallelIndex, env, stop() }`; `stop()` sends
  SIGTERM to the process group, waits, then SIGKILL after a grace period.
- `src/playwright/server-actions.ts`: `trackServerActions(context, { timeout? })` records pending `next-action` POSTs
  from the context's request events, wraps `goto`/`reload`/`goBack`/`goForward` of every page (existing and new) to
  await `settle()` first, and returns `{ pending, settle(), dispose() }`.
- `src/playwright/test.ts`: worker option `isolatedServer` (default `undefined`), worker fixture `appServer`,
  `baseURL` override, test option `settleServerActions` (default `true`) used by the `context` fixture.

## Phases
### Phase 1: settled server actions (TDD)
- Test first (red) in `tests/playwright-actions.test.ts` (real Chromium, skipped without it): a page whose button
  POSTs with `next-action` to a slow endpoint; click, then `page.goto`; the server records the action as completed.
  Red without tracking (the navigation aborts the request). Also: `settle()` fails naming the action after `timeout`;
  non-action POSTs are not waited for; a page opened after tracking started is wrapped.
- Code, exports. Done when: red seen, then green.
### Phase 2: worker-isolated server
- Tests in `tests/playwright-isolated-server.test.ts` (node only): a node script server on a free port answers the
  health path; `prepare`'s env reaches the server; `stop()` kills the group (a grandchild too); an exiting process
  fails with its output; a taken port fails naming it.
- A runner test: `playwright test` on a temp config with 2 workers and `isolatedServer`, asserting each test saw its
  worker's port in `baseURL` and `appServer` (skipped without Chromium).
- Fixtures in `test.ts`, exports, README section, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run foundation/testing` passes; typecheck, lint (language gate) and the testing build pass.

## Decisions (auto)
- `start` is an argv array spawned without a shell: no quoting issues, and the process group is the app's own.
- The settle wait fails after its timeout (default 30 s) instead of navigating anyway: a silent navigation would bring
  the flake back.
- Settling is on by default (`settleServerActions: true`), as the issue proposes; a test that wants to cut an action
  off sets it to `false`.
- Health check accepts any status below 500 without following redirects: an app whose `/` redirects to `/login` is
  up.
- Minor release (0.7.0): new API, no breaking change; dependants use `^0.x` ranges checked at release time.

## Progress
- [x] Phase 1: settled server actions (TDD) (d6ce384; red first: the click-then-goto and reload/goBack/goForward tests failed with no completed action and the timeout test resolved instead of failing; after: 5/5, three runs; without the page round trip the two click tests fail again, so it stays)
- [x] Phase 2: worker-isolated server (e70b35f; `npx vitest run foundation/testing tests/repo` 50 files, 1240 tests (81 skipped) green after installing openssh-client for deploy-workflows; the three browser files 30/30 three runs in a row; the runner test runs `playwright test` with 2 workers and sees both ports; typecheck, ESLint, language gate and the testing build pass)
