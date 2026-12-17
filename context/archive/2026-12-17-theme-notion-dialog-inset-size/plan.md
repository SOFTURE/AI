---
change_id: theme-notion-dialog-inset-size
---

# Plan: theme-notion-dialog-inset-size

## Approach
In `src/ui/dialog.tsx`, `DialogContent` `size` gains `"inset"`. The `full` class string applies to both `full` and
`inset` (`(size === "full" || size === "inset")`), and `inset` adds `lg:inset-[20%] lg:h-auto lg:max-h-none lg:w-auto
lg:rounded-xl`. A comment says what it is for. Upstream deltas, parity fixture, README (dialog sizes), CHANGELOG and
the version (minor).

## Phases
### Phase 1: inset size (TDD)
- Tests first (red): `tests/ui/dialog.test.tsx` asserts `size="inset"` carries every `full` class (position, `h-dvh`,
  column, scrolling, safe-area borders, footer `mt-auto`) plus the five `lg:` classes, and that `full` carries none of
  them. Gallery case `Dialog[size=inset]` with a sticky header, fifteen fields and a sticky footer.
- Code, deltas, parity fixture (`UPDATE_FIXTURES=1`), gallery baselines, README, CHANGELOG, version 0.64.0.
- Evidence: in Chromium at 1280 x 720 the dialog's box is 256, 144, 768 x 432 (20% free on every side), radius 10 px,
  it scrolls, the header's top and the footer's bottom equal the dialog's at scroll top and end; at 390 x 844 the box
  equals the viewport.
- Done when: `npx vitest run themes/theme-notion` passes, the gallery spec passes, typecheck, lint and build pass.

### Phase 2: Design System artifact
- Patch `DialogContent` in the artifact's `bundle.js` with the `inset` classes, add missing rules to `bundle.css`,
  `inset` in `index.d.ts`, describe it on the Dialog card, publish, render-check.

## Decisions (auto)
- Name `inset`, not the issue's `sheet` (the theme already has `Sheet`, a side panel) nor a `desktopInset` option
  (one more prop for one size): a new value of the existing union, like `full`.
- Reuse `full`'s class string for `inset` so the two cannot drift below `lg`.
- Release: a minor (a new size, no change for existing callers, no dependent range broken), bumped in this PR.

## Progress
- [x] Phase 1: inset size (TDD) (red first: 2 of the 3 new class tests in `tests/ui/dialog.test.tsx` failed (no
  `inset` size); after: `npx vitest run themes/theme-notion tests/repo` 2914 passed, `deploy-workflows` re-run after
  installing `openssh-client` in the container, 319 passed; parity fixture regenerated with `UPDATE_FIXTURES=1`, only the
  new `Dialog[size=inset]` entry added; `visual/gallery.spec.ts -g Dialog` 48 passed with only the 4 new
  `Dialog-size-inset-.png` baselines written, the phone ones byte-identical to `Dialog-size-full-.png`; Chromium on the
  gallery case: 1280 x 720 the dialog is 256, 144, 768 x 432, radius 10 px, scroll height 1453, the header's top and
  the footer's bottom equal the dialog's at scroll top and end; 390 x 844 the dialog equals the viewport, radius 0,
  the same at both scroll ends; typecheck, ESLint, the language gate and the build passed)
- [x] Phase 2: Design System artifact (versions 1797520611-0ba6 and 1797520615-11e0: `DialogContent` takes the `full`
  class string for `full` and `inset` and the five `lg:` classes for `inset` in the minified `bundle.js` (checked with
  `node vm.Script`); the five `lg:` rules appended to `bundle.css` as a trailing `@layer utilities{}` inside
  `@media (min-width:64rem)`, values from the gallery's compiled css; `inset` in `index.d.ts`; the Dialog card lists the
  size, a new DialogInset card shows it; rendered in Chromium: 1280 x 720 the dialog is 256, 144, 768 x 432, radius
  10 px, 390 x 844 it equals the viewport, header and footer held at the edges at scroll end, no page error)
