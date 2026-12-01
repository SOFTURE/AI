# Implementation review: pwa-pull-to-refresh

Verdict: approve. The diff matches the plan: `watchPullToRefresh`, `usePullToRefresh`, `isPullBlocked` and the pure
helpers in `@softure-ai/pwa/react`, `pwaMessages.en.pullToRefresh`, and `PullToRefresh` in theme-notion, with tests,
gallery cases and baselines, parity fixture, READMEs and CHANGELOG `Unreleased` entries for both packages.
- `preventDefault()` runs only after the slop and only for a downward pull, and only when the event is cancelable;
  the passive options of the other listeners are asserted.
- A refresh that rejects is reported (`onError`, `console.error` by default) and the indicator goes back to idle;
  nothing is swallowed. `stop()` silences a refresh still in flight.
- The hook's `isEnabled` is the only option read on every render; it removes the listeners and resets to idle when it
  turns off (tested). The server render is idle.
- One deviation from the plan, recorded in Decisions: the icon is a refresh icon turned by the pull instead of an
  arrow turned 180°.
- The indicator's root is a zero-height strip (the chip starts above the edge); the gallery cases wait for the chip.
No Polish outside dictionaries, no new dependency, no change for existing callers.
