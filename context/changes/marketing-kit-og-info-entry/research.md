# Research: marketing-kit-og-info-entry

## What `/og` loads
`src/og/index.ts` re-exports modules that statically import `satori` (`render.ts`, `photo-cover.ts`) and
`@resvg/resvg-js` (`render.ts`, `photo-cover.ts`, `draw-svg.ts`, `people.ts`; `cover-people.ts` through `draw-svg.ts`).
An ES module graph is loaded whole, so importing any name from `/og` evaluates satori.

## Where the read-only helpers live
- `photo.ts` (`readPhotoInfo`, `readTiffOrientation`, `getOrientedSize`, `getOrientationMatrix`, `getCoverCrop`):
  imports only `result.ts`.
- `font-file.ts` (`readFontFileInfo`, `findMissingCharacters`, `FONT_USES`), `font-tables.ts`, `character-map.ts`,
  `fonts.ts` (`loadOgFonts`, `pickWeight`, `toFontFamilyCss`, the font kinds and weights), `glyphs.ts`
  (`findMissingGlyphs`, `describeCharacter`, `selectSatoriFont`): `node:fs`, `node:path`, `node:zlib`, and
  `config/issues.ts`; none reaches satori or resvg.
- The cover's limits and geometry (`PHOTO_COVER_*`, `MAX_COVER_*`, `COVER_SAFE_*`, `MIN_COVER_ACCENT_CONTRAST`,
  `COVER_LIGHT_TONE_MIN_CONTRAST`, `getCoverBand`, `getCoverCaptionSize`, `getCoverTextArea`,
  `isPointUnderCoverText`) sit in `photo-cover.ts`, next to `renderPhotoCover`, which imports satori and resvg. They
  are pure: numbers, string arrays and arithmetic.
- Types (`PhotoCover`, `PhotoCoverInput`, `CoverPeople`, ...) are erased at run time, so the light entry can
  re-export them with `export type` from `photo-cover.ts` without loading it.

## Existing guards
- `tests/og/imports.test.ts` walks `/og`'s static graph (no Playwright, no film pipeline).
- `tests/satori-isolation.test.ts` walks the CLI's graph (no satori outside `og`).
