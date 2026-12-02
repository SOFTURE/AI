# Plan: theme-notion-badge-wrap-1609

## Approach
- `src/ui/badge.tsx`: `wrap?: boolean` (default `false`), destructured so it never reaches the DOM; when set, the
  classes `h-auto min-h-5 whitespace-normal wrap-anywhere text-start` are merged after the variant classes and before
  the caller's `className`, and the element carries `data-wrap="true"`. Colours, padding, radius and `max-w-full` stay.
- `tests/upstream/deltas.ts`: the delta for the changed function body.
- Gallery: one `Badge wrap` case (a `tag` and a `secondary` badge with long text in a 120 px box); class fixture and
  visual baselines regenerated where they change.
- README: the badge paragraph names `wrap`; CHANGELOG `## Unreleased` entry.

## Phases
### Phase 1: wrap prop (TDD)
- Tests first (red) in `tests/ui/badge.test.tsx`: with `wrap` a tag renders `h-auto min-h-5 whitespace-normal
  wrap-anywhere text-start` and `data-wrap="true"`, without `h-5` or `whitespace-nowrap`, with its colour classes and
  `px-1.5`; every variant wraps; without `wrap` nothing changes; `wrap` is not an attribute on the span; a caller's
  `className` still wins.
- Code, deltas, gallery case, fixture, baselines, README, CHANGELOG; a Chromium check that a wrapped tag in a 120 px
  box shows every word on two or more lines and none is clipped.
- Done when: `npx vitest run themes/theme-notion` and the repository tests pass; typecheck, lint, build pass.

### Phase 2: Design System artifact
- Patch the `Badge` in `bundle.js` by its `data-slot`, add the classes to `bundle.css` if missing, types and the Badge
  card; publish.

## Decisions (auto)
- Option 2 of the research (boolean prop, no cva axis): the gallery matrix and its baselines stay as they are.
- `wrap-anywhere` over `break-words`: a single long word breaks inside the badge instead of being clipped.
- Released with #1607 and #1610 as theme-notion 0.46.0 (minor: a new prop, nothing breaks).

## Progress
- [ ] Phase 1: wrap prop (TDD)
- [ ] Phase 2: Design System artifact
