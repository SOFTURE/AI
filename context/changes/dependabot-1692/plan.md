# Plan: dependabot-1692

## Approach

One phase: start from #1692's commit, let npm 10 (the version CI uses) resolve the lock with
`npm install --package-lock-only`, keep only the entries it adds (the nested `@typescript/native` tree), leave every
existing entry as Dependabot wrote it, check that `npm ci` accepts the lock, and run the gates.

## Decisions (auto)

- D1 Open a new pull request from the thread's session branch instead of pushing to Dependabot's branch: AGENTS.md
  (Dependabot pull requests) wants a red Dependabot PR carried by a change of its own.
- D2 Keep Dependabot's existing lock entries untouched: a full `npm install --package-lock-only` also flips 47
  `devOptional`/`optional` flags to `dev`, which is noise unrelated to the failure. Only the 32 added entries are kept.
- D3 Release after the merge: `llm` pins `ai` exactly (7.0.183 to 7.1.0) and `observability` pins OpenTelemetry with
  `~`, `marketing-kit` pins `hyperframes` and `satori` exactly, so consumers get the updates only through a release.
  Patch bumps. Caret floor bumps in other packages ride the next combined release.

## Phase 1 (test-after)

- Files: `package-lock.json` (plus the manifests from #1692's commit).
- Done when: `npm ci` succeeds from the lock, typecheck, lint (with the language gate), the tests of the reached
  packages and build pass.

## Progress

#### Automated
- [ ] Phase 1: lockfile repaired; `npm ci`, typecheck, lint, tests, build green.
