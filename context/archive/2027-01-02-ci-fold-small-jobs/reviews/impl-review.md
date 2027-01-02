# Implementation review: ci-fold-small-jobs

Verdict: approved (auto).

- Matches the plan: actionlint and the build are steps of `static`; container and deploy-init share the `images` job.
- No gate is lost or weakened: every pull request still runs actionlint (same pinned, checksummed release, same file
  list), typecheck, lint with the language gate and the build; the e2e container recipe and the init image run on the
  same areas as before (`deploy` ⊇ `example-app`, held by a test).
- `!cancelled()` with the install's outcome keeps a red gate from hiding the next one, as separate jobs did; the job
  still fails when any step fails.
- `changes` and its `Tested merge commit` step are untouched, so the CU-1/CU-2 reuse and the release gate
  (`master-gates.mjs`, the ci run's conclusion) read what they read before. No required status check names the removed
  jobs (ruleset: deletion, non_fast_forward, pull_request).
- Timeouts: `static` about 4 minutes in a 15-minute limit; `images` at most about 5 minutes in 25.
- No security scan, deploy check or release workflow is touched.
