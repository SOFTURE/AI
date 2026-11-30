---
change_id: testing-login-leaving-page
title: "testing: submitLogin settles when the page leaves before the action's body is in (issue #1561)"
status: open
roadmap_item: null
issue: 1561
branch: claude/project-thread-9rdkod
created: 2026-11-30
updated: 2026-11-30
---

## Intent
`submitLogin` (`@softure-ai/testing/playwright`) returns when the login POST ends, whether its body arrived or the
request was cut off because the page navigated away. A login whose page leaves for the landing page on the response
headers no longer hangs until the test timeout. Issue #1561 (`bug`, `pkg: testing`): the browser test "logs in through
the form, and submitLogin leaves a refusal on the page" timed out (60 s) on master at 6dd325e and passed on the next run.

## Context
testing 0.6.1 (#1554) awaits `Response.finished()` of the login POST. Playwright resolves that promise only on the
`requestfinished` event. When the main frame commits a new document while the POST's body is still pending, Playwright
fails the request (`requestfailed`, `net::ERR_ABORTED`) and `finished()` never settles; nothing bounds it, so the test
runs into the test timeout. The test fixture's login navigates on the headers (`location.assign` after `fetch`), so the
race between Chromium's `loadingFinished` for the empty body and the navigation commit decides; under CI load the
navigation sometimes wins. An adopting app that runs 0.6.1 hits the same hang whenever its login page leaves before the
action's body is in.

## Scope
- `submitLogin` waits for the POST's `requestfinished` or `requestfailed`, recorded from before the click, instead of
  `Response.finished()`.
- A browser test whose login answers with headers at once, navigates on them and sends the body later (red before the
  fix: it hangs).
- README row for `submitLogin`, CHANGELOG `## Unreleased`, then a patch release.
- Out of scope: `registerAccount` (it waits for the landing URL), CI concurrency (#1560, another change).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the hang is reproduced deterministically (a body sent after a navigation on the headers leaves
  `finished()` pending) and the cause is read in Playwright's source.
