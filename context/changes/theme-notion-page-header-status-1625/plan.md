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
- [ ] Phase 1: status slot (TDD)
- [ ] Phase 2: Design System artifact
