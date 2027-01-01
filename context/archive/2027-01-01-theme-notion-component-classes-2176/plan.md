# Plan: theme-notion-component-classes-2176

## Approach
- theme-kit 0.1.12: `ThemeDefinition.componentClasses?: readonly (readonly [className, utilities])[]`. `checkTheme`
  checks the names (kebab-case) and the utilities (not empty, no `;`, braces or line break); `buildThemeCss` writes
  them, in order, at the end as `@layer utilities { :where(.<name>) { @apply <utilities>; } }`. `extendTheme` keeps
  the base's list.
- theme-notion: `src/component-classes.ts` (no React) holds the utilities of each part and `COMPONENT_CLASSES` (the
  ordered rules): badge base, variants, colours, wrap; status; button base, variants, sizes; sortable item.
  `NOTION_THEME` carries them. `badgeVariants` / `buttonVariants` stay cva, with the component class names as values;
  `Status` and `SortableItem` render their class. README section, CHANGELOG `## 0.70.0`, dependency `^0.1.12`.
- Tests: `tests/component-classes.test.tsx` asserts the rendered `class` length of each component in its default
  variant (at most 60) and that every rule's utilities generate CSS; existing class assertions read the component
  classes through a test helper that expands them back into utilities; parity fixture rewritten.

## Decisions (auto)
- D1 Rules in `@layer utilities` with `:where()` (research, cascade check), not `@layer components`, where any
  `className` utility would also beat the component's hover and dark rules.
- D2 The rules ride in the theme definition (theme-kit field), not a separate stylesheet: no new app import, and the
  tests and the gallery that build `theme.css` from `NOTION_THEME` get them for free.
- D3 Naming `notion-<component>[-<variant>]`, `notion-btn` for the button (a default button stays under 60
  characters), not the issue's `sft-` example: `@softure-ai/ui` already renders `sft-button`, `sft-button-primary`…
  (issue 2044), and the same names would style each other's buttons on a page that uses both (the bridge page's
  baselines caught it). Button sizes `notion-btn-size-<size>` (a size and a variant are both called `default`); badge
  colours `notion-badge-color-<color>` (a colour and a variant are both `default`).
- D4 Status keeps its palette text colour as the utility (`text-green`, 10 characters): one rule per colour buys nothing.
- D5 The NOTION · Design System artifact is not republished: it renders the utility lists and its CSS holds them, so
  it looks the same; only the markup of the package changes.
- D6 Versions: theme-kit 0.1.12 (patch, additive, dependents on `^0.1.x`); theme-notion 0.70.0 (minor, no workspace
  package depends on it).

## Phase 1: theme-kit component classes
- Red tests in `build-theme-css.test.ts` / `check-theme.test.ts`, then the field, check, writer, README, CHANGELOG.
- Done when: theme-kit tests, typecheck, lint green.

## Phase 2: theme-notion renders component classes
- Red: the class-length test fails on 0.69.0 markup. Then the rules module, the four components, the test helper,
  fixture update, upstream deltas, README, CHANGELOG, versions.
- Done when: theme-notion tests, typecheck, lint (incl. language gate), build green; visual gallery (light and dark)
  unchanged against the committed baselines.

## Risks and rollback
- A `className` that relied on tailwind-merge dropping a component's variant rule of equal weight may now lose to it;
  the cascade check shows the weights keep the old winner for the cases the package uses. Rollback: revert the PR.

## Progress
- [x] Phase 1 (d69944d): red first (4 theme-kit tests), then `componentClasses` in the definition, `checkTheme`,
  `buildThemeCss` and `extendTheme`; README "Component classes", CHANGELOG 0.1.12. theme-kit 101 tests green.
- [x] Phase 2 (7050542): red first (`tests/component-classes.test.tsx`: 7 of 8 fail on the 0.69.0 components), then
  the rules module, the four components, the test helper (`tests/component-classes.ts`), parity fixture, upstream
  deltas (badge 6, button 4), README, CHANGELOG 0.70.0. Look check: every element of the gallery compared old vs new
  in Chromium (computed style, rest, hover, focus-visible, active; light and dark, 1440 and 390 px): equal except a
  text-only `MarkPopover` close button whose gap follows its size (`gap-1`, was a cva conflict); the sm button keeps
  the inherited line height (`[line-height:inherit]`). Visual suite 268 passed (gallery and bridge, 4 projects); the
  first `sft-` names broke the bridge baselines (ui's `sft-button`), hence D3. Gates: theme-kit + theme-notion tests
  2,107 passed, typecheck, ESLint (zero warnings), language gate, both builds green.
