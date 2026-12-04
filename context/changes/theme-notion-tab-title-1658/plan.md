# Plan: theme-notion-tab-title-1658

## Approach
- `src/notion/TabBar.tsx`: `TabBarItem.title?: string` (comment: the full name as the link's native tooltip, for a
  short label); `TabBarLinkComponent` props gain `title?: string`; the link gets `title={tab.title}`.
- Tests (`tests/notion/TabBar.test.tsx`): a tab with `title` renders `title="..."` on its `a`; a custom
  `linkComponent` receives it; a tab without it renders no `title` (the pinned single-tab markup stays as it is).
- README: `title` next to `linkComponent`'s prop list and the tab item's fields; CHANGELOG `## Unreleased`.
- Design System artifact: patch the TabBar link in `bundle.js` to pass `title`, types in `index.d.ts`, the TabBar
  card's notes; publish.

## Phases
### Phase 1: TabBarItem title (TDD)
- Tests first (red), then the code, README, CHANGELOG.
- Done when: `npx vitest run themes/theme-notion tests/repo` passes; typecheck, lint (with the language gate) and
  `npm run build -w @softure-ai/theme-notion` pass.

### Phase 2: Design System artifact
- Patch and publish; check in Chromium that a tab with `title` has the attribute and none without it.

## Decisions (auto)
- Option 1 of the research: a typed `title` prop, not a props bag.
- Minor release of theme-notion (new optional prop, no dependent range broken).

## Progress
- [ ] Phase 1: TabBarItem title (TDD)
- [ ] Phase 2: Design System artifact
