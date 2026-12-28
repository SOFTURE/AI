---
change_id: testing-bench-join-group-script-2109
verdict: approved
---

# Implementation review

- Matches the plan: `joinGroupCommand` returns `/bin/sh <JOIN_GROUP_SCRIPT> <procs file> <command> <args...>`, no `-c`
  and no command string; the script writes `$$` and `exec`s, so the pid and the memory charge are unchanged.
- The script path resolves from `src/bench/` and from the built `dist/bench/` (checked by importing the built entry:
  the path exists). `src` is in the package's `files`, so the published package carries it.
- Tests: the command shape, the script file exists, the pid written equals the exec'd process's pid, and a procs file
  name and an argument holding `$(...)`, backticks and `;` stay literal (no marker file is created).
- Changelog entry under Unreleased. No README change needed: the README never described the shell command.

Verdict: approved.
