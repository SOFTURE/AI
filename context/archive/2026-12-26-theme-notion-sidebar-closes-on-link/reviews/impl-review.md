# Implementation review: theme-notion-sidebar-closes-on-link

Verdict: approve.

- Acceptance of #2075 part 1: on a phone a plain press on a same-origin link inside `Sidebar` closes its sheet, also
  for a link to the current page; `closeOnNavigate={false}` keeps it open; a link to another site, a modified click and
  a button keep it open (`tests/ui/sidebar.test.tsx`). The close runs in a bubbling handler after the link's own one
  (D3), so the #2035 order is kept: the capture listener notes the press before the sheet releases its entry.
- Part 2: `isLinkNavigation` is false for a link to the exact current URL (hash included, D2), so the closing window
  goes back over its entry; checked with the click prevented and with a router that replaces the entry 20 ms later
  (`tests/ui/close-on-back.test.tsx`): one Back returns to the previous page. The #2035 tests still pass.
- The link test moved to a plain module (`src/lib/link-navigation.ts`, unit tests in `tests/lib/`); the upstream
  guard lists the four sidebar deltas.
- Residual risk: a router that rewrites the current entry synchronously in the click, before the window's going back,
  would drop the window's key and keep its entry; Next.js writes it after the transition commits, later than the
  sheet's effect cleanup.
- Gates: typecheck clean, ESLint on theme-notion clean, language gate clean, theme-notion and repository tests green
  (3,057 passed), `npm run build -w @softure-ai/theme-notion` green. Version 0.68.0 and CHANGELOG in this change.
