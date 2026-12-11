---
change_id: pwa-kept-page-open-client
title: "pwa: a navigation from an open page of the app skips the kept page, so a new build replaces the old one (issue #1725)"
status: archived
roadmap_item: null
issue: 1725
branch: claude/project-thread-1z1efm
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

With `openInstalledAppFromKeptPage: true`, the first opening of the installed app after a deploy shows the page the
worker kept, which is the older build. `useKeptPageRefresh` calls `router.refresh()`; Next.js sees another build in the
RSC answer and loads the page anew with a hard navigation. The worker takes that navigation for an opening and answers
it from the same kept page, so the old build stays on screen, every Server Action answers `409` (action ids change per
build) and the page's own requests are cut off (`499`). Only an opening of the app (icon, link from elsewhere, address)
should be answered from the kept page; a navigation an open page of the app starts must go to the network first.

## Context

- Issue #1725 (labels: `status: in progress`), found in an adopting app on Next.js 16.4 with `@softure-ai/pwa` 0.8.0:
  pairs of `POST /<page> 409` after each deploy, next to `499`s; reproduced locally with two builds.
- `modules/pwa/src/worker/service-worker.ts` `navigate()`: the kept page answers when the request is not a reload
  (`isReload` reads only the cache mode) on an installed-app device.
- The issue proposes three options: a page-side build check before the refresh, a worker that lets a navigation from
  an open client skip the kept page, and a note on `createVersionRoute` under a static prefix.

## Constraints

- The instant opening from the icon stays as it is (first paint from the kept page).
- The worker function imports nothing and runs in Node tests with a fake scope.
- Offline and silent-network navigations keep their fallbacks (kept page after `navigationTimeoutMs`, offline page).

## Notes

- Archived 2026-12-11: the worker answers only an opening of the installed app from the kept page; a navigation an open page of the app started goes to the network first, so a new build replaces the old one after a deploy.
