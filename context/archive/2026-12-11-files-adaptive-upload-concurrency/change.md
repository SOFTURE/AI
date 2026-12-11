---
change_id: files-adaptive-upload-concurrency
title: "files: sendUpload lets the chunks in flight follow a thin link"
status: archived
roadmap_item: null
issue: null
branch: claude/files-adaptive-concurrency
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app sends phone clips six chunks at a time. On a thin uplink (a phone abroad behind a VPN) the edge log
shows runs of PUTs closed by the client before their body arrived and almost none delivered, for hours, while the same
link carried 80-105 chunks a minute when it was better. Six requests share the link's bandwidth, so none of them
arrives within the proxy's read timeout: every one is cut, retried together, and cut again. The send must lower the
chunks in flight when the link chokes and raise them again when it recovers.

## Context

- `sendUpload` (`modules/files/src/client/send-upload.ts`) runs `concurrency` fixed lanes; the first request that
  outlasts its retries stops the send.
- `startSlowLink` limits each body's rate on its own, so it cannot show requests competing for one uplink.

## Constraints

- `sendUpload` stays self-contained (the upload page inlines its source).
- Without the new options a send behaves exactly as before.

## Notes

- Frame and research skipped: the failure is read from the production edge log, and the change is one function plus
  the test link.

## Done

- `adaptConcurrency`, `startConcurrency`, `onConcurrency` in `sendUpload`; `linkBytesPerSecond` in `startSlowLink`;
  0.11.0.
