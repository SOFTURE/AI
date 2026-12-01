# Plan: pwa-pull-to-refresh

## Approach
- `modules/pwa/src/react/pull-to-refresh.ts`: `PULL_THRESHOLD_PX` (72), `PULL_MAX_PX` (120), `PULL_RESISTANCE` (0.5),
  `getPullDistance(dy, options)`, `isPullBlocked(target, doc)` and `watchPullToRefresh(options)` → `stop()`; the
  phases `idle | pulling | ready | refreshing` reach the caller through `onChange({ phase, distance })`.
- `modules/pwa/src/react/use-pull-to-refresh.ts`: `usePullToRefresh({ isEnabled?, onRefresh?, thresholdPx? })` →
  `{ phase, distance, thresholdPx }`; `isEnabled` defaults to `isInstalledApp()` read in an effect (off on the server
  and in a browser tab); `onRefresh` defaults to `location.reload()`.
- `pwaMessages.en.pullToRefresh`: `pull`, `release`, `refreshing`.
- `themes/theme-notion/src/notion/PullToRefresh.tsx`: draws nothing while idle; otherwise a fixed, pointer-less root
  at the top inside `safe-area-inset-top`, a round `bg-popover` chip moved by `distance` (inline transform, the one
  dynamic value), an `ArrowDown` that turns 180° in `ready`, the theme's `Spinner` in `refreshing`, a polite `status`
  whose text is the copy of the phase.

## Phases
### Phase 1: the gesture in pwa (TDD)
- Tests first: `modules/pwa/tests/pull-to-refresh.test.ts(x)` in happy-dom with synthetic touch events: start at top
  only, one finger only, not inside a scrolled ancestor / dialog / scroll-locked body / `data-pull-to-refresh="off"`,
  slop, upward and sideways moves give up, resistance and cap, `preventDefault` only while pulling, release below and
  past the threshold, `touchcancel`, a second gesture ignored while refreshing, an async `onRefresh` back to idle, a
  failing `onRefresh` reported through `onError` and back to idle, `stop()` removes the listeners; the hook's default
  enabled state (tab vs installed), server render, default reload.
- Done when: `npx vitest run modules/pwa` passes with 100 % branches on the new files; typecheck and lint pass.

### Phase 2: the indicator in theme-notion (TDD)
- Tests first: `tests/notion/PullToRefresh.test.tsx` (nothing while idle, phase copy and `data-phase`, the arrow's
  turn, the spinner, the transform, safe-area padding, className merge, decorative icons); gallery cases
  `PullToRefresh[pulling|ready|refreshing]`; export, README, CHANGELOG.
- Evidence: the gallery cases rendered in Chromium at 390 px, light and dark.
- Done when: `npx vitest run themes/theme-notion` passes, typecheck, lint and build pass.

## Decisions (auto)
- Option 1 of the research.
- Default refresh is a full `location.reload()`: the same as the browser's gesture, and it also picks up a new build.
- On by default only in the installed app: in a browser tab the browser's own gesture stays in charge.
- No Design System artifact update in this change (the adopting owner's rule: no artifacts without an explicit ask).
- Release: minor for both packages (new exports, nothing changes for existing callers).

## Progress
- [ ] Phase 1: the gesture in pwa (TDD)
- [ ] Phase 2: the indicator in theme-notion (TDD)
