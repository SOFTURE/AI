---
change_id: theme-notion-back-closes-dialog
title: "theme-notion: the back gesture closes the open dialog or sheet first, not the page"
status: archived
roadmap_item: null
issue: 2032
branch: claude/theme-notion-back-closes-dialog
created: 2026-12-25
updated: 2026-12-25
archived_at: 2026-12-25
---

## Intent
On a phone the system back gesture (an installed PWA on iOS, Android's back button) closes the top open `Dialog`,
`Sheet` or `AlertDialog` and leaves the page where it is; the next back leaves the page. Nested windows close one at a
time, and closing a window any other way leaves no extra back step behind (#2032).

## Context
- Found in an adopting app: on an iPhone with the app installed, back on an open edit window left the whole page.
- The three roots wrap Radix's `Dialog.Root` and `AlertDialog.Root`; every window of every adopting app goes through
  them, so the behaviour belongs in the roots, not in each app.
- An adopting app already keeps its own history entry for one non-modal side sheet (its URL carries the open item);
  that window needs an opt-out.

## Scope
- `src/lib/back-layers.ts`: one stack of open windows per page, one history entry per window, a single `popstate`
  listener; `useCloseOnBack`.
- `Dialog`, `Sheet`, `AlertDialog` roots: `closeOnBack` (default `true`), controlled and uncontrolled `open`.
- Tests, README, CHANGELOG, version 0.65.0.
- Out of scope: popovers, menus, selects and tooltips (they are not windows; Escape and a tap outside close them).

## Decisions (auto)
- On by default: the issue asks for every window; `closeOnBack={false}` opts one out.
- The entry keeps the current URL and spreads the current `history.state` (a router's own keys survive), adding one
  key with the window's token.
- Closing a window another way goes back over its entry only when that entry is still the current one; after a route
  change (the entry is no longer current) nothing is undone.
- History operations are serialised: while a `go()` is in flight, later pushes and goes wait for its `popstate`.

## Notes
- research and frame skipped: the cause is plain (the roots keep no history entry), the fix mirrors how native apps
  treat back, and the adopting app's own details entry shows the history approach works with the Next.js router.

## Done
`Dialog`, `Sheet` and `AlertDialog` own one history entry per open window (`src/lib/back-layers.ts`): back closes the
top window first, nested ones one at a time; a window closed another way goes back over its entry; a route change is
never undone; `closeOnBack={false}` opts out; `useAfterWindowClose()` runs a navigation after the window's own back. 0.65.0. Checked in Chromium under StrictMode.
