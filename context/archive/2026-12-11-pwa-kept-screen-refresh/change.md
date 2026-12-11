---
change_id: pwa-kept-screen-refresh
title: "pwa: a screen the router shows from its kept copy refreshes itself in place once the copy is old"
status: archived
roadmap_item: null
issue: null
branch: claude/pwa-kept-screen-refresh
created: 2026-12-11
updated: 2026-12-11
archived_at: 2026-12-11
---

## Intent

An adopting app on a far, slow link keeps its visited screens in Next's client router cache for a few minutes
(`experimental.staleTimes.dynamic`), so going back to a screen shows it at once instead of waiting a round trip and a
server render. The router has no stale-while-revalidate: within the stale time it shows the kept copy and asks
nothing, so a copy kept for minutes can show data changed elsewhere (another device, a background worker). The app
needs a screen shown from a copy older than about 30 s to re-read its data in place (`router.refresh()`, the copy
stays on screen until the new render arrives), measured without trusting the clocks of the phone and the server.

## Context

- `useKeptPageRefresh` (`modules/pwa/src/react/use-kept-page-refresh.ts`) covers the document the service worker drew
  from its kept copy: it runs once per document in the root layout, which stays mounted while the user moves between
  screens, so it never sees a screen the router restored.
- A screen restored from the router's cache mounts its components again (or reveals them), so a hook in the screen
  sees each showing; the screen's render time comes from the server (`Date.now()` in a server component).

## Constraints

- Framework free in its core (`watchKeptScreenRefresh` with injectable clock, document and online state), a thin hook
  for React, like `watchKeptPageRefresh`.
- Clock skew between the device and the server must not trigger refreshes: the age is the device's time since the
  render minus the smallest device-minus-server gap the tab has seen.
- Offline or hidden: nothing. One render is refreshed at most once (a refresh that fails never loops).
- Without the hook nothing changes for an app.
