---
change_id: pwa-write-queue
title: "pwa: a queue for writes made offline, sent once when the network returns (issue #1772)"
status: archived
archived_at: 2026-12-12
roadmap_item: null
issue: 1772
branch: claude/project-thread-19hq6h
created: 2026-12-12
updated: 2026-12-12
---

## Intent

An adopting app lets a phone add a record without a network (a quick expense entry while travelling). `@softure-ai/pwa`
keeps pages readable offline but has nothing for writes, so the app built its own queue. The package gets a small
outbox in `@softure-ai/pwa/react`: the app enqueues a payload, and the queue sends it once the page is open and online,
exactly once, also with two tabs open.

## Context

- Issue #1772 (labels `enhancement`, `pkg: pwa`), found while adopting pwa in an adopting app, which built the same
  thing in about 150 lines.
- `useIsOnline` (`modules/pwa/src/react/use-is-online.ts`) gives the online state; the install offer keeps a flag in
  `localStorage` and survives a blocked storage (`install-offer-storage.ts`).
- Background Sync is not needed (iOS has none): sending while the page is open and online is enough.

## Constraints

- An entry added offline is sent exactly once after the network returns, also with two tabs open.
- A refused entry is never re-sent on its own; it waits for `retry` or `drop`.
- A broken `localStorage` does not throw into the page (memory fallback).
- Framework-free core with every browser dependency injectable, a thin React hook, like the other `react` pieces.
- Additive: an app without the hook sees no change.

## Done

- `useWriteQueue({ name, send })` and the framework-free `createWriteQueue` in `@softure-ai/pwa/react`: writes kept in
  `localStorage` (`<name>:pwa-write-queue`, memory fallback), sent on mount, on reconnect and after `enqueue` when
  online, one at a time under a Web Lock across tabs, each with a client-made idempotency key; refused entries wait for
  `retry` or `drop`. README and CHANGELOG; version 0.11.0 (no package depends on pwa). Closes #1772.

## Notes

- Archived 2026-12-12: the offline write queue ships in `@softure-ai/pwa` 0.11.0.
