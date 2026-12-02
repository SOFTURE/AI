---
change_id: pwa-soft-pull-to-refresh
title: "pwa: a soft pull to refresh that re-reads the page's data in place (useTransitionRefresh)"
status: archived
roadmap_item: null
issue: null
branch: claude/pwa-soft-pull-to-refresh
created: 2026-12-02
updated: 2026-12-02
archived_at: 2026-12-02
---

## Intent

An adopting app wired `usePullToRefresh()` with its default `location.reload()`. In the installed app the release
reloads the whole document: the page goes blank, the app's launch screen shows over the whole screen and the page
loads again. The owner expects what a native app does: the data of the page is read again in place while the chip
spins, and the page stays on screen. A Next.js app already has that refresh (`router.refresh()`), but it returns
nothing, so the indicator cannot tell when the new data has landed.

## Context

- `usePullToRefresh({ onRefresh })` (0.5.0) holds the `refreshing` phase until a promise returned by `onRefresh`
  settles; a failure goes to `onError`.
- `router.refresh()` (Next.js App Router) re-renders the server components of the current route and keeps the client
  state; called in a React transition, the transition stays pending until the new payload has rendered.
- Another adopting app refreshes its mobile panel the same way: `startTransition(() => router.refresh())`.

## Constraints

- `usePullToRefresh()` without options behaves exactly as in 0.5.0 (`location.reload()`).
- Framework free in `@softure-ai/pwa/react`: the hook takes the refresh function, it does not import `next/navigation`.
- Package-level tests with React's real transitions (happy-dom), no network.

## Notes

- Requested by an adopting app (pull to refresh reloads the whole page with a full-screen loader).

## Done
`useTransitionRefresh(refresh)` in `@softure-ai/pwa/react`: a stable `() => Promise<void>` for
`usePullToRefresh({ onRefresh })` that refreshes in a transition and settles when the new data has committed. Tests,
README, CHANGELOG `Unreleased`. An adopting Next.js app passes `useTransitionRefresh(() => router.refresh())`.
