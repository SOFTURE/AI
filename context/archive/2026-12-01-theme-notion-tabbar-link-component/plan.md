# Plan: theme-notion-tabbar-link-component

## Approach
- `TabBarLinkComponent = ElementType<{ href; className?; children?; "data-tab"?; "data-size"?; "aria-current"? }>`
  in `TabBar.tsx`, exported from the package index next to `TabBar`.
- `TabBar` destructures `linkComponent: Link = "a"` and renders each tab as `<Link …>` with the same props as today.
- The strip scroll keeps finding tabs by `a[data-tab]`: a router link renders an `a` and passes `data-*` through.

## Phases
### Phase 1: the prop (TDD)
- Tests first (red) in `tests/notion/TabBar.test.tsx`: with a stub link component every tab renders through it with
  `href`, `className`, `data-tab`, `aria-current` (and `data-size` under `size="touch"`); without it the markup is the
  existing exact string (already covered, kept).
- Code, index export, README (the `TabBar` paragraph), CHANGELOG `## Unreleased`.
- Done when: `npx vitest run themes/theme-notion` passes; typecheck, lint and the package build pass.

## Decisions (auto)
- A type of its own (`TabBarLinkComponent`) rather than reusing `ListEntryLinkComponent`: the tab link also takes
  `data-tab`, `data-size` and `aria-current`, which a typed router link must accept; `next/link` does.
- No change to the "NOTION · Design System" artifact: nothing visual changes (same markup and classes), and the
  artifact has no router to pass.
- Released as a minor: a new optional prop and a new exported type.

## Progress
- [x] Phase 1: the prop (TDD) (b3685a7; red first: `npx vitest run themes/theme-notion/tests/notion/TabBar.test.tsx` 1 failed, no tab rendered through the link component; after: `npx vitest run themes/theme-notion` 77 files, 1559 tests passed, the exact-markup test for the default `a` unchanged; `npm run typecheck`, `npx eslint themes/theme-notion`, `npm run lint:language` and `npm run build` pass)
