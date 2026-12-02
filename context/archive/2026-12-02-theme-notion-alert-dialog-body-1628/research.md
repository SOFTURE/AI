# Research: theme-notion-alert-dialog-body-1628

## Findings
- `themes/theme-notion/src/ui/alert-dialog.tsx`: `AlertDialogContent` is `fixed top-[50%] left-[50%] grid w-full
  max-w-[calc(100%-2rem)] ... gap-4 p-6`; `size` (`default`, `sm`) sets only the width (`data-[size=sm]:max-w-xs`,
  `data-[size=default]:sm:max-w-lg`) and is read by the header, title, media and footer through
  `group/alert-dialog-content`. No `max-h`, no `overflow`: a tall content runs past the viewport.
- `AlertDialogHeader` is a centred grid (left-aligned from `sm` in the default size); `AlertDialogFooter` is
  `flex flex-col-reverse gap-2` (a 2-column grid in `sm`), a row from `sm`. Neither can stay in view today.
- `Dialog` precedent (#1515): `size="form"` adds `max-h-[calc(100dvh-2rem)] overflow-y-auto` and `DialogFooter sticky`
  pins the footer with `sticky -bottom-6 -mx-6 -mb-6`. The header scrolls away there unless `DialogHeader sticky`.
- `size` already means the width here, so a height option on the same prop would forbid a small, scrolling alert.
- Tailwind 4 `has-data-[slot=…]:` is already used in this file (the header reacts to `alert-dialog-media`), so the
  content can react to a body part without a new prop.
- Checks: `tests/ui/alert-dialog.test.tsx`, `tests/upstream.test.ts` with `tests/upstream/deltas.ts`,
  `tests/parity.test.tsx` (`tests/fixtures/notion-slots.json`), `tests/inventory.test.ts` (every export is in a gallery
  case and the README), gallery cases (`tests/gallery/cases.tsx`) with screenshots in `visual/`.
- The "NOTION · Design System" artifact carries `AlertDialog` in its `bundle.js`; it has to follow.

## Options
1. An `AlertDialogBody` part. The content, when it holds a body (`has-data-[slot=alert-dialog-body]`), caps its height
   and becomes a flex column; the header and the footer do not shrink, the body takes the rest and scrolls. The title
   and the buttons are always in view, with no sticky offsets tied to the padding, and every existing alert renders
   the same.
2. A `scroll` option on `AlertDialogContent` that scrolls the whole content plus a sticky footer, as in `Dialog`. The
   title scrolls away, and the footer's offsets depend on `p-6`.

Recommendation: option 1, the issue's second shape, which also keeps the header in view as the issue asks.
