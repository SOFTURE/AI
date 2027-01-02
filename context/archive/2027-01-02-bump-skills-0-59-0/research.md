# Research: bump-skills-0-59-0

## Findings
- 0.59.0 is on npm; `npm install -D @softure-ai/skills@^0.59.0` changes the manifest, the one lockfile entry and the
  managed block of `AGENTS.md`.
- `npx --no softure-skills` prints a workflow named `ci-usage`. `.github/workflows/ci-usage.yml` already exists here:
  it is the reusable workflow of `@softure-ai/ci-usage` (named `ci-usage`, tested by
  `tests/repo/ci-usage-workflow.test.ts`, called by `ci-usage-self.yml`). The printed workflow cannot take that path
  or that name. The doctor's `ci-usage-missing` looks for `softure-skills ci-usage` in any workflow file, so any file
  name works.
- Baseline (issue #2187): ~7,700 job minutes a week, all on GitHub-hosted `ubuntu-latest` (public repository, free);
  `ci-usage-check.yml` fails above 9,000 minutes a week. The default 2,000 minutes a month would be red every week.
- The only queued roadmap apart from roadmap-later is `roadmaps/roadmap-ci-usage.md` (CU-1..CU-5); it has no
  `ci_estimate` yet.
- `ci-estimate --write` puts the item's `CI estimate` line after the first line of the `Touches (estimate)` bullet;
  in CU-1 that bullet wraps onto a second line, so the new line splits it.
