# Plan: theme-flat-atlas-click-handlers

## Approach
- `CountryChip`: `onClick?: MouseEventHandler<HTMLButtonElement>`. Without it the markup is unchanged (`<span>`).
  With it the root is `<button type="button">` with the same classes plus `cursor-pointer transition-colors
  hover:border-line-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`;
  the name stays its text, the flag stays `aria-hidden`.
- `WorldMap`: `onCountryClick?: (id: string, event: MouseEvent<HTMLDivElement>) => void`, the id being the numeric
  code `countries` uses. An `onClick` on the inner relative `<div>` finds `closest("path[data-id]")` from the target
  and calls the handler with its id; a click elsewhere (sea, a shape without an id, a pin, a popover) calls nothing.
  Country paths with an id get `cursor-pointer` while the handler is set.
- README: both props; a sentence that `data-slot`, `data-id`, `data-status` and `data-hovered` are styling hooks that
  may change, and clicks go through the props. CHANGELOG `## Unreleased`.

## Phases
### Phase 1: handlers (TDD)
- Tests first (red): `tests/country-click.test.tsx` (happy-dom): a chip without `onClick` is a span with no button;
  with it a `type="button"` button whose click calls the handler, with focus-ring classes; `WorldMap` calls
  `onCountryClick("616", event)` for a click on Poland, nothing for the sea, a shape without an id, or a pin, and
  marks id shapes `cursor-pointer` only with the handler. `theme-css.test.ts`: the new classes compile.
- Code, README, CHANGELOG.
- Done when: `npx vitest run themes/theme-flat-atlas` passes; typecheck, lint (with the language gate) and the package
  build pass.

## Decisions (auto)
- `CountryChip` takes a plain `onClick` (the app knows the code in its closure), not `onSelect(code)`: the same shape
  as `MapPin.onClick`, and every DOM consumer expects it.
- `onCountryClick(id, event)` mirrors `onPlaceClick(key, event)`.
- No `onCountryHover`: the issue lists it as optional and no app needs it yet; `countryLabels` covers the visual hover.
- Map shapes stay out of the tab order; the chip button in the country list beside the map is the keyboard path.
- Released as a minor (new optional props, no change for apps that pass none), after #1538 by the thread that merges
  last.

## Progress
- [x] Phase 1: handlers (TDD) (7cfcffa; red first: `npx vitest run themes/theme-flat-atlas/tests/country-click.test.tsx` 3 of 5 failed with no button, no handler call and no pointer; after: `npx vitest run themes/theme-flat-atlas` 7 files, 95 tests passed; `npm run typecheck`, ESLint on the package, `npm run lint:language` and `npm run build` pass)
