# Plan review: deploy-tools-images-per-app

Verdict: approve.

| # | Severity | Finding | Decision |
| --- | --- | --- | --- |
| 1 | Warning | After the bump every app builds a new image under its own name once; the old shared tags stay and take disk. | Accepted: D2; the CHANGELOG names the one-line removal for the owner once every app on the host runs 0.7.18. |
| 2 | Warning | A retry after exit 125 could run a command twice if docker started it and then failed. | Checked: 125 is docker's own failure before the command runs; the command's statuses pass through unchanged. |
| 3 | Suggestion | Tests that assert empty stderr must not hit the retry line. | Accepted: the line prints only on exit 125, which the stub gives only in the new test. |
| 4 | Suggestion | Two apps whose names differ only in a prefix (`a`, `a-b`) must not list each other. | Checked: `docker image ls <repo>` matches the repository exactly; a test lists another app's repository and asserts it is never named. |
