---
change_id: quality-review-report-pr-token
verdict: approved
---

# Implementation review

The reusable workflow declares the optional secret `PULL_REQUEST_TOKEN`. The `deliver` job checks out with
`secrets.PULL_REQUEST_TOKEN || github.token`, so the force-push of the report branch goes out as that identity, and
`gh` opens or updates the pull request with the same token; a push to an open report pull request is a `synchronize`
event, so the checks also run when a report is replaced. No other job references the token (a repository test guards
it), and the review job still holds only the API key. Without the token the pull request body gains a "Checks" note
and the run log a warning naming "Re-run all jobs" or close and reopen; the README's Adoption and Triage sections and
the two examples say the same. The new repository tests failed before the workflow edit and pass after; actionlint
1.7.12 is clean on every workflow; typecheck, ESLint and the language gate pass; `tests/repo` passes (1012 tests).

Verdict: approved.
