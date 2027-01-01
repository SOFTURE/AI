# Research: theme-notion-component-classes-2176

## Where the classes come from
- `src/ui/badge.tsx`: `badgeVariants` (cva) base of 330 characters, 7 variants, a palette colour per compound variant
  (every variant but `destructive`), `BADGE_WRAP_CLASSES` for `wrap`. `cn` (tailwind-merge) merges `className`.
- `src/notion/Status.tsx`: a ghost `Badge` plus `gap-1.5 px-0 text-sm font-normal [&>svg]:size-4 [&>svg]:shrink-0` and
  a palette text colour; tailwind-merge drops the badge's `gap-1 px-2 text-xs font-medium [&>svg]:size-3`.
- `src/ui/button.tsx`: `buttonVariants` (cva) base of 390 characters, 7 variants, 12 sizes.
- `src/notion/Sortable.tsx`: `SORTABLE_ITEM_CLASSES` (274 characters) incl. the `group/sortable-item` marker, which
  must stay on the element (Tailwind's group variants select on it).
- `badgeVariants` is also used by `MarkPopover`; `buttonVariants` by `FileInput` and `MarkPopover`.

## How the stylesheet reaches the app
- `softure-theme-css` (theme-kit) writes `dist/theme.css` = `@import` of `softureTheme.imports`, `@source` of the
  component folders, then `buildThemeCss(theme)` (tokens, `dark` custom variant, `@theme inline`). The app imports it
  after `tailwindcss`; its Tailwind compiles it. Tests (`theme-css.test.ts`, `tailwind-classes.test.ts`) and the
  visual gallery build the same text with `buildThemeStylesheet({ theme: NOTION_THEME, ... })`.
- `softureTheme.imports` accepts package names only, and the tests write `theme.css` into temp folders, so a relative
  `@import "./components.css"` would not resolve there. Rules carried by the theme definition reach every path.

## Cascade check (prototype with `@tailwindcss/node` over the real theme)
- `@layer utilities { :where(.sft-x) { @apply ... } }` after the theme compiles every variant the four components use:
  `hover:` (with `@media (hover: hover)`), `focus-visible:`, `dark:` (the theme's custom variant), `[a&]:hover:`
  (`a:where(.sft-x):hover`), `has-[>svg:first-child]:`, `[&_svg:not([class*='size-'])]:`, `md:`, `data-[dragging]:`.
- The block lands after Tailwind's generated utilities in the same layer. With `:where()` every rule is exactly one
  class weaker than the utility it replaces, and comes later: a plain utility in `className` beats the component's
  plain rule (as tailwind-merge made it), a variant utility in `className` beats the component's variant rule, and the
  component's variant rule still beats a plain `className` utility (`hover:bg-accent` over `bg-transparent`), as
  before. Ties between component rules follow source order: base, variant, size, colour, as cva + tailwind-merge did.
- Inside one `@apply` Tailwind sorts the utilities as in the utilities layer, so each cva part becomes its own rule
  (no conflicting utilities inside one rule).

## Tests touching the classes
- `tests/parity.test.tsx` (fixture `notion-slots.json`, rewritten with `UPDATE_FIXTURES=1`), `tests/tailwind-classes.test.ts`
  (every source class generates CSS), `tests/upstream.test.ts` (deltas), unit tests asserting utilities on buttons and
  badges, the visual gallery (`visual/gallery.spec.ts`, light and dark screenshots).
