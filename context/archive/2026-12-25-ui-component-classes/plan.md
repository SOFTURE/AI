# Plan: ui-component-classes

## Approach
A new `src/ui/component-classes.ts` (no React) holds the utility lists of the button family, now as rules:
`COMPONENT_RULES`, an ordered list of `[className, utilities]` (base first, then sizes, variants, tones, modifiers).
`build-css.mjs` emits `:where(.<className>) { @apply <utilities>; }` for each, inside `@layer softure` after the token
block. `button.tsx` renders the component classes: `sft-button sft-button-<size> sft-button-<variant>` (+ `sft:w-full`,
wrap utilities), `sft-icon-button sft-icon-button-<size> sft-icon-button-<tone>` (+ `sft-icon-button-bordered`).
`whitespace-nowrap` moves into the button base; `wrap` adds its utilities, which win over the `:where()` base.

## Decisions (auto)
- D1 Modifier classes, not `data-*` selectors: `getButtonClass` is exported for an app's own element, which has no
  `data-variant`.
- D2 `:where()` around each component class: a utility passed as a slot class keeps winning as before (see research).
- D3 The utility strings stay in `src/ui`, so the scan still emits them as standalone utilities: a released package
  that writes one of them keeps its rule (the reason for `RETAINED_CLASSES`).
- D4 Only the button family in this change (the acceptance); `Card`/`Hint` and form controls can follow the same way.

## Phase 1 (red test first)
- `tests/component-classes.test.tsx`: the default `Button`, `IconButton` and `ConfirmActionButton` trigger render a
  class attribute under 100 characters (fails before); every variant/size/tone renders only classes with a rule in the
  compiled CSS; `styles.css` holds a `:where(.sft-…)` rule per component class with the declarations of its utilities.
- Implement `component-classes.ts`, `button.tsx`, `build-css.mjs`; update the tests that read button utilities and the
  "prefixed only" check.
- Visual evidence: render every variant × size × state with the master build and with this build in Chromium and
  compare computed styles and screenshots (script outside the repo, result on the Progress item).
- README section "Component classes", CHANGELOG under Unreleased.
- Done when: ui suite, waitlist suite, typecheck, lint, build green; the comparison shows no difference.

## Risks and rollback
- A cascade difference in some state: covered by the computed-style comparison. Rollback: revert the PR.

## Progress
- [x] Phase 1 (921ecd8): red first (`tests/component-classes.test.tsx` failed: no component classes), then green.
  ui suite 714 passed; dependents 3877 passed; typecheck, ESLint, language gate clean; styles.css 8.2 kB gzip.
  Look: Chromium comparison of the 0.3.14 build and this build, 474 case-states, 0 differences, screenshots
  byte-identical (light and dark).
