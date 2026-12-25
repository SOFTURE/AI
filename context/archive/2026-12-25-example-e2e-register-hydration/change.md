---
change_id: example-e2e-register-hydration
title: "example e2e: the analytics-channel sign-up steps wait for an interactive page (issue #2066)"
status: archived
roadmap_item: null
issue: 2066
branch: claude/project-thread-sjl5al
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
The example app's e2e test "a signed-out visitor on a page that requires a session › is sent to log in with the page's
tag and comes back to the tagged page" (`examples/next-app/e2e/analytics-channel.spec.ts`) failed once in CI and passed
on a re-run of the same commit. Make its registration step, and every other step of the file that fills a form right
after a navigation, wait for the settled state it depends on, so the test passes on every run. Closes #2066.

## Context
- Issue #2066 (`bug`), filed after the failure on the version-only bump PR #2065
  (run https://github.com/SOFTURE/AI/actions/runs/51851982112/job/160306922734).
- The test failed in its setup: after the register form was submitted, `account-email` did not show within 5 s.
- Only the example app's e2e changes: no published package, no release.

## Constraints
- No retries, no longer timeouts as the fix, no test skipped or loosened (AGENTS.md, Merging).
- The no-JavaScript sign-up test keeps posting the server's HTML form (it must not wait for hydration).

## Notes
- `frame` skipped: the issue names the failing test, the run and the expected kind of fix.

## Done
- The analytics-channel spec waits for the sign-up's whole answer (`submitRegisterForm`) before it checks the landing
  page. Test code only, no release. The `NEXT_REDIRECT` finding in `useGuardedActionState` is filed separately.
