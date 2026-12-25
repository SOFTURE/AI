---
change_id: core-task-pool
title: "core: a worker-thread task pool with timeout, per-owner fairness and state affinity (issue #2048)"
status: plan_reviewed
roadmap_item: null
issue: 2048
branch: claude/project-thread-qh11ru
created: 2026-12-25
updated: 2026-12-25
archived_at: null
---

## Intent
A Node app moves CPU-heavy computations off the request thread with one package helper instead of its own pool.
`@softure-ai/core/tasks` offers `createTaskPool` (a small `worker_threads` pool, or the same tasks in-process when no
worker script is given) and `serveTasks` for the worker script. The pool terminates a task past its timeout, keeps one
owner from holding every worker or flooding the queue, sends a task to the worker that already holds its state, and
reports each task through a tracing hook. Pages and health checks keep answering while a long task runs.

## Context
- Issue #2048 (labels: enhancement, pkg: core), from an adopting app whose 40-second tool call held every request.
- `@softure-ai/core` depends only on zod; its `.`, `./next` and `./og` entries must stay Workers-safe
  (`tests/repo/workers-entries.test.ts`), so the pool is a new Node-only entry.
- #2046 (core: `contentHash`, state cache) runs in parallel in another thread; it touches `memoize.ts` and the root
  index, this change only adds `src/tasks/` and an export entry.

## Constraints
- Owns `foundation/core/src/tasks/`, `foundation/core/tests/task-pool-2048*`, the `./tasks` export, README and
  CHANGELOG entries for the pool.
- No new runtime dependency in core; no OpenTelemetry import (a hook the app wires to its tracer).

## Notes
- frame skipped: the issue states the problem, the API and the rules to enforce.
