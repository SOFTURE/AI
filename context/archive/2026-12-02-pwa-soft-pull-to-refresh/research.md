# Research: pwa-soft-pull-to-refresh

## Today
- `modules/pwa/src/react/use-pull-to-refresh.ts`: `onRefresh` defaults to `reloadPage` (`window.location.reload()`);
  the options are read once, on mount (`initialOptions` ref), so `onRefresh` must be stable or read through a ref.
- `modules/pwa/src/react/pull-to-refresh.ts`: `refresh()` sets `refreshing`, awaits `onRefresh()`, sends a failure to
  `onError`, then returns to idle. A promise that never settles would leave the chip spinning.
- The theme's `PullToRefresh` (`themes/theme-notion/src/notion/PullToRefresh.tsx`) only reads `phase`, `distance`,
  `thresholdPx`: nothing to change there.
- The full-screen loader the owner sees is the document reload: the app's launch screen and loading UI run again.
  `router.refresh()` keeps the current UI on screen while the server components are re-read.

## How to know a refresh finished
- `useTransition()`: `isPending` turns true at once (urgent render) and false when the transition's work, including
  the router's new payload, has committed. A promise that resolves on the commit where `isPending` is false again
  settles exactly when the page shows the new data.
- A refresh that throws inside the transition must reject the promise (so `onError` sees it) instead of hanging.
- Unmount while pending must settle the promise, or the gesture keeps a dangling await.

## Reuse
- Nothing in `@softure-ai/*` wraps a refresh in a transition; `useServiceWorkerUpdate` reloads for a new build, which
  stays the update prompt's job (a soft refresh does not pick up a new build).
