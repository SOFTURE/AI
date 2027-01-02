---
change_id: bump-skills-0-59-0
title: "Bump @softure-ai/skills to 0.59.0"
status: archived
roadmap_item: null
issue: 2192
branch: claude/project-thread-c96xbs
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
The repository follows `@softure-ai/skills` 0.59.0 (from 0.58.0), runs its weekly CI usage report with a monthly
threshold that fits this account, and the queued roadmap carries its CI estimate. Owner word: cockpit issue #2192.

## Context
Steps from `routines/package-updates.md` and the issue. 0.59.0 adds `softure-skills ci-usage` (weekly report, issue
above `ciUsage.monthMinutes`), `softure-skills ci-estimate` (`ci_estimate` in a roadmap's frontmatter, `CI estimate`
per item) and the doctor notes `ci-usage-missing` and `roadmap-ci-estimate-missing`.

## Constraints
- No release, no tag, no deploy.
- `worktree.cloudState: "action"`: the branch does not commit `context/state.json`; roadmap-sync writes it after the
  merge.
- The existing `ci-usage.yml` (reusable workflow of `@softure-ai/ci-usage`), `ci-usage-self.yml` and
  `ci-usage-check.yml` stay as they are.

## Notes
- frame skipped: no product question; the owner's word names the outcome.
- Archived 2027-01-02: skills 0.59.0 is in, the weekly report workflow is added, doctor clean without a baseline.

## Done
- `@softure-ai/skills` ^0.58.0 to ^0.59.0 (manifest and the skills entry of the lockfile only); the installer
  refreshed the managed block of `AGENTS.md`.
- `.github/workflows/ci-usage-weekly.yml`: the installer's weekly `softure-skills ci-usage --issue` workflow, renamed
  because `ci-usage.yml` is the reusable workflow of `@softure-ai/ci-usage`.
- `ciUsage.monthMinutes: 39000` in `context/workflow.json` (9,000 minutes a week, as `ci-usage-check.yml`).
- `roadmaps/roadmap-ci-usage.md`: `ci_estimate` 205-340 min, $0.00; `CI estimate` on CU-1..CU-5. The wrapped-bullet
  placement gap is filed as SOFTURE/SKILLS#170.

## Roadmap handoff
- **Status:** done
- **Done:** @softure-ai/skills 0.59.0; weekly CI usage report; CI estimate on the queued ci-usage roadmap
