---
change_id: files-parallel-chunks-on-slow-links
title: "files: send chunks in parallel and retry cut requests, for phones on links with a long round trip"
status: archived
roadmap_item: null
issue: null
branch: claude/files-parallel-chunks-on-slow-links
created: 2026-12-10
updated: 2026-12-10
archived_at: 2026-12-10
---

## Intent

An adopting app uploads phone videos over 5G and hotel WiFi from the far side of the world (round trip 250-620 ms).
Its proxy logs show each 4 MiB chunk arriving at 20-65 KB/s and cut by the shared proxy's 60 s read timeout, then sent
again from the start, so uploads barely move while a multi-connection speed test shows tens of Mbps. One request at a
time is window-limited on such a link. `sendUpload` should send several chunks at once and send a cut request again
after a short wait, so an app can fill the link and ride out a dropped request.

## Context

- `sendUpload` (`modules/files/src/client/send-upload.ts`) sends the missing chunks one by one, and answers
  `files.network` at the first cut request. It must stay self-contained: the upload page inlines its source.
- `writeUploadChunk` already records parallel chunks of one session in one statement, so the server needs no change.
- The adopting app carries its own retry loop around a copy of the sender; with retries in the package it drops it.

## Constraints

- Opt-in: without the new options a send is exactly as before (one chunk at a time, in order, no retry).
- No helper outside the function body; only browser globals (`AbortController`, `setTimeout`).

## Notes

- Frame skipped: the cause was measured in the adopting app's proxy access log (499/502 after 60 s with 1.2-4 MB of
  4 MiB received) and the server already accepts parallel chunks.
- Research skipped: the whole surface is one function and its callers (`upload-queue.ts`, `upload-page.ts`), read in
  full.

## Done

- files 0.8.0 (`sendUpload` `concurrency` and `retryDelaysMs`); released by auto-release after the merge.
