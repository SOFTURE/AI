# Plan: marketing-kit-photo-cover-memory

## Approach
One drawing helper (`drawSvg`, `src/og/draw-svg.ts`) draws through `renderAsync` and reads the pixels once, so the
parsed tree and the photo's bytes are freed by the native task and only the frame wrapper waits for collection. The
cover's text is drawn in a row window around its glyphs (`getBBox` plus the shadow's reach), falling back to the full
frame when the drawn pixels touch the window's edge. Each text layout is drawn once per cover (memoised by placement
and ink), the four position probes run at once, and the quarter-scale photo sample is drawn once for the detail and
the tone. `encodeJpeg` lets an app pass a faster encoder; `jpeg-js` stays the default.

## Decisions (auto)
- D1 `renderAsync` instead of a `free()` (resvg-js 2.6.2 has none): it is the only way to drop the parsed tree and
  the photo's bytes when the drawing is done; the leftover frame is the size of the drawing.
- D2 Text in a window, not a transparent frame of the photo's size: measured, the shadow blur is the cost and the
  window draws byte-identical pixels; the window keeps the frame's columns and moves rows by an integer.
- D3 Proposal 3 (pre-scale large photos) is not taken: with the sample shared and `renderAsync`, a cover decodes the
  photo twice (sample, final) and never holds two decoded copies at once; pre-scaling decodes it once more and changes
  the pixels of large photos. The peak is measured after the change and reported on the issue.
- D4 Proposal 4 as an option, `encodeJpeg({ data, width, height, quality })`, not an optional dependency on an encoder
  the kit would look up: the kit keeps no native encoder in its install and an app picks its own (README: sharp).
  The answer must be a JPEG (SOI marker), else the cover fails with an error naming it.
- D5 Patch 0.83.2: `@softure-ai/deploy` accepts marketing-kit up to `^0.83.0`.

## Phase 1 (tests first)
- `tests/og/photo-cover-memory.test.ts`: per `kicker-title` cover with `tone: "auto"` and `textPosition: "auto"`,
  counts the drawings (mocked `@resvg/resvg-js` wrapper) and asserts one full-frame drawing (the final one) and at most
  six drawings; resident memory after eight 1080x1920 covers stays under a ceiling. Both fail before.
- Byte equality: a script (outside the repository) renders a matrix of covers (every layout, position, tone, offset,
  accent, 540x960 and 1080x1920) before and after and compares the JPEGs.

## Phase 2 (implementation)
- `draw-svg.ts`; `photo-cover.ts` (window, memo, parallel probes, shared sample, `encodeJpeg`, no extra copy);
  `cover-people.ts` (`samplePhoto` from drawn pixels); `people.ts`, `render.ts` untouched.
- README `renderPhotoCover` section, CHANGELOG 0.83.2, version bump.
- Done when: og tests, the memory test, typecheck, ESLint, language gate green; the byte comparison shows 0 differing
  covers; the bench is recorded on Progress.

## Progress
