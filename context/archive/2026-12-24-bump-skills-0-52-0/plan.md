# Plan: bump-skills-0-52-0

## Approach
One phase: install `@softure-ai/skills@^0.52.0` and keep the installer's `AGENTS.md` update; in roadmap-sync.yml run
the skills CLI with `npx --yes --ignore-scripts --package` and drop `npm_config_ignore_scripts`, guarded by a repository
test; then `state`, `doctor`, the sweep and the audit.

## Decisions (auto)
- D1 roadmap-sync.yml keeps reading the version from `package-lock.json` instead of the literal `0.52.0` the issue
  names: it is still an exact version, and it follows every later bump without an edit (the existing test
  "settles the roadmap with the skills version of the lockfile" requires it).
- D2 doctor.yml stays as it is: its `context-doctor` job runs the lockfile's doctor through `npm ci` and
  `npx --no`, with no `npx --yes --package` and no `npm_config_ignore_scripts`; the doctor reports neither
  `ci-doctor-trigger` nor `ci-npx-install-scripts` for it.
- D3 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump (test-first)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer), `.github/workflows/roadmap-sync.yml`,
  `tests/repo/ci-workflows.test.ts`.
- Test first: roadmap-sync.yml runs `npx --yes --ignore-scripts --package`, carries no `npm_config_ignore_scripts`,
  and `findUnpinnedNpx` finds nothing in it; fails before the workflow edit.
- Done when: manifest, lockfile and installed package agree on 0.52.0; `state` and `doctor` exit 0 with no notes;
  the sweep lists nothing incomplete; `doctor --audit` is clean; typecheck, lint and tests/repo pass.

## Progress
- [x] Phase 1 (431db34): skills 0.52.0 installed (manifest, lockfile and node_modules agree); the installer changed one
  line of the managed block of AGENTS.md (`context-doctor` command with `--ignore-scripts`); `state` left
  context/state.json unchanged; doctor --json: no failures, no notes; sweep: 0 incomplete; doctor --audit: no high
  or critical advisory; roadmap-sync.yml runs `npx --yes --ignore-scripts --package` without
  `npm_config_ignore_scripts`, the new test failed before the edit and passes after; typecheck, lint (language gate
  included), tests/repo (1388 passed, after `apt-get install openssh-client` for the container) and build pass.
