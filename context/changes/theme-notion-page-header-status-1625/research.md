# Research: theme-notion-page-header-status-1625

## Current state
- `src/notion/PageHeader.tsx`: the actions render as `<div className="mt-3 flex flex-wrap gap-1">{actions}</div>`,
  only when `actions` is given. No `data-slot` on that row.
- `src/notion/PageLayout.tsx`: `header: PageHeaderProps`, spread into `PageHeader`, so a new prop reaches it with no
  change there.
- `tests/notion/PageHeader.test.tsx` pins the exact markup of a header without actions;
  `tests/fixtures/notion-slots.json` records the slot classes of the gallery cases; the `PageHeader` gallery case has
  actions and a `Status` child.
- `FoldRow` already has a `status` slot (`data-slot="fold-row-status"`), so the name matches the theme.

## Findings
- In a wrapping flex row, `margin-inline-start: auto` (`ms-auto`) on the last item pushes it to the end of whatever
  line it lands on: next to the actions when they fit, alone on the right of the next line when they do not, and alone
  on the right when there are no actions. No media query is needed.
- `items-center` keeps a one-line text status centred against 32 px buttons; it is only added when a status is given,
  so the row without a status keeps its classes.
- Muted small text in the theme: `text-sm text-muted-foreground` (Badge tag, list meta).

## Options
1. A `status` prop rendered as the row's last item with `ms-auto` (the issue's proposal).
2. A separate row under the actions aligned right: wastes a line on desktop, which the owner does not want.

Recommendation: option 1.
