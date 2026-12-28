---
change_id: testing-bench-join-group-script-2109
---

# Research

- Alert #119 (`js/shell-command-injection-from-environment`) points at the `spawn` in `startBenchServer`
  (`foundation/testing/src/bench/server.ts`). Its argument list comes from `joinGroupCommand`
  (`src/bench/memory-limit.ts`): `["-c", 'echo $$ > "$0" && exec "$@"', procsFile, command, ...args]`, and `command`
  is `process.execPath` (or `taskset` with it as an argument).
- CodeQL's rule (`ShellCommandInjectionFromEnvironmentQuery.qll`) treats `process.execPath`, `process.cwd()`,
  `__dirname` and resolved paths as sources. Its sinks are shell-interpreted commands (`exec`, `shell: true`) and, through
  `IndirectCommandArgument.qll`, the arguments of `spawn("sh" | "/bin/sh" | "bash", ["-c", ...])`: the `-c` flag
  (`-[a-zA-Z]*c[a-zA-Z]*`) is what makes the argument list a shell command. `spawn("/bin/sh", [scriptFile, ...])` is a
  plain process start, not a sink.
- The earlier assessment on #2109 holds: the old script expands its arguments only inside double quotes, so nothing was
  injectable. The shell exists so the process joins the group and then `exec`s Node, charging all of the server's
  memory to the group.
- Alternatives checked: a Node launcher with `process.execve` (Node >= 22.15) loses the IPC channel across `execve`
  (`write EINVAL` on `process.send`, tried 2026-12-28) and does not exist on Node 22.0-22.14 (`engines: >=22`); joining
  after `spawn` from the parent leaves Node's start-up memory charged outside the group.
- Packaging: `files` ships `src` (tests excluded); `new URL("../../src/bench/join-group.sh", import.meta.url)` resolves
  to the same file from `src/bench/` and `dist/bench/`. Running it as `/bin/sh <file>` needs no executable bit.
