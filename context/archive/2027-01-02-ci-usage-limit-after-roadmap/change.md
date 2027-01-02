---
change_id: ci-usage-limit-after-roadmap
title: "The weekly CI minutes limit follows the ci-usage roadmap's estimate"
status: archived
roadmap: null
roadmap_item: null
issue: 2194
branch: claude/project-thread-f9034x
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
Once the last item of the `ci-usage` roadmap is merged, the weekly CI minutes limit of `ci-usage-check.yml` and the
monthly threshold of the `ci-usage` report drop from the old baseline to the roadmap's estimate, without waiting for
a measurement after the changes.

## Context
- Issue #2190 (owner): at the end, lower the limit to the new level. Issue #2194 (owner): do not wait for the
  measurement a week after the last change; lower the limit at once from the estimate; the weekly `ci-usage` report
  measures later.
- Limits today: `scripts/ci/ci-usage-check.mjs` `DEFAULT_LIMITS.maxMinutes` 9,000 a week (issue #2187, D2: the
  measured week plus about 15 %), overridable by the repository variable `CI_USAGE_MAX_MINUTES` or the dispatch
  input; `context/workflow.json` `ciUsage.monthMinutes` 39,000 (skills 0.59.0, #2192).
- Baseline about 7,302 minutes a week (#2191, PR #2193). Item estimates after their merges: CU-1 master ci 2,456 to
  650-1,000; CU-2 e2e and themes on master 742 to about 240; CU-3 CodeQL 1,067 to about 510 once the owner switches
  setups (owner step open); CU-4 about 210 fewer; CU-5 about 0 (premise refuted).

## Constraints
- Only the limits change: no workflow trigger, job or test scope changes.
- Files: `scripts/ci/ci-usage-check.mjs`, `tests/repo/ci-usage-check.test.ts`, `.github/workflows/ci-usage-check.yml`
  (comments and input description), `context/workflow.json`.

## Notes
- `research` skipped: the inputs are the item estimates recorded in the archived changes of CU-1 to CU-5 and the two
  owner issues, quoted above.
- `frame` skipped: the owner set the outcome in #2190 and #2194.

## Done
The weekly CI minutes check (`ci-usage-check.yml`) reports a finding above 5,700 minutes a week (was 9,000) and the
weekly `ci-usage` report's monthly threshold is 25,000 minutes (was 39,000): the estimate after the ci-usage roadmap,
set without waiting for a measurement (#2190, #2194); the next weekly check measures it.
