---
change_id: files-picked-item-progress
title: "savePickedMediaItem reports how far an item's download got"
status: archived
archived_at: 2026-12-21
roadmap_item: null
branch: claude/files-picked-item-progress
created: 2026-12-21
updated: 2026-12-21
---

## Intent
An adopting app downloads videos picked in Google Photos on the server; a long video takes tens of seconds and the
app can only say "downloading". The owner wants a progress bar like the one of a direct upload, so the package must
tell the caller how many bytes arrived and how many Google announced.

## Context
- `modules/files/src/server/photos-picker-save.ts`: `savePickedMediaItem` streams the answer's body into `saveFile`.

## Constraints
- Optional and additive: a caller without `onProgress` sees no change. Released as a patch (0.14.4) so the
  repository's `^0.14.1` dependents keep resolving it.
- The package reports every chunk; throttling what is stored is the caller's.

## Notes
- Research and frame skipped: one optional callback on one function, its body already a stream.

## Decisions (auto)
- `totalBytes` from `content-length`, null when missing or not a whole safe number (Google's transcode may stream).
- A throwing listener stops the download (the error propagates like a storage failure; `saveFile` keeps nothing).
