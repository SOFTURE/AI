# Plan: deploy-report-argument-backslash

## Approach
- deploy.sh: in the report argument loop, refuse (exit 2) a value holding a backslash, before reading stdin.
- CLI: `runRemoteReport` refuses a value holding a backslash (exit 2) and a SQL file holding one (exit 1), before ssh.
- README report paragraph and CHANGELOG `## Unreleased`.

## Decisions (auto)
- D1 Option 1 of research: the same rule for the file and the values.
- D2 The CLI refuses a backslash file too, so the operator learns it before connecting; the server stays the boundary.

## Phases
1. **Tests first**: server-files `report --a=\!` with a file using `:a` is refused with exit 2 and no docker call;
   remote-cli refuses such an argument and a backslash file before connecting. Red before the fix.
2. **Fix**: template, e2e app, CLI, README, CHANGELOG.

## Done when
- New tests red before, green after; deploy suite, typecheck, lint, shellcheck of the e2e deploy.sh green; CI green.

## Progress
- [x] Phase 1: tests first (8bdec74). Red before the fix: 4 tests (server-files 2, remote-cli 2).
- [x] Phase 2: template, e2e app, CLI, README, CHANGELOG (a459f40).
- Gates: server-files, remote-cli, e2e-scripts 212 passed; ESLint on the changed files exit 0; shellcheck of the e2e
  deploy.sh exit 0.
