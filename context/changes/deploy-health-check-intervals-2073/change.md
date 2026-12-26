---
change_id: deploy-health-check-intervals-2073
title: "deploy: health checks probe fast only while a container starts, then every 30 s (issue #2073)"
status: open
roadmap_item: null
issue: 2073
branch: claude/project-thread-g1lrth
created: 2026-12-26
updated: 2026-12-26
---

## Intent
The production stack that `softure-deploy init` writes stops spending a large, permanent share of a small server's CPU
on container health checks: the checks stay fast while a container starts, so `docker compose up --wait` waits as
before, and run rarely once the container is healthy.

## Context
- Issue #2073 (bug, `pkg: deploy`): on a shared 2 vCPU server the worker's health check (`node worker.mjs --health`
  every 10 s, a new Node.js process each time) took 47 to 60 % of each worker container's CPU; Postgres runs
  `pg_isready` through a shell every 2 s.

## Scope
- In: the health checks of init's compose file (worker, Postgres) and Dockerfile (app): `start_interval` 2 s during a
  `start_period`, a 30 s `interval` afterwards; tests on the generated files; e2e app regenerated; README (Docker
  Engine 25 for `start_interval`), CHANGELOG with what an existing app copies; release of `@softure-ai/deploy`.
- Out: the worker image's own Dockerfile (`HEALTHCHECK NONE`, the compose check replaces it); the jobs heartbeat age
  limit (unchanged, see research); apps' own files.

## Notes
- frame skipped: the issue names the problem, the measurement and the asks.
