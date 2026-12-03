# Plan: theme-notion-tab-bar-status-1635

## Approach
- `src/notion/TabBar.tsx`:
  - `TabBarStatusTone = "success" | "warning" | "danger" | "neutral"`, `TabBarStatus { tone; label }`,
    `TabBarItem.status?`. After the count: `<span aria-hidden data-slot="tab-bar-status" data-tone class="inline-flex
    <tone text>"><Icon class="size-3.5!"/></span><span data-slot="tab-bar-status-label" class="sr-only">, label</span>`.
    Icons: success `CircleCheck`, warning `TriangleAlert`, danger `CircleX`, neutral `Circle` (hollow dot); colours
    from `TONE_TEXT` (neutral = `muted`).
  - `current: Key | null`; `useStripScroll` skips the scroll for `null` and still marks the edges.
  - `level?: "top" | "sub"` (default `top`): the sub nav class has no border; the sub link class is `h-6`, `px-1.5`,
    `text-ui` (regular weight), 14 px icons, the current tab `bg-accent` with no underline; `data-level="sub"` on the
    nav. `size="touch"` still adds the touch class after it. The top strip's classes stay as they are.
  - Export the new types from `src/index.ts`.
- Gallery: `TabBar[status]` (every tone, `current={null}`) and `TabBar[level=sub]` (a top strip and a sub strip under
  it); class fixture and `gallery.png` baselines regenerated.
- README: status, `current={null}` and the nested strips with an example; CHANGELOG `## Unreleased`.

## Phases
### Phase 1: status, no current tab, sub level (TDD)
- Tests first (red): each tone's mark (icon, colour, `aria-hidden`, after the count) and the hidden label in the
  link's text; `current={null}` renders no `aria-current`; in happy-dom `current={null}` does not scroll and still
  marks the overflow edges; `level="sub"` nav without `border-b` and `data-level="sub"`, link with the pill classes,
  and with `size="touch"` the touch height wins; no new prop keeps today's markup exactly.
- Code, gallery, fixture, baselines, README, CHANGELOG; a Chromium check at 390 and 1280 px, light and dark: the mark
  is 14 x 14 after the label/count, the touch tab stays 44 px high, the sub strip has no bottom border.
- Done when: `npx vitest run themes/theme-notion tests/repo` passes; typecheck, lint, build pass.

### Phase 2: Design System artifact
- Patch `TabBar` in `bundle.js` by its `data-slot`, add the missing classes to `bundle.css`, types and the card;
  publish.

## Decisions (auto)
- Option 1 of the research: `status` is data and the theme owns the icon and colour.
- `level` (`"top" | "sub"`) rather than `variant`: it names the strip's place, and `variant` is already a visual
  switch elsewhere.
- Sub look: no border, `h-6` tabs in regular 14 px text, current tab as a filled pill, so it never draws a second
  underline.
- The hidden label starts with ", " so it reads apart from the label and the count.
- Minor release of theme-notion (new optional props; `current` widened, nothing breaks).

## Progress
- [x] Phase 1: status, no current tab, sub level (TDD) (c944b17; red first: `npx vitest run
  themes/theme-notion/tests/notion/TabBar` 7 of 32 failed with no `status`, `level` or nullable `current`; after:
  `npx vitest run tests/repo themes/theme-notion` 114 files, 2645 passed, 81 skipped (the deploy-workflows suite needed
  `openssh-client` in the container); `notion-slots.json` by `UPDATE_FIXTURES=1`; the four `gallery.png` baselines
  regenerated in Chromium 1243 (`test:visual gallery.spec.ts`, 180 passed, axe included); Chromium check of
  `TabBar[status]` and `TabBar[level=sub]` at 390 px light and 1280 px dark: every mark 14 x 14 after the label and
  count in its tone's colour, no tab current with `null`, the sub nav's bottom border 0 px and its current tab on
  `bg-accent`, tabs 28 px (sub 24 px), no console error; `npm run typecheck`, ESLint, the language gate and
  `npm run build -w @softure-ai/theme-notion` pass; PR #1638)
- [x] Phase 2: Design System artifact (version 137-138: the `NotionDSTabBar1477` module in `bundle.js` takes `status`,
  `current` `null`, `level="sub"` and `linkComponent`; `size-3.5!`, `[&_svg]:size-3.5` and
  `aria-[current=page]:bg-accent` appended to `bundle.css` as a trailing `@layer utilities{}`; types in `index.d.ts`;
  the TabBar card's README and preview (a strip with no tab chosen, groups and a sub strip); `lastChange` in the index;
  checked in Chromium light and dark: four 14 px marks per strip, the label in each tab's text, the sub strip without a
  border, no console error)
