# Implementation review: deploy-e2e-free-host-ports

Verdict: approve.
- `free-host-ports.sh` reads the host ports from the compose file under test (80, 443, 5432 today), so a template
  change keeps it in step; the e2e app stays init's output.
- A taken port is logged as a workflow warning with the holder `ss` reports, so the next occurrence names the cause.
- Holders are handled from the least to the most blunt: a container that publishes the port is removed, a process in
  a systemd service is stopped through its unit (a restart policy would bring a killed one back), a socket unit is
  stopped when pid 1 holds the port (pid 1 is never signalled), the runner's own unit is never stopped, and any other
  process gets a SIGTERM. A port that stays taken fails the set-up step naming the holder instead of failing later
  inside deploy.sh.
- Tests cover each branch with stubs; the e2e-deploy workflow itself runs on this pull request (tools/deploy/** path).
- Nothing under `tools/deploy/e2e/` is in the package's `files`: no release.
