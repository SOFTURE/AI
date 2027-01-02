---
change_id: codeql-advanced-setup
title: "CodeQL analyses what changed, with a weekly full scan"
status: plan_reviewed
roadmap: ci-usage
roadmap_item: CU-3
issue: null
branch: claude/project-thread-8l9nhx
created: 2027-01-02
updated: 2027-01-02
---

## Intent
A `codeql.yml` (advanced setup) replaces the default setup: JavaScript/TypeScript on pull requests and master pushes that change code (not `context/`, `docs/` or Markdown), Python and Actions only when their files change, all three every week.

## Context
Measured by issue #2187 (change `ci-usage-plan-2187`, the weekly `ci-usage` report and `ci-usage-check.yml`).
Item block of [`roadmap.md`](../../foundation/roadmap.md) (roadmap `ci-usage`, promoted on 2027-01-02 by issue #2190):

### CU-3: CodeQL analyses what changed, with a weekly full scan
- **Change ID:** `codeql-advanced-setup`
- **Status:** ready
- **Outcome:** a `codeql.yml` (advanced setup) replaces the default setup: JavaScript/TypeScript on pull requests
  and master pushes that change code (not `context/`, `docs/` or Markdown), Python and Actions only when their files
  change, all three every week.
- **Prerequisites:** the owner turns CodeQL default setup off in Settings → Code security once the workflow is
  merged (two setups cannot run together).
- **Touches (estimate):** `.github/workflows/codeql.yml`, `tests/repo/ci-workflows.test.ts`.
- **Saves:** ~300 minutes a week (CodeQL is 773 minutes, 113 runs).
- **Risk:** security coverage: every code change is still analysed before its merge; the weekly run catches new
  queries.

## Constraints
- Nothing that runs before a merge, the release gate on master's ci, the deploy checks or security coverage is lost.
- No test is skipped, quarantined or loosened to save minutes.
- Record the minutes a week of the touched workflows before and after in `plan.md` → `## Progress`.

## Notes
- Research in `research.md`: 1,067 CodeQL minutes this week; default setup and advanced setup cannot upload
  together, and the workflow token cannot read the default setup, so a repository variable gates the switch-over.
- Taken from the backlog of the queued roadmap `ci-usage` when the owner started it (issue #2190, 2027-01-02).
- Baseline correction (issue #2191, PR #2193): four `ci` reruns carried 396 minutes of jobs copied from the earlier
  attempt, so the measured week is about 7,302 minutes, not 7,698. Compare before and after with the corrected
  `ci-usage` report.
