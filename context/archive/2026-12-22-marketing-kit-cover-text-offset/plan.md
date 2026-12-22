# Plan: marketing-kit-cover-text-offset

## Approach
One phase, tests first: an "offset" anchor on the placement record over a new "safe area" region; `layOutText` lays
the block out at the area's top, measures it and moves it by whole rows.

## Phases
### Phase 1: text offset
- Tests (`tests/og/photo-cover.test.ts`, "the text offset"): the area is rows 288 to 1248 of 1920 (and at half size,
  and inside the band of a wider frame); 0, 50, 100 at the area's top, middle and foot with the same block height;
  100 above the 672 px foot and above `lower`; the same pixels shifted; fractions answered, no position; the scrim
  stripe; `title-bottom` and `pill`; half-size scaling; tone `auto` under the offset text; refused with a position, on
  `title-top`, `title-center`, `photo`, under 0 and over 100, and taller than the area (naming its rows).
- `photo-cover.ts`, exports, README, CHANGELOG, 0.80.0.
- Done when: the photo-cover tests, typecheck, eslint and the language gate pass.

## Progress
- [x] Phase 1: text offset (17 new cases, `auto` beside an offset refused; merged with master (0.79.0 people finder), og tests 269 passed; typecheck, eslint, language gate green)
