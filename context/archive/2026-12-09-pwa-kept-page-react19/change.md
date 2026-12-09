---
change_id: pwa-kept-page-react19
title: "pwa: keep whole React 19 pages, keep the images a kept page draws, take build files from the HTTP cache at install"
status: archived
roadmap_item: null
issue: null
branch: claude/pwa-kept-page-react19
created: 2026-12-09
updated: 2026-12-09
archived_at: 2026-12-09
---

## Intent

The first adopting app that switched to the package's worker (0.7.0) failed three end-to-end tests: the start page was
not kept at install, the installed app did not open from its kept page, and a cold start on a silent network took
15 s instead of 7 s. The worker must keep what the app's own worker kept.

## Context

- React 19 writes `$RX=function(…)` with its stylesheet runtime (`$RR`) on whole pages; `isCompletePage` treated any
  `$RX` definition as a failed boundary, so no streamed page with stylesheets was ever kept. Measured on the app's start
  page: the definition is there, no call.
- The app's loading screen draws its logo with `<img src="/pwa/icons/icon-192.png">`; install kept only scripts, styles
  and icons named by links, so a silent network held the page's load for `assetTimeoutMs` (10 s).
- Install fetched every asset with `cache: "reload"`, downloading the page's hashed files a second time on a first visit.

## Constraints

- A failed boundary (`$RX("B:0", …)`) and a sign-in redirect stay unkept.
- No new option: the fixes are the behaviour the README already promises.

## Notes

- Research skipped: the cause was measured in the adopting app's e2e run and on its rendered start page.
- Frame skipped: a bug fix with its cause measured.

## Done
Only a `$RX("` call marks a failed boundary; install keeps same-origin `<img src>` and takes `staticPrefixes` files
from the HTTP cache. Tests in `tests/service-worker.test.ts`; README, CHANGELOG; released as pwa 0.7.1.
