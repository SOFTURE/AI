---
change_id: deploy-e2e-docker-stub-bash
title: "deploy e2e tests: the docker stub reads the publish filter under bash too"
status: archived
roadmap_item: null
issue: 1951
branch: claude/project-thread-2xp780
created: 2026-12-22
updated: 2026-12-22
archived_at: 2026-12-22
---

## Intent
The macOS run on master after PR #1955 (https://github.com/SOFTURE/AI/actions/runs/51140686124) failed one new test,
"removes a container that publishes port 443": the docker stub found no container, so the script fell through to
`kill`. The stub must find the container under every `/bin/sh`.

## Context
- The stub took the port with `"${*##*publish=}"`. dash (Linux `/bin/sh`) strips the pattern from the joined string;
  bash (macOS `/bin/sh`) strips it from each positional parameter, leaving `ps --all --quiet --filter 443`.
- Test-only: `free-host-ports.sh` itself is not affected.

## Scope
- The docker stub in `tools/deploy/tests/e2e-scripts.test.ts` takes the port from the argument that starts with
  `publish=`.

## Decisions (auto)
- Fixed in the stub, not the script: the script passes `--filter "publish=$port"` as real docker expects.

## Notes
- research and frame skipped: the run log and a one-line bash check name the cause.
