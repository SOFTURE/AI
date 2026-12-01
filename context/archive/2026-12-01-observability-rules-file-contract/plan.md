# Plan: observability-rules-file-contract

## Approach
- `src/node/grafana/rules-location.ts`: `GRAFANA_RULES_PATH = "ops/grafana/rules.json"` and
  `toGrafanaFolderUid(appName)` (drops an npm scope, lowercases, turns every run of other characters than `a-z0-9`
  into `-`, trims `-`; `@acme/Shop App` -> `shop-app`). Exported from `/node`.
- CLI: `grafana apply` takes `--rules` as optional with that default. `grafana check [--rules <file>] [--app <name>]`
  reads and parses the file (same messages as apply), reads `package.json` for the name when `--app` is not given,
  and compares `folder.uid` with `toGrafanaFolderUid(app)`. Output: `ops/grafana/rules.json: folder "shop", group
  "shop", 3 rules` and exit 0; a missing file says where the rules belong; a mismatch names both UIDs and the app
  name. Exit 1 on a failed check, 2 on a usage error.

## Phases
### Phase 1: contract and check (TDD)
- Tests first (red): `tests/grafana-cli.test.ts` (check passes; missing file; mismatched folder UID; app name from
  `package.json`; `--app` wins; no app name anywhere; apply without `--rules` reads the default path) and a unit test
  for `toGrafanaFolderUid`.
- Code, usage text, README, CHANGELOG `## Unreleased`.
- Done when: `npx vitest run foundation/observability` passes; typecheck, lint, lint:language and the package build pass.

## Decisions (auto)
- The app name comes from `package.json` `name` in the working directory when `--app` is absent: the check runs in
  the app's root, and an app whose package name differs passes `--app`.
- A folder UID mismatch fails the check: the convention is what lets a reader find rules without the file.
- No `context/state.json` block: out of this repository's reach, and optional in the issue.
- Released as a patch: a new subcommand and a default, nothing breaks, and dependents range on `^0.8`.

## Progress
- [x] Phase 1: contract and check (TDD) (98edaa4; red first: `npx vitest run foundation/observability/tests/grafana-cli.test.ts` failed, `rules-location.js` missing; after: `npx vitest run foundation/observability` 19 files, 233 tests passed; `npm run typecheck`, `npx eslint foundation/observability`, `npm run lint:language` and the package build pass)
- [x] CodeQL fix: folder UID built by split and join (js/polynomial-redos on the dash trim)
