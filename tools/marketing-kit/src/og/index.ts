// `@softure-ai/marketing-kit/og`: OG images from templates and data, for the CLI and for a thin Next
// route. Nothing here loads Playwright, so a route can import it.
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
export { h, listNodes, type OgChild, type OgNode, type OgStyle } from "./element.js";
export { OG_FONT_KINDS, OG_FONT_WEIGHTS, loadOgFonts, pickWeight, toFontFamilyCss, type OgFontFamily, type OgFontKind, type OgFontWeight, type OgFonts, type ReadFontFile, type SatoriFont } from "./fonts.js";
export { getOgPalette, toOpaqueHex, withAlpha, type OgPalette } from "./palette.js";
export type { OgResult } from "./result.js";
export {
  DEFAULT_OG_SIZE,
  buildOgTree,
  countOgSlides,
  getDefaultOgSize,
  renderConfiguredOgImage,
  renderOgImage,
  renderOgSvg,
  type ConfiguredOgImageOptions,
  type OgBrand,
  type OgImageInput,
} from "./render.js";
export {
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
  COVER_LIGHT_TONE_MIN_CONTRAST,
  COVER_SAFE_BOTTOM,
  COVER_SAFE_TOP,
  getCoverTextArea,
  getCoverBand,
  getCoverGridWindow,
  COVER_GRID_ASPECT,
  PHOTO_COVER_FITS,
  type PhotoCoverFit,
  getCoverCaptionSize,
  isPointUnderCoverText,
  renderPhotoCover,
  type CoverBand,
  type CoverBox,
  type CoverPeople,
  type CoverPoint,
  type PhotoCover,
  type PhotoCoverAccentStyle,
  type PhotoCoverInput,
  type PhotoCoverLayout,
  type PhotoCoverTextPosition,
  type PhotoCoverTextPositionOption,
  type PhotoCoverTone,
  type PhotoCoverToneOption,
} from "./photo-cover.js";
export { findPhotoPeople, loadPeopleNetwork, PEOPLE_MODEL, PEOPLE_RULES, type PhotoPeople, type PhotoPerson } from "./people.js";
export { type CoverPerson, type CoverPositionCheck } from "./cover-people.js";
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
export { OG_TEMPLATE_IDS, OG_TEMPLATES, isOgTemplateId, type OgTemplateId } from "./templates/index.js";
export { PORTRAIT_BASE, getLayoutScale, type OgLayout, type OgTemplateContext } from "./templates/context.js";
export {
  CHART_TONES,
  bigNumberDataSchema,
  carouselDataSchema,
  headlineChartDataSchema,
  headlineCtaDataSchema,
  type BigNumberData,
  type CarouselData,
  type CarouselSlide,
  type ChartTone,
  type HeadlineChartData,
  type HeadlineCtaData,
} from "./templates/schemas.js";
export { loadMarketingConfig, type LoadConfigResult, type MarketingConfig } from "../config/config.js";
export { CORNER_RADII, type CornerRadius } from "../footage/brand-style.js";
