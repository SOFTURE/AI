# Plan: theme-notion-filter-chip-touch-1610

## Approach
- `FilterChip.tsx`: `size?: "default" | "touch"` on `FilterChipProps` and `FilterChipAddProps`; `TOUCH_PILL_CLASS =
  "max-md:h-touch-target max-md:px-3"` added after the pill class when `size === "touch"`, and `data-size="touch"` on
  the trigger (as `TabBar`). The default output is unchanged.

## Phases
### Phase 1: touch size (TDD)
- Tests first (red) in `tests/notion/FilterChip.test.tsx`: `size="touch"` on `FilterChip` and on `FilterChipAdd`
  carries `max-md:h-touch-target`, `max-md:px-3`, keeps `h-6` (the `md` and up height) and `data-size="touch"`; the
  default has neither.
- Code, README, CHANGELOG `## Unreleased`; a Chromium check that the touch pill is 44 px high at 390 px and 24 px at
  1024 px.
- Done when: `npx vitest run themes/theme-notion` and the repo tests pass; typecheck, lint and build pass.

### Phase 2: Design System artifact
- Patch the FilterChip pills in `bundle.js` to take `size`, add the classes to `bundle.css`, the type, a note on the
  card; publish.

## Decisions (auto)
- Touch only below `md`, as the issue asks; the default stays `h-6` (no change for apps that did not ask).
- Same prop on `FilterChipAdd`, since it sits in the same row and must match the height.
- Released as a minor with the other entries under `Unreleased` (new prop, no breaking change).

## Progress
- [x] Phase 1: touch size (TDD) (90ccb0f; red first: `npx vitest run themes/theme-notion/tests/notion/FilterChip.test.tsx` 2 of 12 failed with no `size`; after: 12 passed; `npx vitest run themes/theme-notion tests/repo` 114 files, 2581 passed; Chromium on the compiled gallery css: the touch pill is 44 px high with 12 px padding at 390 px and 24 px with 8 px at 1024 px, the default pill 24 px at both; `npm run typecheck`, ESLint, `npm run lint:language` and `npm run build` pass)
- [x] Phase 2: Design System artifact (version 123-124: `FilterChip` and `FilterChipAdd` in `bundle.js` take `size` and set `data-size` and the touch classes; `max-md:px-3` appended to `bundle.css` (`max-md:h-touch-target` was already there, after `h-6`); `size` in `index.d.ts`; a note on the FilterChip card; `lastChange` in the index; checked in Chromium from the published bundle: touch chips 44 px at 390 px, the default 24 px, no console error)
