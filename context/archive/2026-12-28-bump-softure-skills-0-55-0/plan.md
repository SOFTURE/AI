# Plan: bump-softure-skills-0-55-0

## Approach
One phase: install `@softure-ai/skills@^0.55.0`, run the installer, set `fetch-depth: 2` on the `context-doctor`
checkout, check the context state without committing it, run the sweep, the doctor (also against the base branch)
and the gates.

## Phase 1: bump (test-after)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (managed block, written by the installer),
  `.github/workflows/doctor.yml`.
- Done when: the installed version is 0.55.0 (manifest, lockfile, npm latest); `doctor` and `doctor --base
  origin/master` exit 0; `doctor --sweep --json` lists nothing under `incomplete`; `doctor --audit` finds no high or
  critical advisory; `context/state.json` is not in the diff; the pull request's `context-doctor` job is green with
  the new checkout depth. No project code changes, so no new test.

## Progress
- [x] Phase 1: skills 0.55.0 installed (manifest, lockfile, npm latest agree); installer adds the `fetch-depth: 2` note to AGENTS.md; doctor.yml checkout has `fetch-depth: 2`; state.json unchanged and not committed; sweep: 0 incomplete; doctor and doctor --base origin/master exit 0; doctor --audit clean.
