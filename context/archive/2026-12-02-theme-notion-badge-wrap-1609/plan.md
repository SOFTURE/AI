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
- [x] Phase 1: wrap prop (TDD) (01c1795; red first: `npx vitest run themes/theme-notion/tests/ui/badge.test.tsx` 8 of 58
  failed with no `wrap`; then the upstream guard failed until the badge deltas named the new const, signature,
  `data-wrap` and class merge; after: `npx vitest run themes/theme-notion tests/repo` 114 files, 2592 passed, 81 skipped
  (the deploy-workflows suite needed `openssh-client` in the container); `notion-slots.json` by `UPDATE_FIXTURES=1`;
  the four `gallery.png` baselines regenerated in Chromium 1243; Chromium check of the `Badge[wrap]` case at 120 px,
  light and dark: the tag grows to 62 px on three lines and the secondary badge to 54 px, `scrollWidth` equals
  `clientWidth` (nothing clipped), no console error; `npm run typecheck`, ESLint, the language gate and `npm run build`
  pass)
- [x] Phase 2: Design System artifact (version 125-126: `Badge` in `bundle.js` patched to take `wrap` (classes and
  `data-wrap`), `min-h-5` and `wrap-anywhere` appended to `bundle.css` as a trailing `@layer utilities{}`, `wrap` in
  `index.d.ts`, a wrapping example and a note on the Badge card, `lastChange` in the index; checked in Chromium: the
  card's wrapped tag is 62 px high with nothing clipped, a plain tag stays 20 px, no console error)
