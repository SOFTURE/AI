# Plan: theme-notion-sidebar-collapse-toggle-1676

## Approach
- New plain module `src/ui/sidebar-state.ts` with `SIDEBAR_STATE_COOKIE`, `SIDEBAR_STATE_MAX_AGE` (400 days) and
  `readSidebarDefaultOpen`; `sidebar.tsx` writes the cookie with them; the root re-exports the module.
- `SidebarCollapseToggle` in `sidebar.tsx`, next to `SidebarTrigger`, built on the theme `Button` (ghost, icon).

## Phases
### Phase 1: kept state reader and 400-day cookie (TDD)
- Tests first (red): `readSidebarDefaultOpen` (`undefined`, `""`, `"true"`, `"false"`, other), the cookie a toggle
  writes carries `max-age=34560000` and the exported name; root exports.
- Done when: `npx vitest run themes/theme-notion` green, typecheck, lint pass.

### Phase 2: SidebarCollapseToggle (TDD)
- Tests first (red): label, `aria-expanded`, `aria-keyshortcuts`, icon per state, click folds and unfolds
  (`data-state` on the sidebar), custom labels, `max-md:hidden`.
- Copy in `messages/en.ts`, README (component and Copy list), CHANGELOG `## Unreleased`.
- Done when: theme-notion tests, typecheck, lint (language gate) and build pass.

## Decisions (auto)
- 400 days, the browser maximum: the issue's suggestion; a 7-day memory surprised users after a week away.
- The toggle calls `setOpen(!open)`, not `toggleSidebar`: it acts on the desktop state only and is hidden on a phone.
- Hidden by CSS (`max-md:hidden`), not by `isMobile`: the server cannot tell the width, so no flash on a phone.
- Minor release: a new export, no dependent range to break.

## Progress
- [x] Phase 1: kept state reader and 400-day cookie (TDD) (35eda5f; red first: 10 of 10 new tests failed on missing exports; after: `npx vitest run themes/theme-notion` 81 files, 1723 tests green; typecheck, ESLint and language gate pass)
- [x] Phase 2: SidebarCollapseToggle (TDD) (35eda5f; message-layer cases for `sidebar.collapse` / `sidebar.expand`, gallery `Sidebar[collapsible=icon]` with the toggle, parity fixture and two desktop baselines updated; `npm run test:visual` 256 passed with Chromium 1243; `npm run build` passes)
