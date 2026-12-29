---
change_id: db-pool-keeps-connections
title: "db: a Postgres pool can keep its connections through the quiet between requests"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-1xznke
created: 2026-12-29
updated: 2026-12-29
archived_at: 2026-12-29
---

## Intent
An app whose requests come further apart than ten seconds can tell `createDatabase` (and so `getSharedDatabase`) to
keep the pool's connections: how long an idle one lives and how many never close.

## Context
- An adopting app's assistant tools answer in about 0.1 s in its local benchmark and in 0.5 s at the median in
  production. Its traces show the cause the benchmark could not: `createDatabase` builds the pool with `max` only, so
  node-postgres closes every connection after ten idle seconds (`idleTimeoutMillis`, default 10 000). The app's calls
  come 10 to 120 seconds apart, so nearly every one opens its connections again (a TCP connect, a backend process
  and a SCRAM exchange each), and a read that starts ten statements at once opens ten.
- Production, read only: the pool's connection count was 0 before a pair of calls; the first statement started
  118 ms into the request (9 to 20 ms on a warm pool) and the token read of the second request took 371 ms waiting
  for a connection of its own.
- Locally (production build, Postgres with SCRAM on the same machine): a tool that sends 21 statements took 52 ms
  back to back and 94 ms after 12 idle seconds, with 0 server connections before each idle call; with the pool kept
  (`min: 2`, `idleTimeoutMillis: 600 000`) 59 ms after the same quiet, with 9 connections kept.
- The only way to set this today is the app's own `pg.Pool` through `database.handle`, which makes the app carry the
  scheme switch, the error listener and the memo `createDatabase` already has.

## Constraints
- Defaults unchanged: an app that names neither option gets the pool it has today.
- No new dependency; `pg` stays a peer at `^8.11.0` (`min` needs pg 8.16, an older pg ignores it: documented).
- Patch release: 0.1.25.

## Notes
- `frame` skipped: the cause is measured (Context) and the change adds two pass-through options.
