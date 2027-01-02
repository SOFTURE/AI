# Plan: bump-skills-0-59-0

## Approach
One phase: install 0.59.0, keep the installer's `AGENTS.md` update, add the printed workflow under a name that does
not clash, set `ciUsage.monthMinutes`, write the queued roadmap's CI estimate, then doctor, sweep and audit.

## Decisions (auto)
- D1 The printed workflow goes to `.github/workflows/ci-usage-weekly.yml`, named `ci-usage-weekly` (concurrency
  group too), because `ci-usage.yml` / `ci-usage` is the reusable workflow of `@softure-ai/ci-usage`. Otherwise it
  is the printed text, with a header comment.
- D2 `ciUsage.monthMinutes: 39000`: the same pace as `ci-usage-check.yml`'s 9,000 minutes a week (about 30.4 days a
  month), above the ~33,000 a month of the baseline, so the report is red only on a real spike. No `ciUsage.rates`:
  only GitHub-hosted runners run here. Lower it with the weekly limit once the ci-usage roadmap lands.
- D3 The `CI estimate` line of CU-1 is moved below the wrapped `Touches` bullet by hand (research), and the gap is
  filed in SOFTURE/SKILLS.
- D4 `context/state.json` is not committed (cloudState `action`); roadmap-sync writes it after the merge.
- D5 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump
- Files: `package.json`, `package-lock.json`, `AGENTS.md`, `.github/workflows/ci-usage-weekly.yml`,
  `context/workflow.json`, `context/foundation/roadmaps/roadmap-ci-usage.md`.
- Done when: manifest, lockfile and installed package agree on 0.59.0; doctor `context/ contract OK` without
  `ci-usage-missing` or `roadmap-ci-estimate-missing`; audit clean; typecheck, lint, tests and build pass; after the
  merge one manual run of `ci-usage-weekly` is read.

## Progress
- [x] Phase 1: skills 0.59.0 installed (9636fcf); installer refreshed the managed block of `AGENTS.md`;
  `.github/workflows/ci-usage-weekly.yml` added; `ciUsage.monthMinutes: 39000`; `ci-estimate --write` on
  `roadmaps/roadmap-ci-usage.md`: 205-340 min, $0.00 (CU-1 line moved, SOFTURE/SKILLS#170); doctor: `context/
  contract OK`, no `ci-usage-missing`; sweep: 0 incomplete; audit: no high or critical advisory; typecheck, lint,
  build and the repository tests pass (openssh-client installed in the container for deploy-workflows.test.ts).
