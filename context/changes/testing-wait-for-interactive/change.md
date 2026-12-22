---
change_id: testing-wait-for-interactive
title: "testing: goto and reload wait until a Next.js page is interactive (issue #1960)"
status: in_progress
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
