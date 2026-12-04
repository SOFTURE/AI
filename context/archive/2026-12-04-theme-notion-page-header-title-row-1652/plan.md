# Plan: theme-notion-page-header-title-row-1652

## Approach
- `src/notion/PageHeader.tsx`:
  - `PageHeaderActionsPlacement = "below" | "title-row"`, `PageHeaderProps.actionsPlacement?` (default `"below"`),
    exported from `src/index.ts`.
  - The actions wrapper always carries `data-slot="page-header-actions"`.
  - `"title-row"` with actions or a status: the header adds `md:grid md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-4
    md:*:col-span-full` and `data-actions-placement="title-row"`; the h1 adds `md:col-[1]! md:row-start-N`; the actions
    wrapper adds `md:col-[2]! md:row-start-N md:mt-0 md:self-center md:justify-end`, N = 1 + crumbs + icon (static class
    strings per row). Without actions or status, or with `"below"`, the markup stays as it is apart from the slot.
- Gallery: `PageHeader[actionsPlacement=title-row]` (with crumbs and a long title, and without crumbs); fixture and
  `gallery.png` baselines regenerated.
- README: `actionsPlacement` with an example; CHANGELOG `## Unreleased`.

## Phases
### Phase 1: actionsPlacement (TDD)
- Tests first (red): the slot on the actions wrapper; `"title-row"` with and without crumbs (and with an icon) puts
  the actions in column 2 on the h1's row (`md:row-start-N` on both) from md, and leaves `"below"` markup unchanged.
- Code, gallery, fixture, baselines, README, CHANGELOG; a Chromium check at 390 and 1280 px: at 1280 the actions'
  box is vertically centred on the h1's box and right-aligned; at 390 they are under the description and the page has
  no sideways scroll; a long title wraps left of the actions.
- Done when: `npx vitest run themes/theme-notion tests/repo` passes; typecheck, lint, build pass.

### Phase 2: Design System artifact
- Patch `PageHeader` in `bundle.js` by its `data-slot`, add the missing classes to `bundle.css`, types and the card;
  publish.

## Decisions (auto)
- Option 1 of the research: a grid from md, DOM order kept, nothing rendered twice.
- The slot is added in both placements (the issue asks for it; an extra attribute breaks nothing).
- Minor release of theme-notion (new optional prop).

## Progress
- [x] Phase 1: actionsPlacement (TDD) (6589670; red first: `npx vitest run themes/theme-notion/tests/notion/PageHeader`
  5 of 10 failed with no slot and no `actionsPlacement`; after: `npx vitest run themes/theme-notion tests/repo` 115
  files, 2986 passed, 81 skipped; `notion-slots.json` by `UPDATE_FIXTURES=1`; the four `gallery.png` baselines
  regenerated in Chromium 1243 (`test:visual gallery.spec.ts`, 180 passed, axe included); Chromium check of
  `PageHeader[actionsPlacement=title-row]`: at 1280 px the actions' centre equals the h1's centre (44/44, 144/144) at
  the right edge; at 800 px the long title wraps to two lines ending at x 723, left of the actions at x 739, centred
  on it (68/68); at 390 px the actions sit under the description, `scrollWidth` 390, no console error; typecheck,
  ESLint, the language gate and `npm run build -w @softure-ai/theme-notion` pass)
- [x] Phase 2: Design System artifact (version 141-142: the `PageHeader` function in `bundle.js` takes
  `actionsPlacement` and puts `data-slot="page-header-actions"` on the actions; the grid classes appended to
  `bundle.css` as a trailing `@layer utilities{}`; types in `index.d.ts`; the PageHeader card's README and a second
  preview header with `"title-row"`; `lastChange` in the index; checked in Chromium: at 1280 px dark the actions' centre
  equals the h1's (300/300) at the right edge, at 390 px light under the description, `scrollWidth` 390, no console
  error)
