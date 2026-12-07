# Plan: dependabot-1692

## Approach

Two phases on #1692's commit. P1: rebuild `package-lock.json` from master's lock with npm 10 (the version CI uses),
dropping the stale root entries of the bumped packages that Dependabot kept, so npm hoists one current copy and adds
the nested `@typescript/native` tree. P2: fix what the new versions change: seo's copy of Next's bot list, the
satori pin test and the OG snapshots, the root `overrides` and the kit's README audit section, CHANGELOG entries.

## Decisions (auto)

- D1 Open a new pull request from the thread's session branch instead of pushing to Dependabot's branch: AGENTS.md
  (Dependabot pull requests) wants a red Dependabot PR carried by a change of its own.
- D2 Rebuild the lock from master's instead of patching Dependabot's: Dependabot's lock nests the new
  `@playwright/test` and pglite under the workspaces next to stale root copies, and npm keeps such entries when only
  asked to fill gaps. Deleting the stale `@playwright/test`, `playwright`, `playwright-core` and pglite entries before
  `npm install --package-lock-only` hoists one copy each. The first rebuild still left 30 bumped packages nested
  in their workspaces only (`hyperframes` among them, so the fixture-film job found no `hyperframes` bin at the root);
  deleting every workspace-only entry and resolving again hoists them all, with no flag-only changes.
- D4 Drop the root `fflate` and `undici` overrides: they were added for satori's and hyperframes' old pins, both
  lifted now, and the `undici` one would force undici 7 under hyperframes 0.10, which pins 8.13.0. `npm audit
  --omit=dev` on hyperframes 0.10.12 and satori 0.64.3 alone reports 0 vulnerabilities.
- D5 Follow Next 16.5's list word for word in seo (the test's contract); the two forms match the same user agents
  because the expression is unanchored.
- D3 Release after the merge: `llm` pins `ai` exactly (7.0.183 to 7.1.0) and `observability` pins OpenTelemetry with
  `~`, `marketing-kit` pins `hyperframes` and `satori` exactly, so consumers get the updates only through a release.
  seo's bot list changed too. Patch bumps for llm, observability, marketing-kit and seo; caret floor bumps in other
  packages ride the next combined release.

## Phase 1 (test-after)

- Files: `package-lock.json`, `package.json` (overrides).
- Done when: `npm ci` succeeds from the lock and one copy of each bumped package sits at the root.

## Phase 2 (test-after)

- Files: `modules/seo/src/crawlers.ts`, `tools/marketing-kit/tests/satori-isolation.test.ts`, the four OG snapshots,
  `tools/marketing-kit/README.md`, CHANGELOGs of llm, observability, seo and marketing-kit.
- Done when: typecheck, lint (with the language gate), the pre-push suite and build pass; the re-recorded snapshots
  are looked at against the old ones.

## Progress

- [x] CI fix: hoist the workspace-only entries. — see the next commit (verified by agent: no bumped package left in
  a workspace's `node_modules` only; `node_modules/.bin/hyperframes` resolves 0.10.12; `npm ci`, typecheck green)

#### Automated
- [x] Phase 1: lock rebuilt; `npm ci` green. — ccce25f (verified by agent: one root copy of `@playwright/test`,
  `playwright`, `playwright-core` and `@electric-sql/pglite`; the nested `@typescript/native` 7.1.0-dev tree is
  back; `npm ci` exit 0; `npm audit --omit=dev` 0 vulnerabilities without the dropped overrides)
- [x] Phase 2: new versions followed; gates green. — fabbfc4 (verified by agent: typecheck, lint with the language
  gate and build exit 0; the pre-push suite 15494 passed, 362 skipped, 967 files, 0 failures; the four re-recorded
  OG snapshots compared side by side with the old ones: same layout and text, glyph edges move by a pixel)
