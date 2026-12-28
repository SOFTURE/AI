# Plan: bump-skills-0-56-0

## Approach
One phase: install `@softure-ai/skills@^0.56.0` and keep the installer's `AGENTS.md` update; archive the four
finished changes the doctor names with the `softure-archive` steps (stamp, closing note, `## Roadmap handoff`,
`git mv` to `context/archive/<created>-<id>/`); give the `context-doctor` checkout `fetch-depth: 2`, test-first; then
doctor, sweep and audit.

## Decisions (auto)
- D1 Archive instead of `doctor --baseline`: all four changes are delivered on master, so the fix fits this pull
  request, as the issue prefers.
- D2 Each archived change gets `## Roadmap handoff` with `Status: done` (cloudState `action` requires the section);
  `jobs-react-zod-mini` has no impl-review on file, a soft warning of `softure-archive --auto`, recorded here; its Progress is fully ticked and the code shipped.
- D3 `context/state.json` is not committed: `state` was run to check it, then restored; roadmap-sync writes it after
  the merge.
- D4 `project` stays unset in `context/workflow.json`, as in earlier skills bumps.

## Phase 1: bump (test-first)
- Files: `package.json`, `package-lock.json`, `AGENTS.md` (installer), four change folders,
  `.github/workflows/doctor.yml`, `tests/repo/ci-workflows.test.ts`.
- Test first: the `context-doctor` job has one checkout with `fetch-depth: 2`; fails before the workflow edit.
- Done when: manifest, lockfile and installed package agree on 0.56.0; doctor exits 0 without a baseline; the sweep
  lists nothing incomplete; `doctor --audit` is clean; typecheck, lint and tests/repo pass.

## Progress
- [x] Phase 1: skills 0.56.0 installed; installer refreshed the managed block of AGENTS.md; four changes archived;
  doctor.yml checkout `fetch-depth: 2`, the new test failed before the edit (1 failed) and passes after (47 of 47);
  doctor: `context/ contract OK`; sweep: 0 incomplete; audit: no high or critical advisory.
