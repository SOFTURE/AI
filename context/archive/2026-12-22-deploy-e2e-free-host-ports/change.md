---
change_id: deploy-e2e-free-host-ports
title: "deploy e2e: the runner's host ports are free before the stack starts"
status: archived
roadmap_item: null
issue: 1951
branch: claude/project-thread-2xp780
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
`e2e-deploy` deploys the example stack onto its own runner. Traefik publishes host ports 80 and 443, so when anything
else on the runner already listens on one of them, the switch step fails with `address already in use` and the run
fails for a reason that has nothing to do with the change under test (issue #1951: one failure, green on re-run).
The e2e server set-up should hand deploy.sh a runner whose published host ports are free, or fail early naming who
holds them.

## Context
- `tools/deploy/e2e/start-server.sh` turns the runner into the server; the compose file under test is init's output
  (`tools/deploy/e2e/app/`, checked byte for byte against init), so the ports themselves stay `80:80`/`443:443`.
- The failed attempt's `docker ps` showed no container on 443: the holder was a process on the runner itself.

## Scope
- New `tools/deploy/e2e/free-host-ports.sh`: reads the host ports the compose file publishes, and for each one that
  is taken, logs the holder, removes a container publishing it or stops the holder (its systemd unit, else the
  process), then waits until the port is free; fails naming the holder when it stays taken.
- `start-server.sh` runs it before it reports the server ready.
- Tests in `tools/deploy/tests/e2e-scripts.test.ts` with stub `ss`/`sudo`/`systemctl`/`kill`/`docker`/`ps`.
- Out of scope: the published package (nothing under `tools/deploy/e2e/` ships), the compose template.

## Decisions (auto)
- Free the ports instead of moving the stack to other ports: the e2e app must stay init's output, and the app URL the
  verify and smoke steps call is https on 443.
- Stop the holder rather than wait only: the runner is a disposable VM of this job; a long wait for an unknown
  holder would just move the failure. A short wait still covers a holder that is on its way out.
- Never signal PID 1 (a systemd socket unit holds the port then): stop the socket unit that listens on the port.

## Notes
- frame skipped: the issue names the failure and the expected result.
