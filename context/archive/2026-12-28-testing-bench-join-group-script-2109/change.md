---
change_id: testing-bench-join-group-script-2109
title: "testing: the benchmarked server joins its memory group through a shipped script, not an inline shell command (issue #2109)"
status: archived
archived_at: 2026-12-28
roadmap_item: null
issue: 2109
branch: claude/project-thread-gcu6rz
created: 2026-12-28
updated: 2026-12-28
---

## Intent

The benchmarked server still joins its memory control group before its first instruction, but no shell command
string is built any more: `joinGroupCommand` runs a script file shipped with the package
(`src/bench/join-group.sh`) with `/bin/sh <script> <procs file> <command> <args...>`, so the code-scanning rule
`js/shell-command-injection-from-environment` (alert #119, #2109, labels `pkg: testing`, `security`) no longer sees an
inline `sh -c` that the Node path flows into, and the alert closes by itself.

## Scope

- `foundation/testing/src/bench/memory-limit.ts`, new `foundation/testing/src/bench/join-group.sh`.
- `foundation/testing/tests/bench-memory-limit.test.ts`.
- `foundation/testing/CHANGELOG.md`.

## Constraints

- Same behaviour: the process writes its own pid to the group's `cgroup.procs` and `exec`s the command, so the pid
  stays the server's and its memory is charged to the group from the start.
- The script must be found from `src/bench/` (source condition) and from `dist/bench/` (the published build); the
  package already ships `src`.
- POSIX `sh` only (macOS `npm test`).

## Notes

- Frame: skipped. The issue names the rule and the line; the earlier assessment (issue comment) showed the old command
  was safe, so this is a hardening that removes the inline shell command, not a behaviour fix.

## Done

- `joinGroupCommand` runs the shipped `join-group.sh` instead of `sh -c` (#2109). Released with the next
  `@softure-ai/testing` version.
