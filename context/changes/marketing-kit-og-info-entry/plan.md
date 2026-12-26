# Plan: marketing-kit-og-info-entry

## Approach
Move the cover's limits and geometry out of `photo-cover.ts` into `src/og/cover-geometry.ts` (pure, no imports but
types); `photo-cover.ts` imports them and `/og` exports them from there, so every `/og` name keeps its value. Add
`src/og/info.ts`, published as `@softure-ai/marketing-kit/og/info`, that re-exports only the read-only helpers
(photo, font files, fonts, glyphs, cover geometry) and the types. A test proves at run time that importing it loads
neither satori nor resvg, and a static walk keeps the graph clean.

## Decisions (auto)
- D1 Entry name `./og/info` (the issue's suggestion); `/og` keeps exporting everything, the info names included.
- D2 Moved, not duplicated: one source for the limits, so `/og` and `/og/info` hand out the same values.
- D3 The light entry takes what reads: photo (`readPhotoInfo`, orientation, `getCoverCrop`), font files
  (`readFontFileInfo`, `findMissingCharacters`, `FONT_USES`), fonts (`loadOgFonts`, `pickWeight`,
  `toFontFamilyCss`, kinds, weights), glyphs (`findMissingGlyphs`, `describeCharacter`, `selectSatoriFont`,
  `loadCharacterMap`, `readCharacterMap`), the cover's limits and geometry, and every cover type. Templates, the
  config loader and drawing stay in `/og` only.
- D4 Run-time guard: a child Node process (tsx, source condition) registers a `module.registerHooks` resolve hook,
  imports `src/og/info.ts` and lists what was resolved; the test asserts no `satori`, `@resvg/resvg-js`, `jpeg-js`,
  `playwright` or `hyperframes`, and the same probe on `src/og/index.ts` does see satori (the probe works). A static
  walk in `tests/og/imports.test.ts` checks the same on the source graph.
- D5 README: the `/og` bundling note names `/og/info` and lists `satori` next to `@resvg/resvg-js` for
  `serverExternalPackages`.
- D6 Patch 0.83.3 (no export removed; like 0.83.2).

## Phase 1 (tests first)
- `tests/og/info-entry.test.ts`: run-time probe (D4) and that `/og/info` exports the same values as `/og` for every
  name it has. Red before (no `src/og/info.ts`).

## Phase 2 (implementation)
- `src/og/cover-geometry.ts`, `src/og/photo-cover.ts`, `src/og/index.ts`, `src/og/info.ts`, `package.json` exports,
  static walk in `tests/og/imports.test.ts`, README, CHANGELOG 0.83.3, version bump.
- Done when: og tests, typecheck, ESLint, language gate and the package build are green, and `dist/og/info.js` loads
  without satori (probe on the built file).

## Progress
- [x] Phase 1 (6ff3720): `tests/og/info-entry.test.ts` red before the entry existed (`Cannot find module
  '../../src/og/info.js'`); the run-time probe on `src/og/index.ts` sees satori and resvg. Committed with phase 2,
  since the pre-commit typecheck refuses a test that imports a missing module.
- [x] Phase 2 (6ff3720): `cover-geometry.ts` (moved, `photo-cover.ts` re-exports), `info.ts`, `./og/info` export,
  static walk, README, CHANGELOG 0.83.3. Built entry, probed through the package name without the source
  condition (Node 22.24, `module.registerHooks`): `/og/info` resolves 23 modules, none of satori, resvg, jpeg-js,
  heap +0.8 MB; `/og` resolves 491 with all three, heap +19.6 MB. og tests and `satori-isolation` 280 passed; `tsc -p
  tools/marketing-kit`, ESLint on the changed files, `lint:language` and the package build clean.
