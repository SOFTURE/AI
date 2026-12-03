---
change_id: testing-isolated-server-1640
title: "testing: worker-isolated app server and settled server actions for Playwright (issue #1640)"
status: archived
roadmap_item: null
issue: 1640
branch: claude/project-thread-m1viv6
created: 2026-12-03
updated: 2026-12-03
archived_at: 2026-12-03
---

## Intent
`@softure-ai/testing/playwright` offers the two generic fixes an adopting Next.js app had to write itself to stop its
parallel e2e suite from flaking: an app server of its own per Playwright worker (own database, own port, `baseURL`
following it), and server actions settled before the test navigates away, so `page.goto` after a click no longer
cancels the action. Issue #1640 (`enhancement`, `pkg: testing`).

## Context
The app ran `fullyParallel` with 4 workers against one `next start` on one database. Background jobs started by one
spec rewrote shared state and re-rendered pages under other specs; a click starting a server action followed by
`page.goto` cancelled the action. Both fixes are generic for any SOFTURE app tested with Playwright.

## Scope
- Worker option `isolatedServer: { portBase, start, prepare?, cwd?, env?, healthPath?, timeout? }` on the package's
  `test`: each worker runs `prepare` (its own database), starts its own server on `portBase + parallelIndex`, waits for
  `healthPath`, points `baseURL` at it and stops the server's process group at worker teardown. A worker fixture
  `appServer` exposes `{ baseURL, port, parallelIndex, env }` (or `null` without the option).
- `startIsolatedServer(options, worker)` as a plain function for apps with their own fixtures.
- Server actions settled before navigation, on by default (`settleServerActions` option): `page.goto`, `reload`,
  `goBack` and `goForward` of every page of the test's context wait until every pending POST with a `next-action`
  header has finished or failed. `trackServerActions(context, { timeout? })` as a plain function.
- Tests (red first for the cancelled action), README, CHANGELOG `## Unreleased`, then a minor release.
- Out of scope: switching the example app's e2e to the isolated server; Windows process groups.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue names the problem, the two fixes and the API shape; both were already proven in an
  adopting app.
- Archived 2026-12-03: `@softure-ai/testing/playwright` gains the `isolatedServer` worker option (an app server per
  worker, `baseURL` on it) and settles server actions before navigation by default, with browser and runner tests,
  README and CHANGELOG.

## Done
An app tested with this package's `test` gets its own app server and database per Playwright worker through one
config option, and a click that starts a server action followed by a navigation no longer cancels the action. The
adopting app can drop its own worker-server and action-settle fixtures once it takes the release.
