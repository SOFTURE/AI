# Implementation review: ci-master-runs-complete

Verdict: approved.

- The group expression yields `ci-master-<sha>` for `push` (the only push trigger is master) and the previous
  `ci-<pr number or ref>` for `pull_request` and `workflow_dispatch`, so pull request folding and cancellation are
  unchanged and still pinned by the existing test.
- No two master pushes share a group any more, so neither an in-progress nor a pending master run is cancelled; a
  release finds a finished verdict for its commit.
- `release.yml` and `master-gates.mjs` are untouched: a failed master run still makes the release run its gates.
- The new repository test failed before the change and passes after; the comment in `ci.yml` says why.
