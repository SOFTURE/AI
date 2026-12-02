# Plan: theme-notion-page-header-status-1625

## Approach
- `src/notion/PageHeader.tsx`: `status?: ReactNode`. The actions row renders when `actions` or `status` is given;
  with a status it gains `items-center` and ends with
  `<div data-slot="page-header-status" className="ms-auto text-sm text-muted-foreground">{status}</div>`. Without a
  status the row (and the whole header) renders exactly as today.
- `PageLayout` needs no code: `header` is `PageHeaderProps`.
- Gallery: the `PageHeader` case gets a `status`; a second case shows a status with no actions; class fixture and
  visual baselines regenerated.
- README: the `PageHeader` description names `status`; CHANGELOG `## Unreleased` entry.

## Phases
### Phase 1: status slot (TDD)
- Tests first (red) in `tests/notion/PageHeader.test.tsx`: with actions and a status, the row is
  `mt-3 flex flex-wrap items-center gap-1` and holds the actions, then the status div with `ms-auto`; a status with no
  actions renders the row with only the status; no status keeps today's markup exactly; `PageLayout` passes `status`.
- Code, gallery cases, fixture, baselines, README, CHANGELOG; a Chromium check at phone and desktop width that the
  status sits on the right edge of the header (next to the actions on desktop, on its own line on a narrow phone).
- Done when: `npx vitest run themes/theme-notion` and the repository tests pass; typecheck, lint, build pass.

### Phase 2: Design System artifact
- Patch `PageHeader` in `bundle.js` by its `data-slot`, add missing classes to `bundle.css`, types and the card;
  publish.

## Decisions (auto)
- Option 1 of the research (`ms-auto` as the row's last item): right-aligned on every line it wraps to.
- `items-center` only with a status, so the markup without one is unchanged as the issue asks.
- Minor release of theme-notion (a new optional prop, nothing breaks).

## Progress
- [x] Phase 1: status slot (TDD) (e7c0b65; red first: `npx vitest run themes/theme-notion/tests/notion/PageHeader.test.tsx
  themes/theme-notion/tests/notion/PageLayout.test.tsx` 3 of 12 failed with no `status`; after: `npx vitest run
  themes/theme-notion tests/repo` 114 files, 2603 passed, 81 skipped (the deploy-workflows suite needed `openssh-client`
  in the container); `notion-slots.json` by `UPDATE_FIXTURES=1`; the four `gallery.png` baselines regenerated in
  Chromium 1243; Chromium check of the `PageHeader[status]` case at 1280, 360 and 300 px: the status's right edge equals
  the header's right edge in every case, on the buttons' line at 1280 and 360 px and on its own line under them at
  300 px, alone on the right with no actions, no console error; `npm run typecheck`, ESLint, the language gate and
  `npm run build` pass)
- [x] Phase 2: Design System artifact (version 130-131: `PageHeader` in `bundle.js` patched to take `status` (row
  classes and the `page-header-status` div), `.ms-auto` appended to `bundle.css` as a trailing `@layer utilities{}`,
  `status` in `index.d.ts`, the PageHeader card's preview and README, `lastChange` in the index; checked in Chromium:
  the card's status sits at the header's right edge at 900 px and on its own line, right-aligned, at 320 px, 14 px muted
  text, no console error)
