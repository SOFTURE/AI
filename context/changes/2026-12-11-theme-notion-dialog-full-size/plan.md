---
change_id: theme-notion-dialog-full-size
---

# Plan: theme-notion-dialog-full-size

## Approach
In `src/ui/dialog.tsx`, `DialogContent` `size` gains `"full"`:
`top-0 left-0 flex h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none
sm:max-w-none` plus transparent borders as wide as the safe-area insets
(`border-t-[length:env(safe-area-inset-top)]` and the other three sides, `border-transparent`) and
`[&>[data-slot=dialog-footer]]:mt-auto` so a footer sits at the window's bottom when the content is short. A comment
says what it is for. Upstream deltas, parity fixture, README (dialog sizes), CHANGELOG and the version (minor).

## Phases
### Phase 1: full size (TDD)
- Tests first (red): `tests/ui/dialog.test.tsx` asserts `size="full"`'s classes (position, full width and `h-dvh`,
  no translate, no rounding, no `sm:max-w-lg` or phone gutter, the column that scrolls, the safe-area borders, the
  footer's `mt-auto`), and that the sticky header and footer keep their classes inside it. Gallery case
  `Dialog[size=full]` with a sticky header, fifteen fields and a sticky footer.
- Code, deltas, parity fixture (`UPDATE_FIXTURES=1`), gallery baselines, README, CHANGELOG, version 0.61.0.
- Evidence: in Chromium at 1280 x 720 and 390 x 844, the dialog's box equals the viewport, it scrolls, the header's top
  equals the dialog's at scroll top and end, the footer's bottom equals the dialog's at both, the close button sits
  inside the header.
- Done when: `npx vitest run themes/theme-notion` passes, the gallery spec passes, typecheck, lint and build pass.

### Phase 2: Design System artifact
- Patch `DialogContent` in the artifact's `bundle.js` with the `full` class string, add missing rules to `bundle.css`,
  `full` in `index.d.ts`, describe it on the Dialog card, publish, render-check.

## Decisions (auto)
- A column layout (as `lg`) instead of the issue's `content-start` grid: the footer can sit at the window's bottom
  with short content, and the close button's column path is already tested.
- Safe area through transparent borders, not padding: the sticky offsets and the close button stay untouched.
- Release: a minor (a new size, no change for existing callers, no dependent range broken), bumped in this PR.

## Progress
- [x] Phase 1: full size (TDD) (red first: the 3 new class tests in `tests/ui/dialog.test.tsx` failed (no `full`
  size); after: `npx vitest run themes/theme-notion tests/repo` 2849 passed (parity fixture regenerated with
  `UPDATE_FIXTURES=1`, only the new `Dialog[size=full]` entry added; `deploy-workflows` re-run after installing
  `openssh-client` in the container, 319 passed), `visual/gallery.spec.ts` 184 passed with only the 4 new
  `Dialog-size-full-.png` baselines written (axe clean); Chromium on the gallery case after the open animation:
  1280 x 720 and 390 x 844 the dialog's box equals the viewport, radius 0, scroll height 1453 / 1489, the header's top
  and the footer's bottom equal the dialog's at scroll top and end, the close button 16 px from the top inside the
  header; with the fields hidden the footer still ends at the window's bottom; with 47 / 34 px insets forced on the
  borders the header starts at 47, the close button at 63, the footer ends at 810 (844 - 34), held while scrolling;
  typecheck, lint (ESLint and the language gate) and the theme-notion build passed)
- [x] Phase 2: Design System artifact (version 1797002523-530b: `DialogContent` gains the `full` class string in the
  minified `bundle.js` (checked with `node vm.Script`); 9 rules (`max-h-dvh`, `max-w-none`, `translate-x-0`,
  `translate-y-0`, the four safe-area borders, the footer's `mt-auto`) appended to `bundle.css` as a trailing
  `@layer utilities{}`, copied from the gallery's compiled css; `full` in `index.d.ts`; the Dialog card lists the size,
  a new DialogFull card shows it; rendered in Chromium at 1280 x 720 and 390 x 844: the dialog equals the viewport,
  radius 0, it scrolls, header and footer held at the edges at scroll top and end, no page error)
