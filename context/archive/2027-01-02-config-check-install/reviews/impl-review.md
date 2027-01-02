# Implementation review: config-check-install

Verdict: approved (auto).

- Matches the plan: one bin, report only, Node built-ins, exit codes 0 / 1 / 2 as documented.
- Placement follows node resolution (nested copy first, then each ancestor's `node_modules`, then the root), so a
  second esbuild copy under another package is checked at its own version.
- No false positive on a legitimately absent package: other platforms, the other libc, and dependents left out by
  `--omit` are skipped; link entries are never required.
- The failing-first case (the missing esbuild binary) is the first test, and the real tree check reproduces the
  adopting app's failure.
