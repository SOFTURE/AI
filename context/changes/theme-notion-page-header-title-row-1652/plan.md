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
- [ ] Phase 1: actionsPlacement (TDD)
- [ ] Phase 2: Design System artifact
