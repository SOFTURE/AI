# Implementation review: theme-notion-component-classes-2176

Verdict: approve.

- Acceptance of #2176: `Status` renders 56 characters of `class`, a default `Badge` 33, a default `Button` 50, a
  `SortableItem` 40 (was about 540, 645 and 274); `tests/component-classes.test.tsx` pins each string and the 60
  character ceiling of the default variant. On the issue's screen that is about 52 KB less markup.
- Look unchanged: visual baselines of the gallery and the bridge page pass in light and dark, desktop and phone; a
  computed-style comparison of every gallery element (rest, hover, focus-visible, active) shows no difference beyond
  one text-only button's gap, which now follows its size as intended.
- Cascade: rules are `:where()` in the utilities layer after Tailwind's utilities, so a `className` utility wins as
  tailwind-merge made it, and the component's variant rules keep beating plain utilities (research, D1).
- Name clash found and fixed before the PR: ui 0.3.15 already owns `sft-button*`; the theme's names are `notion-*`.
- Public API kept: `badgeVariants` / `buttonVariants` are still cva with the same axes (inventory test), returning the
  short classes. The upstream guard lists the badge and button deltas with their reason.
- Residual risk: an app test that asserted a utility class on these components must assert data attributes or the
  computed style instead (CHANGELOG migrate note). The NOTION · Design System artifact keeps rendering utilities and
  looks the same (D5).
- Versions: theme-kit 0.1.12 (patch, additive), theme-notion 0.70.0 (minor, depends on theme-kit ^0.1.12).
