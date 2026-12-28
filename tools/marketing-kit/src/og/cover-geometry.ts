// A photo cover's limits and geometry: numbers, names and arithmetic only, so `@softure-ai/marketing-kit/og/info` can
// hand them to a server that never draws (no satori, no resvg). `renderPhotoCover` (`photo-cover.ts`) uses them.

/** A Reels, Shorts and TikTok cover. */
export const PHOTO_COVER_SIZE: readonly [number, number] = [1080, 1920];

export const PHOTO_COVER_QUALITY = 90;

/** The longest caption accepted before layout; whether a shorter one fits is measured on the drawn caption. */
export const MAX_COVER_CAPTION_LENGTH = 80;

/** The longest kicker (the small line above the title in `kicker-title`). */
export const MAX_COVER_KICKER_LENGTH = 40;

/** The longest label of the `pill` layout (the caption set in a rounded box). */
export const MAX_COVER_PILL_LENGTH = 32;

/**
 * Where the cover's text goes. `photo`: no text. `title-bottom`, `title-center`, `title-top`: the caption in the lower
 * half, the middle third or the upper half of the band. `kicker-title`: a small kicker line above the caption, in the
 * lower half. `pill`: the caption as a short label in a rounded box, in the lower half.
 */
export const PHOTO_COVER_LAYOUTS = ["photo", "title-bottom", "title-center", "title-top", "kicker-title", "pill"] as const;

export type PhotoCoverLayout = (typeof PHOTO_COVER_LAYOUTS)[number];

/**
 * How the accent is drawn on `kicker-title` (issue #1199): `text` colours the kicker; `box` sets the kicker on an
 * opaque accent box in the better-reading of the light and dark colour; `auto` draws text when the accent reads as
 * text (3:1 against the scrim) and a box when it does not. The `pill` accent is a box whatever the style.
 */
export const PHOTO_COVER_ACCENT_STYLES = ["text", "box", "auto"] as const;

export type PhotoCoverAccentStyle = (typeof PHOTO_COVER_ACCENT_STYLES)[number];

/**
 * Where the text block of `title-bottom`, `kicker-title` and `pill` sits in the centre 4:5 band, so it can stand over
 * empty sky or background instead of the people: `top` with its head just under the band's top (about 17 % of a
 * 1080×1920 cover's height), `upper` with its head about 15 % of the band lower (about 25 % of the cover), `middle`
 * centred in the band's middle third, `lower` (the default) with its head on one row low in the band, so the kickers and
 * titles of a profile's covers line up whatever the number of title lines (a block too tall for that row moves up to
 * end at the band's foot padding). Only the text and its scrim move; the photo's crop is the same.
 */
export const PHOTO_COVER_TEXT_POSITIONS = ["top", "upper", "middle", "lower"] as const;

export type PhotoCoverTextPosition = (typeof PHOTO_COVER_TEXT_POSITIONS)[number];

/**
 * The top of a vertical cover the networks' apps cover with their top bar, as a fraction of its height: the largest
 * of Reels, TikTok and Shorts (Google's vertical safe zone, 288 of 1920 px; TikTok 240 of 1920; Meta 14 %), checked
 * 2026-12-22.
 */
export const COVER_SAFE_TOP = 0.15;

/**
 * The foot of a vertical cover the networks' apps cover with the name, caption, sound and buttons, as a fraction of
 * its height: the largest of Reels, TikTok and Shorts (Meta's and Google's 35 %, 672 of 1920 px; TikTok 660 of
 * 1920), checked 2026-12-22.
 */
export const COVER_SAFE_BOTTOM = 0.35;

/**
 * The text positions a cover can be asked for: one of `PHOTO_COVER_TEXT_POSITIONS`, or `auto`, where the people on the
 * photo are found (`findPhotoPeople`) and the text goes to the position that covers no one, over the least busy part
 * of the photo (empty sky or a plain wall first); when every position covers someone, the one covering the fewest
 * pixels of people.
 */
export const PHOTO_COVER_TEXT_POSITION_OPTIONS = [...PHOTO_COVER_TEXT_POSITIONS, "auto"] as const;

export type PhotoCoverTextPositionOption = (typeof PHOTO_COVER_TEXT_POSITION_OPTIONS)[number];

/**
 * `light`: light text over a dark scrim. `dark`: dark text over a light scrim. `auto`: the photo under the text decides,
 * `dark` over a bright one (a white sky, snow, a lit wall), `light` otherwise.
 */
export const PHOTO_COVER_TONES = ["light", "dark", "auto"] as const;

export type PhotoCoverToneOption = (typeof PHOTO_COVER_TONES)[number];

/** The tone a cover is drawn in. */
export type PhotoCoverTone = Exclude<PhotoCoverToneOption, "auto">;

/**
 * With `tone: "auto"`, the least contrast the light colour keeps against the photo under the text (WCAG ratio, against
 * the median of the area) before the text turns dark: the bound the footage's bare texts use (`LIGHT_INK_MIN_CONTRAST`).
 */
export const COVER_LIGHT_TONE_MIN_CONTRAST = 2.2;

/** The least contrast the accent keeps against what it stands on: the WCAG bound for large text. */
export const MIN_COVER_ACCENT_CONTRAST = 3;

/** The centre 4:5 band of a cover, in pixels. */
export interface CoverBand {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The widest 4:5 rectangle centred in a frame of `size`. */
export function getCoverBand(size: readonly [number, number]): CoverBand {
  const [width, height] = size;
  const bandWidth = Math.min(width, Math.floor((height * 4) / 5));
  const bandHeight = Math.min(height, Math.round((bandWidth * 5) / 4));
  return { left: Math.floor((width - bandWidth) / 2), top: Math.floor((height - bandHeight) / 2), width: bandWidth, height: bandHeight };
}

/**
 * How the photo fills the cover: `grid`, the part a profile grid shows (the centre 3:4 of a vertical cover, the whole of
 * an upright 3:4 phone photo), over the same photo blurred where the frame's edge is left bare; `frame`, the whole frame.
 */
export const PHOTO_COVER_FITS = ["grid", "frame"] as const;

export type PhotoCoverFit = (typeof PHOTO_COVER_FITS)[number];

/**
 * The shape of the tile a profile grid cuts from the centre of a vertical cover: 3:4 (width to height) on Instagram
 * (since January 2025) and TikTok. Shorts shows its own frame in the channel's grid.
 */
export const COVER_GRID_ASPECT = 3 / 4;

/** The part of a cover a profile grid shows: the widest 3:4 rectangle centred in a frame of `size` (rows 240 to 1680 of 1920). */
export function getCoverGridWindow(size: readonly [number, number]): CoverBand {
  const [width, height] = size;
  const windowWidth = Math.min(width, Math.floor(height * COVER_GRID_ASPECT));
  const windowHeight = Math.min(height, Math.round(windowWidth / COVER_GRID_ASPECT));
  return { left: Math.floor((width - windowWidth) / 2), top: Math.floor((height - windowHeight) / 2), width: windowWidth, height: windowHeight };
}

/** The caption size at a 1080 px band: shorter captions get bigger type. */
export function getCoverCaptionSize(caption: string): number {
  if (caption.length <= 16) return 112;
  if (caption.length <= 32) return 96;
  return 80;
}

/** A box on the cover, in pixels: `left` and `top` included, `right` and `bottom` excluded. */
export interface CoverBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A point on the cover, in pixels from its top left corner. */
export interface CoverPoint {
  x: number;
  y: number;
}

/**
 * The rows of a cover of `size` its text may use at any height (`textOffsetPercent`): the centre 4:5 band without
 * the top bar (`COVER_SAFE_TOP`) and the foot (`COVER_SAFE_BOTTOM`) the networks' apps draw over. `top` included,
 * `bottom` excluded; 288 to 1248 on a 1080×1920 cover.
 */
export function getCoverTextArea(size: readonly [number, number]): { top: number; bottom: number } {
  const band = getCoverBand(size);
  const [, height] = size;
  return { top: Math.max(band.top, Math.round(height * COVER_SAFE_TOP)), bottom: Math.min(band.top + band.height, height - Math.round(height * COVER_SAFE_BOTTOM)) };
}

/**
 * Whether `point` lies under the cover's text: inside its `textBox` grown by `marginPx` on every side (0 by default).
 * A cover without text (layout `photo`) covers no point. Use it with `focusPoint` to warn when the text hides the
 * photo's subject.
 */
export function isPointUnderCoverText(cover: { textBox: CoverBox | null }, point: CoverPoint, marginPx = 0): boolean {
  if (!Number.isFinite(marginPx) || marginPx < 0) throw new RangeError(`isPointUnderCoverText: the margin must be a finite number of pixels, 0 or more, not ${String(marginPx)}`);
  const box = cover.textBox;
  if (box === null) return false;
  return point.x >= box.left - marginPx && point.x < box.right + marginPx && point.y >= box.top - marginPx && point.y < box.bottom + marginPx;
}
