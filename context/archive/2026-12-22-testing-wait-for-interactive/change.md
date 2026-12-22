---
change_id: testing-wait-for-interactive
title: "testing: goto and reload wait until a Next.js page is interactive (issue #1960)"
status: archived
archived_at: 2026-12-22
roadmap_item: null
issue: 1960
branch: claude/project-thread-rab7s4
created: 2026-12-22
updated: 2026-12-22
---

## Intent

`page.goto` and `page.reload` return at `load`, but React takes a Next.js page over later. In rare cases
(react/react#37321, a false error #418 when hydration starts while the browser still parses the streamed HTML) React
first throws the server's HTML away and builds the page again, so a click right after the navigation lands on a node
that is about to go: Playwright reports it done and the test waits for a navigation that never starts (#1960, labels
`bug`, `pkg: testing`).

The `test` of `@softure-ai/testing/playwright` makes `goto`, `reload`, `goBack` and `goForward` also wait until a
Next.js page is interactive: on a page with `__next_f` in `window`, until `next-route-announcer` is in the document
(Next.js adds it after the first commit). Contexts a test opens itself (`browser.newContext()`, `browser.newPage()`,
`openPageAsNewClient`) get the same navigations.

## Scope

- `foundation/testing/src/playwright/`: a hydration wait and tracker, the `test` fixtures, exports.
- `foundation/testing/tests/`: browser tests (Vitest) and a Playwright-runner fixture for the `test` fixtures.
- `foundation/testing/README.md`, `CHANGELOG.md`; the version bump for the release.

## Notes

- Frame: skipped. The issue states the cause, the evidence and the proposed check; the owner filed it.

## Decisions (auto)

- Signal: `__next_f` in `window` plus `next-route-announcer` in the document, as the issue proposes; the fiber key is
  set too early. Pages Router pages are not covered (no `__next_f`).
- The wait runs after the navigation returns and survives a navigation the page starts itself; `waitUntil: "commit"`
  skips it. A Next.js page that never commits fails after 30 s (`HYDRATION_TIMEOUT_MS`) naming the page, the same
  shape as the server-action wait; `settleHydration: false` or `{ timeout }` adjusts it.
- Contexts opened through the worker's `browser` get both navigation settings (server actions and hydration), not
  the client address (unchanged, documented).
- Version 0.9.0 (minor): no workspace package depends on `@softure-ai/testing` by range; the new failure mode is a
  behaviour change.

## Done

- `@softure-ai/testing` 0.9.0: `test` navigations return once a Next.js page is interactive, also in contexts a test
  opens; new `trackHydration`, `waitForInteractive`, `HYDRATION_TIMEOUT_MS`. Closes #1960.
