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
