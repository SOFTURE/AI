# Plan: ci-usage-ignore-scripts-2041

## Approach
- `tools/ci-usage` `build`: `tsc -p tsconfig.build.json && node ../../scripts/bundle-cli.mjs`.
- `tests/repo/bundle-cli.test.ts`: ci-usage among the bundled CLIs (run with no arguments, usage on stderr).
- `ci-usage.yml`: the install runs with `--ignore-scripts`.
- Guard `tests/repo/npm-install-scripts.test.ts`: in every workflow, a job whose effective permissions grant any
  `write` (job `permissions`, else the workflow's; `write-all` counts) runs every `npm install` / `npm i` / `npm add`
  with `--ignore-scripts`. A small helper in the test finds the commands (continued lines joined) and is unit-tested.
- `release.yml` publish job: `npm install -g npm@11 --ignore-scripts` (the guard finds it).
- README (how the workflow installs) and CHANGELOG; release ci-usage 0.1.4 (patch, workflow `cli-version` with it).

## Decisions (auto)
- D1 Option 1 of research.
- D2 Patch 0.1.4: no API change.
- D3 The guard also covers `id-token: write` (it can publish), so release.yml's npm self-update is in scope.

## Phases
1. **Guard and install**: guard test first (red on ci-usage.yml and release.yml), then `--ignore-scripts` in both.
2. **Bundle**: bundle test with ci-usage first (red on the build script), then the build script; README, CHANGELOG.

## Done when
- Guard, bundle and ci-usage workflow tests green, ci-usage suite green, typecheck, lint, build green, CI green.

## Progress
- [x] Phase 1: guard `tests/repo/npm-install-scripts.test.ts` (red first: `ci-usage.yml report` and
  `release.yml publish-npm`), `--ignore-scripts` on both installs, ci-usage workflow test asserts the flag (a36528d).
- [x] Phase 2: bundle test lists ci-usage (red first on the build script), `build` bundles the bin; built bin and the
  packed tarball (`release:pack --package ci-usage --dry-run`) run with no node_modules; README, CHANGELOG (157bddd).
- Gates: `npm run typecheck` exit 0; `npm run lint` exit 0 (ESLint + language gate); `npx vitest run tests/repo
  tools/ci-usage`: 49 files green (1156 tests; deploy-workflows needed `openssh-client` in the container, then 319/319);
  `npm run build -w @softure-ai/ci-usage` bundles `./dist/cli/main.js`.
