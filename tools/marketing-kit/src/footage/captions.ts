import { readFileSync } from "node:fs";

import { CAPTION_LINE_HEIGHT, CAPTION_PILL_PADDING, balanceCaptionGroups, captionChunks, isCaptionBreak, resolveLayout, splitAfterKept, type CaptionLayout, type LayoutOverride } from "../compose/timeline.js";
import type { BrandFont } from "../config/config.js";
import { readCharacterMap, type CharacterMap } from "../og/character-map.js";
import type { TimedWord } from "../voice/voiceover.js";
import { findCaptionRangeAt, findSegmentAt, type Edl, type EdlCaption, type EdlCaptionBounds } from "./edl.js";
import { CAPTION_RIBBON, CAPTION_RIBBON_TILT, DEFAULT_CAPTION_KEEP_WITH_NEXT, type CaptionPreset, type FootageFilm } from "./film.js";

/**
 * The footage film's captions: plain phrases (the default style), the 9:16 caption box inside a platform's safe zone,
 * and a check that the caption and end-card fonts draw every letter the film shows (Polish letters above all), since
 * the browser would quietly draw a missing one in another font.
 */

export interface PhraseChunk {
  words: TimedWord[];
  start: number;
  end: number;
}

const MIN_PHRASE_WORDS = 2;
const MAX_PHRASE_WORDS = 6;
/** A silence this long between two words starts a new phrase. */
const PHRASE_GAP_SECONDS = 0.7;

/** How words are cut into phrases. */
export interface PhraseChunkOptions {
  /**
   * Words that must not end a phrase (`getCaptionKeepsWithNext`): neither a pause nor the six-word limit ends a
   * phrase on one (a full phrase hands it to the next); punctuation still does. Absent: every word may end one.
   */
  keepsWithNext?: (word: TimedWord) => boolean;
  /** The most words a phrase holds; default 6. */
  maxWords?: number;
  /** The fewest words a phrase shows, across a pause too (`balanceCaptionGroups`); default 1: phrases stay as cut. */
  minWords?: number;
  /** The most characters a short phrase's join may make (`balanceCaptionGroups`); absent: no limit. */
  maxCharacters?: number;
}

/**
 * The words as phrases of 2-6: a phrase ends at punctuation, after six words (`maxWords`) or at a pause, never on a
 * word `keepsWithNext` keeps (unless punctuation ends it, the phrase holds kept words only, or a silence over
 * `CAPTION_BREAK_SECONDS` follows it); a single word left
 * alone joins the phrase before it when that one has room and no pause separates them. With `minWords`, short phrases
 * are then evened out (`balanceCaptionGroups`).
 */
export function phraseChunks(words: TimedWord[], options: PhraseChunkOptions = {}): PhraseChunk[] {
  const { keepsWithNext, maxWords = MAX_PHRASE_WORDS, minWords = 1, maxCharacters } = options;
  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  words.forEach((word, index) => {
    const previous = words[index - 1];
    const isPreviousKept = previous !== undefined && keepsWithNext !== undefined && keepsWithNext(previous);
    // A kept word holds the phrase over a short pause, never over a silence (`isCaptionBreak`).
    const isPause = previous !== undefined && ((!isPreviousKept && word.start - previous.end > PHRASE_GAP_SECONDS) || isCaptionBreak(previous, word));
    if (current.length > 0 && isPause) {
      groups.push(current);
      current = [];
    }
    current.push(word);
    if (/[.,?!:;…]$/u.test(word.text)) {
      groups.push(current);
      current = [];
    } else if (current.length >= maxWords) {
      const { chunk, carry } = splitAfterKept(current, keepsWithNext);
      groups.push(chunk);
      current = carry;
    }
  });
  if (current.length > 0) groups.push(current);
  const merged: TimedWord[][] = [];
  for (const group of groups) {
    const previous = merged.at(-1);
    const first = group[0] as TimedWord;
    const last = previous?.at(-1);
    const isClose = last !== undefined && first.start - last.end <= PHRASE_GAP_SECONDS;
    if (previous !== undefined && group.length < MIN_PHRASE_WORDS && previous.length < maxWords && isClose) previous.push(...group);
    else merged.push(group);
  }
  return balanceCaptionGroups(merged, { minWords, maxWords, maxCharacters }).map((group) => ({ words: group, start: (group[0] as TimedWord).start, end: (group[group.length - 1] as TimedWord).end }));
}

/** What a film's caption cards are cut by; without `language`, no language default applies. */
export type CaptionWordsFilm = Pick<FootageFilm, "captionKeepWithNext" | "captionMinWords" | "captionMaxWords" | "captionMaxCharacters"> & { language?: string };

const NUMBER_PATTERN = /^\d+(?:[.,]\d+)*$/u;

/**
 * Which of a film's words keep with the next on a caption card: a number, and a word of `captionKeepWithNext` (absent:
 * the language's `DEFAULT_CAPTION_KEEP_WITH_NEXT`), compared lower-case. The render and the draft cut cards alike.
 */
export function getCaptionKeepsWithNext(film: CaptionWordsFilm): (word: TimedWord) => boolean {
  const defaults = film.language === undefined ? [] : (DEFAULT_CAPTION_KEEP_WITH_NEXT[film.language] ?? []);
  const words = new Set((film.captionKeepWithNext ?? defaults).map((text) => text.toLowerCase()));
  return (word) => NUMBER_PATTERN.test(word.text) || words.has(word.text.toLowerCase());
}

/**
 * A footage film's caption cards in film time: none without captions, `captionChunks` for `highlight` and `ribbon`,
 * `phraseChunks` otherwise; both keep the film's kept words with the next (`getCaptionKeepsWithNext`) and take the film's
 * `captionMaxWords`, `captionMinWords` and `captionMaxCharacters` (absent: each style's defaults, no evening out). The
 * render and the draft share it.
 */
export function getFootageCaptionChunks(film: CaptionWordsFilm & Pick<FootageFilm, "captions" | "captionStyle">, timed: TimedWord[]): PhraseChunk[] {
  if (!film.captions) return [];
  // A word the transcript stretched over a silence (a speech-to-text engine times a word through the noise after it)
  // would hold its card there and join it with the next words: its card times only as long as the word can be said.
  const words = timed.map(toSayableWord);
  const options = {
    keepsWithNext: getCaptionKeepsWithNext(film),
    ...(film.captionMaxWords === undefined ? {} : { maxWords: film.captionMaxWords }),
    ...(film.captionMinWords === undefined ? {} : { minWords: film.captionMinWords }),
    ...(film.captionMaxCharacters === undefined ? {} : { maxCharacters: film.captionMaxCharacters }),
  };
  return film.captionStyle === "highlight" || film.captionStyle === "ribbon" ? captionChunks(words, options) : phraseChunks(words, options);
}

/** The longest a caption counts one letter of a word as said, in seconds (a drawn-out word included). */
export const CAPTION_SECONDS_PER_LETTER = 0.15;

/** The longest any word is counted as said is never cut below this, in seconds, however short it is. */
export const CAPTION_WORD_MIN_CAP_SECONDS = 1;

/**
 * A word as a caption times it: its own end, or, when the transcript holds it longer than it can be said (more than
 * `CAPTION_SECONDS_PER_LETTER` a letter and `CAPTION_WORD_MIN_CAP_SECONDS`), its start plus that. Punctuation and
 * spaces are not letters. The word is never moved, only shortened.
 */
export function toSayableWord(word: TimedWord): TimedWord {
  const letters = word.text.replace(/[^\p{L}\p{N}]/gu, "").length;
  const longest = Math.max(CAPTION_WORD_MIN_CAP_SECONDS, letters * CAPTION_SECONDS_PER_LETTER);
  if (word.end - word.start <= longest) return word;
  return { ...word, end: Math.round((word.start + longest) * 1000) / 1000 };
}

/** A caption's text as the film shows it: a `ribbon` caption in capitals of the film's locale, the others as said. */
export function toCaptionDisplayText(film: Pick<FootageFilm, "captionStyle">, text: string, locale: string): string {
  return film.captionStyle === "ribbon" ? text.toLocaleUpperCase(locale) : text;
}

/** A `ribbon` caption's turn in degrees, counter-clockwise positive: the film's own, else `CAPTION_RIBBON_TILT`. */
export function getCaptionRibbonTilt(film: Pick<FootageFilm, "captionRibbonTilt">): number {
  return film.captionRibbonTilt ?? CAPTION_RIBBON_TILT;
}

/** How far a turned `ribbon` block reaches above and below its foot, in px of the frame. */
export interface RibbonCaptionExtent {
  above: number;
  below: number;
}

/**
 * The vertical reach of a `ribbon` block of `lines` lines at `fontSize`, `width` px wide at most, turned `tilt` degrees
 * about its middle while its foot stays where the caption box anchors it: a turned block dips below its foot by half
 * its width's rise and rises as much above its top. An app placing captions off a face reads it.
 */
export function getRibbonCaptionExtent(input: { fontSize: number; tilt: number; width: number; lines: number }): RibbonCaptionExtent {
  const height = input.lines * CAPTION_RIBBON.lineHeight * input.fontSize;
  const radians = (Math.abs(input.tilt) * Math.PI) / 180;
  const turned = (input.width / 2) * Math.sin(radians) + (height / 2) * (Math.cos(radians) - 1);
  return { above: Math.ceil(height + turned), below: Math.ceil(Math.max(0, turned)) };
}

/** When a caption chunk is on screen, in film seconds. */
export interface CaptionSpan {
  start: number;
  end: number;
}

const CAPTION_LEAD_SECONDS = 0.05;
const CAPTION_HOLD_SECONDS = 0.35;
const CAPTION_GAP_SECONDS = 0.06;
const MIN_CAPTION_SECONDS = 0.1;

const r3 = (value: number): number => Math.round(value * 1000) / 1000 || 0;

/**
 * The span each caption chunk is shown for: from just before its first word to a moment after its last, never into
 * the next chunk, the last one never past the cut's end; at least 0.1 s. The render and the draft time captions alike.
 */
export function getCaptionSpans(chunks: readonly { start: number; end: number }[], cutEnd: number): CaptionSpan[] {
  return chunks.map((chunk, index) => {
    const next = chunks[index + 1];
    const start = r3(chunk.start - CAPTION_LEAD_SECONDS);
    const stop = Math.min(chunk.end + CAPTION_HOLD_SECONDS, next === undefined ? cutEnd : next.start - CAPTION_GAP_SECONDS);
    return { start, end: r3(start + r3(Math.max(MIN_CAPTION_SECONDS, stop - start))) };
  });
}

/**
 * The least a caption card must still show outside the overlays it gives way to (`captions_yield`), in seconds: a card
 * such an overlay leaves less of is not drawn at all, so no card flashes up for a moment as the overlay leaves.
 */
export const CAPTION_YIELD_MIN_SECONDS = 0.6;

/**
 * Whether a caption card is not drawn because the overlays it gives way to cover all of it but less than
 * `CAPTION_YIELD_MIN_SECONDS` (overlapping windows counted once). A card no window touches is always drawn, however
 * short. The render, the draft and an app describing the draft's frames read it alike.
 */
export function isCaptionLostToYield(span: CaptionSpan, windows: readonly { start: number; end: number }[]): boolean {
  const covering = windows
    .map((window) => ({ start: Math.max(span.start, window.start), end: Math.min(span.end, window.end) }))
    .filter((part) => part.end > part.start)
    .sort((a, b) => a.start - b.start);
  if (covering.length === 0) return false;
  let hidden = 0;
  let reached = span.start;
  for (const part of covering) {
    const from = Math.max(part.start, reached);
    if (part.end > from) hidden += part.end - from;
    reached = Math.max(reached, part.end);
  }
  return span.end - span.start - hidden < CAPTION_YIELD_MIN_SECONDS;
}

/** How long the captions take to fade out and back in around an overlay they give way to (`captions_yield`), in seconds. */
export const CAPTION_YIELD_FADE_SECONDS = 0.15;

/**
 * The render's tweens that hide the captions while an overlay they give way to shows: every caption fades out from the
 * window's start and back in by its end; none without windows.
 */
export function getCaptionYieldTweens(windows: readonly { start: number; end: number }[]): string[] {
  return windows.flatMap((window) => {
    const fade = Math.min(CAPTION_YIELD_FADE_SECONDS, Math.round(((window.end - window.start) / 2) * 1000) / 1000);
    const back = Math.round((window.end - fade) * 1000) / 1000;
    return [
      `tl.fromTo(".caption", { opacity: 1 }, { opacity: 0, duration: ${fade}, ease: "power1.out", immediateRender: false }, ${window.start});`,
      `tl.fromTo(".caption", { opacity: 0 }, { opacity: 1, duration: ${fade}, ease: "power1.in", immediateRender: false }, ${back});`,
    ];
  });
}

/**
 * The draft's caption events with the windows the captions give way in cut out (`captions_yield`): an event that ends
 * before or starts after every window is kept as it is, one a window falls inside is split round it, one inside a
 * window is dropped. Any line that is not an ASS `Dialogue` passes as it is.
 */
export function withholdCaptionEvents(events: readonly string[], windows: readonly { start: number; end: number }[]): string[] {
  if (windows.length === 0) return [...events];
  return events.flatMap((event) => {
    const match = /^(Dialogue: [^,]*,)([^,]+),([^,]+)(,.*)$/s.exec(event);
    if (match === null) return [event];
    const [, head, from, to, rest] = match as unknown as [string, string, string, string, string];
    let pieces = [{ start: fromAssTime(from), end: fromAssTime(to) }];
    for (const window of windows) {
      pieces = pieces.flatMap((piece) => [
        ...(piece.start < window.start ? [{ start: piece.start, end: Math.min(piece.end, window.start) }] : []),
        ...(piece.end > window.end ? [{ start: Math.max(piece.start, window.end), end: piece.end }] : []),
      ]);
    }
    return pieces.filter((piece) => piece.end - piece.start >= 0.01).map((piece) => `${head}${toYieldAssTime(piece.start)},${toYieldAssTime(piece.end)}${rest}`);
  });
}

/** An ASS time (`h:mm:ss.cc`) in seconds. */
function fromAssTime(time: string): number {
  const [hours, minutes, seconds] = time.split(":").map(Number) as [number, number, number];
  return Math.round((hours * 3600 + minutes * 60 + seconds) * 100) / 100;
}

/** Seconds as an ASS time (`h:mm:ss.cc`), to the centisecond. */
function toYieldAssTime(seconds: number): string {
  const centis = Math.round(seconds * 100);
  const hours = Math.floor(centis / 360000);
  const minutes = Math.floor((centis % 360000) / 6000);
  const rest = (centis % 6000) / 100;
  return `${hours}:${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
}

/** Margins of a 1080×1920 frame that a platform's own buttons and text cover. */
export interface SafeZone {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * The areas each platform keeps for its interface on a 9:16 video, rounded up from the platforms' creator guides; `all`
 * is the zone that is safe on every one of them.
 */
export const CAPTION_SAFE_ZONES: Record<CaptionPreset, SafeZone> = {
  reels: { top: 220, bottom: 420, left: 60, right: 120 },
  shorts: { top: 190, bottom: 380, left: 60, right: 140 },
  tiktok: { top: 160, bottom: 480, left: 60, right: 150 },
  all: { top: 220, bottom: 480, left: 60, right: 150 },
};

const FRAME_HEIGHT = 1920;
/** Two caption lines and the box's padding, in caption font sizes. */
const CAPTION_LINES_HEIGHT = 2.5;
const CAPTION_PADDING = 40;

/**
 * The caption box of a 9:16 film anchored by its foot at the preset's bottom margin, so a card of any number of lines
 * grows upwards and never into the platform's interface; centred between equal sides. `top` is where a two-line box
 * would start, for readers of it.
 */
export function getCaptionPresetLayout(preset: CaptionPreset, fontSize: number): CaptionLayout {
  const zone = CAPTION_SAFE_ZONES[preset];
  const side = Math.max(zone.left, zone.right);
  const top = Math.round(FRAME_HEIGHT - zone.bottom - CAPTION_LINES_HEIGHT * fontSize - CAPTION_PADDING);
  return { top, bottom: zone.bottom, left: side, right: side, fontSize };
}

/**
 * The caption box a footage film's captions are drawn in: the format's layout, with a 9:16 film's box placed by its
 * caption preset unless the project overrides the caption box (`marketing.json` `layout`). The render and the draft
 * share it.
 */
export function getFootageCaptionLayout(film: Pick<FootageFilm, "format" | "captionPreset">, override: LayoutOverride = {}): CaptionLayout {
  const base = resolveLayout(film.format, override);
  if (film.captionPreset === undefined || film.format !== "9:16" || override.caption !== undefined) return base.caption;
  return getCaptionPresetLayout(film.captionPreset, base.caption.fontSize);
}

/**
 * A caption box moved by a segment's `caption` field: its `bottom` anchors the box by its foot; its `top` alone hangs
 * the box from that top (the film's `bottom` dropped). Without either, the film's box itself.
 */
export function applySegmentCaption(base: CaptionLayout, caption: EdlCaption | undefined): CaptionLayout {
  if (caption?.bottom !== undefined) return { ...base, top: caption.top ?? base.top, bottom: caption.bottom };
  if (caption?.top === undefined) return base;
  return { top: caption.top, left: base.left, right: base.right, fontSize: base.fontSize };
}

/** The caption box of one segment of the cut: the film's box (`getFootageCaptionLayout`) with the segment's `caption` over it. */
export function getSegmentCaptionLayout(film: Pick<FootageFilm, "format" | "captionPreset">, edl: Edl, segmentIndex: number, override: LayoutOverride = {}): CaptionLayout {
  return applySegmentCaption(getFootageCaptionLayout(film, override), edl.segments[segmentIndex]?.caption);
}

/**
 * The box each caption chunk is drawn in: the box of a caption range the chunk is said in (from its first word's start
 * to its last word's end), else the box of the segment where its first word starts (film time), so a chunk that spans a
 * cut keeps one box. The render and the draft place chunks alike.
 */
export function getCaptionChunkLayouts(chunks: readonly { start: number; end?: number }[], edl: Edl, base: CaptionLayout): CaptionLayout[] {
  return chunks.map((chunk) => {
    // A chunk said while a caption range holds takes the range's box, even one that starts just before the range.
    const end = chunk.end ?? chunk.start;
    const range = (edl.captionRanges ?? []).find((candidate) => chunk.start < candidate.to && (end > candidate.from || chunk.start >= candidate.from));
    return range === undefined ? getCaptionPlaceAt(edl, chunk.start, base) : getCaptionPlaceAt(edl, Math.max(chunk.start, range.from), base);
  });
}

/**
 * The caption box at film second `time`: a caption range that holds it (`Edl.captionRanges`), else the box of the
 * segment it falls in (`applySegmentCaption`).
 */
export function getCaptionPlaceAt(edl: Edl, time: number, base: CaptionLayout): CaptionLayout {
  const range = findCaptionRangeAt(edl, time);
  if (range !== undefined) return applySegmentCaption(base, { ...(range.bottom === undefined ? {} : { bottom: range.bottom }), ...(range.top === undefined ? {} : { top: range.top }) });
  return applySegmentCaption(base, edl.segments[findSegmentAt(edl, time)]?.caption);
}

/** Whether two caption boxes sit in the same place (a chunk in the film's box is drawn exactly as before). */
export function isSameCaptionPlace(a: CaptionLayout, b: CaptionLayout): boolean {
  return a.bottom === b.bottom && (a.bottom !== undefined || a.top === b.top);
}

/** The frame a segment's caption box must stay in (`validateEdl`): the frame's height and a one-line card's. */
export function getCaptionBounds(frameHeight: number, caption: Pick<CaptionLayout, "fontSize">): EdlCaptionBounds {
  return { frameHeight, cardHeight: Math.ceil(caption.fontSize * CAPTION_LINE_HEIGHT + 2 * CAPTION_PILL_PADDING.y) };
}

/** A character a font is asked to draw and does not have. */
export interface MissingCaptionGlyphs {
  /** The family, as `brand.fonts` names it. */
  font: string;
  characters: string[];
}

const INVISIBLE_PATTERN = /^[\p{White_Space}\p{Cc}\p{Cf}\u{FE00}-\u{FE0F}]$/u;

/** The character maps of a family's files; null when a file cannot be read (a WOFF2 file), so the family is not checked. */
function readFamilyMaps(font: BrandFont, read: (path: string) => Buffer): CharacterMap[] | null {
  const maps: CharacterMap[] = [];
  for (const file of font.files) {
    const map = readCharacterMap(read(file.path));
    if (!map.ok) return null;
    maps.push(map.value);
  }
  return maps;
}

/**
 * The characters of `texts` that no file of the family draws. A family whose files cannot all be read is skipped, and
 * so is text without a brand font (the system font draws it).
 */
function findMissingInFamily(font: BrandFont | null, texts: string[], read: (path: string) => Buffer): MissingCaptionGlyphs | null {
  if (font === null || font.files.length === 0) return null;
  const maps = readFamilyMaps(font, read);
  if (maps === null) return null;
  const characters = new Set<string>();
  for (const text of texts) {
    for (const character of text) {
      if (INVISIBLE_PATTERN.test(character)) continue;
      const codePoint = character.codePointAt(0) ?? 0;
      if (!maps.some((map) => map.has(codePoint))) characters.add(character);
    }
  }
  return characters.size === 0 ? null : { font: font.family, characters: [...characters] };
}

/**
 * Glyphs the film's fonts lack: the body font against the captions and the end card's url and note, the heading font
 * (the body font without one) against the brand name, the headline and the heading overlays' texts, and the interface
 * font (the body font without one) against the interface overlays' texts. Empty when every letter is drawn.
 */
export function findMissingCaptionGlyphs(
  input: {
    fonts: { heading: BrandFont | null; body: BrandFont | null; interface?: BrandFont | null };
    captions: string[];
    /** The overlays' texts by the font that draws them (`getOverlayTextsByRole`). */
    overlays?: { heading: string[]; interface: string[] };
    endCard: { headline: string; url: string; note: string } | null;
    brandName: string;
  },
  read: (path: string) => Buffer = readFileSync,
): MissingCaptionGlyphs[] {
  const { fonts, endCard } = input;
  const body = findMissingInFamily(fonts.body, [...input.captions, ...(endCard === null ? [] : [endCard.url, endCard.note])], read);
  const headingTexts = [...(endCard === null ? [] : [input.brandName, endCard.headline]), ...(input.overlays?.heading ?? [])];
  const heading = findMissingInFamily(fonts.heading ?? fonts.body, headingTexts, read);
  const ui = findMissingInFamily(fonts.interface ?? fonts.body, input.overlays?.interface ?? [], read);
  const missing = [body, heading, ui].filter((entry): entry is MissingCaptionGlyphs => entry !== null);
  // One family serving both roles is reported once.
  const merged = new Map<string, Set<string>>();
  for (const entry of missing) merged.set(entry.font, new Set([...(merged.get(entry.font) ?? []), ...entry.characters]));
  return [...merged].map(([font, characters]) => ({ font, characters: [...characters] }));
}
