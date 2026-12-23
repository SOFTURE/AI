# Plan: deploy-backup-pinned-cli-1971

## Approach
- `scripts/bundle-cli.mjs`: run from a package folder after `tsc`, bundles every `bin` of its manifest in place with
  esbuild (ESM, node22, `createRequire` banner, externals `pg-native` and `@electric-sql/pglite`), removes the stale
  `.map`, and fails when the bundle imports anything else that is not a Node built-in. `build` of `@softure-ai/deploy`
  and `@softure-ai/backup` becomes `tsc -p tsconfig.build.json && node ../../scripts/bundle-cli.mjs`.
- `--ignore-scripts` on every `npx` of `@softure-ai/deploy` / `@softure-ai/backup` in the actions, workflows,
  templates and example, and on the helper image's `npm install --global`.
- `--no-install` for the app's own tools: `deploy-cloudflare` defaults (build, migrate, wrangler), `Dockerfile.tmpl`
  (`softure migrate`), `checks.yml.tmpl`, `backup-verify.yml.tmpl`, `deploy-release-checks.yml` default. Init's
  printed devDependencies for Cloudflare name `tsx` when the app has a database.
- Guard test `tests/repo/pinned-npx.test.ts`: in those files every `npx` either has `--no-install` or names an exact
  version (literal, `{{…}}` or a CLI version variable), and every `npx --yes` carries `--ignore-scripts`.
- README (deploy, backup) and CHANGELOG `## Unreleased` of both packages.

## Decisions (auto)
- D1 Option 1 of research; shrinkwrap rejected (npm 12 ignores it).
- D2 No version bump here: the coordinator releases this batch (brief).

## Phases
1. **Bundle**: `bundle-cli.mjs` with its unit test (externals check), build scripts, a test that the built bins run
  from a folder without `node_modules`.
2. **Call sites and guard**: guard test first (red), then the actions, workflows, templates, example, init message,
  e2e app regenerated, existing command-string tests updated, README, CHANGELOG.

## Done when
- The guard and bundle tests are green, the deploy/backup suites and the repository tests green, typecheck and lint
  green, CI green.

## Progress
- [x] Phase 1: `scripts/bundle-cli.mjs` (bins bundled from their sources through the `@softure-ai/source` condition,
  unexpected imports fail the build), build scripts of deploy and backup, `tests/repo/bundle-cli.test.ts` (both bins
  bundled into a temporary folder and run without node_modules) (88a7d77). Packed tarballs checked:
  `release:pack --package deploy|backup --dry-run` ok; the extracted deploy tarball runs `init` (templates found) and
  backup `help` with no node_modules.
- [x] Phase 2: `findUnpinnedNpx` in `@softure-ai/deploy/testing` with unit tests, guard `tests/repo/pinned-npx.test.ts`
  (red first: 24 findings), `--ignore-scripts` on every CLI npx and the helper image install, `--no-install` for the
  app's tools (deploy-cloudflare defaults, Dockerfile, checks.yml, backup-verify.yml, release-checks default,
  examples), init's Cloudflare step names tsx, e2e npx stub, e2e app regenerated, README, CHANGELOGs (049a708).
- Gates: `npm run typecheck` exit 0; eslint of the touched files exit 0; `npm run lint:language` exit 0;
  `npx vitest run tools/deploy modules/backup tests/repo`: 114 failures from command strings and npx stubs fixed, the
  failing files re-run green (6 files, 623 tests).
