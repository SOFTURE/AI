---
change_id: files-upload-store-sessions-and-timeout
title: "files: a restored upload stays readable after its session is stored, and sendUpload gives up an unanswered request"
status: archived
roadmap_item: null
issue: null
branch: claude/files-upload-store-sessions-and-timeout
created: 2026-12-10
updated: 2026-12-10
archived_at: 2026-12-10
---

## Intent

An adopting app's phone upload stopped for good after the owner left the installed app for a moment: the edge log shows
six chunk PUTs closed by the client, then the owner back on the page and not one more request, with 0 of 108 chunks
held. A request the suspended page left in flight never settled, and `sendUpload` waits for every request without a
limit, so the send and the upload list queued behind it hung. A request unanswered past a limit must count as a network
cut and go again.

A second look at the edge log: every upload that stalled was a file restored from the upload store that then got a
new session (the second file of a list, after the first finished): its PUTs were cancelled by the client before any
byte reached the origin (`499`, origin time 0), retries too. The first file after a page load, which kept its session,
always went through. `setSession` wrote the whole record again (blob included), and Safari drops the backing file of a
blob already read from that record.

## Context

- `sendUpload` (0.8.0) retries a failed fetch, `408`, `429`, `5xx` after `retryDelaysMs`; a fetch that never settles is
  none of these.
- `startSlowLink` (0.9.0) reproduces the phone's link on a real socket, but has no request that stays unanswered.

## Constraints

- `sendUpload` stays self-contained (the upload page inlines its source).
- No option, no change: an app without `requestTimeoutMs` sends as before.
- The store's database moves to version 2 without losing what version 1 holds (lists made before the upgrade resume).

## Notes

- Frame and research skipped: the failure is read from the production edge log and database (client-closed PUTs, no
  request after the page came back, 0 chunks held), and `sendUpload` is one file read in full.

## Done

- files 0.10.0 (sessions beside the files in the upload store, `requestTimeoutMs`, `startSlowLink` `stallPuts`); released by auto-release after the merge.
