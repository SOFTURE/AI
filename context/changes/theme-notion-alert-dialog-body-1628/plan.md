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
- [ ] Phase 1: AlertDialogBody (TDD)
- [ ] Phase 2: Design System artifact
