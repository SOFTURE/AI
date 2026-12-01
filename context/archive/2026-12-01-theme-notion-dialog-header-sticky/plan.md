# Plan: theme-notion-dialog-header-sticky

## Approach
In `src/ui/dialog.tsx`:
- `DialogHeader` gains `sticky?: boolean` (default `false`); when set it adds `peer/dialog-header sticky -top-6 z-10
  row-start-1 col-start-1 -mx-6 -mt-6 border-b border-border bg-popover px-6 py-4 pr-12` and `data-sticky`.
- `DialogContent`'s close button gains `peer-data-[sticky=true]/dialog-header:` classes: sticky at the dialog's top in
  the header's grid cell, above the header (`z-20`), at the same 16 px (or 2 px for `touch`) from the top and the
  right edge as today; in the `lg` flex column it comes first with no height. Nothing changes without a sticky header.
- README documents `sticky` and the details-header pattern (a `text-xs text-muted-foreground` line of facts above the
  title); CHANGELOG `## Unreleased`; upstream deltas; parity fixture.

## Phases
### Phase 1: sticky header and close button (TDD)
- Tests first (red): `tests/ui/dialog.test.tsx` asserts the header's sticky classes and `data-sticky` only with
  `sticky`, and the close button's peer classes for both close button sizes. Gallery case `Dialog[header=sticky]`: a
  details dialog with a facts line, a long body and a sticky footer.
- Code, deltas, parity fixture (`UPDATE_FIXTURES=1`), gallery baselines, README, CHANGELOG.
- Evidence: in Chromium at 1280 and 390 px wide, sizes `form` and `lg`, both close button sizes: header top equals
  the dialog's top, the close button stays inside the header and the footer's bottom equals the dialog's bottom, at
  scroll top, middle and end; the title does not run under the close button.
- Done when: `npx vitest run themes/theme-notion` passes, `visual/gallery.spec.ts` passes, typecheck, lint and build
  pass.

### Phase 2: Design System artifact
- Patch `DialogHeader` and the close button in the artifact's `bundle.js`, append missing classes to `bundle.css`,
  `sticky` in `index.d.ts`, describe it on the Dialog card, publish, render-check.

## Decisions (auto)
- Option 1 of the research: a `peer` switch, no new `DialogContent` prop.
- No `eyebrow` component: the facts line is a documented pattern inside `DialogHeader` (the issue makes it optional).
- `pr-12` on the sticky header leaves 48 px for the close button (16 px icon at 16 px from the edge, or the 44 px
  touch target at 2 px).
- Release: a minor (a new prop, no change for existing callers, no dependent range broken).

## Progress
- [x] Phase 1: sticky header and close button (TDD) (e4f3f48; red first: 3 of the 5 new tests in
  `tests/ui/dialog.test.tsx` failed (no sticky header, no peer classes on the close button); after:
  `npx vitest run themes/theme-notion` 1565 passed (parity fixture regenerated with `UPDATE_FIXTURES=1`: the new
  `Dialog[header=sticky]` entry plus the close button's peer classes), `visual/gallery.spec.ts` 160 passed with only the
  4 new `Dialog-header-sticky-.png` baselines written (axe clean, `gallery.png` unchanged); Chromium (headless shell
  1243) on the gallery case at 1280 x 500 and 390 x 600, sizes `form` and `lg`, both close button sizes, at scroll top,
  middle and end: header top, left and right offsets 0, close button 16 px (default) or 2 px (touch, 44 px wide) from
  the top and right edges inside the header and topmost at its centre, footer bottom equal to the dialog's, title clear
  of the close button; clicking the close button at scroll end closes the dialog at both widths. A first try with
  `h-0` on the default close button left it unclickable (zero box), so it is `h-4` with `-mb-6`; typecheck, lint, the
  language gate and `npm run build` passed)
- [x] Phase 2: Design System artifact (version 117-118: `DialogHeader` (`T0`) gains `sticky` with `data-sticky` and the
  sticky classes, the `DialogContent` close button the `peer-data-[sticky=true]/dialog-header:` classes, in the minified
  `bundle.js` (checked with `vm.Script`); 20 rules (`-top-6`, `-mt-6`, `col-start-1` and the 17 peer rules) appended to
  `bundle.css` as a trailing `@layer utilities{}`, diffed with postcss against the gallery's compiled css;
  `DialogHeaderProps` in `index.d.ts`; a paragraph on the Dialog card and a new DialogDetails card; rendered in
  Chromium (headless shell 1243) at 1280 x 420 light and 390 x 420 dark: header `position: sticky` at the dialog's top
  and the touch close button 2 px from the top and right edges at scroll top and end, footer at the bottom, no page
  error)
