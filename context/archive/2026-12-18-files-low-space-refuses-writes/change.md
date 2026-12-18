---
change_id: files-low-space-refuses-writes
title: "files: low free space refuses writes instead of failing the health check"
status: archived
roadmap_item: null
branch: claude/files-low-space-refuses-writes
created: 2026-12-18
updated: 2026-12-18
archived_at: 2026-12-18
---

## Intent
A full disk never takes an app's reads down: under `health.minFreeBytes` free the files health check stays healthy,
and new saves and uploads are refused with `files.storage_full` before they write anything.

## Context
- An adopting app's data volume filled up while a long job wrote to it. `checkFilesHealth` answered
  `files.storage_low_space`, `GET /api/health` answered 503, the container went unhealthy and its reverse proxy
  (which routes only to healthy containers) answered 502 to every request, status reads of the running job included.
- The app already refuses its own heavy work on low room; the package's own writes (`saveFile`, `createUpload`) had no
  such guard, so the health check was the only brake.

## Scope
- In: option `health.lowSpace` (`"refuse-writes"` default, `"unhealthy"`); the write guard in `saveFile` and
  `createUpload`; tests; README; CHANGELOG; release.
- Out: chunk writes of an open upload (the `507` path of 0.13.0 stays); the archive storage; the S3 driver (no free
  size).

## Notes
- frame skipped: the incident names the gap and the wanted shape (refuse writes, keep reads).

## Done
- Under the floor the health check passes by default and fails only with `lowSpace: "unhealthy"`; `saveFile` and
  `createUpload` answer `files.storage_full` and write nothing; at room they work as before.
- Released as `@softure-ai/files` 0.14.2.
