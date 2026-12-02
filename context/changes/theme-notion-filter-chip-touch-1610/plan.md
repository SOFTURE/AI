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
- [ ] Phase 1: touch size (TDD)
- [ ] Phase 2: Design System artifact
