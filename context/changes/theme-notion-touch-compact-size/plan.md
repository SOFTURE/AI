# Plan: theme-notion-touch-compact-size

## Approach
- `Button` sizes:
  - `touch-compact`: `h-touch-target px-3 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5 md:h-7
    md:px-2.5 md:has-[>svg:first-child]:pl-2 md:has-[>svg:last-child]:pr-2` (the `touch` size below `md`, the
    `default` size from `md`).
  - `icon-touch-compact`: `size-touch-target md:size-7`.
- `SelectTrigger` size `touch-compact`: `h-touch-target md:h-7`.
- `AlertDialogAction` / `AlertDialogCancel`: no code; they pass the button size through.

## Phases
### Phase 1: the sizes (TDD)
- Tests first (red): `tests/ui/button.test.tsx` (both sizes carry the touch classes and their `md:` compact
  counterparts, `data-size`), `tests/ui/select.test.tsx` (`touch-compact` trigger: `h-touch-target md:h-7`,
  `data-size`), an `AlertDialogCancel size="touch-compact"` case.
- Code, upstream deltas, gallery case, fixture, README "Touch sizes", CHANGELOG `## Unreleased`, visual baselines if
  the gallery changes.
- Done when: `npx vitest run themes/theme-notion` passes; typecheck, lint and build pass; a Chromium check at 390 px
  and 1280 px shows 44 px and 28 px.

### Phase 2: Design System artifact
- Add the sizes to the bundled `buttonVariants` and `SelectTrigger` in the artifact, css rules for the new classes,
  types, and a note on the Button and Select cards; publish.

## Decisions (auto)
- Name `touch-compact`, as the issue proposes, plus `icon-touch-compact` for the icon button: the app's other
  hand-rolled pattern (`size="icon-touch" className="md:size-7"`) is the same split, and the issue's three
  components all take the button's size names.
- New sizes instead of a `responsive` flag: a size is one prop the components already have, it shows in
  `data-size`, and `AlertDialogCancel` gets it for free.
- `touch` stays fixed at 44 px: changing it would break an app that wants touch sizes on a desktop.
- Released as a minor: new size values, no change to existing ones.

## Progress
- [ ] Phase 1: the sizes (TDD)
- [ ] Phase 2: Design System artifact
