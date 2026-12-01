---
change_id: pwa-pull-to-refresh
title: "pwa + theme-notion: pull down to refresh in the installed app"
status: archived
roadmap_item: null
issue: null
branch: claude/pwa-pull-to-refresh
created: 2026-12-01
updated: 2026-12-01
archived_at: 2026-12-01
---

## Intent
An app installed from the home screen runs in `display-mode: standalone`, where the browser has no pull-to-refresh of
its own, so a user on a phone or tablet cannot reload the page with the gesture they know. `@softure-ai/pwa/react`
gains the gesture (`watchPullToRefresh`, `usePullToRefresh`) and theme-notion gains its indicator (`PullToRefresh`),
the same split as `useServiceWorkerUpdate` and `UpdatePrompt`. Asked by an adopting app's owner who uses the panel as
an installed app on a tablet.

## Context
`@softure-ai/pwa/react` already knows whether it runs as the installed app (`isInstalledApp`). Nothing in the package
or the theme reacts to a pull at the top of the page.

## Scope
- pwa: a framework-free controller over touch events (`watchPullToRefresh`) and the hook on top of it
  (`usePullToRefresh`): starts only with one finger at the top of the page, outside a scrolled container, a dialog or
  a scroll-locked page; a horizontal or upward move gives up; the distance follows the finger with resistance and a
  cap; a release past the threshold refreshes (`location.reload()` by default, or the app's `onRefresh`). On by
  default only in the installed app. English copy in `pwaMessages.en.pullToRefresh`.
- theme-notion: `PullToRefresh`, the indicator at the top edge inside the safe-area inset: a round chip that slides
  down with the finger, a refresh icon that turns with the pull and takes the primary colour when a release would
  refresh, spinning while refreshing, a polite status
  for screen readers.
- Tests, README, CHANGELOG `Unreleased` of both packages, gallery cases.
- Out of scope: a pull inside an inner scroll container (a list in a panel); the browser's own pull in a tab.

## Decisions (auto)
- Recorded in `plan.md`.

## Notes
- frame skipped: the gap is plain (standalone mode drops the browser's gesture) and the ask names the fix.
- Archived 2026-12-01: the gesture ships in pwa and the indicator in theme-notion, with tests, gallery and baselines.

## Done
`usePullToRefresh` / `watchPullToRefresh` in `@softure-ai/pwa/react`: in the installed app a one-finger pull down
from the top of the page shows the theme's `PullToRefresh` chip and, released past 72 px, reloads the page (or calls
the app's `onRefresh`); dialogs, scroll-locked pages, scrolled containers and parts marked off are left alone, a
browser tab keeps the browser's gesture. Rides the next pwa and theme-notion releases (minor).
