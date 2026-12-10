---
change_id: files-slow-link-for-tests
title: "files: a slow, far-away link for upload tests (startSlowLink)"
status: archived
roadmap_item: null
issue: null
branch: claude/files-slow-link-tests
created: 2026-12-10
updated: 2026-12-10
archived_at: 2026-12-10
---

## Intent

An adopting app's phone uploads failed on a distant mobile network: chunks cut by a reverse proxy's 60 s read timeout,
connections dropped, the page suspended midway. Its owner wants the upload mechanism tested properly over such a link,
so the failure cannot come back unnoticed. The package should ship a test link that reproduces those conditions on a
real socket and test `sendUpload` over it, and apps should be able to test their own senders with it.

## Context

- `sendUpload` (0.8.0) sends chunks in parallel and retries cut requests; its tests so far call the route in-process,
  with no socket, no rate, no timeout.
- `@softure-ai/files/testing` already ships test doubles (`createFakeS3`, link checks).

## Constraints

- Test-only code in `/testing`; nothing in the server or client changes.
- Time scaled down (a 1 s read timeout for 60 s) so the suite stays fast; the ratio chunk time / timeout is what matters.

## Notes

- Frame and research skipped: the conditions were measured in the earlier change (proxy log: 20-65 KB/s, 502 at 60 s,
  client aborts), and the surface is `sendUpload` and `serveUpload`, read in full there.

## Done

- files 0.9.0 (`startSlowLink`); released by auto-release after the merge.
