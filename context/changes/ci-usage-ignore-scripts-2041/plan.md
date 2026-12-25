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
