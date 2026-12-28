---
change_id: testing-bench-join-group-script-2109
status: archived
---

# Plan: join the memory group through a shipped script

Input: change.md, research.md. Complexity: low (one function, one new file).

## Phase 1: the script and the command

Files: `src/bench/join-group.sh` (new), `src/bench/memory-limit.ts`, `tests/bench-memory-limit.test.ts`, `CHANGELOG.md`.

- `join-group.sh`: POSIX sh; takes the procs file as `$1`, `shift`, `echo $$ > "$procs_file" && exec "$@"`.
- `joinGroupCommand(group, command, args)` returns `{ command: "/bin/sh", args: [JOIN_GROUP_SCRIPT, procsFile,
  command, ...args] }`; no `-c` anywhere. `JOIN_GROUP_SCRIPT` is resolved once from `import.meta.url`.
- Test: the command is `/bin/sh` with the script path first (an existing file) and no `-c`; running it writes the
  child's own pid to the procs file and the exec'd command prints the same pid; an argument holding `$(...)`, a
  backtick and `;` stays literal (nothing runs, the text is printed as is).
- Evidence: `npx vitest run foundation/testing/tests/bench-memory-limit.test.ts`, typecheck, lint; the PR's CodeQL run
  shows no `js/shell-command-injection-from-environment` result, and alert #119 is closed after the merge.

## Progress

- [x] Phase 1 (e374ece): `join-group.sh` + `JOIN_GROUP_SCRIPT`; `npx vitest run foundation/testing/tests/` 271 passed, `tests/repo` green, typecheck and eslint clean. CodeQL on the PR: see the PR checks.
