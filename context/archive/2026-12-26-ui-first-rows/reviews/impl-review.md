# Implementation review: ui-first-rows

Verdict: approve.

- Acceptance of #2116: the server's markup holds `first` rows and the spacer; hydrating it reports no recoverable
  error (`onRecoverableError` not called), its first render draws the server's rows and it ends with every row and no
  spacer; a marked entry and a mount right after `popstate` draw every row on the first render; the mark keeps the
  router's keys (`__NA`, `tree`).
- The tap-versus-back gap (D3) is covered: a `pointerdown` after `popstate` draws the first rows again, and an entry
  that never had every row draws the first rows on back (D2). A string state is left untouched (D4); `first` above
  `total`, negative and fractional values are clamped (D5).
- The restore path sets the state outside a transition, so a restored list never shows a short frame; a tap path
  uses a transition, so the rest does not block input.
- Module listeners are passive, capture phase, added once and only in a browser; the server never reads `window`.
- README: the hook and spacer beside `packColumns`, with the measurement and a combined example; CHANGELOG under
  Unreleased.
- Gates: `npm run typecheck` clean, ESLint clean, `npm run lint:language` clean, ui suite 748 green, repository
  tests green, `npm run build -w @softure-ai/ui` green.
