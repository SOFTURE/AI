# Research: theme-notion-row-actions-touch-trigger

## Findings
- `themes/theme-notion/src/notion/RowActionsMenu.tsx`: the trigger is `<Button size="icon">` (`size-7`, 28 px) with
  `data-slot="row-actions-menu-trigger"`; items carry `max-md:min-h-touch-target`, confirmation buttons
  `max-md:h-touch-target`.
- `themes/theme-notion/src/notion/Sortable.tsx`: `SortableHandle` is `<Button size="icon-sm">` (`size-6`, 24 px) with
  `data-slot="sortable-handle"`, `touch-none` and the reveal classes.
- `themes/theme-notion/src/ui/button.tsx`: `icon-touch-compact` is `size-touch-target md:size-7`; there is no compact
  counterpart for `icon-sm`.
- Precedents for a raw class: `HelpTooltip` and `TableViewSettings` triggers use `max-md:size-touch-target` on a
  pointer-sized icon button.
- `List.tsx` (`ListEntry`) gives its slot children `max-md:min-h-touch-target max-md:min-w-touch-target`; a 44 px
  trigger inside it changes nothing there.
- Tests: `tests/notion/RowActionsMenu.test.tsx`, `tests/notion/Sortable.test.tsx` assert classes by literal strings.

## Risks
- A board card's layout grows below `md` by 16 px (trigger) and 20 px (handle). That is the requested behaviour.
- tailwind-merge: `size-6` and `max-md:size-touch-target` are different variants, both stay; an app's own
  `max-md:size-touch-target` merges into the same class.
