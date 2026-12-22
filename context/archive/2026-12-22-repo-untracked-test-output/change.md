---
change_id: repo-untracked-test-output
title: "repo: no test-runner output is tracked (dead Playwright results and snapshots removed, a guard keeps them out)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-8p1c2b
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
The repository tracks no output of a test run. A package review (#1876) found the output of one failed Playwright run
committed under theme-notion: `test-results/` (the last-run summary, `*-actual.png` frames, error contexts) and
`visual/gallery.spec.ts-snapshots/` (snapshots written under Playwright's default path). Neither folder is read by
any config: the visual suite writes to `visual/results` and compares against `visual/baselines`. The files are dead
weight in every clone (about 4.9 MB, 112 files), break the evidence rule (no screenshot in git apart from baselines
next to their tests) and can be mistaken for the live baselines. foundation/testing tracks a stray
`test-results/.last-run.json` of the same kind.

## Context
- Both theme-notion folders arrived with the merge of PR #1806 (632de66). `themes/theme-notion/playwright.config.ts`:
  `outputDir: "visual/results"`, `snapshotPathTemplate: "{testDir}/baselines/{projectName}/{arg}{ext}"`.
- `themes/theme-notion/.gitignore` ignores only `visual/.gallery/`, `visual/results/`, `visual/report/`.
- `tests/repo/repo-files.ts` lists tracked plus untracked, not ignored files: the shape for a repository guard.

## Scope
- Remove the tracked `themes/theme-notion/test-results/`, `themes/theme-notion/visual/gallery.spec.ts-snapshots/`
  and `foundation/testing/test-results/`.
- Ignore `test-results/` and `*.spec.ts-snapshots/` repository-wide (root `.gitignore`), so a stray default-path run
  in any package stays out.
- A repository test that fails on any listed path inside a `test-results/` or `*-snapshots/` folder.
- Out of scope: the visual baselines (`visual/baselines/`), which are live and stay.

## Decisions (auto)
- One repository-level change for the three folders rather than one per package: the cause (a default-path run) and
  the guard are the same, and the guard is a repository test.
- Root `.gitignore` rather than per-package entries: every Playwright package has the same defaults.
- No release: nothing a package publishes changes (the folders are outside every package's `files`).

## Notes
- research skipped: the review traced the configs and the commit that added the files; the change deletes files no
  config reads.
- frame skipped: the problem and fix are mechanical.

## Done
Test-runner output removed (theme-notion `test-results/` and `visual/gallery.spec.ts-snapshots/`, foundation/testing
`test-results/`), root `.gitignore` ignores both shapes, `tests/repo/test-output.test.ts` guards the repository.
Commit f8bc5c0. No release (no published file changed).
