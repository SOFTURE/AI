# Research: theme-notion-dialog-header-sticky

## Findings
- `themes/theme-notion/src/ui/dialog.tsx`: `DialogContent` is a fixed, centred `grid` with `p-6 gap-4`; the scrolling
  sizes are `sm`, `form` (`max-h-[calc(100dvh-2rem)] overflow-y-auto`) and `lg` (a fixed-height `flex flex-col`
  that scrolls). `DialogHeader` is `flex flex-col gap-2 text-center sm:text-left`. `DialogFooter sticky` (#1515) is
  `sticky -bottom-6 -mx-6 -mb-6 border-t border-border bg-popover px-6 py-4` with `data-sticky`.
- The close button is rendered after `children`, `absolute top-4 right-4` (`top-0.5 right-0.5 size-touch-target`
  with `closeButtonSize="touch"`). Measured in Chromium on a plain-CSS copy of the dialog (500 px wide, 400 px high,
  a 1000 px body): a sticky header (`top:-24px; margin:-24px -24px 0`) stays at the dialog's top at every scroll
  position, but the absolute close button moves from 16 px below the top to -384 px after 500 px of scroll. So a sticky
  header alone loses the close button, which the issue asks to keep.
- Same copy, the close button as a grid item placed in the header's cell (`grid-row-start:1; grid-column-start:1;
  justify-self:end; align-self:start; position:sticky; top:-8px; margin:-8px -8px 0 0`): it stays 16 px below the
  dialog's top at scroll top, middle and end. Placed explicitly, it pushes an auto-placed header to row 2, so the
  sticky header also needs `row-start-1 col-start-1`.
- The `lg` size is a flex column, where grid placement does nothing; there the close button has to come first in
  the column (`order-first`) with no height of its own (`h-0`, the icon overflowing) and a negative bottom margin
  that cancels the gap, so the header still starts at the top edge.
- The close button follows the header as a later sibling, so Tailwind's named `peer` variant
  (`peer-data-[sticky=true]/dialog-header:`) switches it without the content knowing about the header.
- Checks today: `tests/ui/dialog.test.tsx`, `tests/upstream.test.ts` with `tests/upstream/deltas.ts`,
  `tests/parity.test.tsx` (`tests/fixtures/notion-slots.json`), gallery cases (`tests/gallery/cases.tsx`, screenshots
  in `visual/baselines/*/gallery.png`). The Design System artifact carries `Dialog` in its `bundle.js`.

## Options
1. `DialogHeader sticky` with `peer/dialog-header`, and the close button switched by the `peer` variant to a sticky
   item in the header's cell (grid) or first in the column (`lg`). No new prop on `DialogContent`.
2. `DialogContent stickyHeader` that moves the close button, plus `DialogHeader sticky`. Two props to keep in step.
3. `DialogHeader sticky` renders its own close button. Duplicates `closeLabel` / `closeButtonSize` and ignores
   `showCloseButton`.

Recommendation: option 1.
