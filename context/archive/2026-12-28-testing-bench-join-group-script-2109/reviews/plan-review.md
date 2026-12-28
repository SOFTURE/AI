---
change_id: testing-bench-join-group-script-2109
verdict: approved
---

# Plan review

- Intent covered: the inline `sh -c` goes away, the server still joins the group before it starts and keeps its pid.
- Compatibility: `joinGroupCommand` keeps its signature; only the shape of the returned arguments changes, which no
  other package reads. The published package already ships `src`, so the script is present at runtime.
- Portability: POSIX sh, no executable bit needed; cgroups stay Linux only, the test runs the script with a relative
  procs file under a temporary directory, so it holds on macOS.
- Evidence is agent-runnable: unit test, gates, the PR's CodeQL check and the alert state after the merge.

Verdict: approved.
