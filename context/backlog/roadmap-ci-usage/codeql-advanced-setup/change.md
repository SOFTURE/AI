---
change_id: codeql-advanced-setup
title: "CodeQL analyses what changed, with a weekly full scan"
status: backlog
roadmap: ci-usage
roadmap_item: CU-3
issue: null
branch: null
created: 2027-01-02
updated: 2027-01-02
---

## Intent
A `codeql.yml` (advanced setup) replaces the default setup: JavaScript/TypeScript on pull requests and master pushes that change code (not `context/`, `docs/` or Markdown), Python and Actions only when their files change, all three every week.

## Context
Measured by issue #2187 (change `ci-usage-plan-2187`, the weekly `ci-usage` report and `ci-usage-check.yml`).
Item block of [`roadmap-ci-usage.md`](../../../foundation/roadmaps/roadmap-ci-usage.md):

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
