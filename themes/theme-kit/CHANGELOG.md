# Changelog

Newest first. Each version lists what changed for an app or a theme package that uses the kit.

## 0.1.12

- Component classes (issue 2176): `ThemeDefinition.componentClasses` (optional, ordered `[className, utilities]`
  pairs). `buildThemeCss` writes each as `:where(.<className>) { @apply <utilities>; }` in the utilities layer, last,
  so a theme's component can render one short class instead of its whole utility list on every row. `checkTheme`
  checks the names (kebab-case) and the utilities (no `;`, braces or line break); `extendTheme` keeps the base's list.
  - Migrate: nothing. A theme without the field gets the same CSS as before.

## 0.1.11

- Dependencies (#1692): `tailwind-merge` ^3.7.3.

## 0.1.10

- List density (#1341): a list is `compact` (tight rows, no line between them, the default) or `roomy` (a quiet line
  between rows, more room around each), picked with `data-density` on `<html>`, a page, a section or a panel; the
  nearest attribute wins. `buildThemeCss` writes each density as `--list-row-y`, `--list-item-y` and
  `--list-divider-width` (compact on `:root` and `[data-density="compact"]`, roomy on `[data-density="roomy"]`), so
  every theme's `theme.css` carries them. New exports `DENSITIES`, `Density`, `DensityScale`, `DEFAULT_DENSITY`,
  `LIST_DENSITY_VARIABLES`; `ThemeDefinition.density` and `extendTheme`'s `density` (optional) replace the default
  scale, checked like any other token.
  - Migrate: nothing. Without `data-density` the variables hold the compact values and nothing reads them yet.

## 0.1.9

- The entries `.`, `./react`, `./next` are declared Workers-safe (`softure.workers`, runtime-providers RP-7); `./build` stays a
  Node build tool.
  - Migrate: nothing.

## 0.1.8

- Text size on mobile Safari (#1056): `base.css` sets `-webkit-text-size-adjust: 100%` and `text-size-adjust: 100%`
  on `html`, as Tailwind's full preflight does and the scoped `preflight.css` does not. Without it, iOS Safari
  enlarged the text of a block wider than the viewport, such as a `Table` that scrolls sideways (cells at about 1.6x
  the token size). An app gets the fix through its theme's `base.css`; one that set the rule itself can drop it.

## 0.1.7

- `cn` and spacing tokens (#860): `createThemeCn(definition)` registers the theme's `sizes` names (`row-height`,
  `control-height`, `touch-target`, …) as tailwind-merge spacing values, so `cn("size-7", "size-touch-target")` gives
  `"size-touch-target"` instead of keeping both classes and letting stylesheet order decide. `createCn` takes the same
  names as a `sizes` option. A theme's `cn` (`createThemeCn(theme)`) gets the fix with the kit's patch alone; an app
  needs no change, and can drop any workaround that removed the numeric class by hand. A definition without `sizes`
  still works.

## 0.1.6

- Manifest icons (#854): `drawAppIcon` takes `shape: "maskable"` (full bleed, the glyph at half the side, inside the
  W3C safe zone of 80 %), `glyphScale` (the glyph's share of the side; 0.625 by default, 0.5 for `maskable`) and
  `strokeWidth` (an icon-data glyph's stroke, 2 by default). An out-of-range option throws; a maskable glyph above
  `MASKABLE_SAFE_ZONE / √2` (≈ 0.566) is refused, since a launcher would cut it. `renderIconSvg(icon, color, {
  strokeWidth })` takes the stroke too. New constants `MANIFEST_ICON_SIZE` (192 × 192), `MANIFEST_LARGE_ICON_SIZE`
  (512 × 512) and `MASKABLE_SAFE_ZONE`. Defaults are unchanged, so existing icons draw the same. An app that draws its
  manifest icons itself can replace that code with the README's `app/manifest.ts` and `app/icons/[variant]/route.ts`
  examples; pass `glyphScale` (e.g. `0.68`) and `strokeWidth` (e.g. the theme's `ICON_STROKE_WIDTH + 0.5`) to keep
  its own proportions.

## 0.1.5

- App icon (#839): `@softure-ai/theme-kit/next` exports `drawAppIcon({ theme, icon, size, tone, scheme, shape })`, the
  `next/og` image for `app/icon.tsx` and `app/apple-icon.tsx` in any theme's colours, with `APP_ICON_SIZE` (32 × 32),
  `APPLE_ICON_SIZE` (180 × 180), `buildAppIconElement` and `renderIconSvg`. The glyph is icon data
  (`import { Wallet } from "lucide"`) or `{ svg }` markup. `next` `^16.0.0` is a new optional peer, needed only for
  `/next`. An app that draws its icon itself can replace its `icon.tsx` / `apple-icon.tsx` with the README's
  examples: add `lucide` (the same icons as lucide-react, as data) and drop the `renderToStaticMarkup` step.
- `getThemeColor(theme, name, scheme)` (#839): a colour's value in one scheme, aliases followed.

## 0.1.4

- Themes re-export the kit's stylesheets (#795): `softure-theme-css` also writes `dist/preflight.css`,
  `dist/base.css` and `dist/maplibre.css` into every theme, each one `@import "@softure-ai/theme-kit/<name>.css";`,
  and the theme contract requires the matching `exports`. `KIT_STYLESHEETS` and `buildKitStylesheetReexport` in
  `/build`; `parseThemePackageConfig` refuses a theme stylesheet named like a kit one. A theme package adds the three
  exports (`tests/repo/themes.test.ts` checks it); the kit keeps exporting its own files.

## 0.1.3

- `base.css` (#746): every element's `border-color` is the theme's `border` and its `outline-color` a half-transparent
  `ring` (shadcn/ui's `* { @apply border-border outline-ring/50; }`), in `@layer base` after Tailwind's preflight. A
  `border` without a colour class (table rows, accordion items, alerts, sheets) no longer draws in the text colour; a
  `border-*` or `outline-*` utility still wins. An app that imports `base.css` changes nothing; one that kept the
  shadcn rule in its own `globals.css` can drop it.

## 0.1.2

- `base.css` (#718): the page base for an app on the scoped `preflight.css`: `body` without the browser's margin, on
  the theme's `background`, `foreground` and sans font, in `@layer base`. Radix portals on `body` inherit it.
- `maplibre.css` (#718): the theme's sans font on MapLibre maps, unlayered and more specific than `maplibre-gl.css`,
  so it wins in any load order.
- Both read only contract tokens and go through the app's Tailwind (`--theme()`), after the theme's `theme.css`.

## 0.1.1

- No change to the package itself: the first version published through the npm trusted publisher (OIDC) with
  provenance, without a token.

## 0.1.0

- First version: `ThemeDefinition` and `SHADCN_COLOR_ROLES` (the token contract), `buildThemeCss` (tokens on
  `:root`, dark by the system setting and by `.dark` / `[data-theme]`, the Tailwind `@theme inline` block),
  `findMissingColorRoles`, `createCn` and `createThemeCn`, `useIsMobile` (`./react`) and `preflight.css` (#708).
- The theme package contract (#708): `defineTheme` (checks a theme where it is declared), `checkTheme` (the problems
  as a list), `extendTheme` (a variant of an existing theme), the `softure-theme-css` command that builds every theme
  package's `theme.css` from `softureTheme` in its `package.json`, and `./build` (`parseThemePackageConfig`,
  `buildThemeStylesheet`, `writeThemeStylesheets`, `buildThemePackage`).
