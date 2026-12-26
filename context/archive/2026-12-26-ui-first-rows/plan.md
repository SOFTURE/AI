# Plan: ui-first-rows

## Approach
`src/ui/first-rows.tsx` (`"use client"`): `useFirstRows(total, { first = 20 })` returns the number of rows to draw.
State: `isComplete` (set after the first paint in a transition) and `isRestored` (`useSyncExternalStore`; server
snapshot `false`; client snapshot "the screen was reached by back or forward and its entry carries the mark").
Count = `total` when either is true, else `min(first, total)`. Once complete, the effect marks the history entry
(`history.replaceState({ ...state, mark: true }, "")`, no URL). Module listeners on `window` (capture): `popstate`
arms the restore flag, `pointerdown` and `keydown` disarm it; a reload or back-forward document load starts armed.
`src/ui/pending-rows.tsx` (server-safe): `PendingRows({ count, rowHeight, as = "div", className })`, an
`aria-hidden` element with `--sft-pending-rows: count` and `height: calc(var(--sft-pending-rows) * rowHeight)`;
nothing when `count <= 0`. Exports, README next to `packColumns`, CHANGELOG under Unreleased.

## Decisions (auto)
- D1 Return a number (not an object): the caller slices its rows and passes `total - count` to `PendingRows`.
- D2 Restore needs both a traversal and the mark: an entry the owner left before its list was whole had its scroll
  position inside the first rows, so the normal path is right there.
- D3 The restore flag is cleared by `pointerdown` and `keydown`, not by a timer: a tap navigation always starts with
  one, and a slow back (a fetch before the screen renders) keeps working.
- D4 A `history.state` that is neither `null` nor a plain object is left as it is (no mark): it is not ours to
  replace.
- D5 `first` is clamped to a whole number of at least 0; `total` likewise.
- D6 `PendingRows` takes `rowHeight` as a CSS length (the caller's token, e.g. `var(--app-row-height)`), and `as`
  `div` or `li` so it can sit in a `<ul>`.

## Phase 1 (red test first)
- `tests/first-rows.test.tsx` (happy-dom): the server markup (`renderToString`) holds `first` rows and the spacer;
  hydrating it reports no recoverable error and ends with all rows and no spacer; a client mount draws `first` rows
  on its first render and all after; a marked entry plus `popstate` draws all rows on the first render; a tap
  (`pointerdown`) after `popstate` goes back to `first`; an unmarked entry after `popstate` draws `first`; the mark
  keeps the router's keys; a string state is left alone; `first` larger than `total`; `PendingRows` renders nothing
  for 0, `li` with `as`.
- Implement, export, README, CHANGELOG.
- Done when: ui suite, typecheck, lint (incl. language gate), ui build green.

## Risks and rollback
- New exports only. Module-level listeners are added once on import in a browser (three passive listeners).
  Rollback: revert the PR.

## Progress
- [x] Phase 1 (01e5cd8): red first (11 new tests failed: no exports), then green. ui suite 748 passed (11 new);
  repository tests green; typecheck, ESLint, language gate clean; ui build 8.2 kB gzip; dist `first-rows.js` keeps
  `"use client"`.
