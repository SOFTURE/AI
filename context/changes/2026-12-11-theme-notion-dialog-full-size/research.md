---
change_id: theme-notion-dialog-full-size
---

# Research

- `src/ui/dialog.tsx`: the base classes centre the dialog (`top-[50%] left-[50%] translate-x/y-[-50%]`), cap it with
  `max-w-[calc(100%-2rem)] sm:max-w-lg`, round it (`rounded-xl`) and pad it (`p-6`). `cn` is `tailwind-merge`, so a size's
  `top-0`, `translate-x-0`, `max-w-none`, `rounded-none` replace the base classes.
- `lg` is a flex column with a fixed height that scrolls inside. The close button's sticky-header classes already handle
  both the grid (`form`) and the `lg` column (`order-first`, gap cancelled), so a column layout reuses a tested path.
- The sticky header (`-top-6 -mt-6 -mx-6`) and sticky footer (`-bottom-6 -mb-6 -mx-6`) assume the content's `p-6`: a
  sticky box sticks at the scroll container's padding edge. Adding the safe-area insets to the padding would break
  both offsets and the absolute close button's `top-4 right-4`.
- Safe area without touching the padding: border widths equal to `env(safe-area-inset-*)`. The background paints under
  the border (`background-clip: border-box`), the border colour is transparent, and the padding box (where sticky
  offsets, the absolute close button and scrolling live) moves inside the insets. Preflight sets `border-style: solid`
  with zero width, so only the widths are needed. `Sheet` already uses `env(safe-area-inset-*)` for its sides.
- Short content: in a column, `mt-auto` on the footer keeps it at the window's bottom; long content scrolls and the
  sticky footer stays at the bottom edge.
- The issue's workaround (`top-0 left-0 h-dvh max-h-dvh w-full max-w-none translate-x-0 translate-y-0 content-start
  overflow-y-auto rounded-none sm:max-w-none`) confirms the class set.
