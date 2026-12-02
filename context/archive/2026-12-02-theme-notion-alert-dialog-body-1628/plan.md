# Plan: theme-notion-alert-dialog-body-1628

## Approach
In `src/ui/alert-dialog.tsx`:
- New `AlertDialogBody` (`div`, `data-slot="alert-dialog-body"`): `-mx-6 -my-1 min-h-0 flex-1 overflow-y-auto px-6
  py-1`, so the scrollbar sits at the dialog's edge and focus rings of controls in the list are not clipped.
- `AlertDialogContent`: with a body inside, `has-data-[slot=alert-dialog-body]:flex
  has-data-[slot=alert-dialog-body]:max-h-[calc(100dvh-2rem)] has-data-[slot=alert-dialog-body]:flex-col`.
- `AlertDialogHeader` and `AlertDialogFooter`: `shrink-0` (no effect in the grid; in the column they keep their
  height while the body shrinks).
- The upstream deltas, the parity fixture, README (alert-dialog line), CHANGELOG `## Unreleased`.

## Phases
### Phase 1: AlertDialogBody (TDD)
- Tests first (red): `tests/ui/alert-dialog.test.tsx` asserts the body's slot and classes, the content's
  `has-data-[slot=alert-dialog-body]:` cap and column, and `shrink-0` on the header and the footer. Gallery case
  `AlertDialog[body]` with a list of items and a Retry per item.
- Code, deltas, parity fixture (`UPDATE_FIXTURES=1`), gallery baselines, README, CHANGELOG.
- Evidence: in Chromium at 1280 x 500 and 390 x 600, the dialog's height equals the viewport minus 32 px, the body
  scrolls (scrollHeight > clientHeight), the title's top and the footer's bottom are inside the dialog at scroll top
  and at scroll end; a dialog without a body keeps its height by content.
- Done when: `npx vitest run themes/theme-notion` passes, `visual/gallery.spec.ts` passes, typecheck, lint and build
  pass.

### Phase 2: Design System artifact
- Patch `AlertDialogContent`, `AlertDialogHeader`, `AlertDialogFooter` and add `AlertDialogBody` in the artifact's
  `bundle.js` (and `bundle.css` for missing classes), describe it on the AlertDialog card, publish, render-check.

## Decisions (auto)
- A body part (research, option 1), switched on by its presence, not a prop: the title and the buttons stay in view.
- Release: a minor (a new export, no change for existing callers, no dependent range broken).

## Progress
- [x] Phase 1: AlertDialogBody (TDD) (a3bb38a; red first: the new `AlertDialogBody` test in
  `tests/ui/alert-dialog.test.tsx` failed (no such export); after: `npx vitest run themes/theme-notion tests/repo` 2607
  passed (parity fixture regenerated with `UPDATE_FIXTURES=1`: the new `AlertDialog[body]` entry and `shrink-0` on the
  header and footer of the two existing alert cases), `visual/gallery.spec.ts` 180 passed with only the 4 new
  `AlertDialog-body-.png` baselines written (axe clean, existing baselines unchanged); Chromium on the gallery case:
  1280 x 500 the alert is 512 x 468 (viewport minus 32), the body scrolls (scrollHeight 864, clientHeight 314,
  scrollTop 550 at the end), the title's top stays at 40 and the footer's bottom at 460 at scroll top and end; 390 x 600
  the alert is 358 x 568, the body 864 / 378, title and footer in place; typecheck, ESLint, the language gate and
  `npm run build` passed)
- [x] Phase 2: Design System artifact (version 132-133: `AlertDialogContent`, `AlertDialogHeader` and
  `AlertDialogFooter` class strings patched in the minified `bundle.js`, a new `AlertDialogBody` module appended
  (`N.cn`, `window.React`); 4 rules (`-my-1` and the three `has-data-[slot=alert-dialog-body]:` rules, copied from the
  gallery's compiled css) appended to `bundle.css` as a trailing `@layer utilities{}`; the type in `index.d.ts`; the
  AlertDialog card describes the body and shows a 24-item confirmation; rendered in Chromium at 1280 x 420 and
  390 x 420: the alert is 388 px high (viewport minus 32), `display: flex`, the body scrolls (688 / 234 and 688 / 198),
  the footer's bottom at 380, no page error)
