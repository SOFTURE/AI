# Research: theme-notion-touch-compact-size

## Findings
- `src/ui/button.tsx` (cva): `default` is `h-7 px-2.5 has-[>svg:first-child]:pl-2 has-[>svg:last-child]:pr-2`;
  `touch` is `h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5`; `icon` is `size-7`;
  `icon-touch` is `size-touch-target`. Both touch sizes are deltas from shadcn recorded in
  `tests/upstream/deltas.ts` (#859), so a new size changes that delta's `ours` text.
- `src/ui/select.tsx`: `SelectTrigger` sizes `sm | default | touch`; `default` and `sm` heights come from
  `data-[size=…]` classes, `touch` from `size === "touch" && "h-touch-target"` (a delta too). Its `px-2.5` does not
  change with the size.
- `src/ui/alert-dialog.tsx`: `AlertDialogAction` and `AlertDialogCancel` render a `Button asChild` and take
  `Pick<ButtonProps, "variant" | "size">`, so a new button size reaches them without code there.
- The theme already uses the same breakpoint split elsewhere: `max-md:h-touch-target` in `DatePicker`,
  `size="icon-touch" className="md:size-7"` in `Document`, README's "Touch sizes" examples with `md:h-7 md:px-2.5`.
- Tailwind v4 emits `md:` variants after the base utilities, so `h-touch-target md:h-7` resolves to 28 px from
  768 px without `cn` merging anything (`tailwind-merge` sees different variants and keeps both).
- Registration a size needs: `tests/upstream/deltas.ts`, `tests/ui/button.test.tsx` and `tests/ui/select.test.tsx`,
  the gallery case and `tests/fixtures/notion-slots.json` (`UPDATE_FIXTURES=1`), README "Touch sizes", the visual
  baselines when the gallery changes.

## Risks
- The full-page visual baselines change if the gallery gains a control; regenerate them in Chromium 1243 (symlinks
  for 1255), as in earlier theme-notion changes.
