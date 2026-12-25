# Plan: theme-notion-star-rating

## Approach
A new composition `src/notion/StarRating.tsx`: read only it renders five Lucide stars inside `role="img"`; with
`onValueChange` a `role="radiogroup"` of star buttons with roving tab focus. Texts in `en.starRating`; export, README,
gallery case, parity fixture, CHANGELOG; minor version 0.67.0.

## Decisions (auto)
- D1 One component with two modes (`onValueChange` given or not) instead of two: the app shows and edits the same stars.
- D2 Given stars in the palette's yellow: the design system's colour for a highlight; contrast of an icon is not a text check.
- D3 A value out of range or not whole is drawn rounded into 1 to `max` rather than thrown: a display never breaks.
- D4 No half stars: the adopting app keeps whole stars; a mean is a number next to the stars.

## Phase 1 (test-after)
- `tests/notion/StarRating.test.tsx`: image name and filled count, none, rounding, max and texts; picker roles, tab
  order, click, keys and their ends, hover preview, clear, touch size, disabled.
- Gallery case and fixture (`UPDATE_FIXTURES=1`), message-layer cases.
- Done when: the theme's suite, typecheck, lint and the language gate are green.

## Risks and rollback
- New export only; nothing existing changes. Rollback: revert.

## Progress
- [x] Phase 1: 14 StarRating tests; the theme's suite 91 files, 1956 tests pass (`npx vitest run themes/theme-notion`);
  `npm run typecheck` clean.
