# Implementation review: pwa-soft-pull-to-refresh

Verdict: approve. One new hook, `useTransitionRefresh`, as planned: stable callback (the latest `refresh` read through a
ref), a promise per call resolved on the commit where the transition is no longer pending, a throw rejected (a
non-`Error` wrapped with the thrown value in the message), an unmount resolving what still waits. The tests use
React's real transitions and `use()` with Suspense: the old data stays on screen while the promise is pending and the
fallback never shows; two calls both settle; together with `usePullToRefresh` the phase is `refreshing` until the new
data commits and `location.reload()` is never called. `usePullToRefresh`'s default is untouched (its 0.5.0 suite is
green). README §4 and §10 and CHANGELOG `Unreleased` describe it. New API, so a minor release fits.
