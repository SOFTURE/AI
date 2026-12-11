---
change_id: quality-review-report-pr-token
verdict: approved
---

# Plan review

The plan fixes the cause, not the symptom: a push and a pull request made with a token other than `GITHUB_TOKEN`
start the app's `pull_request` workflows, and a force-push to an open report pull request starts them again as a
`synchronize` event. The token stays in the job that already writes and never reaches the job with the API key, which
keeps the existing separation the repository test guards. The fallback note covers callers that cannot add a token,
which is the issue's second ask. The test drives the change before the workflow edit, and actionlint checks the
expression syntax.

Verdict: approved.
