---
change_id: deploy-report-argument-backslash
title: "deploy: report refuses a --key=value argument holding a backslash (issue #1876)"
status: archived
roadmap_item: null
issue: 1876
branch: claude/project-thread-xux6c3
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
A report argument can never carry a psql meta-command: `deploy.sh report` and `softure-deploy report` refuse a
`--key=value` whose value holds a backslash, as they already refuse a SQL file that holds one.

## Context
- Issue #1876 (package review, round 2): the 0.7.19 change refused a backslash in the SQL file only. Report
  arguments reach psql as `--set key=value`; an unquoted `:key` in the file is read by psql as input text.
- `deploy.sh` (template `tools/deploy/templates/docker/server/deploy.sh.tmpl`, report branch) checks each argument
  only against `OPS_ARGUMENT`; the CLI (`src/cli/remote-command.ts`, `runRemoteReport`) allows any non-blank value.

## Scope
- In: refuse a backslash in a report argument in deploy.sh (exit 2, nothing run) and in the CLI (exit 2, before
  connecting); the CLI also refuses a SQL file holding a backslash before connecting; tests; README; CHANGELOG; patch.
- Out: the report role's privilege check (its own change); `run` arguments (ops scripts take them as argv).

## Notes
- frame skipped: the review finding names the gap and the fix.

## Done
- `deploy.sh report` and `softure-deploy report` refuse a `--key=value` whose value holds a backslash; the CLI also
  refuses a SQL file holding one before connecting.
- Released with the next `@softure-ai/deploy` patch (CHANGELOG `## Unreleased`).
