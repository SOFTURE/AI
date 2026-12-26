# Plan: theme-notion-sidebar-closes-on-link

## Approach
Move the link test into a plain module `src/lib/link-navigation.ts` (`isLinkNavigation(event, location)`): as today,
plus false when the link's resolved URL equals the current `location.href`. `use-close-on-back.tsx` uses it.
`Sidebar` on a phone adds an `onClick` on its sheet's inner column: a link press that passes the test (any same-origin
page link, the current one included) calls `setOpenMobile(false)`, unless `closeOnNavigate={false}`. README (Sidebar
section), CHANGELOG `## 0.68.0`, version 0.68.0 in this PR.

## Decisions (auto)
- D1 The sidebar closes for a press on a link to the current page too (the user chose it; nothing else would close
  the menu); the history side is handled by D2.
- D2 Compare the whole URL, hash included, not the URL without its hash: a link that only changes the hash pushes an
  entry (browser and Next router), so it must keep the window's entry.
- D3 The sidebar uses its own bubbling `onClick` (after the link's own handler started the router), not a capture
  listener; a link whose handler called `stopPropagation` keeps the menu open, as the app asked.
- D4 Prop name `closeOnNavigate` (default true), next to `Sheet`'s `closeOnBack`.
- D5 Minor 0.68.0: new prop, no workspace dependents.

## Phase 1 (red tests first)
- `tests/ui/close-on-back.test.tsx`: a sheet closed by a link to the current page (click prevented, and with a
  router that replaces the entry) leaves no entry: one Back returns to the page before.
- `tests/ui/sidebar.test.tsx`: on a phone, a same-origin link press closes the sheet; `closeOnNavigate={false}` keeps
  it; a link to another origin, a modified click and a non-link button keep it.
- `tests/lib/link-navigation.test.ts`: the plain test's cases.
- Implement, README, CHANGELOG, version.
- Done when: theme-notion suite, typecheck, lint (incl. language gate), theme-notion build green.

## Risks and rollback
- An app that kept its menu open on purpose after a link press must pass `closeOnNavigate={false}` (CHANGELOG says
  so). Rollback: revert the PR.

## Progress
- [x] Phase 1 (1db9f55): red first (2 sidebar tests: the sheet stayed open; 2 close-on-back tests: Back stayed on the
  page), then green. theme-notion + repository tests 3,057 passed; typecheck, ESLint, language gate clean; theme-notion
  build green. Upstream guard: 4 sidebar deltas. Version 0.68.0 in this change.
