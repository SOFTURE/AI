# Research: theme-notion-badge-icon-size-2183

## Findings
- theme-kit `buildThemeCss` writes each component class as `:where(.<name>) { @apply <utilities>; }` in
  `@layer utilities`, after Tailwind's own utilities (`themes/theme-kit/src/build-theme-css.ts`).
- Compiled by the real Tailwind CLI (the `theme-css` test setup), `:where(.notion-badge)` nests `&>svg { width:
  calc(var(--spacing) * 3); height: ... }`: the selector `:where(.notion-badge)>svg` weighs one element (0,0,1). An
  icon's `.size-3\.5` weighs one class (0,1,0) and wins. In 0.69.0 the badge carried `[&>svg]:size-3`, i.e.
  `.\[\&\>svg\]\:size-3>svg` (0,1,1), which beat the icon's utility.
- Child rules of the component classes: Badge `[&>svg]:pointer-events-none [&>svg]:size-3`; Status
  `[&>svg]:size-4 [&>svg]:shrink-0`; Button `[&_svg]:pointer-events-none [&_svg]:shrink-0` plus the
  `[&_svg:not([class*='size-'])]` sizes, whose guard already let an icon's size win in 0.69.0.
- Restoring the old weight (0,1,1) inside `:where()` would need a selector trick (`:not(.x)` on the child) or a second,
  unwrapped rule per component in theme-kit; at (0,1,1) after Tailwind's utilities the rule would also tie with, and
  beat by order, a `className="[&>svg]:size-4"` on the badge, which 0.69.0 let win through tailwind-merge. Restoring
  is therefore not a one-line change and risks a second precedence change.
- Upstream shadcn/ui's badge uses the same `[&>svg]:size-3`; `Button` already lets an icon's own size win.
- The adopting app that found it removed its two icon utilities; nothing is blocked.
