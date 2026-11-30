---
change_id: testing-login-body-wait
title: "testing: submitLogin waits for the action's whole answer before the busy check (issue #1554)"
status: archived
roadmap_item: null
issue: 1554
branch: claude/project-thread-hkdra7
created: 2026-11-30
updated: 2026-11-30
archived_at: 2026-11-30
---

## Intent
`submitLogin` (`@softure-ai/testing/playwright`) waits for the login POST's whole response, body included, before it
gives the busy submit button the expect timeout to clear. A successful login whose action streams the landing page's
server render no longer fails when that render takes more than 5 s. Issue #1554 (`bug`, `pkg: testing`).

## Context
testing 0.6.0 awaits `page.waitForResponse`, which resolves on the response headers, then asserts
`form button[aria-busy]` has count 0 with the default 5 s expect timeout. A Next.js server action that redirects
renders the target page into the same response body, so under parallel e2e workers in an adopting app the body alone
can take longer than 5 s and the sign-in fails before the test starts.

## Scope
- `submitLogin` awaits `response.finished()` of the POST it waited for, then the busy check.
- `logIn` and `signInPerFile` inherit it.
- A browser test with a login action whose body arrives more than 5 s after its headers.
- README row for `submitLogin`, CHANGELOG `## Unreleased`.
- Out of scope: `registerAccount` (it waits for the landing URL, not for the busy button).

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the issue measures the cause and names the fix and its acceptance test.
- Archived 2026-11-30: `submitLogin` awaits the action's whole response before the busy check, with a browser test,
  README and CHANGELOG.

## Done
`submitLogin` (and `logIn`, `signInPerFile`) waits for the login action's whole response, body included, before the
busy submit button check, so a redirecting login whose streamed landing render takes more than 5 s no longer fails the
sign-in. An adopting app's e2e sign-in stops failing under parallel workers once it takes the release.
