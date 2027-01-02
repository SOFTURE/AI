---
change_id: ci-usage-plan-2187
title: "CI usage: measured baseline, a weekly limit check and a queued savings roadmap"
status: archived
roadmap_item: null
issue: 2187
branch: claude/project-thread-1rsnm8
created: 2027-01-02
updated: 2027-01-02
archived_at: 2027-01-02
---

## Intent
The owner asked (cockpit issue #2187) how many Actions minutes SOFTURE/AI uses, what eats them and why, and for a
cheap weekly measurement that raises a finding past a limit. Where there is room to save, a queued roadmap lists the
savings item by item (minutes a week saved, risk), waiting for the owner's word. After this change:

- the research of this change holds the report for the last 7 days and since 2027-01-01, per workflow, job, trigger
  and runner, with the reasons;
- `ci-usage-check.yml` runs every Tuesday, the day after the weekly report, and on demand, on the smallest GitHub runner
  (`ubuntu-slim`), reads the latest report of `ci-usage-self.yml`, writes it to the job summary and opens or comments
  one issue labelled `ci-usage-finding` when the week is above the limit, when any Ubicloud minute shows up, or when
  the report is missing or stale;
- `context/foundation/roadmaps/roadmap-ci-usage.md` (`CU-`) queues the savings, status waiting.

## Context
- The weekly report already exists: `ci-usage-self.yml` (daily to keep its run cache warm, publishes the `ci-usage`
  issue on Mondays and on demand) through `@softure-ai/ci-usage` 0.2.0. `@softure-ai/skills` has no CI usage
  mechanism, so the check reuses that report instead of measuring again.
- Limits of the issue: only the measurement, its workflow and the roadmap. No existing workflow changes, no roadmap
  item starts, no release, no deploy.

## Constraints
- No change to any existing workflow or published package (a package change would need a release).
- The check costs about one runner minute a week: no checkout beyond one script, no npm install.
- Green CI on master before the issue closes.

## Notes
- `frame` skipped: the owner framed the problem and the limits in the issue.

## Decisions (auto)
- D1 Reuse the report of `ci-usage-self.yml` (its artifact) rather than a second measurement: one source, no extra
  API budget (about 770 requests a week).
- D2 Default limit 9,000 minutes a week (the measured week is 7,698, so about +15 %), overridable by the repository
  variable `CI_USAGE_MAX_MINUTES` or the dispatch input; Ubicloud limit 0 minutes (this repository runs only free
  GitHub-hosted runners, so any Ubicloud minute is new spend).
- D3 A finding is an issue, not a red run: a scheduled red run only mails; an issue is where people and agents look.

## Done
- The CI usage of SOFTURE/AI measured (research): 7,698 minutes a week, 847 since 2027-01-01, all on free
  GitHub-hosted runners, 0 Ubicloud; the master pushes re-test merges (42 %), CodeQL default setup (10 %), one-minute
  jobs and whole-run reruns are the savings.
- `ci-usage-check.yml` checks each week's report against the limits (9,000 minutes a week, 0 Ubicloud minutes, a
  report at most 3 days old) and opens or comments the `ci-usage-finding` issue.
- Queued roadmap `ci-usage` (CU-1 to CU-5): about 2,650 minutes a week saved, waiting for the owner's word. No release.
