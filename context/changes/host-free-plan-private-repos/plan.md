# Plan: host-free-plan-private-repos

## Approach
One phase, tests first in `src/cli/cli.test.ts`: a private repository of a free account without `production` stops
`app add --check` (and a real run) before any change with the message; `--repository-secrets` creates no Environment
and writes repository secrets; a plan that cannot be read is a note.

## Phases
### Phase 1: plan check and repository secrets
- Tests first (red): the three cases above, plus a public repository that still creates the Environment.
- `src/github/gh.ts`: `readEnvironmentSupport` (repository visibility, owner plan), a `scope` for `listSecretNames`
  and `setSecret`. `src/cli/github-step.ts`: `prepareEnvironment` and `writeSecrets` take the scope and stop on the
  free plan. `src/cli/app-add-command.ts`: the `--repository-secrets` flag. README, CHANGELOG, version 0.3.0.
- Done when: the host tests, typecheck, lint (with the language gate) and the host build pass.

## Progress
- [x] Phase 1: plan check and repository secrets — c9de366 (host tests 121/121, typecheck, lint, language gate, host build green locally)
