---
change_id: pwa-instant-reopen
title: "pwa: the installed app opens at once from its kept page, plus the worker options an adopting app's own worker needed"
status: archived
roadmap_item: null
issue: null
branch: claude/pwa-instant-reopen
created: 2026-12-09
updated: 2026-12-09
archived_at: 2026-12-09
---

## Intent

An adopting app runs its own service worker next to the package's, because the package lacked what it needed. Its
latest addition made the installed app open at once: the worker answers an opening from the page kept at the last one
and the page refreshes its data in place (first paint 3.1 s → 0.09 s on a slow network). The owner wants every PWA
optimisation of that app in the package, so other apps get it and the app can drop its own worker.

## Context

- The app's worker differs from the package's in five places: the kept-page-first opening of the installed app (with a
  `Server-Timing` mark and an `installed-app` message), the lazy chunks and worker files kept at install, a worker
  that answers only its shell's paths (the app's data reads and refresh requests go to the network untouched), a tile
  host whose tiles and TileJSON share one folder, and the page-side refresh watcher.
- Everything else (offline page, start page, kept pages, silent-network bounds, kept files, tile keys without the build
  segment) the package already has.

## Constraints

- Every new option is off by default: an app on 0.6.0 sees no change.
- The worker stays one self-contained function (no imports); the page side stays framework free with a React hook.
- Cache names match the app's (`<app>-device`, key `/~device/installed-app`), so a phone keeps its installed-app note.

## Notes

- Requested by the owner through an adopting app (move the PWA optimisations into the shared package).
- Frame skipped: the problem and its fix were measured in production in the adopting app; this change only moves them.

## Done
`openInstalledAppFromKeptPage`, `keepLazyChunks`, `assetPrefixes` and `extraOrigins[].pathPattern` in the worker's
options; `useKeptPageRefresh` with `watchKeptPageRefresh`, `takeKeptNavigation`, `announceInstalledApp` in
`@softure-ai/pwa/react`; `KEPT_PAGE_TIMING` and `INSTALLED_APP_MESSAGE` in `@softure-ai/pwa`. Tests, README,
CHANGELOG; released as pwa 0.7.0.
