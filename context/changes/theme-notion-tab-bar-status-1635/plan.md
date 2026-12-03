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
- [ ] Phase 1: status, no current tab, sub level (TDD)
- [ ] Phase 2: Design System artifact
