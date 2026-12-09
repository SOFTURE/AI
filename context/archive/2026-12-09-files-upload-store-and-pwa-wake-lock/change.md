---
change_id: files-upload-store-and-pwa-wake-lock
title: "files and pwa: an upload list that survives a reload of the page, and a screen wake lock while it sends"
status: archived
roadmap_item: null
issue: null
branch: claude/files-upload-store-and-pwa-wake-lock
created: 2026-12-09
updated: 2026-12-09
archived_at: 2026-12-09
---

## Intent

An adopting app uploads batches of large phone videos from an installed web app on an iPhone. iOS freezes the page
when the screen locks and kills it after a while in the background; the upload list lives only in the page's memory,
so after a reload the owner has to pick every file again. Safari has no Background Fetch or Background Sync, so the
upload cannot go on with the screen off. Two generic pieces make it bearable:

1. `@softure-ai/files/client`: a store that keeps the files of an upload list and their sessions in IndexedDB, so a
   page that was reloaded or killed resumes the list without picking the files again.
2. `@softure-ai/pwa/react`: a screen wake lock held while a long task runs, so the screen does not lock by itself
   while the phone lies on the table.

## Context

- `createUploadQueue` keeps its list in memory; `sendUpload` already resumes a session from its `HEAD`.
- The Screen Wake Lock API is in Safari since 16.4 (home-screen apps since 18.4) and in Chrome; it is released when the
  page is hidden and has to be requested again when it is shown.

## Constraints

- Both are opt-in additions: nothing changes for an app that does not call them.
- The store never throws: a browser without IndexedDB, a full quota or a broken database answers `false` or an empty
  list, so the upload still runs, only without persistence.
- The store's database is registered for `clearDeviceData` by the app (the README says how), not by the package.

## Notes

- Requested by the owner through an adopting app (uploads from a phone should not have to be picked again).
- Frame skipped: the cause (an in-memory list lost on reload) and the platform limit (no background execution on iOS)
  were checked in the adopting app's production logs and the browsers' feature tables.

## Done

- files 0.7.0 (`createUploadStore`) and pwa 0.8.0 (`useScreenWakeLock`); released by auto-release after the merge.
