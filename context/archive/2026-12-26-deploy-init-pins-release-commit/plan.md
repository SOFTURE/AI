# Plan: deploy-init-pins-release-commit

## Approach
- `tools/deploy/scripts/write-release-commit.mjs`: `planReleaseCommit({ env, version, readHead })` returns
  `{ tag, commit }` when `GITHUB_REF_TYPE=tag` and `GITHUB_REF_NAME=deploy@<version>`, else null; throws when that
  release run cannot read a 40-hex HEAD. The main part writes `dist/release-commit.json` or removes a stale one.
  `build` runs it after the bundle.
- `src/init/release-commit.ts`: `parseReleaseCommit(text, cliVersion)` (zod; the tag must be `deploy@<cliVersion>`)
  and `readReleaseCommit(cliVersion)` from `../release-commit.json` relative to the module (`src/` or `dist/`).
- `answers.ts`: `workflowsRef` is a 40-hex SHA or `master`.
- `init-command.ts`: ref = flag ?? stamped commit ?? `master`; the warning fires whenever callers are written at master.
- `generate.ts`: `workflowsPinned` = ref is not `master`.
- Templates: the pinned header no longer says the commit came from `--workflows-ref`.
- README (Which ref callers pin, init flags), CHANGELOG 0.7.30 (this fix and the `--start-period` note of #2085).

## Decisions (auto)
- D1 Option A of research (build stamp), fallback to master plus warning when no stamp (dev builds, the init e2e image).
- D2 A stamp whose tag does not match the running version is ignored (a stale `dist/`).
- D3 HEAD is read with `git rev-parse HEAD`, not `GITHUB_SHA`, so an annotated tag cannot yield a tag object SHA.

## Phase 1
- Red tests: `tests/release-commit.test.ts` (script plan: release run of own tag, other tag, branch run, bad HEAD;
  parse: valid, other version, malformed), `tests/init-cli.test.ts` (`--workflows-ref=master` accepted with warning,
  error text), `generate.test.ts` (explicit master is unpinned).
- Implement, README, CHANGELOG, version bump 0.7.30 with `deploy-cli-version` defaults.
- Done when: deploy suite, repository tests, typecheck, lint, build green; a simulated release build
  (`GITHUB_REF_TYPE=tag GITHUB_REF_NAME=deploy@0.7.30`) writes the stamp and the built CLI pins to it.

## Risks and rollback
- A release build that misses the stamp falls back to master with the warning (today's behaviour). Rollback: revert.

## Progress
- [x] Phase 1: the new init tests failed on the old code (`--workflows-ref=master` refused); green after. deploy +
  repository tests 2,151 passed (`npx vitest run tools/deploy tests/repo`), typecheck, ESLint and the language gate
  green. Simulated release build (`GITHUB_REF_TYPE=tag GITHUB_REF_NAME=deploy@0.7.29 npm run build`) wrote
  `dist/release-commit.json`; the built CLI's init pinned all six `uses:` to that commit with no warning,
  `--workflows-ref=master` printed the warning, a plain build removed the stamp, and `release:pack` shipped the stamp.
  `tests/repo/bundle-cli.test.ts` now accepts a step after the bundle. Version 0.7.30 with `deploy-cli-version`
  defaults in this change. Commit 6e08d5f.
