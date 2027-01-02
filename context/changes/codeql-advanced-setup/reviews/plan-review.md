# Plan review: codeql-advanced-setup

Verdict: approve.

- Scope matches CU-3: one workflow, one script and its test, a small extraction from `affected.mjs`; no package, no
  release, no deploy (issue #2190's limits).
- Security coverage: every pull request and master push that changes a language's files analyses that language
  before the merge; the rest analyse nothing they could not already have; a weekly full scan of all three languages
  and a dispatch at the switch-over. Nothing that gates a merge or a release is removed (CodeQL is not a required
  check; the ruleset has no code scanning rule).
- Rollout: the variable gate keeps the new jobs skipped while default setup runs, so there is no window with two
  setups fighting (red) and none with no scanner beyond the owner's two clicks; the order of those clicks is written
  into the owner step.
- Checked: a listing failure, a cut-short list, a dispatch and the schedule reach all three languages (a skipped job
  must never hide a finding); the actions are pinned by SHA with the release in a comment; `security-events: write`
  only on the analyse job.
- Watch in implementation: keep `affected.mjs`'s output identical (its tests), give every job a timeout, no `${{ }}`
  inside `run`.
