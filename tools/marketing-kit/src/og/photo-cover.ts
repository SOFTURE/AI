import { readFileSync } from "node:fs";

import { Resvg } from "@resvg/resvg-js";
import jpeg from "jpeg-js";
import satori from "satori";
import { z } from "zod";

import { getContrastRatio, getRelativeLuminance, type BrandColors } from "../config/colors.js";
import { h, type OgNode } from "./element.js";
import { pickWeight, toFontFamilyCss, type OgFonts } from "./fonts.js";
import { describeCharacter, findMissingGlyphs } from "./glyphs.js";
import { toOpaqueHex, withAlpha } from "./palette.js";
import { findCoveredPeople, getSharedArea, measureDetail, photoPeopleSchema, pickAutoPosition, pickClearPosition, placePeopleOnCover, samplePhoto, type CoverPerson, type CoverPositionCheck, type PhotoSample } from "./cover-people.js";
import { drawSvg } from "./draw-svg.js";
import { findPhotoPeople, loadPeopleNetwork, type PhotoPeople } from "./people.js";
import { getCoverCrop, getOrientationMatrix, getOrientedSize, readPhotoInfo, type FocusPoint } from "./photo.js";
import { err, ok, type OgResult } from "./result.js";
import { CORNER_RADII, CORNER_RADIUS_PX, type CornerRadius } from "../footage/brand-style.js";

/**
 * A publish-ready cover for a vertical video from a photo the owner picks: the photo scaled to cover the frame and
 * cropped around a focus point (EXIF orientation applied), and optional text in the brand's display font laid out by
 * one of `PHOTO_COVER_LAYOUTS`, kept inside the centre 4:5 band the platforms keep when they crop the cover for the
 * profile grid. Satori lays the text out, resvg draws the whole cover, `jpeg-js` (or the app's `encodeJpeg`) encodes
 * it: no network, no system fonts. Every drawing runs on a libuv thread and frees its native memory when it is done.
 */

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
 * centred in the band's middle third, `lower` (the default) with its foot near the band's lower edge, as always.
 * Only the text and its scrim move; the photo's crop is the same.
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

/** Sizes in this file are written for a 1080 px wide band and scaled with its width. */
const BAND_BASE_WIDTH = 1080;
const CAPTION_SIDE_PADDING = 80;
const CAPTION_BOTTOM_PADDING = 120;
const CAPTION_TOP_PADDING = 120;
/** The gap between the band's top and the head of a `top` text block. */
const TOP_POSITION_PADDING = 48;
/** How far down the band the head of an `upper` text block starts, as a fraction of the band's height. */
const UPPER_POSITION_OFFSET = 0.15;
const KICKER_SIZE = 44;
const KICKER_GAP = 20;
/** The boxed kicker's padding (vertical, horizontal) and corner radius. */
const KICKER_BOX_PADDING: readonly [number, number] = [10, 24];
const KICKER_BOX_RADIUS = 14;
const PILL_SIZE = 56;
const PILL_PADDING: readonly [number, number] = [22, 48];
/** The pill box's opacity: the box is the pill's scrim. */
const PILL_ALPHA = 0xd9;
/** A pixel whose alpha is above this counts as drawn when the caption is measured (the shadow's faint fringe does not). */
const DRAWN_ALPHA = 16;
/**
 * How far the text's shadow (24 px blur, 4 px down at a 1080 px band) may draw past its glyphs and boxes: the rows the
 * text is drawn in reach this far above and below them. Measured, the shadow draws (alpha over `DRAWN_ALPHA`) about
 * 30 px past the glyphs; a text drawn up to a window's edge is drawn again on the whole frame.
 */
const SHADOW_REACH = 96;
/** The scrim's opacity at the band's lower edge and below it. */
const SCRIM_ALPHA = 0x8c;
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

/** The caption size at a 1080 px band: shorter captions get bigger type. */
export function getCoverCaptionSize(caption: string): number {
  if (caption.length <= 16) return 112;
  if (caption.length <= 32) return 96;
  return 80;
}

const coverOptionsSchema = z.object({
  photo: z.union([z.string().min(1), z.instanceof(Buffer)]),
  size: z.tuple([z.number().int().min(64).max(4096), z.number().int().min(64).max(4096)]).default([...PHOTO_COVER_SIZE] as [number, number]),
  focus: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).default({ x: 0.5, y: 0.5 }),
  layout: z.enum(PHOTO_COVER_LAYOUTS).optional(),
  caption: z
    .string()
    .trim()
    .min(1, "the caption is empty; leave it out for a cover without one")
    .max(MAX_COVER_CAPTION_LENGTH, `the caption is longer than ${String(MAX_COVER_CAPTION_LENGTH)} characters`)
    .optional(),
  kicker: z
    .string()
    .trim()
    .min(1, "the kicker is empty")
    .max(MAX_COVER_KICKER_LENGTH, `the kicker is longer than ${String(MAX_COVER_KICKER_LENGTH)} characters`)
    .optional(),
  tone: z.enum(PHOTO_COVER_TONES).optional(),
  accent: z.boolean().optional(),
  accentStyle: z.enum(PHOTO_COVER_ACCENT_STYLES).optional(),
  textPosition: z.enum(PHOTO_COVER_TEXT_POSITION_OPTIONS).optional(),
  textOffsetPercent: z.number().min(0, "the textOffsetPercent is under 0; 0 sets the text at the top of the text area").max(100, "the textOffsetPercent is over 100; 100 sets the text at the foot of the text area").optional(),
  findPeople: z.boolean().optional(),
  people: photoPeopleSchema.optional(),
  peopleModelsDir: z.string().min(1).optional(),
  cornerRadius: z.enum(CORNER_RADII).optional(),
  quality: z.number().int().min(1).max(100).default(PHOTO_COVER_QUALITY),
});

export interface PhotoCoverInput {
  /** A JPEG or PNG: its path, or its bytes. */
  photo: string | Buffer;
  /** The cover's size; 1080×1920 by default. */
  size?: readonly [number, number];
  /** The point of the upright photo to keep in view, as fractions of its width and height; the centre by default. */
  focus?: FocusPoint;
  /** Where the text goes (`PHOTO_COVER_LAYOUTS`); `title-bottom` with a caption and `photo` without one by default. */
  layout?: PhotoCoverLayout;
  /** The title (2 to 6 words fit best), or the `pill` label; required by every layout but `photo`, refused by it. */
  caption?: string;
  /** The small line above the title; required by `kicker-title` and refused by the other layouts. */
  kicker?: string;
  /**
   * `light` text over a dark scrim, `dark` text over a light one, or `auto`: `dark` when the light colour reads under
   * `COVER_LIGHT_TONE_MIN_CONTRAST` against the photo under the text, else `light`; `light` by default.
   */
  tone?: PhotoCoverToneOption;
  /**
   * Draws the brand's `accent` colour: the kicker of `kicker-title` in it, or the `pill` box in it (opaque) with the
   * label in `foreground` or `background`, whichever reads better. Refused by the other layouts, and refused when the
   * accent's contrast against what it stands on is under 3:1. Off by default.
   */
  accent?: boolean;
  /** How the accent is drawn (`PHOTO_COVER_ACCENT_STYLES`); `text` by default. Needs `accent: true`. */
  accentStyle?: PhotoCoverAccentStyle;
  /**
   * Where the text block of `title-bottom`, `kicker-title` or `pill` sits (`PHOTO_COVER_TEXT_POSITIONS`); `lower` by
   * default, today's place. Refused by the other layouts, which have their own place.
   */
  textPosition?: PhotoCoverTextPositionOption;
  /**
   * A precise height for the text block of `title-bottom`, `kicker-title` or `pill`, instead of `textPosition` (`auto`
   * included): how far down the text area (`getCoverTextArea`, the centre 4:5 band clear of the networks' top bar and
   * bottom buttons) the drawn block sits, 0 (its top at the area's top) to 100 (its foot at the area's foot). Every
   * value fits when the text fits the area at all. Refused with `textPosition` and by the other layouts. `people`
   * still says whom the block covers when they are asked for.
   */
  textOffsetPercent?: number;
  /**
   * Finds the people on the photo (`findPhotoPeople`, about a second of CPU) and answers them in `people`: whom the
   * text covers and, for the layouts a `textPosition` moves, which position covers no one. `textPosition: "auto"`
   * finds them too. Off by default.
   */
  findPeople?: boolean;
  /**
   * The people `findPhotoPeople` (or an earlier cover's `people.found`) already found on this photo: used instead of
   * finding them again, as when the same cover is drawn again at another size.
   */
  people?: PhotoPeople;
  /**
   * The folder holding the detector's `yolox-nano-416.json` and `.f16`, for an app that bundles the kit and copies the
   * files next to the bundle; the kit's own `models/` by default.
   */
  peopleModelsDir?: string;
  /** The light colour is the lighter of `foreground` and `background`, the dark colour the darker. */
  colors: BrandColors;
  /** The brand's fonts (`loadOgFonts`); the text is set in the heading (display) family. */
  fonts: OgFonts;
  /**
   * The brand style's corner (`BrandStyle.cornerRadius`) for the `pill` box and the kicker's accent box, in px of a
   * 1080 px wide band; each layout's own corner by default.
   */
  cornerRadius?: CornerRadius;
  /** JPEG quality, 1-100; 90 by default. */
  quality?: number;
  /**
   * Encodes the drawn cover (RGBA, `width` × `height`) as a baseline JPEG at `quality`, without an ICC profile, in place
   * of the kit's `jpeg-js` (about 150 to 250 ms for a 1080×1920 cover): for example `sharp` where the app has it
   * installed. An answer that is not a JPEG fails the cover.
   */
  encodeJpeg?: (image: CoverPixels) => Buffer | Promise<Buffer>;
  /** Names the cover in errors, e.g. the video's id. */
  id?: string;
}

/** A drawn cover as `encodeJpeg` takes it: RGBA pixels, row by row from the top left, and the JPEG quality asked for. */
export interface CoverPixels {
  data: Buffer;
  width: number;
  height: number;
  /** 1-100. */
  quality: number;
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

export interface PhotoCover {
  /** A baseline JPEG of exactly `width` × `height`, without an ICC profile (sRGB). */
  jpeg: Buffer;
  width: number;
  height: number;
  bytes: number;
  /** The drawn text's bounds on the cover, its shadow included (the box the fit check measured); null for layout `photo`. */
  textBox: CoverBox | null;
  /** Where the focus point landed on the cover after the crop; off-centre when the photo's edge stops the shift. */
  focusPoint: CoverPoint;
  /**
   * How the accent was drawn and the contrast it reads at (the kicker text against the scrim, or the text on the
   * accent box); null without the accent.
   */
  accent: { style: "text" | "box"; contrast: number } | null;
  /**
   * Where the text block was placed (`PHOTO_COVER_TEXT_POSITIONS`; with `auto`, the position it chose); null for the
   * layouts that take no position and for a block placed by `textOffsetPercent`.
   */
  textPosition: PhotoCoverTextPosition | null;
  /** The `textOffsetPercent` the block was placed at; null when it was placed by `textPosition` or takes no place. */
  textOffsetPercent: number | null;
  /** The people on the photo and whom the text covers; null unless asked for (`findPeople`, `people`, `textPosition: "auto"`). */
  people: CoverPeople | null;
  /** The tone the cover was drawn in: the one asked for, or the one `auto` chose (`light` for layout `photo`). */
  tone: PhotoCoverTone;
  /**
   * With `tone: "auto"` and text, the light colour's contrast against the median of the photo under the text (the
   * ratio the choice was made on); null otherwise.
   */
  backdropContrast: number | null;
}

/** The people on a cover's photo, as `PhotoCover.people` answers them. */
export interface CoverPeople {
  /** The detector's finding on the whole photo, to pass back as `people` when the cover is drawn again. */
  found: PhotoPeople;
  /** The people the crop shows, on the cover in pixels, the best score first. */
  people: CoverPerson[];
  /** The indexes (in `people`) of the people the drawn text box meets; empty when it covers no one or there is no text. */
  covered: number[];
  /**
   * Each position the text fits at, for the layouts a `textPosition` moves: its text box, whom it covers and how busy
   * the photo is under it. Empty for the other layouts.
   */
  positions: CoverPositionCheck<PhotoCoverTextPosition>[];
  /** The position that covers no one over the least busy photo; null when every position covers someone or none applies. */
  clearPosition: PhotoCoverTextPosition | null;
}

/** The text a cover draws, by layout. */
type CoverText =
  | { layout: "title-bottom" | "title-center" | "title-top"; caption: string }
  | { layout: "kicker-title"; caption: string; kicker: string }
  | { layout: "pill"; caption: string };

type CoverRegion = "lower half" | "upper half" | "upper two thirds" | "middle third" | "safe area";

/**
 * Where a text block sits: the part of the band it keeps to (`region`), how it is anchored in it (its foot above the
 * band's lower edge, its head under the band's top by `head` of the band's own px, or centred in the region), and how
 * its scrim runs (rising from the bottom, falling from the top, or a soft stripe around the text).
 */
interface TextPlacement {
  region: CoverRegion;
  anchor: { kind: "foot" } | { kind: "head"; offset: (band: CoverBand, scale: number) => number } | { kind: "centre" } | { kind: "offset"; percent: number };
  scrim: "below" | "above" | "around";
}

const LOWER_PLACEMENT: TextPlacement = { region: "lower half", anchor: { kind: "foot" }, scrim: "below" };
const MIDDLE_PLACEMENT: TextPlacement = { region: "middle third", anchor: { kind: "centre" }, scrim: "around" };

/** The place each text layout keeps to by default. */
const LAYOUT_PLACEMENTS: Record<CoverText["layout"], TextPlacement> = {
  "title-bottom": LOWER_PLACEMENT,
  "title-center": MIDDLE_PLACEMENT,
  "title-top": { region: "upper half", anchor: { kind: "head", offset: (_band, scale) => Math.round(CAPTION_TOP_PADDING * scale) }, scrim: "above" },
  "kicker-title": LOWER_PLACEMENT,
  pill: LOWER_PLACEMENT,
};

/** The layouts a `textPosition` moves: the ones whose text sits low by default. */
const POSITIONED_LAYOUTS: readonly CoverText["layout"][] = ["title-bottom", "kicker-title", "pill"];

/** The place of each text position. */
const POSITION_PLACEMENTS: Record<PhotoCoverTextPosition, TextPlacement> = {
  top: { region: "upper half", anchor: { kind: "head", offset: (_band, scale) => Math.round(TOP_POSITION_PADDING * scale) }, scrim: "above" },
  upper: { region: "upper two thirds", anchor: { kind: "head", offset: (band) => Math.round(band.height * UPPER_POSITION_OFFSET) }, scrim: "around" },
  middle: MIDDLE_PLACEMENT,
  lower: LOWER_PLACEMENT,
};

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

/** The place of a text block set `percent` of the way down the text area (`getCoverTextArea`). */
function getOffsetPlacement(percent: number): TextPlacement {
  return { region: "safe area", anchor: { kind: "offset", percent }, scrim: "around" };
}

/** The rows of `region` on a cover of `size` with the band `band`: `top` included, `bottom` excluded. */
function getRegionRows(size: readonly [number, number], band: CoverBand, region: CoverRegion): { top: number; bottom: number } {
  if (region === "safe area") return getCoverTextArea(size);
  const bandBottom = band.top + band.height;
  if (region === "lower half") return { top: band.top + Math.floor(band.height / 2), bottom: bandBottom };
  if (region === "upper half") return { top: band.top, bottom: band.top + Math.floor(band.height / 2) };
  if (region === "upper two thirds") return { top: band.top, bottom: band.top + Math.floor((2 * band.height) / 3) };
  return { top: band.top + Math.floor(band.height / 3), bottom: band.top + Math.floor((2 * band.height) / 3) };
}

/** The text the options ask for, or an error when the layout and the texts do not go together. */
function resolveCoverText(options: {
  layout?: PhotoCoverLayout | undefined;
  caption?: string | undefined;
  kicker?: string | undefined;
  accent?: boolean | undefined;
  accentStyle?: PhotoCoverAccentStyle | undefined;
  textPosition?: PhotoCoverTextPositionOption | undefined;
  textOffsetPercent?: number | undefined;
}): OgResult<CoverText | null> {
  const { caption, kicker } = options;
  const layout = options.layout ?? (caption === undefined ? "photo" : "title-bottom");
  if (options.textPosition !== undefined && options.textOffsetPercent !== undefined) {
    return err("the textPosition and the textOffsetPercent both place the text block; give one of them");
  }
  for (const [field, value] of [["textPosition", options.textPosition], ["textOffsetPercent", options.textOffsetPercent]] as const) {
    if (value !== undefined && !(POSITIONED_LAYOUTS as readonly string[]).includes(layout)) {
      return err(`the ${field} moves only the layouts "title-bottom", "kicker-title" and "pill", not "${layout}", which has its own place; leave it out`);
    }
  }
  if (options.accentStyle !== undefined && options.accent !== true) return err("the accentStyle needs accent: true; leave it out or set the accent");
  if (options.accent === true && layout !== "kicker-title" && layout !== "pill") {
    return err(`the accent is drawn only by the layouts "kicker-title" and "pill", not "${layout}"; leave it out`);
  }
  if (kicker !== undefined && layout !== "kicker-title") return err(`the kicker is drawn only by the layout "kicker-title", not "${layout}"; leave it out`);
  if (layout === "photo") return caption === undefined ? ok(null) : err('the layout "photo" draws no text; leave the caption out or pick a text layout');
  if (caption === undefined) return err(`the layout "${layout}" needs a caption`);
  if (layout === "kicker-title") return kicker === undefined ? err('the layout "kicker-title" needs a kicker') : ok({ layout, caption, kicker });
  if (layout === "pill" && caption.length > MAX_COVER_PILL_LENGTH) {
    return err(`the pill label ${JSON.stringify(caption)} is longer than ${String(MAX_COVER_PILL_LENGTH)} characters`);
  }
  return ok({ layout, caption });
}

function describeCover(id: string | undefined): string {
  return id === undefined ? "Photo cover" : `Photo cover "${id}"`;
}

function readPhoto(photo: string | Buffer): OgResult<Buffer> {
  if (typeof photo !== "string") return ok(photo);
  try {
    return ok(readFileSync(photo));
  } catch (error) {
    return err(`reading the photo ${photo}: ${(error as NodeJS.ErrnoException).code ?? String(error)}`);
  }
}

/** A contrast ratio as errors write it, rounded down so a ratio just under the bound never reads as the bound. */
const describeContrast = (ratio: number) => `${(Math.floor(ratio * 100) / 100).toFixed(2)}:1`;

/** The lighter of the brand's foreground and background, opaque: the light tone's text colour. */
function getLightColour(colors: BrandColors): string {
  const foreground = toOpaqueHex(colors.foreground);
  const background = toOpaqueHex(colors.background);
  return getRelativeLuminance(foreground) >= getRelativeLuminance(background) ? foreground : background;
}

/** The sRGB channel value (0-255) as linear light, for relative luminance. */
const toLinear = (value: number): number => {
  const unit = value / 255;
  return unit <= 0.039_28 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
};

/**
 * The median relative luminance of the photo under `box` on the cover, read from the photo's quarter-size sample
 * (`samplePhoto`: the cropped photo alone, on black where it does not reach).
 */
function measurePhotoLuminance(sample: PhotoSample, box: CoverBox): number {
  const left = Math.max(0, Math.floor(box.left * sample.scale));
  const top = Math.max(0, Math.floor(box.top * sample.scale));
  const right = Math.min(sample.width, Math.max(left + 1, Math.ceil(box.right * sample.scale)));
  const bottom = Math.min(sample.height, Math.max(top + 1, Math.ceil(box.bottom * sample.scale)));
  const pixels = sample.rgba;
  const values: number[] = [];
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const at = (y * sample.width + x) * 4;
      values.push(0.2126 * toLinear(pixels[at] ?? 0) + 0.7152 * toLinear(pixels[at + 1] ?? 0) + 0.0722 * toLinear(pixels[at + 2] ?? 0));
    }
  }
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] ?? 0;
}

/** The colours a cover's text is drawn in. */
interface CoverInk {
  /** The caption (and the kicker without the accent). */
  text: string;
  /** The scrim and the shadow. */
  shade: string;
  kicker: string;
  /** The box behind the kicker (a boxed accent); null for none. */
  kickerBox: string | null;
  pill: { box: string; alpha: number; text: string };
  /** How the accent was drawn and the contrast it reads at; null without the accent. */
  accent: { style: "text" | "box"; contrast: number } | null;
}

/**
 * The cover's colours: the text the brand's light colour and the scrim the dark one, swapped for a `dark` tone; with
 * the accent, the kicker or the pill box in `colors.accent`. An error when the accent reads under 3:1.
 */
function getCoverInk(colors: BrandColors, options: { tone: PhotoCoverTone; layout: CoverText["layout"] | null; accent: boolean; accentStyle: PhotoCoverAccentStyle }): OgResult<CoverInk> {
  const foreground = toOpaqueHex(colors.foreground);
  const background = toOpaqueHex(colors.background);
  const [light, dark] = getRelativeLuminance(foreground) >= getRelativeLuminance(background) ? [foreground, background] : [background, foreground];
  const [text, shade] = options.tone === "light" ? [light, dark] : [dark, light];
  const plain: CoverInk = { text, shade, kicker: text, kickerBox: null, pill: { box: shade, alpha: PILL_ALPHA, text }, accent: null };
  if (!options.accent) return ok(plain);
  const accent = toOpaqueHex(colors.accent);
  // The better-reading of the light and dark colour on the accent, for text set on an accent box.
  const label = getContrastRatio(accent, light) >= getContrastRatio(accent, dark) ? light : dark;
  const boxRatio = getContrastRatio(accent, label);
  if (options.layout === "kicker-title") {
    const ratio = getContrastRatio(accent, shade);
    const style = options.accentStyle === "auto" ? (ratio >= MIN_COVER_ACCENT_CONTRAST ? "text" : "box") : options.accentStyle;
    if (style === "text") {
      if (ratio < MIN_COVER_ACCENT_CONTRAST) {
        return err(
          `the accent ${accent} has a contrast of ${describeContrast(ratio)} against the scrim ${shade}, under 3:1; pick a ${getRelativeLuminance(accent) < getRelativeLuminance(shade) ? "darker" : "lighter"} accent, the other tone or accentStyle "box"`,
        );
      }
      return ok({ ...plain, kicker: accent, accent: { style: "text", contrast: ratio } });
    }
    if (boxRatio < MIN_COVER_ACCENT_CONTRAST) {
      return err(`the accent ${accent} as a box has a contrast of ${describeContrast(boxRatio)} against the kicker ${label}, under 3:1; pick an accent that reads with the foreground or the background`);
    }
    return ok({ ...plain, kicker: label, kickerBox: accent, accent: { style: "box", contrast: boxRatio } });
  }
  if (options.layout === "pill") {
    if (boxRatio < MIN_COVER_ACCENT_CONTRAST) {
      return err(`the accent ${accent} has a contrast of ${describeContrast(boxRatio)} against the pill label ${label}, under 3:1; pick an accent that reads with the foreground or the background`);
    }
    // Opaque, so the contrast checked is the contrast drawn whatever the photo under it.
    return ok({ ...plain, pill: { box: accent, alpha: 0xff, text: label }, accent: { style: "box", contrast: boxRatio } });
  }
  return ok(plain);
}

interface TextLayout {
  size: readonly [number, number];
  band: CoverBand;
  text: CoverText;
  placement: TextPlacement;
  fonts: OgFonts;
  ink: CoverInk;
  cornerRadius?: CornerRadius;
}

/** A box's corner on the cover: the style's token (a pill as 999 px, which Satori keeps to half the height), else `own`. */
function getCoverRadius(token: CornerRadius | undefined, own: number, scale: number): number {
  if (token === undefined) return Math.round(own * scale);
  return token === "pill" ? 999 : Math.round(CORNER_RADIUS_PX[token] * scale);
}

/**
 * Where the text block sits: its foot above the band's lower edge, its head below the band's top, centred in its
 * region, or (an offset) its head `shift` rows under the region's top.
 */
function getBlockPlacement(layout: TextLayout, scale: number, shift: number): Record<string, number | string> {
  const [, height] = layout.size;
  const { band, placement } = layout;
  const { anchor } = placement;
  if (anchor.kind === "foot") return { bottom: height - (band.top + band.height) + Math.round(CAPTION_BOTTOM_PADDING * scale) };
  if (anchor.kind === "head") return { top: band.top + anchor.offset(band, scale) };
  const rows = getRegionRows(layout.size, band, placement.region);
  if (anchor.kind === "offset") return { top: rows.top + shift };
  return { top: rows.top, height: rows.bottom - rows.top, justifyContent: "center" };
}

/** The text alone on a transparent frame, laid out by its layout and centred across the band. */
function buildTextTree(layout: TextLayout, shift: number): OgNode {
  const [width, height] = layout.size;
  const { band, fonts, ink, text } = layout;
  const scale = band.width / BAND_BASE_WIDTH;
  const side = Math.round(CAPTION_SIDE_PADDING * scale);
  const font = { fontFamily: toFontFamilyCss(fonts.heading), fontWeight: pickWeight(fonts.heading.weights, 700) };
  const shadow = `0px ${String(Math.round(4 * scale))}px ${String(Math.round(24 * scale))}px ${withAlpha(ink.shade, 0xb3)}`;
  const line = (content: string, style: Record<string, number | string>) =>
    h("div", { style: { display: "flex", justifyContent: "center", width: "100%", textAlign: "center", wordBreak: "break-word", color: ink.text, ...font, ...style } }, content);
  const children =
    text.layout === "pill"
      ? [
          h(
            "div",
            {
              style: {
                display: "flex",
                maxWidth: "100%",
                padding: `${String(Math.round(PILL_PADDING[0] * scale))}px ${String(Math.round(PILL_PADDING[1] * scale))}px`,
                borderRadius: getCoverRadius(layout.cornerRadius, PILL_SIZE, scale),
                backgroundColor: withAlpha(ink.pill.box, ink.pill.alpha),
                textAlign: "center",
                wordBreak: "break-word",
                color: ink.pill.text,
                fontSize: Math.round(PILL_SIZE * scale),
                lineHeight: 1.15,
                ...font,
              },
            },
            text.caption,
          ),
        ]
      : [
          ...(text.layout === "kicker-title"
            ? [
                ink.kickerBox === null
                  ? line(text.kicker, { color: ink.kicker, fontSize: Math.round(KICKER_SIZE * scale), lineHeight: 1.2, letterSpacing: Math.round(3 * scale), marginBottom: Math.round(KICKER_GAP * scale), textShadow: shadow })
                  : h(
                      "div",
                      {
                        style: {
                          display: "flex",
                          maxWidth: "100%",
                          padding: `${String(Math.round(KICKER_BOX_PADDING[0] * scale))}px ${String(Math.round(KICKER_BOX_PADDING[1] * scale))}px`,
                          borderRadius: getCoverRadius(layout.cornerRadius, KICKER_BOX_RADIUS, scale),
                          backgroundColor: ink.kickerBox,
                          textAlign: "center",
                          wordBreak: "break-word",
                          color: ink.kicker,
                          fontSize: Math.round(KICKER_SIZE * scale),
                          lineHeight: 1.2,
                          letterSpacing: Math.round(3 * scale),
                          marginBottom: Math.round(KICKER_GAP * scale),
                          ...font,
                        },
                      },
                      text.kicker,
                    ),
              ]
            : []),
          line(text.caption, { fontSize: Math.round(getCoverCaptionSize(text.caption) * scale), lineHeight: 1.08, textShadow: shadow }),
        ];
  return h(
    "div",
    { style: { display: "flex", position: "relative", width, height } },
    h(
      "div",
      {
        style: {
          position: "absolute",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          left: band.left + side,
          width: band.width - 2 * side,
          ...getBlockPlacement(layout, scale, shift),
        },
      },
      ...children,
    ),
  );
}

/** How errors name the cover's text, e.g. `the kicker "New" and the caption "Lisbon"`. */
function describeText(text: CoverText): { name: string; isPlural: boolean } {
  if (text.layout === "pill") return { name: `the pill label ${JSON.stringify(text.caption)}`, isPlural: false };
  if (text.layout === "kicker-title") return { name: `the kicker ${JSON.stringify(text.kicker)} and the caption ${JSON.stringify(text.caption)}`, isPlural: true };
  return { name: `the caption ${JSON.stringify(text.caption)}`, isPlural: false };
}

function checkTextGlyphs(tree: OgNode, fonts: OgFonts, text: CoverText): OgResult<null> {
  const missing = findMissingGlyphs(tree, fonts.satoriFonts);
  if (!missing.ok) return err(`reading ${missing.error}`);
  const sentences = missing.value
    .filter((entry) => entry.characters.length > 0)
    .map((entry) => {
      const role = text.layout === "pill" ? "pill label" : text.layout === "kicker-title" && entry.text === text.kicker ? "kicker" : "caption";
      return `the ${role} ${JSON.stringify(entry.text)} has characters none of the loaded fonts can draw at its weight: ${entry.characters.map(describeCharacter).join(", ")}`;
    });
  if (sentences.length === 0) return ok(null);
  return err(`${sentences.join("; ")}. Use font files that cover them`);
}

/** The box of `pixels` (RGBA, `width` wide) that holds anything drawn (`right` and `bottom` excluded), or null when nothing is. */
function findDrawnBox(pixels: Uint8Array, width: number, height: number): CoverBox | null {
  let top = height;
  let bottom = -1;
  let left = width;
  let right = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((pixels[(y * width + x) * 4 + 3] ?? 0) <= DRAWN_ALPHA) continue;
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  return bottom < 0 ? null : { left, top, right: right + 1, bottom: bottom + 1 };
}

/**
 * The rows the text is drawn in: its glyphs and boxes (`getBBox`, which draws nothing) grown by the shadow's reach,
 * on the frame's whole width; null when the SVG does not open with the frame satori writes or there is nothing to
 * bound, and the text is drawn on the whole frame.
 */
function getTextRows(svg: string, size: readonly [number, number], reach: number): { header: string; top: number; bottom: number } | null {
  const [width, height] = size;
  const header = `<svg width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}"`;
  if (!svg.startsWith(header)) return null;
  let bounds: { y: number; height: number } | undefined;
  try {
    bounds = new Resvg(svg, { font: { loadSystemFonts: false } }).getBBox();
  } catch {
    return null;
  }
  if (bounds === undefined || !Number.isFinite(bounds.y) || !Number.isFinite(bounds.height)) return null;
  const top = Math.max(0, Math.floor(bounds.y) - reach);
  const bottom = Math.min(height, Math.ceil(bounds.y + bounds.height) + reach);
  return bottom > top && (top > 0 || bottom < height) ? { header, top, bottom } : null;
}

/**
 * The box the text SVG draws on the frame, drawn only in the rows around its glyphs: the window moves the frame by
 * whole rows, so it draws the same pixels as the whole frame at a fraction of its memory. When the text draws nothing
 * in the window or reaches its edge, the whole frame is drawn and measured instead.
 */
async function measureDrawnText(svg: string, size: readonly [number, number], reach: number): Promise<CoverBox | null> {
  const [width, height] = size;
  const rows = getTextRows(svg, size, reach);
  if (rows !== null) {
    const rowCount = rows.bottom - rows.top;
    const window = `<svg width="${String(width)}" height="${String(rowCount)}" viewBox="0 ${String(rows.top)} ${String(width)} ${String(rowCount)}"` + svg.slice(rows.header.length);
    const drawn = await drawSvg(window);
    const box = findDrawnBox(drawn.pixels, drawn.width, drawn.height);
    const isCut = box === null || (box.top === 0 && rows.top > 0) || (box.bottom === rowCount && rows.bottom < height);
    if (!isCut) return { ...box, top: box.top + rows.top, bottom: box.bottom + rows.top };
  }
  const drawn = await drawSvg(svg);
  return findDrawnBox(drawn.pixels, drawn.width, drawn.height);
}

/** The text as SVG and the box it draws, with the block's head `shift` rows down for an offset placement. */
async function drawText(layout: TextLayout, shift: number): Promise<OgResult<{ svg: string; box: CoverBox }>> {
  const tree = buildTextTree(layout, shift);
  const glyphs = checkTextGlyphs(tree, layout.fonts, layout.text);
  if (!glyphs.ok) return glyphs;
  const [width, height] = layout.size;
  let svg: string;
  try {
    // Satori is typed for React elements; it reads only `type` and `props`, which `OgNode` has.
    svg = await satori(tree as unknown as Parameters<typeof satori>[0], { width, height, fonts: layout.fonts.satoriFonts });
  } catch (error) {
    return err(`laying out the text failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  let box: CoverBox | null;
  try {
    box = await measureDrawnText(svg, layout.size, Math.ceil(SHADOW_REACH * (layout.band.width / BAND_BASE_WIDTH)) + 2);
  } catch (error) {
    return err(`drawing the text failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  const { name, isPlural } = describeText(layout.text);
  if (box === null) return err(`${name} ${isPlural ? "draw" : "draws"} nothing`);
  return ok({ svg, box });
}

/** The text as SVG and the box it draws, or an error when it does not fit its part of the band. */
async function layOutText(layout: TextLayout): Promise<OgResult<{ svg: string; box: CoverBox }>> {
  const { band } = layout;
  const { anchor, region } = layout.placement;
  const rows = getRegionRows(layout.size, band, region);
  let drawn = await drawText(layout, 0);
  if (!drawn.ok) return drawn;
  if (anchor.kind === "offset") {
    // Laid out with its head at the area's top, the drawn block (shadow included) is moved so its own top sits
    // `percent` of the free rows down: 0 and 100 touch the area's edges, and every value fits a block that fits.
    const first = drawn.value.box;
    const free = rows.bottom - rows.top - (first.bottom - first.top);
    const shift = rows.top + Math.round((anchor.percent / 100) * free) - first.top;
    if (free >= 0 && shift !== 0) {
      drawn = await drawText(layout, shift);
      if (!drawn.ok) return drawn;
    }
  }
  const { svg, box } = drawn.value;
  const { name, isPlural } = describeText(layout.text);
  // The text keeps to the part of the band its layout names, so the photo's subject elsewhere stays clear.
  const isInside = box.top >= rows.top && box.bottom <= rows.bottom && box.left >= band.left && box.right <= band.left + band.width;
  if (!isInside) {
    const where = region === "safe area" ? `rows ${String(rows.top)} to ${String(rows.bottom)} of the centre 4:5 band, clear of the networks' top bar and bottom buttons` : `the ${region} of the centre 4:5 band (${String(band.width)}×${String(band.height)})`;
    return err(`${name} ${isPlural ? "do" : "does"} not fit ${where}; shorten ${isPlural ? "them" : "it"}`);
  }
  return ok({ svg, box });
}

/**
 * The scrim behind the text, as SVG: a gradient of the shade that follows the text's position; none for a pill (its
 * box is its scrim). `text.top` is the text's first drawn row and `text.bottom` its last.
 */
function buildScrim(input: { size: readonly [number, number]; band: CoverBand; layout: CoverText["layout"]; placement: TextPlacement; text: { top: number; bottom: number }; shade: string }): string {
  const [width, height] = input.size;
  const { band, shade } = input;
  const { scrim } = input.placement;
  if (input.layout === "pill") return "";
  const fade = Math.round(band.height / 5);
  const alpha = (SCRIM_ALPHA / 255).toFixed(3);
  const stop = (offset: number, opacity: string) => `<stop offset="${offset.toFixed(4)}" stop-color="${shade}" stop-opacity="${opacity}"/>`;
  const gradient = (y1: number, y2: number, stops: string) =>
    `<defs><linearGradient id="scrim" gradientUnits="userSpaceOnUse" x1="0" y1="${String(y1)}" x2="0" y2="${String(y2)}">${stops}</linearGradient></defs>`;
  const rect = (top: number, bottom: number) => `<rect y="${String(top)}" width="${String(width)}" height="${String(bottom - top)}" fill="url(#scrim)"/>`;
  if (scrim === "below") {
    // Fades in over a fifth of the band above the text and holds from the band's lower edge down.
    const start = Math.max(0, input.text.top - fade);
    return gradient(start, band.top + band.height, stop(0, "0") + stop(1, alpha)) + rect(start, height);
  }
  if (scrim === "above") {
    // Holds from the frame's top to the band's top and fades out over a fifth of the band below the text.
    const end = Math.min(height, input.text.bottom + fade);
    return gradient(band.top, end, stop(0, alpha) + stop(1, "0")) + rect(0, end);
  }
  // Fades in above the text, holds behind it and fades out below it.
  const start = Math.max(0, input.text.top - fade);
  const end = Math.min(height, input.text.bottom + fade);
  const span = Math.max(1, end - start);
  return gradient(start, end, stop(0, "0") + stop((input.text.top - start) / span, alpha) + stop((input.text.bottom - start) / span, alpha) + stop(1, "0")) + rect(start, end);
}

const toDataUri = (type: string, bytes: Buffer | string) => `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;

/** The people on the photo, found with the kit's detector or the one in `modelsDir`; an error when either cannot be read. */
function findPeopleOnPhoto(photo: Buffer, modelsDir: string | undefined): OgResult<PhotoPeople> {
  let network: ReturnType<typeof loadPeopleNetwork>;
  try {
    network = loadPeopleNetwork(modelsDir);
  } catch (error) {
    return err(`loading the people detector${modelsDir === undefined ? "" : ` from ${modelsDir}`} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
  return findPhotoPeople(photo, network);
}

/**
 * The ink the text positions are laid out with to see where each would go: the asked tone's, else the other tone's
 * when the accent refuses it (`auto` starts from light, as its own probe does). The box hardly moves with the ink.
 */
function getProbeInk(colors: BrandColors, options: { asked: PhotoCoverToneOption; layout: CoverText["layout"] | null; accent: boolean; accentStyle: PhotoCoverAccentStyle }): OgResult<CoverInk> {
  const first: PhotoCoverTone = options.asked === "dark" ? "dark" : "light";
  const ink = getCoverInk(colors, { ...options, tone: first });
  return ink.ok ? ink : getCoverInk(colors, { ...options, tone: first === "light" ? "dark" : "light" });
}

/**
 * Every text position laid out once, at the same time: where its text would go, whom it would cover, and how busy the
 * photo is there. A position the text does not fit at is left out.
 */
async function checkTextPositions(input: {
  sample: () => Promise<OgResult<PhotoSample>>;
  people: CoverPerson[];
  layOut: (placement: TextPlacement, ink: CoverInk) => Promise<OgResult<{ svg: string; box: CoverBox }> | null>;
  ink: OgResult<CoverInk>;
}): Promise<OgResult<CoverPositionCheck<PhotoCoverTextPosition>[]>> {
  if (!input.ink.ok) return err(input.ink.error);
  const ink = input.ink.value;
  const [sample, ...laid] = await Promise.all([input.sample(), ...PHOTO_COVER_TEXT_POSITIONS.map((position) => input.layOut(POSITION_PLACEMENTS[position], ink))]);
  if (!sample.ok) return err(sample.error);
  const checks: CoverPositionCheck<PhotoCoverTextPosition>[] = [];
  PHOTO_COVER_TEXT_POSITIONS.forEach((position, index) => {
    const at = laid[index];
    if (at === undefined || at === null || !at.ok) return;
    const covers = findCoveredPeople(at.value.box, input.people);
    const coveredArea = covers.reduce((sum, person) => sum + getSharedArea(at.value.box, (input.people[person] as CoverPerson).box), 0);
    checks.push({ position, textBox: { ...at.value.box }, covers, coveredArea, detail: measureDetail(sample.value, at.value.box) });
  });
  return ok(checks);
}

/** Whether `bytes` open with a JPEG's start-of-image marker. */
const isJpeg = (bytes: unknown): bytes is Buffer => Buffer.isBuffer(bytes) && bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8;

/** Renders the cover: the photo cropped to `size` around the focus point, the layout's text (if any) over a soft scrim. */
export async function renderPhotoCover(input: PhotoCoverInput): Promise<OgResult<PhotoCover>> {
  const name = describeCover(input.id);
  const parsed = coverOptionsSchema.safeParse({
    photo: input.photo,
    size: input.size,
    focus: input.focus,
    layout: input.layout,
    caption: input.caption,
    kicker: input.kicker,
    tone: input.tone,
    accent: input.accent,
    accentStyle: input.accentStyle,
    textPosition: input.textPosition,
    textOffsetPercent: input.textOffsetPercent,
    findPeople: input.findPeople,
    people: input.people,
    peopleModelsDir: input.peopleModelsDir,
    cornerRadius: input.cornerRadius,
    quality: input.quality,
  });
  if (!parsed.success) {
    const lines = parsed.error.issues.map((issue) => `  ${issue.path.length > 0 ? issue.path.join(".") : "input"}: ${issue.message}`);
    return err(`${name}: the input is not valid:\n${lines.join("\n")}`);
  }
  const options = parsed.data;
  const text = resolveCoverText(options);
  if (!text.ok) return err(`${name}: ${text.error}.`);
  const bytes = readPhoto(options.photo);
  if (!bytes.ok) return err(`${name}: ${bytes.error}.`);
  const info = readPhotoInfo(bytes.value);
  if (!info.ok) return err(`${name}: the photo${typeof options.photo === "string" ? ` ${options.photo}` : ""} cannot be used: ${info.error}.`);

  const size = options.size;
  const [width, height] = size;
  const band = getCoverBand(size);
  const isPositioned = text.value !== null && POSITIONED_LAYOUTS.includes(text.value.layout);
  const inkOptions = { layout: text.value?.layout ?? null, accent: options.accent ?? false, accentStyle: options.accentStyle ?? "text" } as const;
  // Each placement is laid out once per ink: the position probes, the final text and the tone's probe share them.
  const laidOut = new Map<TextPlacement, Map<string, Promise<OgResult<{ svg: string; box: CoverBox }>>>>();
  const layOutAt = (placement: TextPlacement, ink: CoverInk): Promise<OgResult<{ svg: string; box: CoverBox }> | null> => {
    if (text.value === null) return Promise.resolve(null);
    const byInk = laidOut.get(placement) ?? new Map<string, Promise<OgResult<{ svg: string; box: CoverBox }>>>();
    laidOut.set(placement, byInk);
    const key = JSON.stringify(ink);
    const known = byInk.get(key);
    if (known !== undefined) return known;
    const laid = layOutText({ size, band, text: text.value, placement, fonts: input.fonts, ink, ...(options.cornerRadius === undefined ? {} : { cornerRadius: options.cornerRadius }) });
    byInk.set(key, laid);
    return laid;
  };

  const oriented = getOrientedSize(info.value);
  const crop = getCoverCrop(oriented, size, options.focus);
  const focusPoint = { x: crop.x + options.focus.x * oriented.width * crop.scale, y: crop.y + options.focus.y * oriented.height * crop.scale };
  const matrix = getOrientationMatrix(info.value.orientation, info.value.width, info.value.height).join(" ");
  const photoLayer =
    `<image href="${toDataUri(`image/${info.value.format}`, bytes.value)}" width="${String(info.value.width)}" height="${String(info.value.height)}" preserveAspectRatio="none" ` +
    `transform="translate(${String(crop.x)} ${String(crop.y)}) scale(${String(crop.scale)}) matrix(${matrix})"/>`;
  // The photo drawn small once, for the positions' detail and the tone's brightness.
  let sampled: Promise<OgResult<PhotoSample>> | null = null;
  const getSample = () => (sampled ??= samplePhoto({ size, layer: photoLayer }));

  const asked = options.tone ?? "light";
  const isPeopleAsked = options.findPeople === true || options.people !== undefined || options.textPosition === "auto";
  let found: PhotoPeople | null = null;
  let checks: CoverPositionCheck<PhotoCoverTextPosition>[] = [];
  let onCover: CoverPerson[] = [];
  if (isPeopleAsked) {
    const finding = options.people === undefined ? findPeopleOnPhoto(bytes.value, options.peopleModelsDir) : ok(options.people);
    if (!finding.ok) return err(`${name}: ${finding.error}.`);
    found = finding.value;
    onCover = placePeopleOnCover({ found, photo: oriented, crop, size });
    if (isPositioned) {
      const probed = await checkTextPositions({ sample: getSample, people: onCover, layOut: layOutAt, ink: getProbeInk(input.colors, { asked, ...inkOptions }) });
      if (!probed.ok) return err(`${name}: ${probed.error}.`);
      checks = probed.value;
    }
  }
  // `auto` with no position the text fits at falls back to the default, whose layout answers why the text cannot be drawn.
  const textOffsetPercent = isPositioned ? (options.textOffsetPercent ?? null) : null;
  const textPosition: PhotoCoverTextPosition | null =
    isPositioned && textOffsetPercent === null ? ((options.textPosition === "auto" ? pickAutoPosition(checks) : options.textPosition) ?? "lower") : null;
  const getPlacement = (layout: CoverText["layout"]): TextPlacement => {
    if (textOffsetPercent !== null) return getOffsetPlacement(textOffsetPercent);
    return textPosition === null ? LAYOUT_PLACEMENTS[layout] : POSITION_PLACEMENTS[textPosition];
  };
  const placed = text.value === null ? null : { text: text.value, placement: getPlacement(text.value.layout) };
  const layOut = (ink: CoverInk) => (placed === null ? Promise.resolve(null) : layOutAt(placed.placement, ink));
  let tone: PhotoCoverTone = asked === "auto" ? "light" : asked;
  let ink = getCoverInk(input.colors, { tone, ...inkOptions });
  if (!ink.ok && asked !== "auto") return err(`${name}: ${ink.error}.`);
  let drawn = ink.ok ? await layOut(ink.value) : null;
  let backdropContrast: number | null = null;
  if (asked === "auto" && placed !== null) {
    // The light tone's text box is where the text goes; with a refused light accent, the dark tone's box.
    const probeInk = ink.ok ? ink : getCoverInk(input.colors, { tone: "dark", ...inkOptions });
    if (!probeInk.ok) return err(`${name}: ${probeInk.error}.`);
    const probe = drawn ?? (await layOut(probeInk.value));
    if (probe !== null && !probe.ok) return err(`${name}: ${probe.error}.`);
    if (probe !== null) {
      const light = getLightColour(input.colors);
      const sample = await getSample();
      if (!sample.ok) return err(`${name}: ${sample.error}.`);
      const median = measurePhotoLuminance(sample.value, probe.value.box);
      backdropContrast = (getRelativeLuminance(light) + 0.05) / (median + 0.05);
      tone = backdropContrast < COVER_LIGHT_TONE_MIN_CONTRAST ? "dark" : "light";
      ink = getCoverInk(input.colors, { tone, ...inkOptions });
      if (!ink.ok) return err(`${name}: ${ink.error}.`);
      drawn = tone === "light" && drawn !== null ? drawn : await layOut(ink.value);
    }
  }
  if (!ink.ok) return err(`${name}: ${ink.error}.`);
  if (drawn !== null && !drawn.ok) return err(`${name}: ${drawn.error}.`);
  const layers = [`<rect width="${String(width)}" height="${String(height)}" fill="${ink.value.shade}"/>`, photoLayer];
  if (drawn !== null && placed !== null) {
    layers.push(
      buildScrim({ size, band, layout: placed.text.layout, placement: placed.placement, text: { top: drawn.value.box.top, bottom: drawn.value.box.bottom - 1 }, shade: ink.value.shade }),
      `<image href="${toDataUri("image/svg+xml", drawn.value.svg)}" width="${String(width)}" height="${String(height)}"/>`,
    );
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}">${layers.join("")}</svg>`;
  let image: Awaited<ReturnType<typeof drawSvg>>;
  try {
    image = await drawSvg(svg);
  } catch (error) {
    return err(`${name}: drawing the cover failed: ${error instanceof Error ? error.message : String(error)}.`);
  }
  let encoded: Buffer;
  try {
    const pixels = { data: image.pixels, width: image.width, height: image.height, quality: options.quality };
    encoded = input.encodeJpeg === undefined ? jpeg.encode(pixels, options.quality).data : await input.encodeJpeg(pixels);
  } catch (error) {
    return err(`${name}: encoding the cover as a JPEG failed: ${error instanceof Error ? error.message : String(error)}.`);
  }
  if (!isJpeg(encoded)) return err(`${name}: the encodeJpeg answered no JPEG (no start-of-image marker); answer the encoded cover's bytes.`);
  {
    const textBox = drawn === null ? null : { ...drawn.value.box };
    const people: CoverPeople | null =
      found === null ? null : { found, people: onCover, covered: textBox === null ? [] : findCoveredPeople(textBox, onCover), positions: checks, clearPosition: pickClearPosition(checks) };
    return ok({ jpeg: encoded, width: image.width, height: image.height, bytes: encoded.length, textBox, focusPoint, accent: ink.value.accent, textPosition, textOffsetPercent, tone, backdropContrast, people });
  }
}

/**
 * Whether `point` lies under the cover's text: inside its `textBox` grown by `marginPx` on every side (0 by default).
 * A cover without text (layout `photo`) covers no point. Use it with `focusPoint` to warn when the text hides the
 * photo's subject.
 */
export function isPointUnderCoverText(cover: Pick<PhotoCover, "textBox">, point: CoverPoint, marginPx = 0): boolean {
  if (!Number.isFinite(marginPx) || marginPx < 0) throw new RangeError(`isPointUnderCoverText: the margin must be a finite number of pixels, 0 or more, not ${String(marginPx)}`);
  const box = cover.textBox;
  if (box === null) return false;
  return point.x >= box.left - marginPx && point.x < box.right + marginPx && point.y >= box.top - marginPx && point.y < box.bottom + marginPx;
}
