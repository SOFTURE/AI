// `@softure-ai/marketing-kit/og/info`: what only reads, for a server that never draws. A photo's size and orientation,
// a font file's facts and missing characters, the brand's OG fonts, the photo cover's limits and geometry, and the
// types. It loads neither satori nor resvg (satori alone is 3.7 MB of source, kept once per bundle by a bundled
// server); `@softure-ai/marketing-kit/og` exports all of this too, with the drawing.
export { loadCharacterMap, readCharacterMap, type CharacterMap } from "./character-map.js";
export {
  FONT_USES,
  findMissingCharacters,
  readFontFileInfo,
  type FontFileInfo,
  type FontFileWeight,
  type FontUnusableReason,
  type FontUse,
  type FontUseVerdict,
} from "./font-file.js";
export type { FontFileFormat } from "./font-tables.js";
export { describeCharacter, findMissingGlyphs, selectSatoriFont, type MissingGlyphs } from "./glyphs.js";
export { OG_FONT_KINDS, OG_FONT_WEIGHTS, loadOgFonts, pickWeight, toFontFamilyCss, type OgFontFamily, type OgFontKind, type OgFontWeight, type OgFonts, type ReadFontFile, type SatoriFont } from "./fonts.js";
export type { OgResult } from "./result.js";
export {
  COVER_LIGHT_TONE_MIN_CONTRAST,
  COVER_SAFE_BOTTOM,
  COVER_SAFE_TOP,
  MAX_COVER_CAPTION_LENGTH,
  MAX_COVER_KICKER_LENGTH,
  MAX_COVER_PILL_LENGTH,
  MIN_COVER_ACCENT_CONTRAST,
  PHOTO_COVER_ACCENT_STYLES,
  PHOTO_COVER_LAYOUTS,
  PHOTO_COVER_QUALITY,
  PHOTO_COVER_SIZE,
  PHOTO_COVER_TEXT_POSITIONS,
  PHOTO_COVER_TEXT_POSITION_OPTIONS,
  PHOTO_COVER_TONES,
  getCoverBand,
  getCoverCaptionSize,
  getCoverGridWindow,
  getCoverTextArea,
  COVER_GRID_ASPECT,
  PHOTO_COVER_FITS,
  type PhotoCoverFit,
  isPointUnderCoverText,
  type CoverBand,
  type CoverBox,
  type CoverPoint,
  type PhotoCoverAccentStyle,
  type PhotoCoverLayout,
  type PhotoCoverTextPosition,
  type PhotoCoverTextPositionOption,
  type PhotoCoverTone,
  type PhotoCoverToneOption,
} from "./cover-geometry.js";
// Types only: erased at run time, so `photo-cover.ts` (satori, resvg) is not loaded.
export type { CoverPeople, PhotoCover, PhotoCoverInput } from "./photo-cover.js";
export type { CoverPerson, CoverPositionCheck } from "./cover-people.js";
export type { PhotoPeople, PhotoPerson } from "./people.js";
export {
  getCoverCrop,
  getGridCoverCrop,
  getOrientationMatrix,
  getOrientedSize,
  readPhotoInfo,
  readTiffOrientation,
  type CoverCrop,
  type FocusPoint,
  type PhotoFormat,
  type PhotoInfo,
  type PhotoOrientation,
} from "./photo.js";
