---
change_id: host-converge-galaxy-fallback
title: "host: the converge e2e installs its collections when Galaxy is down"
status: archived
roadmap_item: null
issue: 2129
branch: claude/project-thread-vtqgll
created: 2026-12-28
updated: 2026-12-28
archived_at: 2026-12-28
---

## Intent
The CI job "host playbooks converge" stays green while galaxy.ansible.com is unavailable: the collections the
converge e2e needs come from another source that satisfies the same version ranges, so the job still converges the
real playbooks against the pinned `softure.vps_foundation` release.

## Context
- Cockpit issue #2129: master CI red on 20c432c (run 52221485703). The job failed at "installing the pinned
  collections": `ansible-galaxy` got HTTP 503 from https://galaxy.ansible.com. Re-runs at 04:23, 06:10 UTC (and three
  on PR #2127 between 04:11 and 05:51 UTC) failed the same way.
- `softure.vps_foundation` installs from its git tag; only its dependencies (community.docker, community.general,
  ansible.posix and their own) come from Galaxy.

## Constraints
- Only the CI e2e changes; the `softure-host` CLI keeps installing from `requirements.yml` as it does.
- The check keeps verifying the same thing: the pinned vps_foundation tag, dependencies within its declared ranges,
  the same playbooks and assertions.
- Shell stays within bash 3.2 and BSD/GNU-compatible flags.

## Notes
- `frame` skipped: the failure, its cause and the fix are measured (job logs, a local install with Galaxy blocked).

## Roadmap handoff
- **Status:** done
- **Done:** the host converge e2e installs its collections from Galaxy with retries, and from the `ansible` package
  on PyPI (dependency ranges checked offline) when Galaxy is down.
