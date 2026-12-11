---
change_id: files-photos-picker
title: "files: a Google Photos Picker client that saves picked items"
status: archived
roadmap_item: null
issue: null
branch: claude/files-photos-picker
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app lets its user pick clips in Google Photos and wants the server to fetch them straight from Google, so a
phone on a weak uplink never sends the bytes itself. Since 2025-04-01 only the Photos Picker API hands an app the items
a user chooses. The session, the polling, the paged listing and the authorized, streamed download into storage are
generic, so they belong in `@softure-ai/files` next to `saveFileFromUrl`, with a fake for the apps' tests.

## Context

- Google's flow: `sessions.create` gives a `pickerUri` (new tab, `/autoclose`), the app polls `sessions.get` at its
  `pollingConfig` until `mediaItemsSet`, `mediaItems.list?sessionId=` (paged) gives each item's `baseUrl`, the bytes
  are a GET of `baseUrl=dv` (a video, once `processingStatus` is `READY`) or `baseUrl=d` (a photo) with the bearer
  token; a base URL lives 60 minutes; a session holds at most 2000 items.
- `saveFileFromUrl` (`modules/files/src/server/save-from-url.ts`) streams a public URL through the SSRF guard, which
  sends no headers; a bearer token needs its own path that sends it only to Google's media hosts.
- The OAuth token is kept by `@softure-ai/connections` (`getAccessToken`); this package only takes it.

## Constraints

- Additive: no existing export changes.
- The token never reaches a host outside `*.googleusercontent.com` (https), redirects included.
- No test calls Google: a fake Picker in `@softure-ai/files/testing`.

## Notes

- Frame and research skipped: the API shape is Google's documented one (links in the README) and the package already
  has the save path; the change adds a client beside it.

## Done

- `createPickerSession`, `getPickerSession`, `listPickedMediaItems`, `deletePickerSession`, `savePickedMediaItem`,
  `FilesPickerErrorCode` with copy, `createFakePhotosPicker`; 0.12.0.
