# Plan: repo-untracked-test-output

## Approach
One phase, test first: a repository test that lists the repository's files and fails on test-runner output, red on
master; then remove the folders and ignore them.

## Phases
### Phase 1: the guard and the cleanup
- Test first: `tests/repo/test-output.test.ts` uses `listRepoFiles()` and expects no path with a `test-results/`
  segment or a segment ending in `-snapshots/`. Red today (113 paths).
- `git rm -r` the three folders; root `.gitignore` gains `test-results/` and `*.spec.ts-snapshots/`.
- Done when: the new test passes, `npm run lint` (language gate) passes, the theme-notion visual config still points
  at `visual/baselines`.

## Progress
- [x] Phase 1: the guard and the cleanup (f8bc5c0; test red on master with 113 paths, green after; eslint and language gate green)
