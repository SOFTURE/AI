import type { TimedWord } from "../voice/voiceover.js";

/**
 * Frame and time geometry: pure functions the composition is built from.
 *
 * Each layout (`LAYOUTS`) is one format with one window around the recorded screen: a phone in every format, or a
 * browser window in 16:9 for a desktop recording (`desktop`). It holds the frame, the box the screen fits in, the
 * camera target, the caption box, the persona card and the end card. The screen takes the box's full width unless the
 * device is too tall for its height, so every rectangle from the page is multiplied by `screenScale` (screen width /
 * the device's CSS width).
 *
 * Camera scales are relative to the screen, not to the frame, so one phone recording renders in every format. A
 * desktop recording renders in the desktop layout only.
 *
 * A project can override the copy and the end card of a layout (`marketing.json` `layout`, see `LayoutOverride`),
 * never the frame, the screen box or the camera target: the recorder sizes its camera moves from those.
 */

export const VIDEO_FORMATS = ["9:16", "1:1", "16:9"] as const;

export type VideoFormat = (typeof VIDEO_FORMATS)[number];

/** What records the film: a phone (every format) or a desktop browser (16:9 only). */
export const DEVICE_KINDS = ["phone", "desktop"] as const;

export type DeviceKind = (typeof DEVICE_KINDS)[number];

/** A layout per format for phone films, and `desktop` for 16:9 desktop films. */
export const LAYOUT_NAMES = [...VIDEO_FORMATS, "desktop"] as const;

export type LayoutName = (typeof LAYOUT_NAMES)[number];

/** What the composition draws around the screen. */
export type WindowKind = "phone" | "browser";

export interface Viewport {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** A block of copy laid across the frame: `left` and `right` are its margins from the frame's edges. */
export interface TextBox {
  top: number;
  left: number;
  right: number;
}

export interface CaptionLayout extends TextBox {
  fontSize: number;
  /**
   * The box's bottom edge, in px from the frame's bottom. When set, the box is anchored by its foot and grows upwards
   * with its lines, and `top` is ignored; absent: the box hangs from `top` and grows downwards.
   */
  bottom?: number;
}

/** The caption text's line height, in font sizes (the pill and the phrase alike). */
export const CAPTION_LINE_HEIGHT = 1.18;

/** The caption text's letter spacing, in em (the pill and the phrase alike); a ribbon's capitals are spaced by `CAPTION_RIBBON_LETTER_SPACING_EM`. */
export const CAPTION_LETTER_SPACING_EM = -0.01;

/** A ribbon caption's letter spacing, in em. */
export const CAPTION_RIBBON_LETTER_SPACING_EM = 0.01;

/** A letter spacing in em as the render's CSS writes it (`-0.015` → `-.015em`). */
export function toCssEm(em: number): string {
  return `${String(em).replace(/^(-?)0\./, "$1.")}em`;
}

/** The highlight pill's padding around its text, in px. */
export const CAPTION_PILL_PADDING = { y: 16, x: 28 } as const;

/** The CSS that places a caption box: by its foot (`bottom`) when the layout gives one, else by its top edge. */
export function getCaptionPositionCss(caption: CaptionLayout): string {
  return caption.bottom === undefined ? `top:${caption.top}px` : `bottom:${caption.bottom}px`;
}

/** The highlight pill's text CSS: weight, size, line height and padding (the colours are the caller's). */
export function getCaptionPillCss(fontSize: number): string {
  return `font-weight:650;font-size:${fontSize}px;line-height:${CAPTION_LINE_HEIGHT};letter-spacing:${toCssEm(CAPTION_LETTER_SPACING_EM)};text-align:center;padding:${CAPTION_PILL_PADDING.y}px ${CAPTION_PILL_PADDING.x}px`;
}

export interface EndCardLayout extends TextBox {
  headlineSize: number;
  /** The phone (or browser window) while the end card shows: its scale and where the screen's centre goes. */
  phone: { scale: number; center: Point };
}

export interface Layout {
  format: VideoFormat;
  window: WindowKind;
  frame: { width: number; height: number };
  /** The screen is centred on `centerX`, starts at `top`, and is at most `maxWidth` × `maxHeight`. */
  screenBox: { centerX: number; top: number; maxWidth: number; maxHeight: number };
  /** The point of the frame where the camera puts the centre of the watched element. */
  cameraTarget: Point;
  caption: CaptionLayout;
  persona: TextBox;
  endCard: EndCardLayout;
}

/**
 * 9:16 (Reels, TikTok): the phone fills the width, captions over its foot, the end card below a small phone.
 * 1:1 (feed): a shorter phone, the same column. 16:9 (YouTube, LinkedIn): the phone on the left, copy on the right.
 * Desktop (16:9): a browser window across the frame (its bar stands above the screen box), captions over its foot,
 * the persona card above it; at the end card the window shrinks to the left and the copy stands on the right.
 */
export const LAYOUTS: Record<LayoutName, Layout> = {
  "9:16": {
    format: "9:16",
    window: "phone",
    frame: { width: 1080, height: 1920 },
    screenBox: { centerX: 540, top: 214, maxWidth: 640, maxHeight: 1706 },
    cameraTarget: { x: 540, y: 900 },
    caption: { top: 1470, left: 60, right: 60, fontSize: 50 },
    persona: { top: 78, left: 0, right: 0 },
    endCard: { top: 1180, left: 0, right: 0, headlineSize: 96, phone: { scale: 0.58, center: { x: 540, y: 640 } } },
  },
  "1:1": {
    format: "1:1",
    window: "phone",
    frame: { width: 1080, height: 1080 },
    screenBox: { centerX: 540, top: 150, maxWidth: 640, maxHeight: 900 },
    cameraTarget: { x: 540, y: 480 },
    caption: { top: 830, left: 60, right: 60, fontSize: 44 },
    persona: { top: 30, left: 0, right: 0 },
    endCard: { top: 470, left: 0, right: 0, headlineSize: 72, phone: { scale: 0.42, center: { x: 540, y: 250 } } },
  },
  "16:9": {
    format: "16:9",
    window: "phone",
    frame: { width: 1920, height: 1080 },
    screenBox: { centerX: 600, top: 90, maxWidth: 640, maxHeight: 900 },
    cameraTarget: { x: 600, y: 500 },
    caption: { top: 700, left: 1100, right: 120, fontSize: 50 },
    persona: { top: 150, left: 1100, right: 120 },
    endCard: { top: 330, left: 1100, right: 120, headlineSize: 80, phone: { scale: 0.85, center: { x: 600, y: 540 } } },
  },
  desktop: {
    format: "16:9",
    window: "browser",
    frame: { width: 1920, height: 1080 },
    screenBox: { centerX: 960, top: 180, maxWidth: 1600, maxHeight: 840 },
    cameraTarget: { x: 960, y: 570 },
    caption: { top: 890, left: 260, right: 260, fontSize: 50 },
    persona: { top: 14, left: 0, right: 0 },
    endCard: { top: 330, left: 1080, right: 100, headlineSize: 80, phone: { scale: 0.5, center: { x: 560, y: 540 } } },
  },
};

/** The height of the browser window's bar (dots and address), drawn above the desktop screen box. */
export const BROWSER_BAR_HEIGHT = 52;

/** The layout a film composes in: `desktop` for a desktop device, else its format's. */
export function getLayoutName(format: VideoFormat, deviceKind: DeviceKind): LayoutName {
  return deviceKind === "desktop" ? "desktop" : format;
}

/**
 * What a project may change in a layout: the caption box and font size, the persona card's box, the end card's box,
 * headline size and the pose of the phone (or the browser window) behind it. A missing (or undefined) key keeps the table's value.
 */
export interface LayoutOverride {
  caption?: Partial<CaptionLayout>;
  persona?: Partial<TextBox>;
  endCard?: Partial<TextBox> & { headlineSize?: number; phone?: { scale?: number; center?: Partial<Point> } };
}

function mergeTextBox(base: TextBox, override: Partial<TextBox> = {}): TextBox {
  return { top: override.top ?? base.top, left: override.left ?? base.left, right: override.right ?? base.right };
}

function resolveCaption(base: CaptionLayout, override: Partial<CaptionLayout> = {}): CaptionLayout {
  const bottom = override.bottom ?? base.bottom;
  return { ...mergeTextBox(base, override), ...(bottom === undefined ? {} : { bottom }), fontSize: override.fontSize ?? base.fontSize };
}

/** A layout with a project's override merged in, key by key; always fresh objects, never the table's. */
export function resolveLayout(name: LayoutName, override: LayoutOverride = {}): Layout {
  const base = LAYOUTS[name];
  const endCard = override.endCard ?? {};
  const phone = endCard.phone ?? {};
  return {
    format: base.format,
    window: base.window,
    frame: { ...base.frame },
    screenBox: { ...base.screenBox },
    cameraTarget: { ...base.cameraTarget },
    caption: resolveCaption(base.caption, override.caption),
    persona: mergeTextBox(base.persona, override.persona),
    endCard: {
      ...mergeTextBox(base.endCard, endCard),
      headlineSize: endCard.headlineSize ?? base.endCard.headlineSize,
      phone: {
        scale: phone.scale ?? base.endCard.phone.scale,
        center: { x: phone.center?.x ?? base.endCard.phone.center.x, y: phone.center?.y ?? base.endCard.phone.center.y },
      },
    },
  };
}

export interface Geometry {
  layout: LayoutName;
  format: VideoFormat;
  window: WindowKind;
  frame: { width: number; height: number };
  /** The recorded device's CSS viewport. */
  viewport: Viewport;
  /** Where the recorded screen sits in the frame. */
  screen: { left: number; top: number; width: number };
  screenScale: number;
  /** The screen's height in the frame, rounded to px for CSS. */
  screenHeight: number;
  cameraTarget: Point;
  caption: CaptionLayout;
  persona: TextBox;
  endCard: EndCardLayout;
}

/**
 * Whether a device's screen fits the 9:16 frame below the screen's top edge at full width. In the
 * other formats the screen narrows to fit, so any device that passes here fits them too.
 */
export function fitsFrame(viewport: Viewport): boolean {
  const { screenBox } = LAYOUTS["9:16"];
  return (viewport.height * screenBox.maxWidth) / viewport.width <= screenBox.maxHeight;
}

/** The narrowest desktop viewport, in CSS px: below it most apps switch to their tablet or phone layout. */
export const MIN_DESKTOP_WIDTH = 1024;

/** Whether a viewport is a desktop browser's: at least `MIN_DESKTOP_WIDTH` wide and landscape (or square). */
export function isDesktopViewport(viewport: Viewport): boolean {
  return viewport.width >= MIN_DESKTOP_WIDTH && viewport.height <= viewport.width;
}

/**
 * A layout for a recorded device, with the project's override of that layout. A phone recorder uses the 9:16
 * default without an override: its camera scales are relative to the screen and serve every format, and no
 * override changes the frame or the screen box it reads. A desktop recorder uses `desktop`.
 */
export function getGeometry(viewport: Viewport, name: LayoutName = "9:16", override: LayoutOverride = {}): Geometry {
  const layout = resolveLayout(name, override);
  const { screenBox } = layout;
  const width = Math.min(screenBox.maxWidth, Math.floor((screenBox.maxHeight * viewport.width) / viewport.height));
  const screenScale = width / viewport.width;
  return {
    layout: name,
    format: layout.format,
    window: layout.window,
    frame: layout.frame,
    viewport: { ...viewport },
    screen: { left: Math.round(screenBox.centerX - width / 2), top: screenBox.top, width },
    screenScale,
    screenHeight: Math.round(viewport.height * screenScale),
    cameraTarget: layout.cameraTarget,
    caption: layout.caption,
    persona: layout.persona,
    endCard: layout.endCard,
  };
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CameraPose {
  scale: number;
  x: number;
  y: number;
}

// `|| 0` turns -0 (e.g. 1.65 / 1.1 - 1.5) into 0; otherwise toEqual sees a difference.
const round = (value: number): number => Math.round(value * 1000) / 1000 || 0;

/**
 * Camera pose (scale + offset of the layer holding the phone or window, origin in the top left corner) that
 * puts the centre of a page rectangle on `target`.
 */
export function cameraPose(geometry: Geometry, rect: Rect, scale: number, target: Point = geometry.cameraTarget): CameraPose {
  const { screen, screenScale } = geometry;
  const centerX = screen.left + screenScale * (rect.x + rect.w / 2);
  const centerY = screen.top + screenScale * (rect.y + rect.h / 2);
  return { scale, x: round(target.x - scale * centerX), y: round(target.y - scale * centerY) };
}

/** The whole screen in the frame, kept where the layout puts it (its centre stays in place). */
export function widePose(geometry: Geometry, scale = 1): CameraPose {
  const { viewport, screen, screenScale } = geometry;
  return cameraPose(geometry, { x: 0, y: 0, w: viewport.width, h: viewport.height }, scale, {
    x: screen.left + screen.width / 2,
    // The exact height, not `screenHeight` (rounded to px for CSS); otherwise "the whole screen"
    // moves by a fraction of a pixel.
    y: screen.top + (viewport.height * screenScale) / 2,
  });
}

/**
 * Scale at which the element fills ~80% of the frame width, capped because the recording has
 * (device scale × CSS width) px for the screen's width: above 1.8× the picture stops being sharp.
 */
export function fitScale(geometry: Geometry, rect: Rect, max = 1.7): number {
  const fill = (geometry.frame.width * 0.8) / (geometry.screenScale * rect.w);
  return round(Math.min(max, Math.max(1, fill)));
}

/** The smallest rectangle that encloses all of them. */
export function unionRect(rects: Rect[]): Rect {
  if (rects.length === 0) throw new Error("unionRect: empty list of rectangles.");
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export interface CaptionChunk {
  words: TimedWord[];
  start: number;
  end: number;
}

/** How words are cut into caption chunks. */
export interface CaptionChunkOptions {
  /** The most words a chunk holds; default 4. */
  maxWords?: number;
  /**
   * Words that must not end a chunk (a one-letter word, a short preposition, a number before its unit): a full chunk
   * ending on one hands it, with the kept words before it, to the next chunk. A word ending in punctuation still ends
   * its chunk. Absent: every word may end one.
   */
  keepsWithNext?: (word: TimedWord) => boolean;
  /** The fewest words a chunk shows (`balanceCaptionGroups`); default 1: chunks stay as they are cut. */
  minWords?: number;
  /** The most characters a short chunk's join may make, words joined by spaces (`balanceCaptionGroups`); absent: no limit. */
  maxCharacters?: number;
  /** Whether a chunk ends at every sentence break and never joins words across one (`isSentenceBreak`); default false. */
  breakOnSentence?: boolean;
}

/**
 * A silence longer than this, in seconds, between two words always ends a caption card, in every caption style and
 * whatever word stands before it: a card never stays on screen through a pause in the speech (a b-roll stretch
 * without words between two spoken parts), and evening out (`balanceCaptionGroups`) never joins or moves words across it.
 */
export const CAPTION_BREAK_SECONDS = 1;

/** Whether the silence between `previous` and `next` is long enough to end a caption card (`CAPTION_BREAK_SECONDS`). */
export function isCaptionBreak(previous: TimedWord, next: TimedWord): boolean {
  return next.start - previous.end > CAPTION_BREAK_SECONDS;
}

const SENTENCE_END_PATTERN = /[.?!…]["'”»)]*$/u;

/**
 * Whether a new sentence starts between `previous` and `next`: `previous` ends one (`.`, `?`, `!` or `…`, a closing
 * quote or bracket after it allowed), or both words carry a `sentence` id and the ids differ. A word without an id
 * never makes a break by its id alone.
 */
export function isSentenceBreak(previous: TimedWord, next: TimedWord): boolean {
  if (SENTENCE_END_PATTERN.test(previous.text)) return true;
  return previous.sentence !== undefined && next.sentence !== undefined && previous.sentence !== next.sentence;
}

/**
 * Whether two neighbouring caption groups must stay apart: a silence between them (`isCaptionBreak`) and, with
 * `breakOnSentence`, a sentence break (`isSentenceBreak`).
 */
export function isCaptionGroupBreak(previous: TimedWord, next: TimedWord, breakOnSentence: boolean): boolean {
  return isCaptionBreak(previous, next) || (breakOnSentence && isSentenceBreak(previous, next));
}

/** How short caption chunks are evened out (`balanceCaptionGroups`). */
export interface CaptionBalanceOptions {
  /** The fewest words a chunk shows; 1 leaves the chunks as they are. */
  minWords: number;
  /** The words a chunk aims at; a short chunk's join may pass it by one word (a sentence's last word stays with it). */
  maxWords: number;
  /** The most characters a join may make, words joined by spaces (what fits the caption's width); absent: no limit. */
  maxCharacters?: number;
  /** Whether groups of two sentences (`isSentenceBreak`) neither join nor trade words; default false. */
  breakOnSentence?: boolean;
}

function getGroupText(words: readonly TimedWord[]): string {
  return words.map((word) => word.text).join(" ");
}

/**
 * Caption groups without one shorter than `minWords` where it can be helped (issue: one-word boards): a short group
 * joins the group before it when the join fits (`maxWords` + 1 words, `maxCharacters`); otherwise words move over from
 * the end of the group before it, as long as that one keeps `minWords`. A short first group does the same with the
 * group after it. A text shorter than `minWords` stays as it is. The groups are new arrays; no word changes.
 */
export function balanceCaptionGroups(groups: readonly (readonly TimedWord[])[], options: CaptionBalanceOptions): TimedWord[][] {
  const { minWords, maxWords, maxCharacters, breakOnSentence = false } = options;
  const result = groups.map((group) => [...group]);
  if (minWords <= 1) return result;
  const fits = (words: readonly TimedWord[]): boolean => words.length <= maxWords + 1 && (maxCharacters === undefined || getGroupText(words).length <= maxCharacters);
  const balanced: TimedWord[][] = [];
  for (const group of result) {
    const before = balanced.at(-1);
    // A group after a silence (`isCaptionBreak`), or a new sentence with `breakOnSentence`, neither joins the one
    // before it nor takes words from it.
    const previous = before !== undefined && !isCaptionGroupBreak(before.at(-1) as TimedWord, group[0] as TimedWord, breakOnSentence) ? before : undefined;
    if (group.length < minWords && previous !== undefined) {
      if (fits([...previous, ...group])) {
        previous.push(...group);
        continue;
      }
      // `previous` has more than `minWords` words while the loop runs, so `pop` returns a word.
      while (group.length < minWords && previous.length > minWords) group.unshift(previous.pop() as TimedWord);
    }
    balanced.push(group);
  }
  const [first, second] = balanced;
  if (first === undefined || second === undefined || first.length >= minWords || isCaptionGroupBreak(first.at(-1) as TimedWord, second[0] as TimedWord, breakOnSentence)) return balanced;
  if (fits([...first, ...second])) return [[...first, ...second], ...balanced.slice(2)];
  // `second` has more than `minWords` words while the loop runs, so `shift` returns a word.
  while (first.length < minWords && second.length > minWords) first.push(second.shift() as TimedWord);
  return balanced;
}

/**
 * A full chunk cut after its last word that does not keep with the next: the chunk and the words it carries over to
 * the next one. A chunk of kept words only stays whole.
 */
export function splitAfterKept(words: TimedWord[], keepsWithNext: ((word: TimedWord) => boolean) | undefined): { chunk: TimedWord[]; carry: TimedWord[] } {
  if (keepsWithNext === undefined) return { chunk: words, carry: [] };
  const lastFree = words.findLastIndex((word) => !keepsWithNext(word));
  if (lastFree === -1) return { chunk: words, carry: [] };
  return { chunk: words.slice(0, lastFree + 1), carry: words.slice(lastFree + 1) };
}

/**
 * Words → caption chunks: at most `maxWords` words, broken after the end of a sentence and after a comma, so a caption
 * does not glue two thoughts together, at every silence over `CAPTION_BREAK_SECONDS` and, with `breakOnSentence`, at
 * every sentence break (`isSentenceBreak`, a new sentence id too); never after a word `keepsWithNext` keeps, unless punctuation ends it or every
 * word of the chunk is kept. With `minWords`, short chunks are evened out (`balanceCaptionGroups`). A number as
 * `options` is `maxWords`.
 */
export function captionChunks(words: TimedWord[], options: number | CaptionChunkOptions = {}): CaptionChunk[] {
  const { maxWords = 4, keepsWithNext, minWords = 1, maxCharacters, breakOnSentence = false } = typeof options === "number" ? { maxWords: options } : options;
  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  for (const word of words) {
    const previous = current.at(-1);
    if (previous !== undefined && isCaptionGroupBreak(previous, word, breakOnSentence)) {
      groups.push(current);
      current = [];
    }
    current.push(word);
    if (/[.,?!:;]$/.test(word.text)) {
      groups.push(current);
      current = [];
    } else if (current.length >= maxWords) {
      const { chunk, carry } = splitAfterKept(current, keepsWithNext);
      groups.push(chunk);
      current = carry;
    }
  }
  if (current.length > 0) groups.push(current);
  return balanceCaptionGroups(groups, { minWords, maxWords, maxCharacters, breakOnSentence }).map((group) => ({
    words: group,
    start: (group[0] as TimedWord).start,
    end: (group[group.length - 1] as TimedWord).end,
  }));
}

/**
 * Rewind frames: `count` frames from the opening frame (`still`) back to the start of the scene
 * (`first`), evenly spread, both ends included. On a short span frames repeat; the clip always has
 * `count` frames.
 *
 * Replaces ffmpeg's `select` filter, which with `-frames:v` as an output option took the whole
 * recording from `first` to the end (45 frames instead of 24, measured in FIRE).
 */
export function rewindFrames(first: number, still: number, count = 24): number[] {
  if (still < first) throw new Error(`The opening frame (${still}) is before the start of the scene (${first}).`);
  if (count < 2) throw new Error("A rewind needs at least two frames.");
  return Array.from({ length: count }, (_, k) => Math.round(still - ((still - first) * k) / (count - 1)));
}

/** How the opening frame hands over to the scene: a cross-fade, a rewind through the scene, or a hard cut. */
export const TRANSITIONS = ["fade", "rewind", "cut"] as const;

export type Transition = (typeof TRANSITIONS)[number];

const TRANSITION_SECONDS = 0.8;
/** Key frames of a rewind: few enough that each screen reads, joined by dissolves (24 blended frames flickered in FIRE). */
const REWIND_KEY_FRAMES = 5;
/** One dissolve between two key frames of a rewind. */
const REWIND_DISSOLVE = 0.2;

export function getTransitionSeconds(transition: Transition): number {
  return transition === "cut" ? 0 : TRANSITION_SECONDS;
}

/** The recording frames the transition clip is made of, from the opening frame (`still`) to the scene's first (`first`). */
export function transitionFrames(transition: Transition, first: number, still: number): number[] {
  if (still < first) throw new Error(`The opening frame (${still}) is before the start of the scene (${first}).`);
  if (transition === "cut") return [];
  if (transition === "fade") return [still, first];
  return rewindFrames(first, still, REWIND_KEY_FRAMES);
}

export interface CrossfadeInput {
  /** Still images in order, at least two. */
  inputs: string[];
  fps: number;
  /** The clip's length. */
  seconds: number;
  output: string;
}

const r3 = (value: number) => Math.round(value * 1000) / 1000;

/**
 * ffmpeg arguments of a clip that dissolves from still to still and lasts exactly `seconds`. Two stills fade over
 * the whole clip; more are joined by `REWIND_DISSOLVE` dissolves, each still shown for the same time.
 */
export function crossfadeArgs(input: CrossfadeInput): string[] {
  const { inputs, fps, seconds, output } = input;
  const count = inputs.length;
  if (count < 2) throw new Error(`A cross-fade needs at least two stills, got ${count}.`);
  const dissolve = count === 2 ? seconds : REWIND_DISSOLVE;
  // count × each - (count - 1) × dissolve = seconds
  const each = r3((seconds + (count - 1) * dissolve) / count);
  const step = r3(each - dissolve);
  const sources = inputs.flatMap((path) => ["-loop", "1", "-framerate", String(fps), "-t", String(each), "-i", path]);
  const filters = inputs.slice(1).map((_, k) => {
    const from = k === 0 ? "[0:v]" : `[v${k}]`;
    const last = k === count - 2 ? ",format=yuv420p" : "";
    return `${from}[${k + 1}:v]xfade=transition=fade:duration=${dissolve}:offset=${r3((k + 1) * step)}${last}[v${k + 1}]`;
  });
  return [...sources, "-filter_complex", filters.join(";"), "-map", `[v${count - 1}]`, "-t", String(seconds), "-r", String(fps), "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", output];
}
