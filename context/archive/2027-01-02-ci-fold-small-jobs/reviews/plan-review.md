# Plan review: ci-fold-small-jobs

Verdict: approved (auto).

- Matches the item: actionlint and the build become steps of `static`, and the one pair of e2e jobs that always run
  together (container and deploy-init, 66 of 66 runs) shares a runner.
- Nothing before a merge is lost: every gate still runs on every pull request, and `!cancelled()` keeps a red gate from
  hiding the next one. The release gate reads only ci's conclusion; `changes` and its tested-commit step are untouched.
- No security scan or deploy check is touched; no required status check names the old jobs.
- The `deploy` ⊇ `example-app` reliance is held by a test, so a later area change cannot silently drop the container
  recipe.
- Minutes: before measured (research §1); after is an estimate, measured at the next check (#2194).
