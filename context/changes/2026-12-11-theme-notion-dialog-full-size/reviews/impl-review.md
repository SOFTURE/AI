---
change_id: theme-notion-dialog-full-size
verdict: approved
---

# Implementation review

- `size="full"` covers every ask of #1758: the whole window (`top-0 left-0 w-full h-dvh`), no translate, no rounding,
  no width cap at any breakpoint, a column that scrolls inside with the content at the top, and the sticky header,
  footer and close button unchanged. `tailwind-merge` removes the base centring, gutter and `grid` classes, which the
  tests pin.
- The safe-area insets go on transparent borders, so the `p-6` padding box and every sticky offset stay valid; the
  browser check with forced insets shows the header, close button and footer moved inside them and held while
  scrolling. With zero insets the borders are 0 px and nothing changes.
- The footer's `mt-auto` keeps it at the window's bottom for short content, checked in Chromium.
- Upstream deltas, parity fixture, four gallery baselines, README, CHANGELOG 0.61.0, the version and the lockfile line
  move together; the lockfile diff is the version alone.
- The artifact mirrors the package (bundle, css, types, Dialog card, new DialogFull card).

Verdict: approved.
