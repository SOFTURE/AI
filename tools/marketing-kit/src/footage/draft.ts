import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { CaptionLayout, LayoutOverride } from "../compose/timeline.js";
import type { BrandColors } from "../config/colors.js";
import type { BrandFont } from "../config/config.js";
import { err, ok } from "./failure.js";
import type { TimedWord } from "../voice/voiceover.js";
import { CAPTION_HIGHLIGHT_BOX_PADDING_EM, CAPTION_HIGHLIGHT_SECONDS, CAPTION_UNDERLINE_EM, getCaptionHighlight, type CaptionHighlightLook } from "./caption-highlight.js";
import { getCaptionChunkLayouts, isCaptionLostToYield, withholdCaptionEvents, getCaptionRibbonTilt, getCaptionSpans, getFootageCaptionChunks, getFootageCaptionLayout, isSameCaptionPlace, toCaptionDisplayText, type CaptionWordsFilm } from "./captions.js";
import { getCameraMoveFrames, getCameraOrigin, getCameraScaleExpression, type CameraAnchor, type EdlCamera } from "./camera.js";
import { getSegmentFadeFrames, getSegmentScales, getSegmentZoomEases } from "./compose.js";
import { buildDrawnTransitionFilters, DRAWN_TRANSITION_FRAMES, FRAME_TIMING, getDrawnTransitionStyle, isDrawnTransition, STUTTER_FRAMES, type DrawnTransition, type DrawnTransitionStyle } from "./drawn-transitions.js";
import { toAssColor } from "./draft-color.js";
import { buildDraftOverlayEvents, getDraftOverlayStyles, getRoundedRectDrawing } from "./draft-overlays.js";
import { getCaptionCornerRadius, getCornerRadiusPx, getStylePadding, type BrandStyle } from "./brand-style.js";
import { getDraftBoxEvents } from "./draft-boxes.js";
import { createDraftFont, getSpacingWidth, toDraftAssSize, toDraftSpacing, withLetterSpacing, wrapDraftLine, type DraftFont, type DraftTextMeasure } from "./draft-text-width.js";
import { CAPTION_LETTER_SPACING_EM, CAPTION_PILL_PADDING, CAPTION_RIBBON_LETTER_SPACING_EM } from "../compose/timeline.js";
import { estimateTextWidth, isHandFontNeeded } from "./overlays.js";
import { createGreyCropReader, DARK_INK, findFilmTextInks, type TextInk } from "./text-ink.js";
import { HAND_FONT } from "./hand-font.js";
import type { OverlayColors } from "./overlay-html.js";
import { getCaptionYieldWindows, resolveEdlOverlays, SHRINK_BLUR, type OverlayBox, type OverlayFontRole, type OverlayTextMeasure, type ResolvedOverlay } from "./overlays.js";
import { chooseFootageDraftFont } from "./draft-font.js";
import { getEdlDuration, getSegmentFrames, getSegmentStarts, remapWords, type Edl } from "./edl.js";
import { declickSpeech, describeDeclick, type DeclickReport } from "./declick.js";
import { CAPTION_MIN_FONT_SCALE, CAPTION_RIBBON, getDeclickLevel, getFootageEdit, type FootageFilm } from "./film.js";
import { buildFilmMixArgs } from "./film-mix.js";
import { DEFAULT_LOUDNESS, formatDb, getLoudnessVerdict, measureLoudness, normalizeLoudness, type MixLoudnessTarget } from "./loudness.js";
import { duckingKeyframes, getDuckingOptions } from "./music.js";
import { planCutSoundEffects, type FootageSoundEffects } from "./sound-effects.js";
import { buildPanelsPicture } from "./panel-motion.js";
import { countSegmentDecoders } from "./panels.js";
import { buildSplitScreenFilters, getSplitLayerInputArgs, writeSplitLayers } from "./split-screen.js";
import { FOOTAGE_FPS, getThreadArgs, type Frame } from "./normalize.js";
import {
  createPreparedClipHasher,
  findFootageMusic,
  getFfmpegReporting,
  getFrame,
  getSpeechChainFiles,
  mixFootage,
  type FinishedLoudness,
  type FinishedMix,
  type FootageBrand,
  type FootageResult,
  type FootageRunOptions,
  type PreparedClip,
  type PreparedMix,
  type TranscribeOutcome,
} from "./pipeline.js";
import { buildPictureList } from "./picture.js";
import { hashFile } from "./cache.js";
import { getCommandKey, hasKeptFile, placeKeptFile, readKeptNote, writeKeptNote, type FileHasher } from "./kept-work.js";
import { runFfmpeg, withFfmpegFailureReporting } from "./process.js";
import { AUDIO_CONTAINERS, getInputGuardArgs } from "./probe.js";
import { buildMusicArgs, buildSpeechArgs, getSpeechCutOptions } from "./render.js";
import { describeLevelGate, describeLevelMatch, resolveSegmentLevels } from "./segment-level.js";
import { findSoundStretch, getSoundTempo } from "./tempo.js";

/**
 * A fast draft of a footage film, ffmpeg only (no hyperframes, no browser): the cut at a small width with the film's
 * captions burned in (its caption style, in the brand's body font and caption colours), its zoom cuts (eased as in the
 * render), cross-fades and Ken Burns b-roll drawn as the full render draws them, and the render's sound chain: the
 * speech track's stages (cut, declick, loudness pass), the ducked music when it costs nothing, and the mix brought to
 * `mixLoudness` as the render brings it (issue #1143), with the cut's sound effects. No end card or cover. What an app shows the owner
 * before the paid render.
 */

export { toAssColor } from "./draft-color.js";

/** The draft's default width: 540 makes a 540×960 draft of a 9:16 film. */
export const FOOTAGE_DRAFT_WIDTH = 540;

/** The font the draft's captions are drawn with: DejaVu Sans Bold, subset to Latin with every Polish letter, shipped in `fonts/`. */
export const FOOTAGE_DRAFT_FONT = {
  family: "DejaVu Sans",
  file: join(dirname(fileURLToPath(import.meta.url)), "../../fonts/DejaVuSans-Bold-Latin.ttf"),
} as const;

/** The draft's fonts by role: the captions' (`body`) and the overlays' heading and interface fonts (the body's where the brand has none). */
export interface FootageDraftFonts {
  body: DraftFont;
  heading: DraftFont;
  interface: DraftFont;
}

/**
 * The draft font of a chosen file, or the file's family at libass's own size (`assScale` 1) measured by the
 * `OVERLAY_CHAR_EM` estimate when its metrics cannot be read: the draft is still drawn, as before this measure existed.
 */
function readDraftFont(source: { family: string; file: string }, read: (path: string) => Buffer): DraftFont {
  return createDraftFont(source, read(source.file)) ?? { family: source.family, file: source.file, assScale: 1, measure: estimateTextWidth };
}

/**
 * The fonts a footage draft draws with, sized as the render sizes them (`DraftFont`): the brand's body font (its file
 * closest to the caption weight, `chooseFootageDraftFont`), else `FOOTAGE_DRAFT_FONT`; its heading and interface fonts
 * where it has a TrueType or OpenType file of another family for them, else the body's. The same set serves a draft and any other
 * drawing an app makes with `buildFootageDraftCaptions` (a preset preview), so they all draw the render's sizes.
 */
export function loadFootageDraftFonts(fonts: Partial<Record<"body" | OverlayFontRole, BrandFont | null>> | undefined, read: (path: string) => Buffer = (path) => readFileSync(/* turbopackIgnore: true */ path)): FootageDraftFonts {
  const body = readDraftFont(chooseFootageDraftFont(fonts?.body ?? null, read) ?? FOOTAGE_DRAFT_FONT, read);
  const forRole = (role: OverlayFontRole): DraftFont => {
    const chosen = chooseFootageDraftFont(fonts?.[role] ?? null, read);
    // libass finds a font by its family: a second file of the body's family would compete with the body's, so a role of that family draws with the body's file.
    return chosen === null || chosen.family === body.family ? body : readDraftFont(chosen, read);
  };
  return { body, heading: forRole("heading"), interface: forRole("interface") };
}

/**
 * The render's measure of overlay text (`OverlayTextMeasure`) from the draft's fonts: a line's width in CSS px in the
 * font of its role, its letters spaced as the render spaces them. With it `getDrawnOverlayCard` answers the card the
 * render lays out, as the draft draws it, so an app reports where a card really stands.
 */
export function createOverlayTextMeasure(fonts: FootageDraftFonts): OverlayTextMeasure {
  return (role, text, cssPx, spacingEm) => fonts[role].measure(text, cssPx) + getSpacingWidth(text, spacingEm, cssPx);
}

/** How far a segment marked `kenburns` zooms when the film's `kenBurnsPercent` is 0, as in the render. */
const HAND_KEN_BURNS_PERCENT = 4;
const DRAFT_CRF = 28;
const DRAFT_AUDIO_BITRATE = "128k";

/** The caption colours of a `highlight` draft made without a brand. */
export const FOOTAGE_DRAFT_CAPTION_COLORS = {
  captionBackground: "#111111",
  captionText: "#ffffff",
  captionHighlight: "#ffd400",
  captionHighlightBox: "#ffd400",
  captionHighlightText: "#111111",
} as const;
/** The overlays' colours in a draft made without a brand. */
export const FOOTAGE_DRAFT_OVERLAY_COLORS: OverlayColors = { background: "#111111", foreground: "#ffffff", accent: "#ffd400" };
/** How long the render keeps a spoken word lit in the `highlight` pill. */
const HIGHLIGHT_SECONDS = CAPTION_HIGHLIGHT_SECONDS;
/** The pill's padding around its text (`CAPTION_PILL_PADDING.y`): the opaque box's border in the film's frame. */
const HIGHLIGHT_BOX_PADDING = 16;

const r3 = (value: number): number => Math.round(value * 1000) / 1000 || 0;
const r4 = (value: number): number => Math.round(value * 10000) / 10000 || 0;

/** The draft's frame: the film's frame scaled to `width`, both sides even (H.264 yuv420p needs them even). */
export function getFootageDraftFrame(frame: Frame, width: number = FOOTAGE_DRAFT_WIDTH): Frame {
  const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);
  return { width: even(width), height: even((width * frame.height) / frame.width) };
}

/** An ASS time: `H:MM:SS.cc`. */
function toAssTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor((centiseconds % 360000) / 6000);
  const secs = Math.floor((centiseconds % 6000) / 100);
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${hours}:${pad(minutes)}:${pad(secs)}.${pad(centiseconds % 100)}`;
}

/**
 * Caption text as ASS dialogue: override braces and backslashes would be read as tags, line breaks end the line. A
 * no-break space (U+00A0) becomes ASS's hard space `\h`, which libass never breaks a line at, as the render's HTML.
 */
function toAssText(text: string): string {
  return text
    .replace(/\\/g, "/")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")")
    .replace(/[^\S\u00a0]+/g, " ")
    .replace(/^ +| +$/g, "")
    .replace(/\u00a0/g, "\\h");
}

/** The caption colours the draft paints with (`BrandColors`). */
export type FootageDraftCaptionColors = Pick<BrandColors, "captionBackground" | "captionText" | "captionHighlight" | "captionHighlightBox" | "captionHighlightText">;

export interface FootageDraftCaptionsInput {
  film: Pick<FootageFilm, "captions" | "captionStyle" | "captionHighlightStyle" | "captionRibbonTilt" | "captionMaxLines"> & CaptionWordsFilm;
  edl: Edl;
  /** The film's words in film time (`remapWords`). */
  words: TimedWord[];
  /** The caption box in the film's frame (`getFootageCaptionLayout`). */
  caption: CaptionLayout;
  /** The film's full frame; the ASS file is laid out in it and libass scales it to the draft. */
  frame: Frame;
  /** The font family the captions are drawn in, as the font file names it; default `FOOTAGE_DRAFT_FONT.family`. */
  fontFamily?: string;
  /** The `highlight` pill's colours; default `FOOTAGE_DRAFT_CAPTION_COLORS`. A `phrase` caption is white, as in the render. */
  colors?: FootageDraftCaptionColors;
  /** The EDL's overlays, resolved (`resolveEdlOverlays`), drawn over the captions' layers; absent: none. */
  overlays?: ResolvedOverlay[];
  /** Each caption chunk's ink (`findFilmTextInks`): a `phrase` chunk over a bright picture in dark ink; absent: all light. */
  captionInks?: readonly TextInk[];
  /** The overlays' card, text and accent colours; default `FOOTAGE_DRAFT_OVERLAY_COLORS`. */
  overlayColors?: OverlayColors;
  /** The overlays' heading and interface font families where they are not `fontFamily` (as the font files name them). */
  overlayFonts?: Partial<Record<OverlayFontRole, string>>;
  /** How a counter groups its number (BCP 47); default `en-US`. */
  locale?: string;
  /**
   * The brand's style (`FootageBrand.style`): a `highlight` chunk is drawn on a rounded pill of its radius, padding,
   * shadow and border, its lines broken by `measure`; the overlay cards take its radius, shadow and border. Absent:
   * libass's square box, as before.
   */
  style?: BrandStyle;
  /** The width of a line in the captions' font (`createDraftTextMeasure`); absent or null: the `OVERLAY_CHAR_EM` estimate. */
  measure?: DraftTextMeasure | null;
  /**
   * The draft's fonts (`loadFootageDraftFonts`): every text is drawn as large as the render draws it, its lines broken
   * by the font's own widths in CSS px, as the render's are. It takes the place of `fontFamily`, `overlayFonts` and
   * `measure`. Absent: those fields, and every size goes to libass as it is (libass then draws a brand font smaller
   * than the render does, by its `usWinAscent + usWinDescent` over its em).
   */
  fonts?: FootageDraftFonts;
}

/** The overlays' heading and interface families where they are not the body's (the styles' own). */
function getOverlayFamilies(fonts: FootageDraftFonts): Partial<Record<OverlayFontRole, string>> {
  return Object.fromEntries((["heading", "interface"] as const).flatMap((role) => (fonts[role].family === fonts.body.family ? [] : [[role, fonts[role].family.replace(/,/g, " ")]])));
}

/** The pieces of a `highlight` chunk's span: cut wherever a word lights up or goes out (in centiseconds), with the words lit in each. */
function getHighlightPieces(chunk: { words: TimedWord[] }, span: { start: number; end: number }): { from: number; to: number; lit: boolean[] }[] {
  const cs = (seconds: number): number => Math.round(seconds * 100);
  const [from, to] = [cs(span.start), cs(span.end)];
  const lights = chunk.words.map((word) => ({ on: cs(word.start), off: cs(word.start + HIGHLIGHT_SECONDS) }));
  const cuts = [...new Set([from, to, ...lights.flatMap((light) => [light.on, light.off])])].filter((at) => at >= from && at <= to).sort((a, b) => a - b);
  return cuts.slice(0, -1).map((at, index) => ({ from: at, to: cuts[index + 1] as number, lit: lights.map((light) => light.on <= at && at < light.off) }));
}

/** Words joined for one ASS line: a space, or `\\N` after the words a drawn pill's lines end on. */
function joinWords(words: readonly string[], breaks: ReadonlySet<number>): string {
  return words.map((word, index) => (index === 0 ? word : `${breaks.has(index - 1) ? "\\N" : " "}${word}`)).join("");
}

/** How a chunk's events are laid out: its line breaks, and whether a drawn pill stands under it (so libass draws no box). */
interface ChunkLayout {
  breaks: ReadonlySet<number>;
  hasPill: boolean;
}

const BOXLESS_LAYOUT: ChunkLayout = { breaks: new Set(), hasPill: false };
/** The tags that hide libass's own box of a `BorderStyle 3` style, for text over a drawn pill. */
const NO_BOX = "{\\3a&HFF&\\4a&HFF&}";

/**
 * A `highlight` chunk as ASS events: its span cut wherever a word lights up or goes out, each piece showing the chunk
 * with the words lit then in `highlight` (a word stays lit for the render's 0.32 s from its start).
 */
function buildHighlightEvents(chunk: { words: TimedWord[] }, span: { start: number; end: number }, colors: { text: string; highlight: string }, styleName: string, layout: ChunkLayout = BOXLESS_LAYOUT, isUnderlined = false): string[] {
  const [on, off] = isUnderlined ? ["\\u1", "\\u0"] : ["", ""];
  return getHighlightPieces(chunk, span).map((piece) => {
    const words = chunk.words.map((word, wordIndex) => (piece.lit[wordIndex] === true ? `{${on}\\1c${colors.highlight}&}${toAssText(word.text)}{${off}\\1c${colors.text}&}` : toAssText(word.text)));
    return `Dialogue: 0,${toAssTime(piece.from / 100)},${toAssTime(piece.to / 100)},${styleName},,0,0,0,,${layout.hasPill ? NO_BOX : ""}${joinWords(words, layout.breaks)}`;
  });
}

/**
 * A `box` highlight chunk as ASS events (issue #1199), three layers per piece of its span. libass draws a
 * `BorderStyle 3` box per glyph, in each glyph's own `\3c` and `\3a`, so the layers share one layout: 0 is the pill
 * (its text hidden; left out over a drawn pill), 1 the lit word's box (every other glyph's box transparent, grown by
 * `boxPadding` instead of the pill's), 2 the text alone (no box) with the lit word in its box text colour.
 */
function buildHighlightBoxEvents(
  chunk: { words: TimedWord[] },
  span: { start: number; end: number },
  colors: { text: string; box: string; boxText: string },
  boxPadding: number,
  styleName: string,
  layout: ChunkLayout = BOXLESS_LAYOUT,
): string[] {
  return getHighlightPieces(chunk, span).flatMap((piece) => {
    const at = `${toAssTime(piece.from / 100)},${toAssTime(piece.to / 100)},${styleName},,0,0,0,,`;
    const shown = chunk.words.map((word) => toAssText(word.text));
    const pill = `{\\1a&HFF&}${joinWords(shown, layout.breaks)}`;
    const box = `{\\1a&HFF&\\bord${boxPadding}\\3a&HFF&}${joinWords(
      shown.map((text, index) => (piece.lit[index] === true ? `{\\3c${colors.box}&\\3a&H00&}${text}{\\3a&HFF&}` : text)),
      layout.breaks,
    )}`;
    const text = `{\\3a&HFF&\\4a&HFF&}${joinWords(
      shown.map((word, index) => (piece.lit[index] === true ? `{\\1c${colors.boxText}&}${word}{\\1c${colors.text}&}` : word)),
      layout.breaks,
    )}`;
    const isLit = piece.lit.some((lit) => lit);
    return [...(layout.hasPill ? [] : [`Dialogue: 0,${at}${pill}`]), ...(isLit ? [`Dialogue: 1,${at}${box}`] : []), `Dialogue: 2,${at}${text}`];
  });
}

/** Where a word of a drawn pill sits: its left edge, width and its line's top, in the draft's frame. */
interface DrawnWord {
  left: number;
  width: number;
  lineTop: number;
  /** How tall libass draws the word's line. */
  lineHeight: number;
}

/** The pill of a chunk drawn in the brand's style: its lines (broken by width), its shadow, box and border events, and each word's place. */
interface DrawnPill {
  breaks: Set<number>;
  events: string[];
  words: DrawnWord[];
}

interface DrawnPillInput {
  words: readonly string[];
  span: { start: number; end: number };
  place: CaptionLayout;
  frame: Frame;
  style: BrandStyle;
  measure: DraftTextMeasure;
  /** How tall libass draws a line of the caption font, per CSS px of its size (`DraftFont.assScale`). */
  lineScale: number;
  colors: { background: string; accent: string };
}

/**
 * A chunk's rounded pill (`style`): its words broken greedily into lines that fit the caption box less the padding,
 * the pill as wide as the widest line and as tall as the lines (libass draws a line one font size tall) plus the
 * padding, centred in the box and hung from its foot (or its top) as the text is.
 */
function getDrawnPill(input: DrawnPillInput): DrawnPill {
  const { place, frame, style, measure } = input;
  const scale = frame.width / 1080;
  const lineHeight = place.fontSize * input.lineScale;
  const pad = getStylePadding(CAPTION_PILL_PADDING, style.padding);
  const areaWidth = frame.width - place.left - place.right;
  const lines = wrapDraftLine(input.words, areaWidth - 2 * pad.x, place.fontSize, measure);
  const breaks = new Set<number>();
  let counted = 0;
  for (const line of lines.slice(0, -1)) {
    counted += line.length;
    breaks.add(counted - 1);
  }
  const width = Math.min(areaWidth, Math.max(...lines.map((line) => measure(line.join(" "), place.fontSize))) + 2 * pad.x);
  const height = lines.length * lineHeight + 2 * pad.y;
  const textTop = place.bottom === undefined ? place.top : frame.height - place.bottom - lines.length * lineHeight;
  const box = { left: place.left + (areaWidth - width) / 2, top: textTop - pad.y, width, height };
  const at = `${toAssTime(input.span.start)},${toAssTime(input.span.end)}`;
  const radius = getCornerRadiusPx(getCaptionCornerRadius(style), height, scale);
  // libass centres each line in the caption box, as the pill is: a word starts where the words before it and a space end.
  const words = lines.flatMap((line, lineIndex) => {
    const lineLeft = place.left + (areaWidth - measure(line.join(" "), place.fontSize)) / 2;
    return line.map((word, index) => {
      const width = measure(word, place.fontSize);
      return { left: lineLeft + measure(line.slice(0, index + 1).join(" "), place.fontSize) - width, width, lineTop: textTop + lineIndex * lineHeight, lineHeight };
    });
  });
  return { breaks, events: getDraftBoxEvents({ layer: 0, at, styleName: "CaptionShape", box, radius, color: input.colors.background, accent: input.colors.accent, style, scale }), words };
}

/**
 * A caption chunk's place at the size the render's fit script gives it (`getCaptionFitScript`): with `maxLines`, the
 * font shrinks in 1 px steps while its words (each kept whole, as the render's inline blocks are) take more lines of
 * `width` than that, down to `minFontSize`; without, the place as it is.
 */
export function fitDraftCaptionPlace(input: { words: readonly string[]; place: CaptionLayout; width: number; maxLines: number | undefined; minFontSize: number; measure: DraftTextMeasure }): CaptionLayout {
  const { maxLines } = input;
  if (maxLines === undefined || input.words.length === 0) return input.place;
  let size = input.place.fontSize;
  while (wrapDraftLine(input.words, input.width, size, input.measure).length > maxLines && size > input.minFontSize) size -= 1;
  return size === input.place.fontSize ? input.place : { ...input.place, fontSize: size };
}

interface RibbonInput {
  text: string;
  span: { start: number; end: number };
  place: CaptionLayout;
  frame: Frame;
  tilt: number;
  measure: DraftTextMeasure;
  /** How tall libass draws a line of the caption font, per CSS px of its size. */
  lineScale: number;
  colors: { background: string; text: string };
}

/**
 * A `ribbon` chunk: its capitals broken greedily into lines that fit the caption box less a strip's padding, each line
 * on its own flat strip (`CAPTION_RIBBON`) and centred on the box's axis, the block hung from the box's foot (or top)
 * and turned `tilt` degrees about its middle (`\org`, `\frz`), as the render turns its caption box.
 */
function getRibbonEvents(input: RibbonInput): string[] {
  const { place, frame, measure } = input;
  const { lineHeight, padding, radius } = CAPTION_RIBBON;
  const size = place.fontSize;
  const scale = frame.width / 1080;
  const areaWidth = frame.width - place.left - place.right;
  const pad = { x: padding.x * size, y: padding.y * size };
  const lines = wrapDraftLine(input.text.split(" "), areaWidth - 2 * pad.x, size, measure).map((line) => line.join(" "));
  const drawn = size * input.lineScale;
  const step = lineHeight * size;
  const blockTop = place.bottom === undefined ? place.top : frame.height - place.bottom - lines.length * step;
  const centre = { x: place.left + areaWidth / 2, y: blockTop + (lines.length * step) / 2 };
  const turn = `\\org(${String(Math.round(centre.x))},${String(Math.round(centre.y))})\\frz${String(input.tilt)}`;
  const at = `${toAssTime(input.span.start)},${toAssTime(input.span.end)}`;
  const text = toAssColor(input.colors.text);
  return lines.flatMap((line, index) => {
    const width = measure(line, size) + 2 * pad.x;
    // libass draws a line one font size tall: the strip is that plus its padding, both centred in the line's step.
    const textTop = blockTop + index * step + (step - drawn) / 2;
    const strip = { left: centre.x - width / 2, top: textTop - pad.y, width, height: drawn + 2 * pad.y };
    return [
      ...getDraftBoxEvents({ layer: 0, at, styleName: "CaptionShape", box: strip, radius: radius * scale, color: input.colors.background, accent: input.colors.background, style: { shadow: "none", border: "none" }, scale, motion: turn }),
      `Dialogue: 1,${at},CaptionShape,,0,0,0,,{\\an8\\pos(${String(Math.round(centre.x))},${String(Math.round(textTop))})${turn}\\b1\\1c&H${text.slice(4)}&\\1a&H${text.slice(2, 4)}&\\bord0\\shad0}${toAssText(line)}`,
    ];
  });
}

/** Where the draft's underline sits under a line, in font sizes: libass draws a line one font size tall, its baseline near 0.8. */
const DRAFT_UNDERLINE_TOP_EM = 0.9;

/**
 * An `underline` highlight's bars over a drawn pill: for each piece of the chunk's span, a rounded bar in `color` under
 * every word lit then, as wide as the word, `CAPTION_UNDERLINE_EM.thickness` font sizes thick.
 */
function buildUnderlineEvents(chunk: { words: TimedWord[] }, span: { start: number; end: number }, words: readonly DrawnWord[], fontSize: number, color: string): string[] {
  const thickness = Math.max(2, Math.round(fontSize * CAPTION_UNDERLINE_EM.thickness));
  return getHighlightPieces(chunk, span).flatMap((piece) =>
    words.flatMap((word, index) => {
      if (piece.lit[index] !== true) return [];
      const bar = { left: word.left, top: word.lineTop + Math.round(word.lineHeight * DRAFT_UNDERLINE_TOP_EM), width: word.width, height: thickness };
      return [`Dialogue: 0,${toAssTime(piece.from / 100)},${toAssTime(piece.to / 100)},CaptionShape,,0,0,0,,{\\an7\\pos(0,0)${toUnderlineColorTags(color)}\\bord0\\shad0\\p1}${getRoundedRectDrawing(bar, thickness / 2)}{\\p0}`];
    }),
  );
}

/** A `#rrggbb` colour as an ASS fill colour and alpha. */
function toUnderlineColorTags(hex: string): string {
  const ass = toAssColor(hex);
  return `\\1c&H${ass.slice(4)}&\\1a&H${ass.slice(2, 4)}&`;
}

/** The highlight look the draft draws: `text` for a `phrase` film; a `box` film without its colours is an input error. */
function getDraftHighlightLook(film: Pick<FootageFilm, "captionStyle" | "captionHighlightStyle">, colors: FootageDraftCaptionColors): CaptionHighlightLook {
  if (film.captionStyle !== "highlight") return { style: "text", color: colors.captionHighlight };
  const highlight = getCaptionHighlight(film, colors);
  if (!highlight.ok) throw new Error(`buildFootageDraftCaptions: ${highlight.error}`);
  return highlight.look;
}

/**
 * The draft's captions as an ASS subtitle file, shown for the render's spans (`getCaptionSpans`) and centred in the
 * caption box from its top (or from its foot, with `bottom`). `phrase` (the default): the film's phrases
 * (`phraseChunks`), white bold text with a dark outline and shadow. `highlight`: the render's chunks of up to four
 * words (`captionChunks`) on an opaque box of `captionBackground`, in `captionText`, the word being said in
 * `captionHighlight`. Both keep the film's kept words with the next, as the render does. Null when the film has no
 * captions or nothing is said.
 */
export function buildFootageDraftCaptions(input: FootageDraftCaptionsInput): string | null {
  const overlays = input.overlays ?? [];
  const isHighlight = input.film.captionStyle === "highlight";
  const isRibbon = input.film.captionStyle === "ribbon";
  // No chunks without captions (`getFootageCaptionChunks`): then only the overlays, if any, make the file.
  const chunks = input.film.captions ? getFootageCaptionChunks(input.film, input.words) : [];
  if (chunks.length === 0 && overlays.length === 0) return null;
  const spans = getCaptionSpans(chunks, getEdlDuration(input.edl));
  const { caption, frame } = input;
  const fonts = input.fonts;
  const family = (fonts?.body.family ?? input.fontFamily ?? FOOTAGE_DRAFT_FONT.family).replace(/,/g, " ");
  // Every size below is the render's (CSS px); an ASS size is written through the body font's scale (1 without `fonts`).
  const lineScale = fonts?.body.assScale ?? 1;
  const styleSize = toDraftAssSize(caption.fontSize, lineScale);
  // With the draft's fonts the letters are spaced as the render spaces them (`letter-spacing`); without, as before.
  const spacing = fonts === undefined ? 0 : toDraftSpacing(isRibbon ? CAPTION_RIBBON_LETTER_SPACING_EM : CAPTION_LETTER_SPACING_EM, caption.fontSize);
  const colors = input.colors ?? FOOTAGE_DRAFT_CAPTION_COLORS;
  const text = toAssColor(colors.captionText);
  const box = toAssColor(colors.captionBackground);
  // libass draws BorderStyle 3's box in the outline colour, grown by the outline width; the back colour is its shadow.
  const look = isHighlight
    ? { primary: text, outlineColor: box, backColor: box, borderStyle: 3, outline: HIGHLIGHT_BOX_PADDING, shadow: 0 }
    : {
        primary: "&H00FFFFFF",
        outlineColor: "&H8C000000",
        backColor: "&H8C000000",
        borderStyle: 1,
        outline: Math.max(1, Math.round(caption.fontSize / 16)),
        shadow: Math.max(1, Math.round(caption.fontSize / 25)),
      };
  const toStyle = (name: string, place: CaptionLayout): string => [
    name,
    family,
    place.fontSize === caption.fontSize ? styleSize : toDraftAssSize(place.fontSize, lineScale),
    look.primary,
    look.primary,
    look.outlineColor,
    look.backColor,
    -1,
    0,
    0,
    0,
    100,
    100,
    place.fontSize === caption.fontSize || fonts === undefined ? spacing : toDraftSpacing(isRibbon ? CAPTION_RIBBON_LETTER_SPACING_EM : CAPTION_LETTER_SPACING_EM, place.fontSize),
    0,
    look.borderStyle,
    look.outline,
    look.shadow,
    // ASS alignment 2 hangs the text from MarginV above the bottom, 8 from MarginV below the top.
    place.bottom === undefined ? 8 : 2,
    Math.round(place.left),
    Math.round(place.right),
    Math.round(place.bottom ?? place.top),
    1,
  ].join(",");
  // A chunk in a segment's own box gets a style of that box (Caption2, Caption3, ...); the film's box stays `Caption`.
  const styles = [toStyle("Caption", caption)];
  const moved: CaptionLayout[] = [];
  // Each chunk at the size the render's fit gives it (`captionMaxLines`): a smaller one takes a style of its own.
  const fitWidth = (place: CaptionLayout) => frame.width - place.left - place.right - (isHighlight && input.style !== undefined ? 2 * getStylePadding(CAPTION_PILL_PADDING, input.style.padding).x : 0);
  const fitMeasure = fonts === undefined ? (input.measure ?? ((line: string, size: number) => estimateTextWidth(line, size))) : withLetterSpacing(fonts.body.measure, CAPTION_LETTER_SPACING_EM);
  const minFontSize = Math.round(caption.fontSize * CAPTION_MIN_FONT_SCALE);
  const places = getCaptionChunkLayouts(chunks, input.edl, caption).map((place, index) =>
    isRibbon
      ? place
      : fitDraftCaptionPlace({ words: (chunks[index]?.words ?? []).map((word) => word.text.replace(/\u00a0/g, " ")), place, width: fitWidth(place), maxLines: input.film.captionMaxLines, minFontSize, measure: fitMeasure }),
  );
  const isSameStyle = (a: CaptionLayout, b: CaptionLayout) => isSameCaptionPlace(a, b) && a.fontSize === b.fontSize;
  const styleNames = places.map((place) => {
    if (isSameStyle(place, caption)) return "Caption";
    let index = moved.findIndex((other) => isSameStyle(other, place));
    if (index === -1) {
      index = moved.push(place) - 1;
      styles.push(toStyle(`Caption${index + 2}`, place));
    }
    return `Caption${index + 2}`;
  });
  const highlight = { text: text.replace(/^&H../, "&H"), highlight: toAssColor(colors.captionHighlight).replace(/^&H../, "&H") };
  const lit = getDraftHighlightLook(input.film, colors);
  const boxColors = lit.style === "box" ? { text: highlight.text, box: toAssColor(lit.box).replace(/^&H../, "&H"), boxText: toAssColor(lit.text).replace(/^&H../, "&H") } : null;
  const boxPadding = Math.max(1, Math.round(caption.fontSize * CAPTION_HIGHLIGHT_BOX_PADDING_EM));
  // With the brand's style a `highlight` chunk stands on a drawn rounded pill (its lines broken here), not libass's box.
  const style = isHighlight ? input.style : undefined;
  const measure =
    fonts === undefined ? (input.measure ?? ((line: string, size: number) => estimateTextWidth(line, size))) : withLetterSpacing(fonts.body.measure, isRibbon ? CAPTION_RIBBON_LETTER_SPACING_EM : CAPTION_LETTER_SPACING_EM);
  const pillColors = { background: colors.captionBackground, accent: lit.style === "box" ? lit.box : colors.captionHighlight };
  const yieldWindows = getCaptionYieldWindows(overlays);
  const events = chunks.flatMap((chunk, index) => {
    const span = spans[index] as { start: number; end: number };
    // A card an overlay it gives way to leaves only a moment of is not drawn (no flash as the overlay leaves).
    if (isCaptionLostToYield(span, yieldWindows)) return [];
    if (isRibbon) {
      const ribbonText = toCaptionDisplayText(input.film, chunk.words.map((word) => word.text.replace(/\u00a0/g, " ")).join(" "), input.locale ?? "en-US");
      return getRibbonEvents({ text: ribbonText, span, place: places[index] ?? caption, frame, tilt: getCaptionRibbonTilt(input.film), measure, lineScale, colors: { background: colors.captionBackground, text: colors.captionText } });
    }
    const styleName = styleNames[index] ?? "Caption";
    const pill =
      style === undefined ? null : getDrawnPill({ words: chunk.words.map((word) => word.text.replace(/\u00a0/g, " ")), span, place: places[index] ?? caption, frame, style, measure, lineScale, colors: pillColors });
    const layout: ChunkLayout = pill === null ? BOXLESS_LAYOUT : { breaks: pill.breaks, hasPill: true };
    const drawn = pill?.events ?? [];
    if (isHighlight && lit.style === "underline") {
      // Over a drawn pill the bar is drawn under the lit word, its text unchanged; without one libass underlines it in the accent.
      if (pill === null) return buildHighlightEvents(chunk, span, highlight, styleName, layout, true);
      return [...drawn, ...buildUnderlineEvents(chunk, span, pill.words, (places[index] ?? caption).fontSize, colors.captionHighlight), ...buildHighlightEvents(chunk, span, { text: highlight.text, highlight: highlight.text }, styleName, layout)];
    }
    if (isHighlight && boxColors !== null) return [...drawn, ...buildHighlightBoxEvents(chunk, span, boxColors, boxPadding, styleName, layout)];
    if (isHighlight) return [...drawn, ...buildHighlightEvents(chunk, span, highlight, styleName, layout)];
    // A phrase in dark ink over a bright picture (`text-ink.ts`): dark letters, a light outline and shadow at the style's alpha.
    const ink = input.captionInks?.[index] === "dark" ? `{\\1c&H${toAssColor(DARK_INK.color).slice(4)}&\\3c&HFFFFFF&\\4c&HFFFFFF&}` : "";
    const line = toAssText(chunk.words.map((word) => word.text).join(" "));
    return [`Dialogue: 0,${toAssTime(span.start)},${toAssTime(span.end)},${styleName},,0,0,0,,${ink}${line}`];
  });
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${frame.width}`,
    `PlayResY: ${frame.height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles.map((line) => `Style: ${line}`),
    ...((style === undefined && !isRibbon) || chunks.length === 0 ? [] : [`Style: CaptionShape,${family},${String(styleSize)},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,${String(spacing)},0,1,0,0,7,0,0,0,1`]),
    ...(overlays.length === 0 ? [] : getDraftOverlayStyles(family, input.overlayColors ?? FOOTAGE_DRAFT_OVERLAY_COLORS)),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    // The captions give way to an overlay that asks for it (`captions_yield`): cut out while it shows, as the render fades them.
    ...withholdCaptionEvents(events, yieldWindows),
    ...buildDraftOverlayEvents(overlays, input.overlayColors ?? FOOTAGE_DRAFT_OVERLAY_COLORS, input.frame, {
      ...(fonts === undefined ? (input.overlayFonts === undefined ? {} : { fonts: input.overlayFonts }) : { fonts: getOverlayFamilies(fonts), drawnFonts: fonts }),
      ...(input.locale === undefined ? {} : { locale: input.locale }),
      ...(input.style === undefined ? {} : { style: input.style }),
    }),
    "",
  ].join("\n");
}

export interface FootageDraftArgsInput {
  film: Pick<FootageFilm, "edit">;
  edl: Edl;
  /** The normalized clips by id. */
  clips: Record<string, string>;
  /** The cut speech track (`buildSpeechArgs`). */
  speech: string;
  /** The ducked music track (`buildMusicArgs`, as long as the cut), mixed under the speech; null or absent for none. */
  music?: string | null;
  /**
   * The film's mix, already brought to its target and encoded to AAC (`mixFootage`): the draft copies it as its sound
   * and reads neither `speech` nor `music`. Null or absent: the draft mixes `speech` and `music` and encodes them.
   */
  mix?: string | null;
  /** The film's full frame (the normalized clips' size). */
  frame: Frame;
  /** The draft's width; default 540. */
  width?: number;
  /** The ASS captions file (`buildFootageDraftCaptions`), or null for none. */
  captions: string | null;
  /**
   * The EDL's resolved overlays: their `punch_in` zooms are drawn into the picture, their `shrink` windows over the
   * picture with its burned captions (`buildShrinkFilters`); the rest is in the ASS file.
   */
  overlays?: readonly ResolvedOverlay[];
  /** The brand's colours: a `shrink`'s `brand` fill without its own colour takes `background`; absent: the draft's own. */
  overlayColors?: Pick<OverlayColors, "background">;
  /** The folder libass loads the captions' font from, or null for the system's fonts. */
  fontsDir: string | null;
  /** Each split segment's layer (`renderSplitLayerPng` at the draft's size), by segment id; needed for every split. */
  splitLayers?: Record<string, string>;
  output: string;
  /**
   * ffmpeg's threads for every segment's decoder, the filter graph and the encoder; by default ffmpeg's own choice,
   * which follows the host's cores, not a container's CPU quota. A positive whole number.
   */
  threads?: number;
}

/** A segment's picture as the draft plays it: how long its stream runs and the fade it starts with. */
export interface DraftSegmentPlan {
  /** The segment's own length in the cut. */
  length: number;
  /** Seconds the segment's stream runs: its length plus the fade into the next segment, which plays over its end. */
  seconds: number;
  /** The film second the segment starts at. */
  start: number;
  /** The film frame the segment starts on and the film frames it plays (`getSegmentFrames`), as the render's picture. */
  frame: number;
  frames: number;
  /** The frames the segment's stream runs: its own `frames` plus the next segment's fade or drawn transition over its end. */
  streamFrames: number;
  /** The cross-fade from the segment before, in seconds; 0 for a plain cut. */
  fade: number;
  /**
   * The drawn transition from the segment before (`whip`, `card`, `paper`, ...), its frames and its style (a
   * direction, a match), over which the outgoing segment plays on under this one as under a fade; null for any other
   * cut, or a segment too short for it.
   */
  drawn: DraftDrawnTransition | null;
  /** Whether the segment starts on a `stutter`: `STUTTER_FRAMES` frames at the full frame, then `scale`. */
  isStutter: boolean;
  /** The zoom the segment starts at (`getSegmentScales`). */
  scale: number;
  /** The zoom it ends at: above `scale` for a `kenburns` segment, `scale` otherwise. */
  endScale: number;
  /** The zoom on screen before an eased `zoom` cut, which the segment eases from to `scale`; `scale` otherwise. */
  startScale: number;
  /** The frames the zoom eases over (`getSegmentZoomEases`); 0: the segment starts at `scale`. */
  easeFrames: number;
  /** The segment's camera (`EdlCamera`) and the frames its move takes; null: the film's own zoom (`scale`, `endScale`). */
  camera: { camera: EdlCamera; frames: number } | null;
  /** The point the segment's zooms keep still: its camera's anchor, else the render's `transform-origin: 50% 42%`. */
  origin: CameraAnchor;
  /**
   * The EDL's `punch_in` overlays in this segment, in frames from its start: each multiplies the zoom by up to `scale`,
   * rising over `ease` frames from `from` and falling over the last `ease` of its `frames` (linear, the render eases);
   * a tilted one turns the picture by up to `tilt` degrees (clockwise) with the same rise and fall.
   */
  punches: { from: number; frames: number; ease: number; scale: number; tilt?: number }[];
}

/** A drawn transition as the draft plays it: its kind, frames and style. */
export interface DraftDrawnTransition extends DrawnTransitionStyle {
  kind: DrawnTransition;
  frames: number;
}

/**
 * How each segment plays in the draft. A `fade` cut lasts its own `fadeFrames` or the film's (clamped to the incoming
 * segment, so the cross-fade never outlasts it) and the outgoing segment runs on under it, as in the render.
 */
export function planFootageDraft(film: Pick<FootageFilm, "edit">, edl: Edl, overlays: readonly ResolvedOverlay[] = []): DraftSegmentPlan[] {
  const edit = getFootageEdit(film);
  const kenBurnsScale = 1 + (edit.kenBurnsPercent > 0 ? edit.kenBurnsPercent : HAND_KEN_BURNS_PERCENT) / 100;
  const scales = getSegmentScales(edl, edit.zoomPercent);
  const eases = getSegmentZoomEases(edl, edit);
  const starts = getSegmentStarts(edl);
  const placed = getSegmentFrames(edl);
  const fades = edl.segments.map((segment, index) => r3(Math.min(getSegmentFadeFrames(edl, index, edit) / FOOTAGE_FPS, segment.end - segment.start)));
  // A drawn transition only on a segment longer than its frames (the EDL check refuses a shorter one).
  const drawn = edl.segments.map((segment, index) =>
    index > 0 && isDrawnTransition(segment.transition) && Math.round((segment.end - segment.start) * FOOTAGE_FPS) > DRAWN_TRANSITION_FRAMES[segment.transition]
      ? { kind: segment.transition, frames: DRAWN_TRANSITION_FRAMES[segment.transition], ...getDrawnTransitionStyle(segment) }
      : null,
  );
  const overlaps = edl.segments.map((_, index) => {
    const own = drawn[index];
    return own === null || own === undefined ? (fades[index] as number) : r3(own.frames / FOOTAGE_FPS);
  });
  return edl.segments.map((segment, index) => {
    const scale = scales[index] as number;
    const { frame, frames } = placed[index] as { frame: number; frames: number };
    return {
      length: r3(segment.end - segment.start),
      seconds: r3(segment.end - segment.start + (overlaps[index + 1] ?? 0)),
      start: starts[index] as number,
      frame,
      frames,
      streamFrames: frames + Math.round((overlaps[index + 1] ?? 0) * FOOTAGE_FPS),
      fade: fades[index] as number,
      drawn: drawn[index] ?? null,
      isStutter: segment.transition === "stutter",
      scale,
      endScale: segment.camera !== undefined ? segment.camera.to : segment.motion === "kenburns" ? r4(scale * kenBurnsScale) : scale,
      startScale: (eases[index] as number) > 0 ? (scales[index - 1] as number) : scale,
      easeFrames: eases[index] as number,
      camera: segment.camera === undefined ? null : { camera: segment.camera, frames: getCameraMoveFrames(segment.camera, segment.end - segment.start) },
      origin: getCameraOrigin(segment.camera),
      punches: overlays.flatMap((overlay) =>
        overlay.kind === "punch_in" && overlay.segment === index
          ? [
              {
                from: Math.round(overlay.start * FOOTAGE_FPS) - frame,
                frames: Math.round((overlay.end - overlay.start) * FOOTAGE_FPS),
                ease: Math.max(1, Math.round(overlay.ease * FOOTAGE_FPS)),
                scale: overlay.scale,
                ...(overlay.tilt === undefined ? {} : { tilt: overlay.tilt }),
              },
            ]
          : [],
      ),
    };
  });
}

/**
 * The filters that zoom a segment's picture and scale it to the draft: a crop for a still zoom, `zoompan` for Ken Burns,
 * a camera's move and an eased zoom cut (the render's `power1.out`: `1 - (1 - t)^2`), each about the segment's origin.
 */
function buildPictureFilters(plan: DraftSegmentPlan, draft: Frame): string[] {
  const size = `${draft.width}:${draft.height}`;
  const { origin } = plan;
  const zoompan = (zoom: string): string =>
    `zoompan=z='${zoom}':x='(iw-iw/zoom)*${origin.x}':y='(ih-ih/zoom)*${origin.y}':d=1:s=${draft.width}x${draft.height}:fps=${FOOTAGE_FPS}`;
  // The zoom runs over the segment's own frames, as the render's tween does, and holds through a fade's tail.
  const { frames } = plan;
  // A stutter: the full frame for its first frames, then its tight framing (it has no move; a punch-in multiplies it).
  const own =
    plan.isStutter
      ? `if(lt(on,${STUTTER_FRAMES}),1,${plan.scale})`
      : plan.easeFrames > 0
        ? `${plan.startScale}+(${r4(plan.scale - plan.startScale)})*(1-pow(1-min(on/${plan.easeFrames},1),2))`
        : plan.camera !== null && plan.endScale !== plan.scale
          ? getCameraScaleExpression(plan.camera.camera, plan.camera.frames)
          : plan.endScale !== plan.scale
            ? `${plan.scale}+${r4(plan.endScale - plan.scale)}*min(on/${frames},1)`
            : null;
  if (plan.punches.length > 0) {
    // The segment's own zoom (an eased cut, a camera, Ken Burns, a stutter or still) times each punch-in's rise, hold and fall.
    const rise = (punch: DraftSegmentPlan["punches"][number], frame: string) => `max(0,min(min(1,(${frame}-${punch.from})/${punch.ease}),(${punch.from + punch.frames}-${frame})/${punch.ease}))`;
    const lifts = plan.punches.map((punch) => `${r4(punch.scale - 1)}*${rise(punch, "on")}`);
    const zoom = `(${own ?? String(plan.scale)})*(1+${lifts.join("+")})`;
    const tilted = plan.punches.filter((punch) => punch.tilt !== undefined);
    if (tilted.length === 0) return [zoompan(zoom)];
    return getTiltedPictureFilters({ zoom, origin, draft, angle: (frame) => `(${tilted.map((punch) => `${r4((((punch.tilt as number) * Math.PI) / 180))}*${rise(punch, frame)}`).join("+")})` });
  }
  if (own !== null) return [zoompan(own)];
  if (plan.scale !== 1) {
    return [`crop=iw/${plan.scale}:ih/${plan.scale}:(iw-iw/${plan.scale})*${origin.x}:(ih-ih/${plan.scale})*${origin.y}`, `scale=${size}`];
  }
  return [`scale=${size}`];
}

/**
 * A tilted punch-in's picture: the source turned by `angle` (radians, clockwise, per frame), then zoomed about `origin`
 * as before. The render turns and zooms about the same origin; turning and zooming about one point commute, so the
 * draft turns the source first (ffmpeg's `rotate` turns about the middle) and moves `zoompan`'s window by what the
 * turn about the middle puts the origin off, `(I - R)(O - C)`. The punch-in's tilt is lowered to what its zoom covers,
 * so the window never reaches the turned source's black corners.
 */
function getTiltedPictureFilters(input: { zoom: string; origin: CameraAnchor; draft: Frame; angle: (frame: string) => string }): string[] {
  const { origin, draft } = input;
  const a = input.angle("on");
  const v = { x: `(${r4(origin.x - 0.5)}*iw)`, y: `(${r4(origin.y - 0.5)}*ih)` };
  const shift = { x: `((1-cos(${a}))*${v.x}+sin(${a})*${v.y})`, y: `((1-cos(${a}))*${v.y}-sin(${a})*${v.x})` };
  return [
    `rotate=a='${input.angle("n")}'`,
    `zoompan=z='${input.zoom}':x='(iw-iw/zoom)*${origin.x}-${shift.x}':y='(ih-ih/zoom)*${origin.y}-${shift.y}':d=1:s=${draft.width}x${draft.height}:fps=${FOOTAGE_FPS}`,
  ];
}

/**
 * A drawn transition in the draft: the cut so far is split where the incoming segment starts, its tail (the outgoing
 * segment playing on) blended with the incoming head as the render's picture blends them, and the rest of the
 * incoming segment follows.
 */
function buildDrawnJoin(input: { joined: string; incoming: string; output: string; at: number; drawn: DraftDrawnTransition; frame: Frame; index: number }): string[] {
  const { joined, incoming, output, drawn, index, at } = input;
  const p = `d${String(index)}`;
  return [
    `[${joined}]split[${p}a][${p}b]`,
    `[${p}a]trim=end_frame=${String(at)},setpts=PTS-STARTPTS,${FRAME_TIMING}[${p}head]`,
    `[${p}b]trim=start_frame=${String(at)}:end_frame=${String(at + drawn.frames)},setpts=PTS-STARTPTS,${FRAME_TIMING}[${p}tail]`,
    `[${incoming}]split[${p}c][${p}d]`,
    `[${p}c]trim=end_frame=${String(drawn.frames)},setpts=PTS-STARTPTS,${FRAME_TIMING}[${p}in]`,
    `[${p}d]trim=start_frame=${String(drawn.frames)},setpts=PTS-STARTPTS,${FRAME_TIMING}[${p}rest]`,
    ...buildDrawnTransitionFilters({ kind: drawn.kind, ...getDrawnTransitionStyle(drawn), outgoing: `${p}tail`, incoming: `${p}in`, output: `${p}blend`, frame: input.frame, prefix: `${p}t` }),
    // concat changes the time base; a later xfade needs both of its inputs on the segments' own.
    `[${p}head][${p}blend][${p}rest]concat=n=3:v=1:a=0,settb=1/${FOOTAGE_FPS},fps=${FOOTAGE_FPS}[${output}]`,
  ];
}

/** The draft's picture graph over a run of segments: its inputs, its filters, and the label of the joined stream. */
interface DraftPictureGraph {
  inputs: string[];
  parts: string[];
  joined: string;
  inputCount: number;
}

interface DraftPictureGraphInput {
  input: FootageDraftArgsInput;
  plans: readonly DraftSegmentPlan[];
  draft: Frame;
  threads: { global: string[]; output: string[] };
  /** The first and last segment the graph plays; the joined stream starts at the first segment's start. */
  first: number;
  last: number;
}

/**
 * Segments `first` to `last` read from their clips, zoomed and joined as the draft joins them (`xfade` at a fade,
 * `concat` at the others, a drawn transition blended in), on a stream that starts at segment `first`'s start. The
 * whole cut (`first` 0) gives exactly the one-run draft's graph.
 */
function buildDraftPictureGraph({ input, plans, draft, threads, first, last }: DraftPictureGraphInput): DraftPictureGraph {
  const { edl } = input;
  const inputs: string[] = [];
  const parts: string[] = [];
  let inputCount = 0;
  const getClip = (id: string): string => {
    const clip = input.clips[id];
    if (clip === undefined) throw new Error(`No file for clip "${id}" of the EDL.`);
    return clip;
  };
  const baseFrame = (plans[first] as DraftSegmentPlan).frame;
  for (let index = first; index <= last; index += 1) {
    const segment = edl.segments[index] as Edl["segments"][number];
    const plan = plans[index] as DraftSegmentPlan;
    const fit = [
      "setsar=1",
      `fps=${FOOTAGE_FPS}`,
      "format=yuv420p",
      // A clip that ends before the segment's end (and its fade's tail) holds its last frame, so every stream runs its full length.
      `tpad=stop_mode=clone:stop_duration=${plan.seconds}`,
      // Exactly the segment's film frames and its tail: the stream lands every later segment on the render's frame.
      `trim=end_frame=${String(plan.streamFrames)}`,
      "setpts=PTS-STARTPTS",
      `settb=1/${FOOTAGE_FPS}`,
      // ffmpeg 7.1's setpts leaves the frame rate unknown (1/0), which xfade refuses (#1057); fps states it again.
      `fps=${FOOTAGE_FPS}`,
    ];
    const { panels } = segment;
    if (panels !== undefined) {
      // Panels on their canvas, still or moving, at the draft's size, as the render's picture draws them.
      const labels = panels.panels.map((panel) => {
        inputs.push(...threads.output, "-ss", String(r3(panel.start)), "-t", String(plan.seconds), "-i", getClip(panel.clip));
        inputCount += 1;
        return `${String(inputCount - 1)}:v`;
      });
      parts.push(...buildPanelsPicture({ inputs: labels, panels, frame: draft, filmFrame: input.frame, fit: ["setpts=PTS-STARTPTS", ...fit], output: `v${index}`, prefix: `pn${String(index)}` }));
      continue;
    }
    const { split } = segment;
    if (split !== undefined) {
      // A split screen holds still: its three bands and its layer, at the draft's size, as the render's picture draws them.
      const layer = input.splitLayers?.[segment.id];
      if (layer === undefined) throw new Error(`No split layer for segment "${segment.id}" of the EDL.`);
      const bandsFrom = inputCount;
      for (const band of split.bands) inputs.push(...threads.output, "-ss", String(r3(band.start)), "-t", String(plan.seconds), "-i", getClip(band.clip));
      inputs.push(...getSplitLayerInputArgs(layer, plan.seconds, FOOTAGE_FPS));
      inputCount += 4;
      const bands: [string, string, string] = [`${String(bandsFrom)}:v`, `${String(bandsFrom + 1)}:v`, `${String(bandsFrom + 2)}:v`];
      parts.push(...buildSplitScreenFilters({ inputs: bands, layer: `${String(bandsFrom + 3)}:v`, split, frame: draft, fit: ["setpts=PTS-STARTPTS", ...fit], output: `v${index}`, prefix: `sp${String(index)}` }));
      continue;
    }
    // Before an input, -threads sizes that input's decoder: one decoder runs per segment.
    inputs.push(...threads.output, "-ss", String(r3(segment.start)), "-t", String(plan.seconds), "-i", getClip(segment.clip));
    parts.push(`[${inputCount}:v]${["setpts=PTS-STARTPTS", ...buildPictureFilters(plan, draft), ...fit].join(",")}[v${index}]`);
    inputCount += 1;
  }
  let joined = `v${String(first)}`;
  for (let index = first + 1; index <= last; index += 1) {
    const plan = plans[index] as DraftSegmentPlan;
    const label = `j${index}`;
    // The joined stream starts at segment `first`: offsets are counted in frames from there (from 0 for the whole cut).
    const at = plan.frame - baseFrame;
    if (plan.drawn !== null) {
      parts.push(...buildDrawnJoin({ joined, incoming: `v${index}`, output: label, at, drawn: plan.drawn, frame: draft, index }));
      joined = label;
      continue;
    }
    parts.push(
      plan.fade > 0
        ? `[${joined}][v${index}]xfade=transition=fade:duration=${toFrameSeconds(Math.round(plan.fade * FOOTAGE_FPS))}:offset=${toFrameSeconds(at)}[${label}]`
        : // concat changes the time base; xfade needs both of its inputs on the segments' own.
          `[${joined}][v${index}]concat=n=2:v=1:a=0,settb=1/${FOOTAGE_FPS},fps=${FOOTAGE_FPS}[${label}]`,
    );
    joined = label;
  }
  return { inputs, parts, joined, inputCount };
}

/** The draft's sound inputs and filters, and its encoder's arguments: shared by the one-run draft and the join. */
interface DraftSound {
  inputs: string[];
  parts: string[];
  map: string;
  codec: string[];
}

/** The draft's sound read from input `soundInput` on: the film's prepared mix copied, or the speech (and music) mixed. */
function getDraftSound(input: Pick<FootageDraftArgsInput, "speech" | "music" | "mix">, soundInput: number): DraftSound {
  const mix = input.mix ?? null;
  const music = mix === null ? (input.music ?? null) : null;
  return {
    // The music can be the app's upload: it is read only as a listed audio container.
    inputs: ["-i", mix ?? input.speech, ...(music === null ? [] : [...getInputGuardArgs(AUDIO_CONTAINERS), "-i", music])],
    parts: music === null ? [] : [`[${soundInput}:a][${soundInput + 1}:a]amix=inputs=2:duration=first:normalize=0[sound]`],
    map: music === null ? `${soundInput}:a` : "[sound]",
    // A prepared mix is copied: it was measured as encoded, and a second encode would move its loudness and true peak.
    codec: mix === null ? ["-c:a", "aac", "-b:a", DRAFT_AUDIO_BITRATE] : ["-c:a", "copy"],
  };
}

/**
 * The filters that burn the captions into `joined` (or pass it through) as `[draft]`, then draw every `shrink` window
 * over the burned picture, so its captions shrink with it as in the render.
 */
function getCaptionsFilters(joined: string, input: Pick<FootageDraftArgsInput, "captions" | "fontsDir" | "overlays" | "overlayColors" | "frame" | "width">): string[] {
  const shrinks = (input.overlays ?? []).filter((overlay): overlay is Extract<ResolvedOverlay, { kind: "shrink" }> => overlay.kind === "shrink");
  const burned = shrinks.length === 0 ? "draft" : "burned";
  const burn = input.captions === null ? `[${joined}]null[${burned}]` : `[${joined}]ass=filename=${input.captions}${input.fontsDir === null ? "" : `:fontsdir=${input.fontsDir}`}[${burned}]`;
  if (shrinks.length === 0) return [burn];
  const draft = getFootageDraftFrame(input.frame, input.width);
  const background = input.overlayColors?.background ?? FOOTAGE_DRAFT_OVERLAY_COLORS.background;
  return [burn, ...buildShrinkFilters({ from: burned, to: "draft", shrinks, frame: input.frame, draft, background })];
}

/** A `#rrggbb` colour as ffmpeg's `0xrrggbb`. */
function toFfmpegColor(hex: string): string {
  return `0x${hex.slice(1)}`;
}

/** The film frame a film second falls on or after: a window shows on the frames from its start up to before its end. */
function toWindowFrame(seconds: number): number {
  return Math.ceil(seconds * FOOTAGE_FPS - 1e-6);
}

export interface ShrinkFiltersInput {
  /** The stream label the windows are drawn over (the picture with its captions burned in), and the result's. */
  from: string;
  to: string;
  shrinks: readonly Extract<ResolvedOverlay, { kind: "shrink" }>[];
  /** The film's frame (the windows' px) and the draft's. */
  frame: Frame;
  draft: Frame;
  /** The `brand` fill's colour when a shrink has none of its own. */
  background: string;
}

/**
 * Each `shrink` drawn over `from`, as the render moves its stage: the shrink's frames are cut out, laid (rounded and
 * turned about their middle) on a canvas of the backdrop at the window's place, at the scale where the window is the
 * draft's full frame, then brought down to the draft's size (`scale`) or, for a `pop`, zoomed from the window to the
 * whole canvas and back (`zoompan`, the render's `power1.out` in and `power1.in` out: the window's rectangle moves
 * linearly with the eased factor in both), and laid back over the stream on exactly the shrink's frames.
 */
export function buildShrinkFilters(input: ShrinkFiltersInput): string[] {
  const { draft, frame } = input;
  const k = draft.width / frame.width;
  const parts: string[] = [];
  let current = input.from;
  input.shrinks.forEach((shrink, index) => {
    const id = `sk${String(index)}`;
    const first = toWindowFrame(shrink.start);
    const last = toWindowFrame(shrink.end);
    const win = { left: shrink.rect.left * k, top: shrink.rect.top * k, width: shrink.rect.width * k, height: shrink.rect.height * k };
    // The canvas: the window at the draft's own size, so the picture in it keeps every one of its px.
    const grow = draft.width / win.width;
    const canvas = { width: 2 * Math.round((draft.width * grow) / 2), height: 2 * Math.round((draft.height * grow) / 2) };
    const isBlur = shrink.fill === "blur";
    const radius = r3(shrink.radius * k * grow);
    const backdrop = isBlur
      ? `[${id}b]scale=${String(canvas.width)}:${String(canvas.height)},gblur=sigma=${String(r3(SHRINK_BLUR.radius * k * grow))},colorchannelmixer=rr=${String(SHRINK_BLUR.brightness)}:gg=${String(SHRINK_BLUR.brightness)}:bb=${String(SHRINK_BLUR.brightness)}[${id}c]`
      : `[${id}b]scale=${String(canvas.width)}:${String(canvas.height)},drawbox=x=0:y=0:w=iw:h=ih:color=${shrink.fill === "brand" ? toFfmpegColor(shrink.color ?? input.background) : "black"}@1:t=fill[${id}c]`;
    const shape = [
      "format=yuva444p",
      ...(radius > 0 ? [`geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='if(gt(hypot(max(0,abs(X-W/2)-(W/2-${String(radius)})),max(0,abs(Y-H/2)-(H/2-${String(radius)}))),${String(radius)}),0,255)'`] : []),
      ...(shrink.tilt === undefined ? [] : [`rotate=a=${String(r4((shrink.tilt * Math.PI) / 180))}:c=none:ow=rotw(${String(r4((shrink.tilt * Math.PI) / 180))}):oh=roth(${String(r4((shrink.tilt * Math.PI) / 180))})`]),
    ];
    const middle = { x: r3((win.left + win.width / 2) * grow), y: r3((win.top + win.height / 2) * grow) };
    parts.push(
      `[${current}]split=2[${id}m][${id}s]`,
      `[${id}s]trim=start_frame=${String(first)}:end_frame=${String(last)},setpts=PTS-STARTPTS,split=2[${id}w][${id}b]`,
      backdrop,
      `[${id}w]${shape.join(",")}[${id}p]`,
      `[${id}c][${id}p]overlay=x=${String(middle.x)}-w/2:y=${String(middle.y)}-h/2:format=yuv444[${id}k]`,
      // The window's frames start with clear frames up to its first one, so the overlay below takes the stream's frames
      // as they come: a window whose frames began only at its first frame made the overlay hold every earlier frame of
      // the stream in memory until it arrived (a window late in a long reel ran the worker out of memory).
      ...getShrinkLead({ id, first, draft, zoom: getShrinkZoom({ shrink, first, win, draft, grow }) }),
      `[${id}m][${id}l]overlay=eof_action=pass:repeatlast=0[${id}o]`,
    );
    current = `${id}o`;
  });
  parts.push(`[${current}]null[${input.to}]`);
  return parts;
}

/**
 * The window's stream from the film's first frame (`[<id>l]`): `first` fully transparent frames of a `color` source,
 * then the window's own (`concat`). The lead comes from a source of its own, so it is drawn while the window's branch
 * still drops the frames before it: `tpad` drew its lead only once the window's first frame had arrived under
 * ffmpeg 7, and the overlay held every frame before the window until then.
 */
function getShrinkLead(input: { id: string; first: number; draft: Frame; zoom: string[] }): string[] {
  const { id, first, draft } = input;
  const own = ["format=yuva420p", "setsar=1", "setpts=PTS-STARTPTS"];
  if (first === 0) {
    return [`[${id}k]${[...input.zoom, ...own].join(",")}[${id}l]`];
  }
  return [
    `[${id}k]${[...input.zoom, ...own].join(",")}[${id}w2]`,
    `color=c=black@0:s=${String(draft.width)}x${String(draft.height)}:r=${String(FOOTAGE_FPS)},format=yuva420p,setsar=1,trim=end_frame=${String(first)}[${id}z]`,
    `[${id}z][${id}w2]concat=n=2:v=1:a=0[${id}l]`,
  ];
}

/** The canvas brought to the draft's size: a hard cut holds the window; a `pop` zooms the canvas with its eased factor. */
function getShrinkZoom(input: { shrink: Extract<ResolvedOverlay, { kind: "shrink" }>; first: number; win: OverlayBox; draft: Frame; grow: number }): string[] {
  const { shrink, win, draft } = input;
  const grow = r4(input.grow);
  if (shrink.pop === 0) return [`scale=${String(draft.width)}:${String(draft.height)}`];
  // The film second of output frame `on` from the shrink's start, and the eased factor: 0 the full frame, 1 the window.
  const local = `((${String(input.first)}+on)/${String(FOOTAGE_FPS)}-${String(shrink.start)})`;
  const into = `(1-pow(1-max(0,min(1,${local}/${String(shrink.pop)})),2))`;
  const out = `(1-pow(max(0,min(1,(${local}-${String(r3(shrink.end - shrink.start - shrink.pop))})/${String(shrink.pop)})),2))`;
  const f = `min(${into},${out})`;
  // The window's width and height on the draft at the factor, and what of the canvas the draft then shows.
  const width = `(${String(draft.width)}+${f}*(${String(win.width)}-${String(draft.width)}))`;
  const height = `(${String(draft.height)}+${f}*(${String(win.height)}-${String(draft.height)}))`;
  const zoom = `(${String(grow)}*(1-${f})+${f})`;
  const x = `(${String(grow)}*(${String(win.left)}-${f}*${String(win.left)}*${String(win.width)}/${width}))`;
  const y = `(${String(grow)}*(${String(win.top)}-${f}*${String(win.top)}*${String(win.height)}/${height}))`;
  return [`zoompan=z='${zoom}':x='${x}':y='${y}':d=1:s=${String(draft.width)}x${String(draft.height)}:fps=${String(FOOTAGE_FPS)}`];
}

/**
 * The draft's colour tags, the render's picture's (`picture.ts`): ffmpeg 7 negotiates the output's colour space through
 * the filter graph, so a source without tags (read as BT.601) is converted to BT.709 in the picture; the draft, tagged
 * the same, converts it alike and shows the render's colours. ffmpeg 6 only writes the tags.
 */
const DRAFT_COLOUR_TAGS = ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"] as const;

/** The draft's output: the picture and sound mapped, exactly `seconds` long, H.264 yuv420p tagged BT.709 with fast start. */
function getDraftOutputArgs(input: { sound: DraftSound; seconds: number; threads: string[]; output: string }): string[] {
  return [
    "-map",
    "[draft]",
    "-map",
    input.sound.map,
    "-t",
    String(input.seconds),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    String(DRAFT_CRF),
    "-pix_fmt",
    "yuv420p",
    ...DRAFT_COLOUR_TAGS,
    ...input.sound.codec,
    "-movflags",
    "+faststart",
    ...input.threads,
    input.output,
  ];
}

/**
 * The ffmpeg arguments of the draft in one run (`assembly: "single"`): each segment read from its own seek into its
 * clip, zoomed and scaled to the draft's width, joined by `xfade` at `fade` cuts and `concat` at the others, the
 * captions burned in (`ass`), the film's mix copied under it (or the speech and music tracks mixed and encoded to AAC);
 * H.264 yuv420p with fast start, exactly the cut's length. Every segment keeps its own decoder for the whole run, so
 * its memory grows with the number of cuts (`estimateFootageDraftMemory`).
 */
export function buildFootageDraftArgs(input: FootageDraftArgsInput): string[] {
  const { edl } = input;
  const draft = getFootageDraftFrame(input.frame, input.width);
  const plans = planFootageDraft(input.film, edl, input.overlays ?? []);
  const threads = getThreadArgs(input.threads, "draft.threads");
  const graph = buildDraftPictureGraph({ input, plans, draft, threads, first: 0, last: edl.segments.length - 1 });
  const sound = getDraftSound(input, graph.inputCount);
  const parts = [...graph.parts, ...getCaptionsFilters(graph.joined, input), ...sound.parts];
  return ["-v", "error", "-y", ...threads.global, ...graph.inputs, ...sound.inputs, "-filter_complex", parts.join(";"), ...getDraftOutputArgs({ sound, seconds: getEdlDuration(edl), threads: threads.output, output: input.output })];
}

/** How a footage draft's picture is assembled: in pieces then joined (bounded memory), or in one ffmpeg run. */
export const FOOTAGE_DRAFT_ASSEMBLIES = ["pieces", "single"] as const;
export type FootageDraftAssembly = (typeof FOOTAGE_DRAFT_ASSEMBLIES)[number];

/** How many segments a piece of a `pieces` draft holds by default: one ffmpeg run decodes at most these (and a lead). */
export const FOOTAGE_DRAFT_PIECE_SEGMENTS = 4;
/** The CRF of a piece: near transparent, so the join's one encode at the draft's CRF sets the draft's quality. */
const DRAFT_PIECE_CRF = 16;

/** One piece of a `pieces` draft: a run of whole segments, cut out of a graph that may start one segment earlier. */
export interface DraftPiece {
  /** The piece's first and last segment. */
  first: number;
  last: number;
  /**
   * The segment the piece's graph starts from: `first - 1` when segment `first` starts on a fade or a drawn transition
   * (its outgoing tail plays under it, as in the one-run draft), `first` otherwise.
   */
  from: number;
  /** The frames of the graph's stream before segment `first`: the lead segment's own, trimmed away. */
  skipFrames: number;
  /** The piece's first film frame and its frame count: the pieces cover the cut's frames without a gap. */
  frame: number;
  frames: number;
}

/** A whole number of film frames in seconds, to the microsecond ffmpeg reads a duration in. */
function toFrameSeconds(frames: number): string {
  return String(Math.round((frames * 1_000_000) / FOOTAGE_FPS) / 1_000_000);
}

/** The film frame a film second falls on. */
function toDraftFrame(seconds: number): number {
  return Math.round(seconds * FOOTAGE_FPS);
}

/**
 * The pieces of a `pieces` draft: `segmentsPerPiece` segments each (a positive whole number), the last piece what is
 * left. Throws on an EDL without segments.
 */
export function planFootageDraftPieces(plans: readonly DraftSegmentPlan[], seconds: number, segmentsPerPiece: number = FOOTAGE_DRAFT_PIECE_SEGMENTS): DraftPiece[] {
  if (!Number.isInteger(segmentsPerPiece) || segmentsPerPiece < 1) throw new Error(`draft.segmentsPerPiece must be a positive whole number, got ${segmentsPerPiece}.`);
  if (plans.length === 0) throw new Error("The EDL has no segments.");
  const pieces: DraftPiece[] = [];
  for (let first = 0; first < plans.length; first += segmentsPerPiece) {
    const last = Math.min(plans.length, first + segmentsPerPiece) - 1;
    const plan = plans[first] as DraftSegmentPlan;
    const from = first > 0 && (plan.fade > 0 || plan.drawn !== null) ? first - 1 : first;
    const { frame } = plan;
    const next = plans[last + 1];
    const end = next === undefined ? toDraftFrame(seconds) : next.frame;
    pieces.push({ first, last, from, skipFrames: frame - (plans[from] as DraftSegmentPlan).frame, frame, frames: Math.max(1, end - frame) });
  }
  return pieces;
}

export interface FootageDraftPieceArgsInput extends Omit<FootageDraftArgsInput, "speech" | "music" | "mix" | "captions" | "fontsDir"> {
  piece: DraftPiece;
}

/**
 * One piece's ffmpeg arguments: its segments (and a lead segment's tail) as the one-run draft draws them, cut to the
 * piece's own frames, H.264 without sound or captions. A piece decodes only its own segments, so its memory does not
 * grow with the cut.
 */
export function buildFootageDraftPieceArgs(input: FootageDraftPieceArgsInput): string[] {
  const { piece } = input;
  const draft = getFootageDraftFrame(input.frame, input.width);
  const plans = planFootageDraft(input.film, input.edl, input.overlays ?? []);
  const threads = getThreadArgs(input.threads, "draft.threads");
  const full = { ...input, speech: "", captions: null, fontsDir: null };
  const graph = buildDraftPictureGraph({ input: full, plans, draft, threads, first: piece.from, last: piece.last });
  const cut = `[${graph.joined}]trim=start_frame=${String(piece.skipFrames)}:end_frame=${String(piece.skipFrames + piece.frames)},setpts=PTS-STARTPTS[picture]`;
  return [
    "-v",
    "error",
    "-y",
    ...threads.global,
    ...graph.inputs,
    "-filter_complex",
    [...graph.parts, cut].join(";"),
    "-map",
    "[picture]",
    "-an",
    // The piece's frame rate stated at the output: without it, ffmpeg 7.1 encodes a piece whose last frame carries no
    // duration one frame short and gives it a stream length a frame short, which the join then overlaps.
    "-r",
    String(FOOTAGE_FPS),
    "-frames:v",
    String(piece.frames),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    String(DRAFT_PIECE_CRF),
    "-pix_fmt",
    "yuv420p",
    ...DRAFT_COLOUR_TAGS,
    ...threads.output,
    input.output,
  ];
}

export interface FootageDraftJoinArgsInput extends Pick<FootageDraftArgsInput, "speech" | "music" | "mix" | "captions" | "fontsDir" | "threads" | "output" | "overlays" | "overlayColors" | "width"> {
  /** The film's frame: the `shrink` windows' px (`overlays`). */
  frame?: Frame;
  /** The concat demuxer's list of the pieces (`buildPictureList`). */
  list: string;
  /** The cut's length. */
  seconds: number;
}

/**
 * The join of a `pieces` draft: the pieces read one after the other by the concat demuxer (one decoder), the captions
 * burned in once over the whole film, the sound as the one-run draft takes it, the same encoder and length.
 */
export function buildFootageDraftJoinArgs(input: FootageDraftJoinArgsInput): string[] {
  const threads = getThreadArgs(input.threads, "draft.threads");
  const sound = getDraftSound(input, 1);
  const parts = [...getCaptionsFilters("0:v", { ...input, frame: input.frame ?? { width: 1080, height: 1920 } }), ...sound.parts];
  return ["-v", "error", "-y", ...threads.global, ...threads.output, "-f", "concat", "-safe", "0", "-i", input.list, ...sound.inputs, "-filter_complex", parts.join(";"), ...getDraftOutputArgs({ sound, seconds: input.seconds, threads: threads.output, output: input.output })];
}

/** The working memory of a draft's ffmpeg run that does not grow with the cut (the encoder, libass, the graph's base). */
const DRAFT_BASE_MB = 250;
/** One decoder of a 1080x1920 source with its zoom and frame queues, as measured on a production worker (about 70 MB). */
const DRAFT_DECODER_MB_AT_1080P = 70;
const FULL_HD_PIXELS = 1080 * 1920;

export interface FootageDraftMemoryInput {
  /** The cut's segments; only a split screen's bands count (each opens its own decoder). */
  edl: { segments: readonly { split?: { bands: readonly unknown[] } | undefined; panels?: { panels: readonly unknown[] } | undefined }[] };
  /** The normalized clips' frame (the film's): a decoder's memory grows with its pixels. */
  frame: Frame;
  assembly: FootageDraftAssembly;
  /** The segments of a piece (`pieces`); default `FOOTAGE_DRAFT_PIECE_SEGMENTS`. */
  segmentsPerPiece?: number;
}

/** What a draft's largest ffmpeg run decodes at once, and the working memory that takes by the kit's estimate. */
export interface FootageDraftMemory {
  /** The decoders of the largest run: every segment's (three for a split screen) in `single`, a piece's in `pieces`. */
  decoders: number;
  /** The estimated peak working memory of that run, in MB (`250 + decoders x 70 x pixels / 1080x1920`). */
  peakMb: number;
}

/** The decoders a segment opens: its clip, a split screen's three bands, or one per panel. */
function countDecoders(segment: FootageDraftMemoryInput["edl"]["segments"][number]): number {
  return countSegmentDecoders(segment);
}

/**
 * The draft's peak memory by the kit's estimate, before it runs: a `single` draft opens every segment's decoder at
 * once, a `pieces` draft at most one piece's (with a lead segment). An app compares it with its worker's memory limit
 * and warns before a draft that would not fit.
 */
export function estimateFootageDraftMemory(input: FootageDraftMemoryInput): FootageDraftMemory {
  const segments = input.edl.segments;
  const per = segments.map(countDecoders);
  let decoders = per.reduce((sum, count) => sum + count, 0);
  if (input.assembly === "pieces") {
    const size = input.segmentsPerPiece ?? FOOTAGE_DRAFT_PIECE_SEGMENTS;
    if (!Number.isInteger(size) || size < 1) throw new Error(`draft.segmentsPerPiece must be a positive whole number, got ${size}.`);
    decoders = 0;
    for (let first = 0; first < per.length; first += size) {
      // A lead segment is counted whenever there is one before: the estimate does not read transitions.
      const piece = per.slice(Math.max(0, first - 1), first + size).reduce((sum, count) => sum + count, 0);
      decoders = Math.max(decoders, piece);
    }
  }
  const decoderMb = (DRAFT_DECODER_MB_AT_1080P * input.frame.width * input.frame.height) / FULL_HD_PIXELS;
  return { decoders, peakMb: Math.round(DRAFT_BASE_MB + decoders * decoderMb) };
}

export interface RenderFootageDraftOptions extends Pick<FootageRunOptions, "buildDir" | "log" | "signal" | "onProgress" | "onFfmpegFailure">, Partial<Pick<FootageRunOptions, "cacheDir" | "providers">> {
  /** The draft MP4. */
  output: string;
  /** The draft's width; default 540 (540×960 for a 9:16 film). */
  width?: number;
  /** A project's override of the format's caption box (`marketing.json` `layout`), as the render takes it. */
  layout?: LayoutOverride;
  /**
   * The brand the render takes (`renderFootage`'s `brand`): the captions are drawn in its body font (a TrueType or
   * OpenType file; DejaVu Sans when it has none) and its caption colours. Without it, DejaVu Sans and
   * `FOOTAGE_DRAFT_CAPTION_COLORS`.
   */
  brand?: { colors: FootageDraftCaptionColors & Partial<OverlayColors>; fonts: Pick<FootageBrand["fonts"], "body"> & Partial<Pick<FootageBrand["fonts"], "heading" | "interface">>; locale?: string; style?: BrandStyle };
  /**
   * ffmpeg's threads for the draft's decoders, filter graph and encoder (`buildFootageDraftArgs`); by default ffmpeg's
   * own choice, which follows the host's cores. Set it from a CPU-limited container's quota.
   */
  threads?: number;
  /**
   * How the picture is assembled. `pieces` (the default): `segmentsPerPiece` segments per ffmpeg run, written to
   * `<buildDir>/draft/pieces/` and joined with the captions burned in once, so the memory is one piece's whatever the
   * cut's length; slower. `single`: one ffmpeg run over the whole cut (`buildFootageDraftArgs`), faster, its memory
   * growing with the number of cuts (`estimateFootageDraftMemory`).
   */
  assembly?: FootageDraftAssembly;
  /** The segments of a piece in `pieces`; default `FOOTAGE_DRAFT_PIECE_SEGMENTS`. A positive whole number. */
  segmentsPerPiece?: number;
  /**
   * The cut's sound effects as the render takes them (`RenderFootageOptions.soundEffects`): the draft plays the same
   * cues in its mix (or, without a mix stage, mixed under the speech). Absent: none.
   */
  soundEffects?: FootageSoundEffects;
  /**
   * A folder that outlives the draft, outside `<buildDir>/draft` (which every draft removes): the pieces of a `pieces`
   * draft are kept in it, each named by its ffmpeg arguments and the SHA-256 of the files it reads. The next draft
   * takes a piece whose arguments and files are the same instead of drawing it again, and removes the entries it did
   * not use, so the folder holds one draft's pieces. A kept piece is taken only when its bytes still have the SHA-256
   * noted when it was drawn; a missing or damaged entry, a full disk or a folder that cannot be written only mean
   * that the piece is drawn again, never a failed draft. Absent: every piece is drawn every time.
   */
  keptPiecesDir?: string;
  /**
   * The most bytes of pieces one draft keeps in `keptPiecesDir`: once the pieces kept or taken reach it, the rest of
   * the draft's pieces are drawn without being kept. Absent: no limit.
   */
  keptPiecesMaxBytes?: number;
}

/** The draft's music: the film has none, it played (a file, or generated music from the cache), or it is not cached yet. */
export type FootageDraftMusic = "none" | "played" | "not_cached";

export interface FootageDraft {
  output: string;
  music: FootageDraftMusic;
  /** The family the captions are drawn in; null without captions. */
  captionFont: string | null;
  /** The draft's length: the cut's. */
  seconds: number;
  /** How the picture was assembled, and in how many pieces (1 for `single`). */
  assembly: FootageDraftAssembly;
  pieces: number;
  /** How many of the pieces were taken from `keptPiecesDir` instead of drawn; 0 without it or in one run. */
  piecesKept: number;
  width: number;
  height: number;
  bytes: number;
  /** What the speech track's declick stage did, as the render does it; null when the film's declick is off. */
  declick: DeclickReport | null;
  /**
   * The draft's sound as measured, as the render measures its finished film (`warning` on a near miss inside
   * `mixLoudness.warnTolerance`); null for a silent draft.
   */
  loudness: FinishedLoudness | null;
  /** What the mix stage did, as in the render; null when it did not run (`mixLoudness: null`, a silent mix). */
  mix: FinishedMix | null;
}

/** The draft's music track: a file to duck, or why there is none. */
type DraftMusicSource = { kind: "file"; path: string } | { kind: "none" } | { kind: "not_cached"; reason: string };

/**
 * The music the draft can play without spending: the film's own file, or generated music already in the paid cache
 * (looked up as the render looks it up, `findFootageMusic`). Never calls a provider.
 */
async function findDraftMusic(film: FootageFilm, edl: Edl, clips: PreparedClip[], options: RenderFootageDraftOptions): Promise<FootageResult<DraftMusicSource>> {
  const source = film.music.source;
  if (source.kind === "none") return ok({ kind: "none" });
  if (source.kind === "file") return existsSync(source.path) ? ok({ kind: "file", path: source.path }) : err(`music: no file at ${source.path}`, { kind: "input" });
  const { cacheDir, providers } = options;
  if (cacheDir === undefined || providers === undefined) {
    return ok({ kind: "not_cached", reason: "the film's music is generated and the draft was given no cacheDir and providers to find it in the cache" });
  }
  const found = await findFootageMusic(film, edl, clips, { cacheDir, providers });
  if (!found.ok) return found;
  const music = found.value;
  if (music.kind === "none") return ok({ kind: "none" });
  if (music.kind === "file") return ok({ kind: "file", path: music.path });
  if (music.kind === "cached") return ok({ kind: "file", path: music.cache.path });
  return ok({ kind: "not_cached", reason: `the film's generated music is not in the cache yet (${music.cache.path}); the render buys it` });
}

/**
 * Makes the draft of a cut film: the speech track, the ducked music track (when it costs nothing), the captions file
 * and its font in `<buildDir>/draft/`, then the picture: in pieces joined with the captions (`assembly: "pieces"`, the
 * default, memory bounded by one piece) or in one ffmpeg run (`"single"`, `buildFootageDraftArgs`). Spends nothing: no
 * provider is called; takes the same clips, transcript and EDL as `renderFootage`.
 */
export function renderFootageDraft(film: FootageFilm, clips: PreparedClip[], transcript: Extract<TranscribeOutcome, { kind: "ready" }>, edl: Edl, options: RenderFootageDraftOptions): Promise<FootageResult<FootageDraft>> {
  return withFfmpegFailureReporting(getFfmpegReporting(options), () => runRenderFootageDraft(film, clips, transcript, edl, options));
}

/** The body of `renderFootageDraft`, inside its ffmpeg failure reporting. */
async function runRenderFootageDraft(
  film: FootageFilm,
  clips: PreparedClip[],
  transcript: Extract<TranscribeOutcome, { kind: "ready" }>,
  edl: Edl,
  options: RenderFootageDraftOptions,
): Promise<FootageResult<FootageDraft>> {
  const { log, signal } = options;
  const aborting = signal === undefined ? {} : { signal };
  const highlight = film.captions && film.captionStyle === "highlight" ? getCaptionHighlight(film, options.brand?.colors ?? FOOTAGE_DRAFT_CAPTION_COLORS) : null;
  if (highlight !== null && !highlight.ok) return err(`footage film ${film.id}: ${highlight.error}`, { kind: "input" });
  const seconds = getEdlDuration(edl);
  const music = await findDraftMusic(film, edl, clips, options);
  if (!music.ok) return music;
  const draftDir = resolve(options.buildDir, "draft");
  rmSync(draftDir, { recursive: true, force: true });
  mkdirSync(draftDir, { recursive: true });
  const declickLevel = getDeclickLevel(film);
  const loudness = film.loudness === undefined ? DEFAULT_LOUDNESS : film.loudness;
  const mixLoudness = film.mixLoudness === undefined ? DEFAULT_LOUDNESS : film.mixLoudness;
  const hasMusic = music.value.kind === "file";
  const items = [
    "speech",
    ...(declickLevel === "off" ? [] : ["declick"]),
    ...(loudness === null ? [] : ["loudness"]),
    ...(hasMusic ? ["music"] : []),
    ...(mixLoudness === null ? [] : ["mix"]),
    "film",
  ];
  // Without a mix stage, the sound effects get one ffmpeg run of their own under the speech, before the film.
  if (mixLoudness === null && options.soundEffects !== undefined) items.splice(items.indexOf("film"), 0, "effects");
  const report = (item: string, done: number): void => {
    const itemIndex = items.indexOf(item) + 1;
    options.onProgress?.({ step: "draft", item, itemIndex, itemCount: items.length, done: Math.min(seconds * items.length, (itemIndex - 1) * seconds + done), total: seconds * items.length });
  };
  const clipFiles = Object.fromEntries(clips.map((clip) => [clip.clip.id, resolve(clip.file)]));
  // The render's speech chain and its file names, so the draft's sound is made as the render's is.
  const { rawSpeechFile, declickedFile, speechFile } = getSpeechChainFiles(draftDir, { isDeclick: declickLevel !== "off", isLoudness: loudness !== null });
  const words = remapWords(edl, transcript.words, film.cut.fillers);
  const frame = getFrame(film);
  const resolved = resolveEdlOverlays({ film, edl, words, frame, caption: getFootageCaptionLayout(film, options.layout ?? {}), ...(options.brand?.style === undefined ? {} : { style: options.brand.style }) });
  if (!resolved.ok) return err(`footage film ${film.id}: the EDL's overlays cannot be drawn: ${resolved.problems.join("; ")}`, { kind: "input" });
  // Every text drawn straight on the picture takes the ink the picture under it needs, as the render's does.
  const inked = await findFilmTextInks({ film, edl, words, overlays: resolved.overlays, frame, caption: getFootageCaptionLayout(film, options.layout ?? {}), clipFiles, read: createGreyCropReader(join(draftDir, "ink"), signal) });
  for (const line of inked.lines) log(line);
  const overlays = inked.overlays;
  const effects = planCutSoundEffects({ edl, overlays, words, seconds }, options.soundEffects, log);
  const brandColors = options.brand?.colors;
  const overlayColors =
    brandColors?.background !== undefined && brandColors.foreground !== undefined && brandColors.accent !== undefined
      ? { background: brandColors.background, foreground: brandColors.foreground, accent: brandColors.accent }
      : FOOTAGE_DRAFT_OVERLAY_COLORS;
  const brandFont = chooseFootageDraftFont(options.brand?.fonts.body ?? null);
  // Every font sized and measured as the render sizes it; the overlays' roles only when there are overlays to draw.
  const fonts = loadFootageDraftFonts(overlays.length === 0 ? { body: options.brand?.fonts.body ?? null } : options.brand?.fonts);
  const captions = buildFootageDraftCaptions({
    film,
    edl,
    words,
    caption: getFootageCaptionLayout(film, options.layout ?? {}),
    frame,
    fonts,
    ...(options.brand === undefined ? {} : { colors: options.brand.colors }),
    ...(overlays.length === 0 ? {} : { overlays, overlayColors }),
    ...(inked.captionInks.includes("dark") ? { captionInks: inked.captionInks } : {}),
    ...(options.brand?.locale === undefined ? {} : { locale: options.brand.locale }),
    ...(options.brand?.style === undefined ? {} : { style: options.brand.style }),
  });
  if (captions !== null) {
    writeFileSync(join(draftDir, "captions.ass"), captions);
    mkdirSync(join(draftDir, "fonts"));
    const handFont = isHandFontNeeded(overlays) ? [HAND_FONT.file] : [];
    for (const file of new Set([fonts.body.file, fonts.heading.file, fonts.interface.file, ...handFont])) copyFileSync(file, join(draftDir, "fonts", basename(file)));
    if (brandFont === null && options.brand?.fonts.body != null) {
      log(`draft: the brand's body font ${options.brand.fonts.body.family} has no TrueType or OpenType file ffmpeg can read; the captions use ${FOOTAGE_DRAFT_FONT.family}.`);
    }
  }
  const output = resolve(options.output);
  mkdirSync(dirname(output), { recursive: true });
  report("speech", 0);
  const speechCut = getSpeechCutOptions(getFootageEdit(film));
  const levelled = await resolveSegmentLevels(edl, { sources: transcript.speech, dir: draftDir, buildArgs: (single, file) => buildSpeechArgs(single, transcript.speech, file, speechCut), ...aborting });
  for (const gate of levelled.gates) log(describeLevelGate(gate));
  for (const match of levelled.matches) log(describeLevelMatch(match));
  await runFfmpeg("The draft's speech track", buildSpeechArgs(levelled.edl, transcript.speech, rawSpeechFile, speechCut), { ...aborting, output: rawSpeechFile, onSeconds: (done) => report("speech", done) });
  let declick: DeclickReport | null = null;
  if (declickLevel !== "off") {
    report("declick", 0);
    declick = await declickSpeech({ input: rawSpeechFile, output: declickedFile, words, level: declickLevel, seconds, ...aborting, onSeconds: (done) => report("declick", done) });
    log(describeDeclick(declick));
  }
  if (loudness !== null) {
    report("loudness", 0);
    const outcome = await normalizeLoudness(declickedFile, speechFile, loudness, { ...aborting, onSeconds: (done) => report("loudness", done) });
    log(
      outcome.kind === "silent"
        ? "loudness: the speech track is silent, left as it is."
        : `loudness: the speech track measured ${outcome.measured.toFixed(1)} LUFS, normalized to ${loudness.target} LUFS (true peak ${loudness.truePeak} dBTP).`,
    );
  }
  // A music or a sound effect with a tempo is stretched as its track and the mix are made; ffmpeg is asked how only then.
  const stretch = await findSoundStretch([film.music, ...effects]);
  const musicTempo = getSoundTempo(film.music);
  let musicFile: string | null = null;
  if (music.value.kind === "file") {
    musicFile = join(draftDir, "music.mp3");
    const keyframes = duckingKeyframes(words, getDuckingOptions(film.music));
    report("music", 0);
    const args = buildMusicArgs({ input: music.value.path, seconds, keyframes, output: musicFile, ...(musicTempo === undefined ? {} : { tempo: musicTempo, stretch }) });
    await runFfmpeg("The draft's music track", args, { ...aborting, output: musicFile, onSeconds: (done) => report("music", done) });
  } else if (music.value.kind === "not_cached") {
    log(`draft: no music, ${music.value.reason}.`);
  }
  let prepared: PreparedMix | null = null;
  if (mixLoudness !== null) {
    report("mix", 0);
    // The render's mix stage over the draft's tracks and sound effects: the same target, ceiling and attempts.
    const mixSource = join(draftDir, "mix.wav");
    const args = buildFilmMixArgs({ speech: { file: speechFile, seconds }, music: musicFile === null ? null : { file: musicFile, seconds }, sfx: effects, seconds, output: mixSource, stretch });
    await runFfmpeg("The draft's mix", args, { ...aborting, output: mixSource, onSeconds: (done) => report("mix", done) });
    const mixed = await mixFootage(mixLoudness, { mixSource, output: join(draftDir, "mix.m4a") }, { log, ...aborting });
    rmSync(mixSource, { force: true });
    if (!mixed.ok) return mixed;
    prepared = mixed.value;
  }
  // Without a mix stage the speech, the music and the sound effects are mixed into one track the film plays as its speech.
  let soundFile = speechFile;
  let soundMusic = musicFile;
  if (prepared === null && items.includes("effects")) {
    report("effects", 0);
    soundFile = join(draftDir, "sound.wav");
    const args = buildFilmMixArgs({ speech: { file: speechFile, seconds }, music: musicFile === null ? null : { file: musicFile, seconds }, sfx: effects, seconds, output: soundFile, stretch });
    await runFfmpeg("The draft's sound effects", args, { ...aborting, output: soundFile, onSeconds: (done) => report("effects", done) });
    soundMusic = null;
  }
  report("film", 0);
  const splitLayers = writeSplitLayers(edl.segments, getFootageDraftFrame(frame, options.width), draftDir, true);
  const assembly = options.assembly ?? "pieces";
  // Run in the draft folder: the captions file and the font folder are relative names, so no path needs escaping in the filter graph.
  const picture = {
    film,
    edl,
    clips: clipFiles,
    frame,
    ...(options.width === undefined ? {} : { width: options.width }),
    ...(options.threads === undefined ? {} : { threads: options.threads }),
    ...(overlays.length === 0 ? {} : { overlays }),
    ...(overlays.some((overlay) => overlay.kind === "shrink") ? { overlayColors } : {}),
    ...(Object.keys(splitLayers).length === 0 ? {} : { splitLayers }),
  };
  const sound = { speech: soundFile, music: soundMusic, mix: prepared?.audioFile ?? null, captions: captions === null ? null : "captions.ass", fontsDir: captions === null ? null : "fonts" };
  let pieceCount = 1;
  let piecesKept = 0;
  if (assembly === "single") {
    await runFfmpeg("The footage draft", buildFootageDraftArgs({ ...picture, ...sound, output }), { ...aborting, output, cwd: draftDir, onSeconds: (done) => report("film", done) });
  } else {
    const assembled = await assembleDraftInPieces({ picture, sound, seconds, draftDir, output, aborting, segmentsPerPiece: options.segmentsPerPiece, keptPiecesDir: options.keptPiecesDir, keptPiecesMaxBytes: options.keptPiecesMaxBytes, hasher: createPreparedClipHasher(clips.map((clip) => ({ file: resolve(clip.file), ...(clip.contentKey === undefined ? {} : { contentKey: clip.contentKey }) }))), onSeconds: (done) => report("film", done) });
    pieceCount = assembled.pieces;
    piecesKept = assembled.kept;
    if (options.keptPiecesDir !== undefined) log(`draft: ${String(piecesKept)} of ${String(pieceCount)} pieces kept from the draft before.`);
  }
  const measured = await measureDraftLoudness(output, mixLoudness, prepared !== null, aborting);
  if (!measured.ok) return measured;
  const draftLoudness = measured.value;
  if (draftLoudness !== null) {
    log(`loudness: the draft measures ${formatDb(draftLoudness.integrated)} LUFS, true peak ${formatDb(draftLoudness.truePeak)} dBTP.`);
    if (draftLoudness.warning !== null) log(`loudness warning: ${draftLoudness.warning}`);
  }
  report("film", seconds);
  const draft = getFootageDraftFrame(frame, options.width);
  const bytes = statSync(output).size;
  const draftMusic: FootageDraftMusic = music.value.kind === "file" ? "played" : music.value.kind;
  const notes = [captions === null ? "no captions" : `captions in ${fonts.body.family}`, draftMusic === "played" ? "music" : draftMusic === "none" ? "no music" : "music not cached"];
  log(`draft: ${output}, ${draft.width}×${draft.height}, ${seconds.toFixed(1)} s, ${bytes} bytes, ${notes.join(", ")}.`);
  return ok({
    output,
    music: draftMusic,
    captionFont: captions === null ? null : fonts.body.family,
    seconds,
    assembly,
    pieces: pieceCount,
    piecesKept,
    width: draft.width,
    height: draft.height,
    bytes,
    declick,
    loudness: draftLoudness,
    mix: prepared?.mix ?? null,
  });
}

interface PiecesRun {
  picture: Omit<FootageDraftPieceArgsInput, "piece" | "output">;
  sound: Pick<FootageDraftArgsInput, "speech" | "music" | "mix" | "captions" | "fontsDir">;
  seconds: number;
  draftDir: string;
  output: string;
  aborting: { signal?: AbortSignal };
  segmentsPerPiece: number | undefined;
  /** Where pieces are kept between drafts (`RenderFootageDraftOptions.keptPiecesDir`); undefined: nowhere. */
  keptPiecesDir: string | undefined;
  /** The bytes of kept pieces after which this draft keeps no more (`RenderFootageDraftOptions.keptPiecesMaxBytes`). */
  keptPiecesMaxBytes: number | undefined;
  /** The clips' hashes for the pieces' keys: a prepared clip with a content key is not read (`createPreparedClipHasher`). */
  hasher: FileHasher;
  /** Seconds of the film done: the pieces take the first 80 %, the join the rest. */
  onSeconds: (seconds: number) => void;
}

/** The share of the film step the pieces take; the join takes the rest. */
const PIECES_SHARE = 0.8;

/** The suffix of a kept piece in `keptPiecesDir`: the key, then this. */
const KEPT_PIECE_SUFFIX = ".piece.mp4";

/** The suffix of a kept piece's note: the SHA-256 of the piece's bytes, under the piece's key. */
const KEPT_PIECE_NOTE_SUFFIX = ".piece.json";

/** How a piece came to `file`: a kept one was linked, it was drawn and kept, or neither worked and the caller draws it. */
type KeptPieceOutcome = "kept" | "drawn" | "drawn-apart";

interface KeptPieces {
  /**
   * Puts the piece of `key` at `file`: the kept one when its bytes still have the SHA-256 noted when it was drawn,
   * otherwise `draw` writes it into the folder and it is kept. Never throws: whatever fails on the way (a full disk,
   * a damaged or missing entry, the ffmpeg run) answers `drawn-apart` and leaves nothing under the key.
   */
  place(input: { key: string; file: string; draw: (part: string) => Promise<void> }): Promise<KeptPieceOutcome>;
  /** Removes what this draft did not use, and any part file a run cut short left behind. Never throws. */
  removeUnused(): void;
}

function openKeptPieces(dir: string, maxBytes: number | undefined): KeptPieces {
  const used = new Set<string>();
  let bytes = 0;
  const forget = (key: string): void => {
    for (const suffix of [KEPT_PIECE_SUFFIX, KEPT_PIECE_NOTE_SUFFIX]) rmSync(resolve(dir, `${key}${suffix}`), { force: true });
  };
  return {
    async place({ key, file, draw }) {
      const entry = resolve(dir, `${key}${KEPT_PIECE_SUFFIX}`);
      const note = resolve(dir, `${key}${KEPT_PIECE_NOTE_SUFFIX}`);
      const part = resolve(dir, `${key}.${String(process.pid)}.part.mp4`);
      try {
        mkdirSync(dir, { recursive: true });
        const noted = readKeptNote(note, key);
        if (typeof noted === "string" && hasKeptFile(entry) && (await hashFile(entry)) === noted) {
          placeKeptFile(entry, file);
          used.add(key);
          bytes += statSync(entry).size;
          return "kept";
        }
        forget(key);
        if (maxBytes !== undefined && bytes >= maxBytes) return "drawn-apart";
        // Written under a temporary name (still `.mp4` for ffmpeg) and renamed: a run cut short keeps no partial piece.
        await draw(part);
        const sha256 = await hashFile(part);
        renameSync(part, entry);
        writeKeptNote(note, key, sha256);
        placeKeptFile(entry, file);
        used.add(key);
        bytes += statSync(entry).size;
        return "drawn";
      } catch {
        // Keeping is an economy, never a reason to fail a draft: the caller draws the piece on its own.
        try {
          forget(key);
        } catch {
          // The folder cannot be written; the entry stays unverifiable by its note and is drawn again next time.
        }
        used.delete(key);
        return "drawn-apart";
      } finally {
        try {
          rmSync(part, { force: true });
        } catch {
          // The folder is not one (a file in its place): no part file was written.
        }
      }
    },
    removeUnused() {
      try {
        for (const name of readdirSync(dir)) {
          const key = name.slice(0, name.indexOf("."));
          if (!used.has(key) || name.endsWith(".part.mp4")) rmSync(join(dir, name), { force: true });
        }
      } catch {
        // No folder (nothing was kept) or one that cannot be read: nothing to remove.
      }
    },
  };
}

/**
 * Draws the picture piece by piece into `<draftDir>/pieces/` (one ffmpeg at a time), then joins the pieces with the
 * captions and the sound into `output`. The pieces are removed after the join; a failed run leaves them for its
 * snapshot. With `keptPiecesDir`, a piece whose command and input files are those of a kept one is linked from there
 * instead of drawn, a drawn one is kept, and after the join the kept pieces this draft did not use are removed.
 * Answers the number of pieces and how many were kept ones.
 */
async function assembleDraftInPieces(run: PiecesRun): Promise<{ pieces: number; kept: number }> {
  const { picture, aborting, draftDir, keptPiecesDir } = run;
  const plans = planFootageDraft(picture.film, picture.edl, picture.overlays ?? []);
  const pieces = planFootageDraftPieces(plans, run.seconds, run.segmentsPerPiece);
  const piecesDir = join(draftDir, "pieces");
  mkdirSync(piecesDir, { recursive: true });
  const keeper = keptPiecesDir === undefined ? null : openKeptPieces(keptPiecesDir, run.keptPiecesMaxBytes);
  const { hasher } = run;
  let kept = 0;
  const files: string[] = [];
  for (const [index, piece] of pieces.entries()) {
    const name = `piece-${String(index).padStart(4, "0")}.mp4`;
    const file = join(piecesDir, name);
    const at = piece.frame / FOOTAGE_FPS;
    const output = join("pieces", name);
    const args = buildFootageDraftPieceArgs({ ...picture, piece, output });
    const step = `The footage draft's piece ${String(index + 1)} of ${String(pieces.length)}`;
    const onSeconds = (done: number): void => {
      run.onSeconds(Math.min(run.seconds, at + done) * PIECES_SHARE);
    };
    const draw = (): Promise<void> => runFfmpeg(step, args, { ...aborting, output: file, cwd: draftDir, onSeconds });
    if (keeper === null) {
      await draw();
    } else {
      const key = await getCommandKey({ kind: "draft-piece", args, output, resolve: (path) => resolve(draftDir, path), hasher }).catch(() => null);
      const outcome = key === null ? "drawn-apart" : await keeper.place({ key, file, draw: (part) => runFfmpeg(step, args.map((arg) => (arg === output ? part : arg)), { ...aborting, output: part, cwd: draftDir, onSeconds }) });
      if (outcome === "kept") {
        kept += 1;
        onSeconds(piece.frames / FOOTAGE_FPS);
      } else if (outcome === "drawn-apart") {
        // Nothing could be kept or taken (a full disk, a failed run): the piece is drawn as without the folder, and
        // this run names a real failure or the cancellation.
        await draw();
      }
    }
    files.push(name);
  }
  const list = join(piecesDir, "pieces.txt");
  writeFileSync(list, buildPictureList(files));
  const shrinks = (picture.overlays ?? []).filter((overlay) => overlay.kind === "shrink");
  const windows = shrinks.length === 0 ? {} : { overlays: shrinks, frame: picture.frame, ...(picture.width === undefined ? {} : { width: picture.width }), ...(picture.overlayColors === undefined ? {} : { overlayColors: picture.overlayColors }) };
  await runFfmpeg("The footage draft's join", buildFootageDraftJoinArgs({ ...run.sound, ...windows, list: join("pieces", "pieces.txt"), seconds: run.seconds, ...(picture.threads === undefined ? {} : { threads: picture.threads }), output: run.output }), {
    ...aborting,
    output: run.output,
    cwd: draftDir,
    onSeconds: (done) => run.onSeconds(run.seconds * PIECES_SHARE + Math.min(run.seconds, done) * (1 - PIECES_SHARE)),
  });
  rmSync(piecesDir, { recursive: true, force: true });
  keeper?.removeUnused();
  return { pieces: pieces.length, kept };
}

/**
 * The written draft's sound measured as `finishFootage` measures the finished film: held to `mixLoudness` when the mix
 * stage made it (a miss fails, a near miss inside `warnTolerance` carries `warning`), reported otherwise; null when
 * the draft is silent.
 */
async function measureDraftLoudness(
  output: string,
  mixLoudness: MixLoudnessTarget | null,
  isMixed: boolean,
  aborting: { signal?: AbortSignal },
): Promise<FootageResult<FinishedLoudness | null>> {
  const measured = await measureLoudness(output, mixLoudness ?? DEFAULT_LOUDNESS, { label: "the footage draft", ...aborting });
  if (measured.kind === "silent") return ok(null);
  const sound = { integrated: measured.measurement.inputI, truePeak: measured.measurement.inputTp };
  const verdict = mixLoudness === null || !isMixed ? { kind: "pass" as const } : getLoudnessVerdict(sound, mixLoudness);
  if (verdict.kind === "fail") {
    return err(`the footage draft ${output} measures ${formatDb(sound.integrated)} LUFS integrated, ${formatDb(sound.truePeak)} dBTP true peak: ${verdict.problems.join("; ")}.`, { kind: "loudness", loudness: sound });
  }
  return ok({ ...sound, warning: verdict.kind === "warn" ? `the footage draft ${output}: ${verdict.warning}` : null });
}

