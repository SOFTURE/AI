import { FOOTAGE_FPS } from "./normalize.js";
import { getCornerRadiusPx, type BrandStyle, type CornerRadius } from "./brand-style.js";
import { getDraftBoxEvents } from "./draft-boxes.js";
import { toAssColor } from "./draft-color.js";
import { DEFAULT_CONTENT_AREA, getDraftLineShift, getDraftMiddleShift, getSpacingWidth, toDraftAssSize, toDraftSpacing, wrapDraftLine, type DraftFont } from "./draft-text-width.js";
import { HAND_FONT, getHandFontAssSize } from "./hand-font.js";
import { getCounterValueAt, getOverlayColors, getPlaceCardTimes, getTypingStep, getTypingTimes, type OverlayColors } from "./overlay-html.js";
import {
  NOTE_GROW_FROM_SCALE,
  NOTE_GROW_SECONDS,
  NOTE_TICK_SECONDS,
  OVERLAY_EASES,
  getDropFallSeconds,
  getDropLetterTimes,
  getFrameSteps,
  PIN_DROP_SECONDS,
  PIN_DROP_SHARE,
  UNDERLINE_EM,
  UNDERLINE_SECONDS,
  getEntranceMotion,
  getExitMotion,
  getWipeHalves,
  type OverlayEase,
  type OverlayEntranceMotion,
  type OverlayExitMotion,
} from "./overlay-motion.js";
import type { OverlayEntrance } from "./overlay-schema.js";
import { DARK_INK } from "./text-ink.js";
import {
  NOTE_LINE_HEIGHT,
  OVERLAY_FONT_ROLES,
  OVERLAY_LINE_HEIGHT,
  OVERLAY_LIST_LINE_HEIGHT,
  OVERLAY_LETTER_SPACING_EM,
  OVERLAY_TITLE_LINE_HEIGHT,
  SEARCH_BAR_ICON_EM,
  SEARCH_BAR_PADDING_EM,
  estimateTextWidth,
  formatOverlayNumber,
  LIST_CHIP_COVERED_OPACITY,
  getChipCoveredTimes,
  getChipParts,
  getChipTickPoints,
  CHECKLIST_BOX_EM,
  CHECKLIST_FILL_SECONDS,
  CHECKLIST_TICK_LEAD,
  CHECKLIST_TICK_SECONDS,
  CHECKLIST_TICK_STROKE,
  getChecklistLayout,
  getStickerIconPolygons,
  STICKER_RING_SHARE,
  getProgressParts,
  PROGRESS_FILL,
  getObjectBoxArm,
  getObjectBoxAt,
  getObjectBoxBrackets,
  getObjectBoxOpacity,
  OBJECT_BOX_BRACKET,
  COUNTER_UNIT_GAP_EM,
  getCounterCard,
  getDrawnOverlayCard,
  getKeywordMarkBlock,
  getSideTextLayout,
  KEYWORD_EDGE_EM,
  MARK_PADDING_EM,
  MARK_RADIUS_EM,
  getListCardsByItem,
  getListItemTimes,
  getListStops,
  getNoteCentre,
  getNoteColors,
  getNotePaperPoints,
  getNoteTextBox,
  getNoteTickPoints,
  getNoteWordsByLine,
  getOverlayPadding,
  getPlaceCardPinRow,
  getPlaceCardPinSize,
  getSideTextLines,
  getTitleContentBox,
  getHookPlaceGap,
  type OverlayBox,
  type OverlayFontRole,
  type OverlayPoint,
  type OverlayTextMeasure,
  type ResolvedOverlay,
  type SideTextLayout,
  isPictureOverlay,
  type DrawnOverlay,
} from "./overlays.js";

/**
 * The draft's overlays as ASS (issue #1200): the same places and times as the render, simplified. Text overlays are
 * drawn rounded cards of the brand's background, fitted to their text, with the text in its foreground; an
 * arrow is a straight shaft and head in the accent; a highlight the accent's outline round its rectangle; a pin and a
 * magnifier are drawings in the accent. A typed text shows letter by letter (the rest transparent, so its card keeps
 * its size), a counter shows its value in every frame, a slide moves up into place. A `punch_in` is drawn
 * by the picture's zoom (`buildPictureFilters`), not here. They sit on layers 3 and 4, over the captions' 0 to 2.
 */

/** An arrow's or a highlight's stroke and the arrow head's length, in px of a 1080 px wide frame (as the render). */
const STROKE_WIDTH = 10;
const ARROW_HEAD = 46;
const FADE_IN_MS = 150;
const FADE_OUT_MS = 250;
/** How long a covered chip's tick takes to draw in, in seconds. */
const CHIP_TICK_SECONDS = 0.3;
const FADE = `\\fad(${FADE_IN_MS},${FADE_OUT_MS})`;
/** How far a slide starts below its place, in px of a 1080 px wide frame, and how long it takes. */
const SLIDE_PX = 28;
const SLIDE_MS = 300;
/** A transparent primary colour: the typed text not shown yet. */
const HIDDEN = "{\\1a&HFF&}";

const r0 = (value: number): number => Math.round(value);
const r3 = (value: number): number => Math.round(value * 1000) / 1000 || 0;

/** An ASS colour for an override tag (`&HBBGGRR&`). */
const toTagColor = (hex: string): string => `${toAssColor(hex).replace(/^&H../, "&H")}&`;

/** The two styles the overlays use: `OverlayShape` (drawings: cards, marks, pins) and `OverlayPlain` (text over them). */
export function getDraftOverlayStyles(family: string, colors: OverlayColors): string[] {
  const text = toAssColor(colors.foreground);
  const accent = toAssColor(colors.accent);
  return [
    `Style: OverlayShape,${family},48,${accent},${accent},${accent},${accent},0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
    `Style: OverlayPlain,${family},48,${text},${text},${text},${text},-1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`,
  ];
}

/** An ASS time: `H:MM:SS.cc`. */
function toAssTime(seconds: number): string {
  const centiseconds = Math.max(0, Math.round(seconds * 100));
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${Math.floor(centiseconds / 360000)}:${pad(Math.floor((centiseconds % 360000) / 6000))}:${pad(Math.floor((centiseconds % 6000) / 100))}.${pad(centiseconds % 100)}`;
}

/** Overlay text as ASS dialogue: braces and backslashes would read as tags. */
function toAssText(text: string): string {
  return text.replace(/\\/g, "/").replace(/\{/g, "(").replace(/\}/g, ")").replace(/\s+/g, " ").trim();
}

/** A straight arrow from `from` to `to` as an ASS drawing: the shaft's quad and the head's triangle. */
export function getArrowDrawing(from: OverlayPoint, to: OverlayPoint, scale: number): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const u = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const n = { x: -u.y, y: u.x };
  const half = (STROKE_WIDTH * scale) / 2;
  const head = ARROW_HEAD * scale;
  const base = { x: to.x - u.x * head, y: to.y - u.y * head };
  const p = (x: number, y: number) => `${r0(x)} ${r0(y)}`;
  const shaft = `m ${p(from.x + n.x * half, from.y + n.y * half)} l ${p(base.x + n.x * half, base.y + n.y * half)} ${p(base.x - n.x * half, base.y - n.y * half)} ${p(from.x - n.x * half, from.y - n.y * half)}`;
  const wing = head * 0.6;
  const tip = `m ${p(to.x, to.y)} l ${p(base.x + n.x * wing, base.y + n.y * wing)} ${p(base.x - n.x * wing, base.y - n.y * wing)}`;
  return `${shaft} ${tip}`;
}

/** A rounded rectangle as an ASS drawing: straight sides and quarter-circle corners of radius `radius` (bezier). */
export function getRoundedRectDrawing(box: { left: number; top: number; width: number; height: number }, radius: number): string {
  const r = Math.min(radius, box.width / 2, box.height / 2);
  const k = r * 0.4477; // 1 - 0.5523, the bezier handle of a quarter circle
  const [x0, y0, x1, y1] = [box.left, box.top, box.left + box.width, box.top + box.height];
  const p = (x: number, y: number) => `${r0(x)} ${r0(y)}`;
  return [
    `m ${p(x0 + r, y0)} l ${p(x1 - r, y0)}`,
    `b ${p(x1 - k, y0)} ${p(x1, y0 + k)} ${p(x1, y0 + r)} l ${p(x1, y1 - r)}`,
    `b ${p(x1, y1 - k)} ${p(x1 - k, y1)} ${p(x1 - r, y1)} l ${p(x0 + r, y1)}`,
    `b ${p(x0 + k, y1)} ${p(x0, y1 - k)} ${p(x0, y1 - r)} l ${p(x0, y0 + r)}`,
    `b ${p(x0, y0 + k)} ${p(x0 + k, y0)} ${p(x0 + r, y0)}`,
  ].join(" ");
}

/** A circle as an ASS drawing (four bezier quarters), clockwise, or the other way round to cut a hole. */
function getCircleDrawing(center: OverlayPoint, radius: number, isReversed = false): string {
  const k = radius * 0.5523;
  const p = (x: number, y: number) => `${r0(center.x + x)} ${r0(center.y + y)}`;
  const turn = isReversed ? -1 : 1;
  return `m ${p(0, -radius)} b ${p(turn * k, -radius)} ${p(turn * radius, -k)} ${p(turn * radius, 0)} b ${p(turn * radius, k)} ${p(turn * k, radius)} ${p(0, radius)} b ${p(-turn * k, radius)} ${p(-turn * radius, k)} ${p(-turn * radius, 0)} b ${p(-turn * radius, -k)} ${p(-turn * k, -radius)} ${p(0, -radius)}`;
}

/** A map pin `size` px tall with its top left at `at`: a drop, its hole cut by drawing it the other way round. */
export function getPinDrawing(at: OverlayPoint, size: number): string {
  const s = size / 24;
  const p = (x: number, y: number) => `${r0(at.x + x * s)} ${r0(at.y + y * s)}`;
  const drop = `m ${p(12, 22.5)} b ${p(9, 19)} ${p(4.25, 13.5)} ${p(4.25, 9.1)} b ${p(4.25, 4.9)} ${p(7.7, 1.5)} ${p(12, 1.5)} b ${p(16.3, 1.5)} ${p(19.75, 4.9)} ${p(19.75, 9.1)} b ${p(19.75, 13.5)} ${p(15, 19)} ${p(12, 22.5)}`;
  const hole = `m ${p(12, 6.1)} b ${p(10.3, 6.1)} ${p(9, 7.4)} ${p(9, 9.1)} b ${p(9, 10.8)} ${p(10.3, 12.1)} ${p(12, 12.1)} b ${p(13.7, 12.1)} ${p(15, 10.8)} ${p(15, 9.1)} b ${p(15, 7.4)} ${p(13.7, 6.1)} ${p(12, 6.1)}`;
  return `${drop} ${hole}`;
}

/** A magnifier `size` px wide with its top left at `at`: a ring and a handle. */
export function getGlassDrawing(at: OverlayPoint, size: number): string {
  const s = size / 24;
  const center = { x: at.x + 10 * s, y: at.y + 10 * s };
  const ring = `${getCircleDrawing(center, 7.9 * s)} ${getCircleDrawing(center, 5.3 * s, true)}`;
  const half = 1.3 * s;
  const p = (x: number, y: number) => `${r0(at.x + x * s)} ${r0(at.y + y * s)}`;
  const handle = `m ${p(15 - half, 15 + half)} l ${p(15 + half, 15 - half)} ${p(21 + half, 21 - half)} ${p(21 - half, 21 + half)}`;
  return `${ring} ${handle}`;
}

/** The font an overlay's text is drawn in: the body font (the styles' own) or an overlay role's. */
export type DraftFontRole = "body" | OverlayFontRole;

/** A character that stands for a line break in an overlay's text until it is written as ASS (`\\N`): one character, as the space it replaces. */
const LINE_BREAK = "\uE000";

interface DraftContext {
  brand: OverlayColors;
  scale: number;
  locale: string;
  /** The font family per role, when it is not the styles' own. */
  fonts: Partial<Record<OverlayFontRole, string>>;
  /** The ASS size of a CSS px size in the font of `role` (`body`: the styles' own font, which a role without its own family draws in). */
  toAssSize: (role: DraftFontRole, cssPx: number) => number;
  /** A line's width in CSS px in the font of `role`, its letters spaced `spacingEm` (the render's `letter-spacing`). */
  measure: (role: DraftFontRole, text: string, cssPx: number, spacingEm: number) => number;
  /** The `\\fsp` tag that spaces letters `spacingEm` at a CSS size as the render does; empty without the draft's fonts (as before). */
  spacing: (spacingEm: number, cssPx: number) => string;
  /** The brand's style: the cards' radius, shadow and border; absent: each kind's own corner, no shadow, no border. */
  style?: BrandStyle;
  /**
   * With the draft's fonts: the render's measure, so side texts, counters and highlight marks are laid out as the
   * render lays them out (`getSideTextLayout`, `getCounterCard`); absent: the estimated cards of before.
   */
  layout?: OverlayTextMeasure;
  /** The content area (ascent, descent in ems) of the font of `role`, as a browser sizes an inline box. */
  contentArea: (role: DraftFontRole) => { ascentEm: number; descentEm: number };
  /**
   * How far a line of `role` placed by its top moves so its baseline stands where the render's does in a line box of
   * `lineHeightEm` (`getDraftLineShift`), in px; 0 without the draft's fonts (as before).
   */
  lineShift: (role: DraftFontRole, cssPx: number, lineHeightEm: number) => number;
  /** The same for a line placed by its middle (`getDraftMiddleShift`); 0 without the draft's fonts. */
  middleShift: (role: DraftFontRole, cssPx: number) => number;
}

/**
 * A card's corner in px: its own token, else the brand style's (a search bar stays a pill unless it names its own),
 * else `own` (the kind's look before the style).
 */
export function getDraftCardRadius(overlay: { kind: string; cornerRadius?: CornerRadius | null }, box: { height: number }, context: Pick<DraftContext, "style" | "scale">, own: number): number {
  const token = overlay.cornerRadius ?? (context.style === undefined ? null : overlay.kind === "search_bar" ? "pill" : context.style.cornerRadius);
  return token === null ? own : getCornerRadiusPx(token, box.height, context.scale);
}

/** One stretch of an overlay's text: what shows from `from` to `to`, and its tags. */
interface TextStep {
  from: number;
  to: number;
  text: string;
}

/** How one overlay moves in the draft: its entrance and exit (`overlay-motion.ts`) and the card they scale about and wipe over. */
interface DraftMotion {
  /** The entrance it shows (the kind's own already chosen when the overlay names none). */
  name: OverlayEntrance;
  entrance: OverlayEntranceMotion;
  exit: OverlayExitMotion;
  /** The card a pop scales about and a wipe reveals. */
  card: OverlayBox;
  /** The frame's width / 1080. */
  scale: number;
  isSnappy: boolean;
  /** Whether the card's entrance moves it (slide, rise, pop): then no part moves on the way out, so they stay together. */
  isCardMoved: boolean;
}

/** An overlay's draft motion with its entrance `name` (already the kind's own when it names none). */
function getDraftMotion(overlay: DrawnOverlay, name: OverlayEntrance, card: OverlayBox, context: DraftContext): DraftMotion {
  const easing = overlay.easing ?? "smooth";
  const frame = { width: 1080 * context.scale, height: 1920 * context.scale };
  return {
    name,
    entrance: getEntranceMotion(name, easing, frame),
    exit: getExitMotion({ exit: overlay.exit ?? "auto", entrance: overlay.entrance, easing, frame }),
    card,
    scale: context.scale,
    isSnappy: easing === "snappy",
    isCardMoved: name === "slide" || name === "rise" || name === "pop",
  };
}

/** The same motion entering by a plain fade: a part that comes in after its card (a delayed subtitle, a staggered point). */
function withFadeEntrance(motion: DraftMotion): DraftMotion {
  return { ...motion, name: "fade", entrance: getEntranceMotion("fade", "smooth", { width: 1080, height: 1920 }) };
}

/** Which part of an overlay an event draws: its card (and drawings on it), its text, or a wipe's accent panel. */
type DraftPart = "card" | "text";

/** The rectangle a wipe clips to, round the card with room for its shadow and border. */
function getWipeClip(motion: DraftMotion): { x0: number; y0: number; x1: number; y1: number } {
  const room = 24 * motion.scale;
  const { card } = motion;
  return { x0: r0(card.left - room / 4), y0: r0(card.top - room), x1: r0(card.left + card.width + room / 4), y1: r0(card.top + card.height + room) };
}

const toClip = (box: { x0: number; y0: number; x1: number; y1: number }): string => `\\clip(${box.x0},${box.y0},${box.x1},${box.y1})`;

type ClipBox = { x0: number; y0: number; x1: number; y1: number };

/**
 * A clip moving from `from` to `to` between `fromMs` and `toMs` of its event along the render's `ease`: one `\\t` per
 * render frame (libass interpolates each straight), so the draft's clip stands where the render's does in every frame.
 */
export function getEasedClipTags(from: ClipBox, to: ClipBox, input: { fromMs: number; toMs: number; ease: OverlayEase }): string {
  const frames = Math.max(1, Math.round(((input.toMs - input.fromMs) / 1000) * FOOTAGE_FPS));
  const at = (share: number): ClipBox => ({
    x0: r0(from.x0 + (to.x0 - from.x0) * share),
    y0: r0(from.y0 + (to.y0 - from.y0) * share),
    x1: r0(from.x1 + (to.x1 - from.x1) * share),
    y1: r0(from.y1 + (to.y1 - from.y1) * share),
  });
  const ms = (frame: number) => Math.round(input.fromMs + ((input.toMs - input.fromMs) * frame) / frames);
  return Array.from({ length: frames }, (_unused, index) => `\\t(${ms(index)},${ms(index + 1)},${toClip(index + 1 === frames ? to : at(OVERLAY_EASES[input.ease]((index + 1) / frames)))})`).join("");
}
const toMs = (seconds: number): number => Math.max(0, Math.round(seconds * 1000));

/**
 * The position and motion tags of one event of a run: the first takes the entrance (a fade, a slide or a rise moving up
 * into place, a pop growing about the card's middle, a wipe's clip), the last the exit (a fade, a move down, a wipe
 * off to the right). libass scales about an event's position, so a pop moves the position with the scale (both linear)
 * to keep the card's middle still. `pos` is the event's position, (0, 0) for a drawing.
 */
function getMotionTags(motion: DraftMotion, input: { isFirst: boolean; isLast: boolean; pos: OverlayPoint; ms: number; part: DraftPart }): { position: string; rest: string } {
  const { entrance, exit } = motion;
  const { pos, ms } = input;
  let move: string | null = null;
  const tags: string[] = [];
  let fadeIn = 0;
  if (input.isFirst && entrance.kind === "tween") {
    const enterMs = toMs(entrance.seconds);
    fadeIn = motion.name === "fade" || motion.name === "slide" || motion.name === "type" ? FADE_IN_MS : r0(enterMs * 0.7);
    if (motion.name === "slide") move = `\\move(${r0(pos.x)},${r0(pos.y + SLIDE_PX * motion.scale)},${r0(pos.x)},${r0(pos.y)},0,${SLIDE_MS})`;
    if (entrance.from.y > 0 && motion.name !== "slide") move = `\\move(${r0(pos.x)},${r0(pos.y + entrance.from.y)},${r0(pos.x)},${r0(pos.y)},0,${enterMs})`;
    if (entrance.from.scale < 1) {
      const s = entrance.from.scale;
      const centre = { x: motion.card.left + motion.card.width / 2, y: motion.card.top + motion.card.height / 2 };
      move = `\\move(${r0(centre.x + s * (pos.x - centre.x))},${r0(centre.y + s * (pos.y - centre.y))},${r0(pos.x)},${r0(pos.y)},0,${enterMs})`;
      const percent = Math.round(s * 100);
      tags.push(`\\fscx${percent}\\fscy${percent}\\t(0,${enterMs},\\fscx100\\fscy100)`);
    }
  }
  const clip = getWipeClip(motion);
  if (input.isFirst && entrance.kind === "wipe") {
    const halves = getWipeHalves(entrance.seconds);
    const [grow, reveal] = [toMs(halves.grow), toMs(halves.reveal)];
    const closed = { ...clip, x1: clip.x0 };
    const half = input.part === "card" ? { fromMs: 0, toMs: grow } : { fromMs: grow, toMs: grow + reveal };
    tags.push(`${toClip(closed)}${getEasedClipTags(closed, clip, { ...half, ease: entrance.ease })}`);
  }
  let fadeOut = 0;
  if (input.isLast && exit.kind !== "none") {
    if (exit.kind === "wipe") {
      const exitMs = toMs(exit.seconds);
      if (!(input.isFirst && entrance.kind === "wipe")) tags.push(toClip(clip));
      tags.push(getEasedClipTags(clip, { ...clip, x0: clip.x1 }, { fromMs: Math.max(0, ms - exitMs), toMs: ms, ease: exit.ease }));
    } else {
      fadeOut = motion.isSnappy ? r0(FADE_OUT_MS * 0.7) : FADE_OUT_MS;
      if (exit.kind === "tween" && exit.from.y > 0 && !motion.isCardMoved) {
        const exitMs = toMs(exit.seconds);
        move = `\\move(${r0(pos.x)},${r0(pos.y)},${r0(pos.x)},${r0(pos.y + exit.from.y)},${Math.max(0, ms - exitMs)},${ms})`;
      }
    }
  }
  const fade = fadeIn === 0 && fadeOut === 0 ? "" : `\\fad(${fadeIn},${fadeOut})`;
  return { position: move ?? `\\pos(${r0(pos.x)},${r0(pos.y)})`, rest: `${fade}${tags.join("")}` };
}

/** A blur entrance's and exit's tags for an event whose own blur is `own`: from blurred to its own, from its own to blurred. */
function getBlurTags(motion: DraftMotion, input: { isFirst: boolean; isLast: boolean; ms: number }, own: number): string {
  const tags: string[] = [];
  if (input.isFirst && motion.entrance.kind === "tween" && motion.entrance.from.blur > 0) {
    tags.push(`\\blur${Math.max(own, r0(motion.entrance.from.blur / 2))}\\t(0,${toMs(motion.entrance.seconds)},\\blur${own})`);
  }
  if (input.isLast && motion.exit.kind === "tween" && motion.exit.from.blur > 0) {
    const exitMs = toMs(motion.exit.seconds);
    tags.push(`\\t(${Math.max(0, input.ms - exitMs)},${input.ms},\\blur${Math.max(own, r0(motion.exit.from.blur / 2))})`);
  }
  return tags.join("");
}

/** Text events for a run of steps, positioned at `pos` with `tags`, the entrance on the first and the exit on the last. */
function getTextEvents(input: { layer: number; style: string; pos: OverlayPoint; tags: string; steps: TextStep[]; motion: DraftMotion }): string[] {
  return input.steps.map((step, index) => {
    const at = { isFirst: index === 0, isLast: index === input.steps.length - 1, ms: toMs(step.to - step.from) };
    const { position, rest } = getMotionTags(input.motion, { ...at, pos: input.pos, part: "text" });
    return `Dialogue: ${input.layer},${toAssTime(step.from)},${toAssTime(step.to)},${input.style},,0,0,0,,{${input.tags}${position}${rest}${getBlurTags(input.motion, at, 0)}}${step.text}`;
  });
}

/**
 * The steps of a text that types in letter by letter, or one step showing it all. Text anchored at its start (left or
 * right aligned) keeps the rest transparent so it types in place; centred text (`isCentred`) shows only what is typed,
 * so the typed part stays centred in its card while the card keeps the whole text's width (RV-131 of an adopting app:
 * the typed start sat left of an empty card).
 */
function getTypedSteps(text: string, span: { start: number; end: number }, typing: number | null, isCentred = false): TextStep[] {
  const clean = toAssText(text);
  if (typing === null || clean.length === 0) return [{ from: span.start, to: span.end, text: clean }];
  const chars = [...clean];
  const times = getTypingTimes(span.start, clean, typing).map((time) => Math.min(time, span.end));
  const steps: TextStep[] = isCentred ? [] : [{ from: span.start, to: times[0] as number, text: `${HIDDEN}${clean}` }];
  times.forEach((time, index) => {
    const shown = chars.slice(0, index + 1).join("");
    const rest = chars.slice(index + 1).join("");
    steps.push({ from: time, to: times[index + 1] ?? span.end, text: rest.length === 0 || isCentred ? shown.trimEnd() : `${shown}${HIDDEN}${rest}` });
  });
  return steps.filter((step) => step.to > step.from && step.text.length > 0);
}

/** The colour and font override tags of an overlay's text: only what differs from the style. */
function getTextTags(overlay: ResolvedOverlay, colors: OverlayColors, context: DraftContext, role: OverlayFontRole): string {
  if (isPictureOverlay(overlay)) return "";
  const own = overlay.colors;
  const font = context.fonts[role];
  return [
    font === undefined ? "" : `\\fn${font}`,
    own.text === undefined ? "" : `\\1c${toTagColor(colors.foreground)}`,
  ].join("");
}

/** A card's own corner without a brand style: the render's `.ov-card` (0.42 em), a search bar's full pill. */
function getOwnCardRadius(overlay: Pick<ResolvedOverlay, "kind">, box: { height: number }, fontSize: number): number {
  return overlay.kind === "search_bar" ? box.height / 2 : fontSize * 0.42;
}

/**
 * A card's drawn box on layer 3 with the overlay's motion: one fill without a brand style, else the style's shadow,
 * fill and border (`getDraftBoxEvents`), at the brand style's corner or the overlay's own (`getDraftCardRadius`); a
 * wipe's accent panel over it.
 */
function getCardShapeEvents(
  overlay: DrawnOverlay,
  box: OverlayBox,
  fontSize: number,
  colors: { background: string; accent: string },
  motion: DraftMotion,
  context: DraftContext,
  span: ShapeSpan = { start: overlay.start, end: overlay.end, isFirst: true, isLast: true },
): string[] {
  const radius = getDraftCardRadius(overlay, box, context, getOwnCardRadius(overlay, box, fontSize));
  const drawing = getRoundedRectDrawing(box, radius);
  const panel = span.isFirst ? getWipePanelEvent(span, drawing, colors.accent, motion) : [];
  if (context.style === undefined) return [getShapeEvent(span, drawing, colors.background, motion, 3, span), ...panel];
  const at = { isFirst: span.isFirst, isLast: span.isLast, ms: toMs(span.end - span.start) };
  const { position, rest } = getMotionTags(motion, { ...at, pos: { x: 0, y: 0 }, part: "card" });
  const events = getDraftBoxEvents({
    layer: 3,
    at: `${toAssTime(span.start)},${toAssTime(span.end)}`,
    styleName: "OverlayShape",
    box,
    radius,
    color: colors.background,
    accent: colors.accent,
    style: context.style,
    scale: context.scale,
    motion: `${position.startsWith("\\move") ? position : ""}${rest}`,
    blurTags: (own) => getBlurTags(motion, at, own),
  });
  return [...events, ...panel];
}

/** A wipe's accent panel: it grows over the card from the left, then slides off to the right, revealing the card and its text. */
function getWipePanelEvent(overlay: Pick<ResolvedOverlay, "start">, drawing: string, accent: string, motion: DraftMotion): string[] {
  if (motion.entrance.kind !== "wipe") return [];
  const halves = getWipeHalves(motion.entrance.seconds);
  const [grow, reveal] = [toMs(halves.grow), toMs(halves.reveal)];
  const clip = getWipeClip(motion);
  const ease = motion.entrance.ease;
  const closed = { ...clip, x1: clip.x0 };
  const tags = `${toClip(closed)}${getEasedClipTags(closed, clip, { fromMs: 0, toMs: grow, ease })}${getEasedClipTags(clip, { ...clip, x0: clip.x1 }, { fromMs: grow, toMs: grow + reveal, ease })}`;
  return [`Dialogue: 3,${toAssTime(overlay.start)},${toAssTime(overlay.start + motion.entrance.seconds)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${tags}\\1c${toTagColor(accent)}\\p1}${drawing}{\\p0}`];
}

/** The same motion with no entrance of its own: a part whose letters or words come in by themselves. */
function getPlainMotion(motion: DraftMotion): DraftMotion {
  return { ...motion, name: "none", entrance: { kind: "none" } };
}

/**
 * A dropped text as one line of ASS: each letter transparent until its second (`times`, from `getDropLetterTimes`),
 * then fading in over half a fall (`getDropFallSeconds` at its own pace, `speed`). libass moves whole events only, so the draft shows the letters arriving on their
 * times without the fall the render draws.
 */
export function getDropText(text: string, times: readonly number[], eventStart: number, speed?: number): string {
  const fade = toMs(getDropFallSeconds(speed) / 2);
  return [...toAssText(text)]
    .map((char, index) => {
      if (char.trim() === "") return char;
      const from = toMs((times[index] ?? eventStart) - eventStart);
      return `{\\alpha&HFF&\\t(${from},${from + fade},\\alpha&H00&)}${char}`;
    })
    .join("");
}

/**
 * A highlight backdrop's marks under one line of text (`style.backdrop` highlight): a tight rounded box in the card
 * colour, its width the text shown so far (each typed letter widens it, as the render's box grows), anchored where
 * the text is (`x` its left, middle or right edge, `top` its top).
 */
function getBackdropMarkEvents(input: {
  text: string;
  x: number;
  align: "left" | "center" | "right";
  top: number;
  fontSize: number;
  colour: string;
  motion: DraftMotion;
  span: { start: number; end: number };
  typing: number | null;
  /** When the line starts typing, if not at the span's start (a second line of a title). */
  typeFrom?: number;
  /**
   * The render's measure of a line in the text's font and its content area: the mark is the text's width and its
   * content area tall, centred in a line `lineHeight` tall from `top` (an inline box's background); absent: the
   * estimated width and the whole line's height.
   */
  measured?: { measure: (text: string) => number; contentArea: { ascentEm: number; descentEm: number }; lineHeight: number };
}): string[] {
  const { fontSize, span, measured } = input;
  const pad = { x: fontSize * MARK_PADDING_EM.x, y: fontSize * MARK_PADDING_EM.y };
  const content = measured === undefined ? fontSize * OVERLAY_LINE_HEIGHT : fontSize * (measured.contentArea.ascentEm + measured.contentArea.descentEm);
  const height = content + 2 * pad.y;
  const top = measured === undefined ? input.top - pad.y : input.top + (fontSize * measured.lineHeight - content) / 2 - pad.y;
  const boxFor = (shown: string): OverlayBox => {
    const width = (measured === undefined ? estimateTextWidth(shown, fontSize) : measured.measure(shown)) + 2 * pad.x;
    const left = input.align === "left" ? input.x - pad.x : input.align === "right" ? input.x + pad.x - width : input.x - width / 2;
    return { left, top, width, height };
  };
  const clean = toAssText(input.text);
  const steps =
    input.typing === null
      ? [{ from: span.start, to: span.end, shown: clean }]
      : getTypingTimes(input.typeFrom ?? span.start, clean, input.typing).map((at, index, times) => ({ from: Math.min(at, span.end), to: Math.min(times[index + 1] ?? span.end, span.end), shown: [...clean].slice(0, index + 1).join("").trimEnd() }));
  const visible = steps.filter((step) => step.to > step.from && step.shown.length > 0);
  return visible.map((step, index) =>
    getShapeEvent({ start: step.from, end: step.to }, getRoundedRectDrawing(boxFor(step.shown), fontSize * MARK_RADIUS_EM), input.colour, input.motion, 3, {
      start: step.from,
      end: step.to,
      isFirst: index === 0,
      isLast: index === visible.length - 1,
    }),
  );
}

/** A keyword's underline: an accent bar under its text, drawn from the left once the keyword is in. */
function getUnderlineEvent(overlay: Extract<ResolvedOverlay, { kind: "keyword" }>, card: OverlayBox, colour: string, motion: DraftMotion): string[] {
  if (overlay.underline !== true) return [];
  const pad = getOverlayPadding(overlay);
  const height = Math.max(2, r0(overlay.fontSize * UNDERLINE_EM.height));
  const bar = { left: card.left + pad.x, top: card.top + card.height - pad.y + r0(overlay.fontSize * UNDERLINE_EM.gap), width: card.width - 2 * pad.x, height };
  const after = motion.entrance.kind === "none" ? 0 : motion.entrance.seconds;
  const from = Math.min(overlay.end, overlay.start + after);
  const drawMs = toMs(UNDERLINE_SECONDS);
  const x0 = r0(bar.left);
  const clip = `\\clip(${x0},${r0(bar.top - 4)},${x0},${r0(bar.top + bar.height + 4)})\\t(0,${drawMs},\\clip(${x0},${r0(bar.top - 4)},${r0(bar.left + bar.width)},${r0(bar.top + bar.height + 4)}))`;
  const fade = motion.exit.kind === "none" ? "" : `\\fad(0,${motion.isSnappy ? r0(FADE_OUT_MS * 0.7) : FADE_OUT_MS})`;
  // Under a wipe off, the bar leaves as the wipe starts: it is not clipped with the card.
  const until = motion.exit.kind === "wipe" ? Math.max(from, overlay.end - motion.exit.seconds) : overlay.end;
  return [`Dialogue: 4,${toAssTime(from)},${toAssTime(until)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${fade}${clip}\\1c${toTagColor(colour)}\\p1}${getRoundedRectDrawing(bar, height / 2)}{\\p0}`];
}

/**
 * A keyword, a lower third or a list: a drawn rounded card fitted to its text (`getDrawnOverlayCard`) on layer 3 and
 * its text on layer 4, inset by the card's padding on its side (a lower third from its foot). A staggered list's points
 * come in one by one; a keyword's underline is drawn once it is in.
 */
function getSideTextEvents(overlay: Extract<ResolvedOverlay, { kind: "keyword" | "lower_third" | "list" }>, context: DraftContext): string[] {
  if (overlay.kind === "list") return getListEvents(overlay, context);
  if (context.layout !== undefined) return getLaidOutSideTextEvents(overlay, context, context.layout);
  const colors = getOverlayColors(overlay, context.brand);
  const { fontSize, side } = overlay;
  // A side text always has a card: only a punch_in has none.
  const card = getDrawnOverlayCard(overlay) as OverlayBox;
  const { x: padX, y: padY } = getOverlayPadding(overlay);
  const isCentred = overlay.kind === "keyword" && overlay.isCentred === true;
  const role = OVERLAY_FONT_ROLES[overlay.kind];
  // The render's card wraps its text inside the box (`max-width: 100%`): the same breaks, by the font's own widths.
  const wrapped = getWrappedText(overlay.text, overlay.box.width - 2 * padX, fontSize, (line, size) => context.measure(role, line, size, OVERLAY_LETTER_SPACING_EM.card));
  // A wrapped card fills its box and its lines start at its left on either side, as the render's do (`text-align` start).
  const isWrapped = wrapped.includes(LINE_BREAK);
  const isRight = !isCentred && side === "right" && !isWrapped;
  const x = isCentred ? card.left + card.width / 2 : isRight ? card.left + card.width - padX : (isWrapped ? overlay.box.left : card.left) + padX;
  const isFoot = overlay.kind === "lower_third";
  const y = isFoot ? card.top + card.height - padY : card.top + padY;
  // \an: 7 top left, 8 top centre, 9 top right, 1 bottom left, 3 bottom right.
  const align = isFoot ? (isRight ? 3 : 1) : isCentred ? 8 : isRight ? 9 : 7;
  const motion = getDraftMotion(overlay, overlay.entrance === null || overlay.entrance === "type" ? "fade" : overlay.entrance, card, context);
  const span = { start: overlay.start, end: overlay.end };
  const tags = `\\an${align}\\fs${context.toAssSize(role, fontSize)}${context.spacing(OVERLAY_LETTER_SPACING_EM.card, fontSize)}${getTextTags(overlay, colors, context, role)}`;
  const text = (pos: OverlayPoint, steps: TextStep[], own = motion) =>
    getTextEvents({ layer: 4, style: "OverlayPlain", pos, tags, steps: steps.map((step) => ({ ...step, text: step.text.replaceAll(LINE_BREAK, "\\N") })), motion: own });
  const isMarked = overlay.kind === "keyword" && overlay.backdrop === "highlight";
  const shape = isMarked
    ? getBackdropMarkEvents({ text: overlay.text, x, align: isCentred ? "center" : isRight ? "right" : "left", top: y, fontSize, colour: colors.background, motion, span, typing: overlay.typing })
    : getCardShapeEvents(overlay, card, fontSize, colors, motion, context);
  if (overlay.entrance === "drop") return [...shape, ...text({ x, y }, [{ from: span.start, to: span.end, text: getDropText(wrapped, getDropLetterTimes(span.start, overlay.text, overlay.dropSpeed), span.start, overlay.dropSpeed) }], getPlainMotion(motion))];
  // A keyword or a lower third types in only when its entrance says so.
  const steps = overlay.entrance === null ? [{ from: span.start, to: span.end, text: toAssText(wrapped) }] : getTypedSteps(wrapped, span, overlay.typing, isCentred);
  return [...shape, ...text({ x, y }, steps), ...(overlay.kind === "keyword" ? getUnderlineEvent(overlay, card, colors.accent, motion) : [])];
}

/**
 * A highlighted keyword's mark as the render draws it (`getKeywordMarkBlock`): one rounded block round its lines;
 * while it types, the block of the letters typed so far, on the lines they take in the whole text.
 */
function getBlockMarkEvents(input: {
  overlay: Extract<ResolvedOverlay, { kind: "keyword" }>;
  layout: SideTextLayout;
  measure: OverlayTextMeasure;
  colour: string;
  motion: DraftMotion;
}): string[] {
  const { overlay, layout } = input;
  const { fontSize } = overlay;
  const blockFor = (lines: readonly string[]): OverlayBox => getKeywordMarkBlock(overlay, layout, lines, input.measure);
  const span = { start: overlay.start, end: overlay.end };
  const text = layout.lines.join(" ");
  const steps =
    overlay.typing === null || overlay.entrance === null || overlay.entrance === "drop"
      ? [{ from: span.start, to: span.end, lines: layout.lines }]
      : getTypingTimes(span.start, text, overlay.typing).map((at, index, times) => {
          // The typed letters stay on the lines they take in the whole text.
          let left = index + 1;
          const lines = layout.lines.map((line) => {
            const shown = [...line].slice(0, Math.max(0, left)).join("").trimEnd();
            left -= [...line].length + 1;
            return shown;
          });
          return { from: Math.min(at, span.end), to: Math.min(times[index + 1] ?? span.end, span.end), lines: lines.filter((line) => line.length > 0) };
        });
  const visible = steps.filter((step) => step.to > step.from && step.lines.length > 0);
  return visible.map((step, index) =>
    getShapeEvent({ start: step.from, end: step.to }, getRoundedRectDrawing(blockFor(step.lines), fontSize * MARK_RADIUS_EM), input.colour, input.motion, 3, {
      start: step.from,
      end: step.to,
      isFirst: index === 0,
      isLast: index === visible.length - 1,
    }),
  );
}

/**
 * A keyword or a lower third laid out as the render lays it out (`getSideTextLayout`): its card as wide and tall as
 * its lines (a keyword with its accent edge, a lower third with its dot), each line its own event one CSS line apart,
 * so libass's own line pitch does not stretch them; a highlighted keyword has one mark per line.
 */
function getLaidOutSideTextEvents(overlay: Extract<ResolvedOverlay, { kind: "keyword" | "lower_third" }>, context: DraftContext, measure: OverlayTextMeasure): string[] {
  const colors = getOverlayColors(overlay, context.brand);
  const { fontSize } = overlay;
  const layout = getSideTextLayout(overlay, measure);
  const { card } = layout;
  const role = OVERLAY_FONT_ROLES[overlay.kind];
  const isCentred = overlay.kind === "keyword" && overlay.isCentred === true;
  const isMarked = overlay.kind === "keyword" && overlay.backdrop === "highlight";
  const motion = getDraftMotion(overlay, overlay.entrance === null || overlay.entrance === "type" ? "fade" : overlay.entrance, card, context);
  const span = { start: overlay.start, end: overlay.end };
  const lineHeight = fontSize * OVERLAY_LINE_HEIGHT;
  const tags = `\\an${isCentred ? 8 : 7}\\fs${context.toAssSize(role, fontSize)}${context.spacing(OVERLAY_LETTER_SPACING_EM.card, fontSize)}${getTextTags(overlay, colors, context, role)}`;
  const edge = overlay.kind === "keyword" && !isMarked ? Math.round(fontSize * KEYWORD_EDGE_EM) : 0;
  const shapes: string[] = [];
  if (isMarked) {
    // The render's highlighted keyword is one block (a flex item): one mark round all its lines, growing as it types.
    shapes.push(...getBlockMarkEvents({ overlay, layout, measure, colour: colors.background, motion }));
  } else {
    const fill = getCardShapeEvents(overlay, { ...card, height: card.height - edge }, fontSize, colors, motion, context);
    // The keyword's accent edge: the whole card in the accent under its fill, which leaves the edge's height at its foot.
    const radius = getDraftCardRadius(overlay, card, context, getOwnCardRadius(overlay, card, fontSize));
    const edgeEvents = edge === 0 || (overlay.kind === "keyword" && overlay.underline === true) ? [] : [getShapeEvent(overlay, getRoundedRectDrawing(card, radius), colors.accent, motion)];
    const under = context.style?.shadow === "soft" ? 1 : 0;
    shapes.push(...fill.slice(0, under), ...edgeEvents, ...fill.slice(under));
  }
  if (layout.dot !== null) {
    // The dot settles in with the card (the render scales it in a little later; the draft shows it with its card).
    shapes.push(getShapeEvent(overlay, getCircleDrawing(layout.dot.centre, layout.dot.radius), colors.accent, motion, 4));
  }
  const text = layout.lines.join(" ");
  const letters = overlay.entrance === "drop" ? getDropLetterTimes(span.start, text, overlay.dropSpeed) : [];
  const isTyped = overlay.entrance !== null && overlay.entrance !== "drop" && overlay.typing !== null;
  let typedBefore = 0;
  const lines = layout.lines.flatMap((line, index) => {
    const pos = { x: layout.textX, y: layout.textTop + index * lineHeight + context.lineShift(role, fontSize, OVERLAY_LINE_HEIGHT) };
    const lineStart = overlay.typing === null ? span.start : span.start + typedBefore / overlay.typing;
    const count = [...line].length;
    const steps =
      overlay.entrance === "drop"
        ? [{ from: span.start, to: span.end, text: getDropText(line, letters.slice(typedBefore, typedBefore + count), span.start, overlay.dropSpeed) }]
        : isTyped
          ? getTypedSteps(line, { start: lineStart, end: span.end }, overlay.typing, isCentred)
          : [{ from: span.start, to: span.end, text: toAssText(line) }];
    typedBefore += count + 1;
    // A left line holds its place transparent from the start, so its first event carries the entrance.
    const held = isTyped && !isCentred ? steps.map((step, at) => (at === 0 ? { ...step, from: span.start } : step)) : steps;
    const own = overlay.entrance === "drop" || (isTyped && isCentred) ? getPlainMotion(motion) : motion;
    return getTextEvents({ layer: 4, style: "OverlayPlain", pos, tags, steps: held, motion: own });
  });
  const underline = overlay.kind === "keyword" ? getUnderlineEvent(overlay, { ...card, height: card.height - edge }, colors.accent, motion) : [];
  return [...shapes, ...lines, ...underline];
}

/** A list's card grows to its next point's size over these seconds, in this many steps along the render's ease. */
const LIST_GROW_SECONDS = 0.35;
const LIST_GROW_STEPS = 3;

/** A clip from a card to the next card it grows to, eased out over the growth (an ASS `\\t` with its acceleration under 1). */
function getGrowClip(from: OverlayBox, to: OverlayBox): string {
  const rect = (box: OverlayBox) => toClip({ x0: r0(box.left), y0: r0(box.top), x1: r0(box.left + box.width), y1: r0(box.top + box.height) });
  return `${rect(from)}\\t(0,${toMs(LIST_GROW_SECONDS)},0.4,${rect(to)})`;
}

/** A box part of the way (`share`, 0 to 1) from `from` to `to`, in whole px. */
function getBoxBetween(from: OverlayBox, to: OverlayBox, share: number): OverlayBox {
  const at = (a: number, b: number) => r0(a + (b - a) * share);
  return { left: at(from.left, to.left), top: at(from.top, to.top), width: at(from.width, to.width), height: at(from.height, to.height) };
}

/**
 * A list's card shapes over time: one card per distinct second its points come in, each easing from the last one's size
 * in `LIST_GROW_STEPS` steps along the render's `power3.out`; the first takes the entrance, the last the exit.
 */
function getStackShapeEvents(overlay: Extract<ResolvedOverlay, { kind: "list" }>, times: readonly number[], colors: OverlayColors, context: DraftContext): string[] {
  const cards = getListCardsByItem(overlay).map((boxes) => boxes[0] as OverlayBox);
  // The card shown from each distinct second: the one fitted to every point in by then.
  const stops = times.flatMap((at, index) => (times[index + 1] === at ? [] : [{ at, card: cards[index] as OverlayBox }]));
  const name = overlay.entrance === null || overlay.entrance === "type" ? "fade" : overlay.entrance;
  const parts = stops.flatMap((stop, index) => {
    const previous = stops[index - 1];
    if (previous === undefined) return [{ start: stop.at, card: stop.card }];
    return Array.from({ length: LIST_GROW_STEPS }, (_step, step) => {
      const share = (step + 1) / LIST_GROW_STEPS;
      return { start: stop.at + (step * LIST_GROW_SECONDS) / LIST_GROW_STEPS, card: step === LIST_GROW_STEPS - 1 ? stop.card : getBoxBetween(previous.card, stop.card, OVERLAY_EASES["power3.out"](share)) };
    });
  });
  const visible = parts.filter((part, index) => part.start < overlay.end && (parts[index + 1]?.start ?? overlay.end) > part.start);
  return visible.flatMap((part, index) => {
    const end = Math.min(overlay.end, visible[index + 1]?.start ?? overlay.end);
    const motion = getDraftMotion(overlay, name, index === 0 ? part.card : (cards[cards.length - 1] as OverlayBox), context);
    return getCardShapeEvents(overlay, part.card, overlay.fontSize, colors, motion, context, { start: part.start, end, isFirst: index === 0, isLast: index === visible.length - 1 });
  });
}

/**
 * A list (RV-144 of an adopting app): a stack, its card coming in with its first point and growing to each next one,
 * its lines centred in the card (a centred stack) or from its side with their bullets; or chips, one card per point in
 * its final place, each entering on its own second. A point after the first fades in from its second.
 */
function getListEvents(overlay: Extract<ResolvedOverlay, { kind: "list" }>, context: DraftContext): string[] {
  if (overlay.ticks !== undefined) return getChecklistEvents(overlay, overlay.ticks, context);
  const colors = getOverlayColors(overlay, context.brand);
  const { fontSize } = overlay;
  const pad = getOverlayPadding(overlay);
  const times = getListItemTimes(overlay);
  const name = overlay.entrance === null || overlay.entrance === "type" ? "fade" : overlay.entrance;
  const textTags = getTextTags(overlay, colors, context, OVERLAY_FONT_ROLES.list);
  const lines = getSideTextLines(overlay);
  const shift = context.lineShift(OVERLAY_FONT_ROLES.list, fontSize, OVERLAY_LINE_HEIGHT);
  const write = (at: OverlayPoint, align: number, steps: TextStep[], motion: DraftMotion, clip = "") =>
    getTextEvents({ layer: 4, style: "OverlayPlain", pos: { x: at.x, y: at.y + shift }, tags: `\\an${align}\\fs${context.toAssSize(OVERLAY_FONT_ROLES.list, fontSize)}${context.spacing(OVERLAY_LETTER_SPACING_EM.card, fontSize)}${textTags}${clip}`, steps, motion });
  if (overlay.chips !== undefined) {
    const covered = getChipCoveredTimes(overlay);
    return overlay.chips.flatMap((_chip, index) => {
      const until = covered[index] ?? null;
      const text = toAssText(lines[index] as string);
      // The point leads until the next one is in, then steps back (fainter), as a countdown does (RV-181).
      const fainter = `{\\1a${toAssAlpha(LIST_CHIP_COVERED_OPACITY)}}`;
      // The chip's places over time: it slides aside as each later point comes in, so the row stays on the axis (RV-185).
      const places = getChipPlaces(overlay, index);
      return places.flatMap((place, part) => {
        const span = { start: place.start, end: place.end, isFirst: part === 0, isLast: part === places.length - 1 };
        const motion = getPartMotion(getDraftMotion(overlay, name, place.box, context), span);
        const parts = getChipParts(place.box, overlay);
        const steps = [
          { from: place.start, to: until === null ? place.end : Math.min(place.end, until), text },
          { from: until === null ? place.end : Math.max(place.start, until), to: place.end, text: `${fainter}${text}` },
        ].filter((step) => step.to > step.from);
        return [
          ...getCardShapeEvents(overlay, place.box, fontSize, colors, motion, context, span),
          ...write({ x: parts.textX, y: place.box.top + pad.y }, 8, steps, motion),
          ...getChipBadgeEvents({ index, span, until, parts, colors, motion, toAssSize: (cssPx) => context.toAssSize("body", cssPx) }),
        ];
      });
    });
  }
  // The text sits on the whole list's card: centred on its axis, or from its side.
  const card = getDrawnOverlayCard(overlay) as OverlayBox;
  const isCentred = overlay.isCentred === true;
  const isRight = !isCentred && overlay.side === "right";
  const x = isCentred ? card.left + card.width / 2 : isRight ? card.left + card.width - pad.x : card.left + pad.x;
  const align = isCentred ? 8 : isRight ? 9 : 7;
  // One event per point, on the render's line height (libass's own line spacing is tighter).
  const step = fontSize * OVERLAY_LIST_LINE_HEIGHT;
  const lead = (step - fontSize * OVERLAY_LINE_HEIGHT) / 2;
  const motion = getDraftMotion(overlay, name, card, context);
  const cards = getListCardsByItem(overlay).map((boxes) => boxes[0] as OverlayBox);
  return [
    ...getStackShapeEvents(overlay, times, colors, context),
    ...lines.flatMap((line, index) => {
      const from = times[index] as number;
      const pos = { x, y: card.top + pad.y + lead + index * step };
      if (from <= overlay.start) return write(pos, align, [{ from, to: overlay.end, text: toAssText(line) }], motion);
      // A later point shows only inside its card as the card grows to it, as the render's card clips it (a wipe's exit clips on its own).
      const previous = cards[times.findIndex((at) => at === from) - 1] as OverlayBox;
      const clip = motion.exit.kind === "wipe" ? "" : getGrowClip(previous, cards[index] as OverlayBox);
      return write(pos, align, [{ from, to: overlay.end, text: toAssText(line) }], withFadeEntrance(motion), clip);
    }),
  ];
}

/** A drawing's outline only, `stroke` px wide, in `colour` (libass grows a drawing's border outwards): its fill clear. */
function getOutlineEvent(overlay: Pick<ResolvedOverlay, "start" | "end">, drawing: string, input: { colour: string; stroke: number; motion: DraftMotion; layer: number }): string {
  const at = { isFirst: true, isLast: true, ms: toMs(overlay.end - overlay.start) };
  const { position, rest } = getMotionTags(input.motion, { ...at, pos: { x: 0, y: 0 }, part: "card" });
  return `Dialogue: ${input.layer},${toAssTime(overlay.start)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7${position}${rest}\\1a&HFF&\\3c${toTagColor(input.colour)}\\bord${r3(input.stroke)}\\p1}${drawing}{\\p0}`;
}

/** A part drawn in from `start` (a filled box, a drawn tick) that keeps to its overlay's way out: a fade unless it leaves with none. */
function getExitFade(motion: DraftMotion, fadeInMs = 0): string {
  const out = motion.exit.kind === "none" ? 0 : motion.isSnappy ? r0(FADE_OUT_MS * 0.7) : FADE_OUT_MS;
  return fadeInMs === 0 && out === 0 ? "" : `\\fad(${fadeInMs},${out})`;
}

/**
 * A checklist (`getChecklistLayout`): its card with every point from its start, each point's box outlined in the accent
 * (layer 4); from its tick the box fills with the accent (layer 5, over `CHECKLIST_FILL_SECONDS`) and its tick draws in
 * from the left in the card's colour (layer 6), as a chip's tick does.
 */
function getChecklistEvents(overlay: Extract<ResolvedOverlay, { kind: "list" }>, ticks: readonly number[], context: DraftContext): string[] {
  const colors = getOverlayColors(overlay, context.brand);
  const { fontSize } = overlay;
  const { card, rows } = getChecklistLayout(overlay);
  const name = overlay.entrance === null || overlay.entrance === "type" ? "fade" : overlay.entrance;
  const motion = getDraftMotion(overlay, name, card, context);
  const stroke = fontSize * CHECKLIST_BOX_EM.stroke;
  const radius = fontSize * CHECKLIST_BOX_EM.radius;
  const step = fontSize * OVERLAY_LIST_LINE_HEIGHT;
  const lead = (step - fontSize * OVERLAY_LINE_HEIGHT) / 2;
  const shift = context.lineShift(OVERLAY_FONT_ROLES.list, fontSize, OVERLAY_LINE_HEIGHT);
  const tags = `\\an7\\fs${context.toAssSize(OVERLAY_FONT_ROLES.list, fontSize)}${context.spacing(OVERLAY_LETTER_SPACING_EM.card, fontSize)}${getTextTags(overlay, colors, context, OVERLAY_FONT_ROLES.list)}`;
  const events = getCardShapeEvents(overlay, card, fontSize, colors, motion, context);
  rows.forEach((row, index) => {
    const { box } = row;
    // The outline inside the box, as the render's border is: the shape inset by the stroke, bordered outwards by it.
    const inset = { left: box.left + stroke, top: box.top + stroke, width: box.width - 2 * stroke, height: box.height - 2 * stroke };
    events.push(getOutlineEvent(overlay, getRoundedRectDrawing(inset, Math.max(0, radius - stroke)), { colour: colors.accent, stroke, motion, layer: 4 }));
    events.push(...getTextEvents({ layer: 4, style: "OverlayPlain", pos: { x: row.textX, y: row.lineTop + lead + shift }, tags, steps: [{ from: overlay.start, to: overlay.end, text: toAssText(overlay.items[index] as string) }], motion }));
    const at = ticks[index];
    if (at === undefined || at >= overlay.end) return;
    const filled = `Dialogue: 5,${toAssTime(at)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${getExitFade(motion, toMs(CHECKLIST_FILL_SECONDS))}\\1c${toTagColor(colors.accent)}\\p1}${getRoundedRectDrawing(box, radius)}{\\p0}`;
    const drawFrom = at + CHECKLIST_TICK_LEAD;
    if (drawFrom >= overlay.end) {
      events.push(filled);
      return;
    }
    const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const points = getChipTickPoints({ centre, radius: box.width / 2 });
    const clip = { x0: r0(box.left), y0: r0(box.top), x1: r0(box.left + box.width), y1: r0(box.top + box.height) };
    const draw = `${toClip({ ...clip, x1: clip.x0 })}\\t(0,${toMs(CHECKLIST_TICK_SECONDS)},${toClip(clip)})`;
    const tick = `Dialogue: 6,${toAssTime(drawFrom)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${getExitFade(motion)}${draw}\\1c${toTagColor(colors.background)}\\p1}${getStrokeDrawing(points, box.width * CHECKLIST_TICK_STROKE)}{\\p0}`;
    events.push(filled, tick);
  });
  return events;
}

/** An ASS alpha tag value for an opacity from 0 (clear) to 1 (solid). */
function toAssAlpha(opacity: number): string {
  return `&H${Math.round((1 - opacity) * 255).toString(16).toUpperCase().padStart(2, "0")}&`;
}

/**
 * A chip's step badge (layer 5): a round accent mark with the point's number in the card's colour; once the next point
 * is in, the number gives way to a tick drawn in, as the paper note's is.
 */
function getChipBadgeEvents(input: {
  index: number;
  span: ShapeSpan;
  until: number | null;
  parts: ReturnType<typeof getChipParts>;
  colors: OverlayColors;
  motion: DraftMotion;
  /** The ASS size of the number's CSS size (it is drawn in the styles' own font). */
  toAssSize: (cssPx: number) => number;
}): string[] {
  const { span, until, parts, colors, motion } = input;
  const { centre, radius } = parts.badge;
  const mark = getShapeEvent(span, getCircleDrawing(centre, radius), colors.accent, motion, 5, span);
  const numberSize = r0(radius * 1.45);
  const numberEnd = until === null ? span.end : Math.min(span.end, until);
  const number =
    numberEnd > span.start
      ? getTextEvents({
          layer: 6,
          style: "OverlayPlain",
          pos: centre,
          tags: `\\an5\\fs${input.toAssSize(numberSize)}\\b1\\1c${toTagColor(colors.background)}`,
          steps: [{ from: span.start, to: numberEnd, text: String(input.index + 1) }],
          motion: numberEnd === span.end ? motion : { ...motion, exit: { ...motion.exit, kind: "none" } },
        })
      : [];
  if (until === null || until >= span.end) return [mark, ...number];
  // The tick draws in from the next point's second; a part that starts later picks it up as far as it has come.
  const start = Math.max(span.start, until);
  const drawn = Math.min(1, (start - until) / CHIP_TICK_SECONDS);
  const points = getChipTickPoints(parts.badge);
  const clip = { x0: r0(centre.x - radius), y0: r0(centre.y - radius), x1: r0(centre.x + radius), y1: r0(centre.y + radius) };
  const draw = drawn >= 1 ? toClip(clip) : `${toClip({ ...clip, x1: r0(clip.x0 + (clip.x1 - clip.x0) * drawn) })}\\t(0,${toMs(CHIP_TICK_SECONDS * (1 - drawn))},${toClip(clip)})`;
  const fade = !span.isLast || motion.exit.kind === "none" ? "" : `\\fad(0,${FADE_OUT_MS})`;
  const tick = `Dialogue: 6,${toAssTime(start)},${toAssTime(span.end)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${fade}${draw}\\1c${toTagColor(colors.background)}\\p1}${getStrokeDrawing(points, radius * 0.24)}{\\p0}`;
  return [mark, ...number, tick];
}

/** One stretch a chip stands still for: its box from `start` to `end`. */
interface ChipPlace {
  start: number;
  end: number;
  box: OverlayBox;
}

/**
 * A chip's places over the list's life (RV-185 of an adopting app): from its own second at its place in the row so far,
 * then, as each later point comes in, `LIST_GROW_STEPS` steps easing it aside along the render's `power3.out` to its
 * place in the wider row, so the chips shown stay on the list's axis. Only the stretches the list shows.
 */
function getChipPlaces(overlay: Extract<ResolvedOverlay, { kind: "list" }>, index: number): ChipPlace[] {
  const cards = getListCardsByItem(overlay);
  const from = getListItemTimes(overlay)[index] as number;
  const stops = getListStops(overlay).filter((stop) => stop.at >= from);
  const moves = stops.flatMap((stop, at) => {
    const box = (cards[stop.step] as OverlayBox[])[index] as OverlayBox;
    const previous = stops[at - 1];
    if (previous === undefined) return [{ start: stop.at, box }];
    const before = (cards[previous.step] as OverlayBox[])[index] as OverlayBox;
    return Array.from({ length: LIST_GROW_STEPS }, (_step, step) => {
      const share = (step + 1) / LIST_GROW_STEPS;
      return { start: stop.at + (step * LIST_GROW_SECONDS) / LIST_GROW_STEPS, box: step === LIST_GROW_STEPS - 1 ? box : getBoxBetween(before, box, OVERLAY_EASES["power3.out"](share)) };
    });
  });
  return moves
    .map((move, at) => ({ ...move, end: Math.min(overlay.end, moves[at + 1]?.start ?? overlay.end) }))
    .filter((move) => move.start < move.end);
}

/** A part's motion: the entrance only on its first part, the exit only on its last, so a moving chip neither fades nor slides between its parts. */
function getPartMotion(motion: DraftMotion, span: ShapeSpan): DraftMotion {
  const entered = span.isFirst ? motion : { ...motion, name: "none" as const, entrance: { kind: "none" as const } };
  return span.isLast ? entered : { ...entered, exit: { ...entered.exit, kind: "none" as const } };
}

type CardOverlay = Extract<ResolvedOverlay, { kind: "hook_title" | "search_bar" | "place_card" | "counter" | "date_stamp" }>;

/** Each card's own entrance when the overlay names none (a typed card fades its card in). */
const DEFAULT_ENTRANCES = { hook_title: "slide", search_bar: "fade", place_card: "slide", counter: "fade", date_stamp: "fade" } as const;

/** The stretch one drawn card shows for: its seconds, and whether it takes the entrance (first) and the exit (last). */
interface ShapeSpan {
  start: number;
  end: number;
  isFirst: boolean;
  isLast: boolean;
}

/** A drawing event in the overlay's card colour (or accent), with the overlay's motion (or a part of it, `span`). */
function getShapeEvent(overlay: Pick<ResolvedOverlay, "start" | "end">, drawing: string, colour: string, motion: DraftMotion, layer = 3, span?: ShapeSpan): string {
  const at = { isFirst: span?.isFirst ?? true, isLast: span?.isLast ?? true, ms: toMs(overlay.end - overlay.start) };
  const { position, rest } = getMotionTags(motion, { ...at, pos: { x: 0, y: 0 }, part: "card" });
  return `Dialogue: ${layer},${toAssTime(overlay.start)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7${position}${rest}${getBlurTags(motion, at, 0)}\\1c${toTagColor(colour)}\\p1}${drawing}{\\p0}`;
}

/** A place card's pin above its title: there with the card, or dropping a little onto its place. */
function getPinEvents(overlay: Extract<ResolvedOverlay, { kind: "place_card" }>, at: OverlayPoint, colour: string, motion: DraftMotion): string[] {
  if (overlay.pin === undefined) return [];
  const size = getPlaceCardPinSize(overlay.fontSize);
  const drawing = getPinDrawing(at, size);
  if (overlay.pin === "static") return [getShapeEvent(overlay, drawing, colour, motion, 4)];
  const drop = r0(size * PIN_DROP_SHARE);
  const fade = motion.exit.kind === "none" ? 0 : motion.isSnappy ? r0(FADE_OUT_MS * 0.7) : FADE_OUT_MS;
  return [
    `Dialogue: 4,${toAssTime(overlay.start)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7\\move(0,${-drop},0,0,0,${toMs(PIN_DROP_SECONDS)})\\fad(${r0(toMs(PIN_DROP_SECONDS) * 0.6)},${fade})\\1c${toTagColor(colour)}\\p1}${drawing}{\\p0}`,
  ];
}

/** A hook title, a search bar, a place card, a counter or a date stamp: a drawn rounded card and its text on layer 4. */
function getCardEvents(overlay: CardOverlay, context: DraftContext): string[] {
  const colors = getOverlayColors(overlay, context.brand);
  const { box, fontSize } = overlay;
  const name = overlay.entrance === null || overlay.entrance === "type" ? (overlay.typing !== null ? "fade" : DEFAULT_ENTRANCES[overlay.kind]) : overlay.entrance;
  const motion = getDraftMotion(overlay, name, box, context);
  const span = { start: overlay.start, end: overlay.end };
  const isMarked = overlay.kind === "hook_title" && overlay.backdrop === "highlight";
  // A laid-out counter draws its card with each number it shows (below), as the render's card follows its text.
  const isCounterLaidOut = overlay.kind === "counter" && context.layout !== undefined;
  const events = isMarked || isCounterLaidOut ? [] : getCardShapeEvents(overlay, box, fontSize, colors, motion, context);
  const { x: padX, y: padY } = getOverlayPadding(overlay);
  const centerX = box.left + box.width / 2;
  const tagsFor = (role: OverlayFontRole) => getTextTags(overlay, colors, context, role);
  // The render spaces a title's heading lines tighter than the rest of a card's text, and a search query not at all.
  const spacingFor = (role: OverlayFontRole): number =>
    overlay.kind === "search_bar" ? 0 : role !== "heading" ? OVERLAY_LETTER_SPACING_EM.card : overlay.kind === "hook_title" ? OVERLAY_LETTER_SPACING_EM.hookTitle : overlay.kind === "place_card" ? OVERLAY_LETTER_SPACING_EM.placeTitle : OVERLAY_LETTER_SPACING_EM.card;
  // Every card line is set by its top in the render's line box (a title's heading lines in theirs, the rest in `OVERLAY_LINE_HEIGHT`).
  const lineBoxFor = (role: OverlayFontRole): number => (role === "heading" && overlay.kind === "place_card" ? OVERLAY_TITLE_LINE_HEIGHT : OVERLAY_LINE_HEIGHT);
  const text = (at: OverlayPoint, align: number, size: number, role: OverlayFontRole, steps: TextStep[], own: DraftMotion = motion) =>
    getTextEvents({ layer: 4, style: "OverlayPlain", pos: { x: at.x, y: at.y + (align >= 7 ? context.lineShift(role, r0(size), lineBoxFor(role)) : align >= 4 ? context.middleShift(role, r0(size)) : 0) }, tags: `\\an${align}\\fs${context.toAssSize(role, r0(size))}${context.spacing(spacingFor(role), r0(size))}${tagsFor(role)}`, steps, motion: own });
  const plain = { ...motion, name: "none" as const, entrance: { kind: "none" as const } };
  if (overlay.kind === "hook_title" || overlay.kind === "place_card") {
    // The text block sits in the card's middle; centred lines on its axis, left ones from its left edge (RV-131).
    const content = getTitleContentBox(overlay);
    const isLeft = overlay.align === "left";
    const lineX = isLeft ? content.left : centerX;
    const lineAlign = isLeft ? 7 : 8;
    let y = content.top;
    if (overlay.kind === "hook_title" && overlay.place !== null) {
      const size = overlay.placeFontSize;
      const pin = Math.round(size * 1.05);
      const rowWidth = pin + Math.round(size * 0.25) + estimateTextWidth(overlay.place, size);
      const rowLeft = isLeft ? content.left : centerX - rowWidth / 2;
      events.push(getShapeEvent(overlay, getPinDrawing({ x: rowLeft, y: y + (size * OVERLAY_LINE_HEIGHT - pin) / 2 }, pin), colors.accent, motion, 4));
      // A place row in dark ink over a bright picture (`text-ink.ts`) overrides the title's colour.
      const ink = overlay.placeInk === "dark" ? `{\\1c${toTagColor(DARK_INK.color)}}` : "";
      events.push(...text({ x: rowLeft + pin + Math.round(size * 0.25), y }, 7, size, OVERLAY_FONT_ROLES.date_stamp, [{ from: span.start, to: span.end, text: `${ink}${toAssText(overlay.place)}` }]));
      y += size * 1.3 + getHookPlaceGap(fontSize, isMarked);
    }
    const times = overlay.kind === "place_card" ? getPlaceCardTimes(overlay) : { pin: null, title: span.start, subtitle: null };
    if (overlay.kind === "place_card" && overlay.pin !== undefined) {
      const size = getPlaceCardPinSize(fontSize);
      events.push(...getPinEvents(overlay, { x: isLeft ? content.left : centerX - size / 2, y }, colors.accent, motion));
      y += getPlaceCardPinRow(fontSize);
    }
    const lineHeight = overlay.kind === "hook_title" ? OVERLAY_LINE_HEIGHT : OVERLAY_TITLE_LINE_HEIGHT;
    const titleMotion = times.title > span.start ? withFadeEntrance(motion) : motion;
    let typedBefore = 0;
    if (overlay.kind === "hook_title" && (isMarked || overlay.entrance === "drop")) {
      const letters = getDropLetterTimes(span.start, overlay.lines.join(""), overlay.dropSpeed);
      overlay.lines.forEach((line) => {
        const lineStart = overlay.typing === null ? span.start : span.start + typedBefore * getTypingStep(overlay.typing);
        if (isMarked) {
          const align = isLeft ? "left" : "center";
          const { layout } = context;
          const measured =
            layout === undefined
              ? {}
              : { measured: { measure: (shown: string) => layout("heading", shown, fontSize, spacingFor("heading")), contentArea: context.contentArea("heading"), lineHeight } };
          events.push(...getBackdropMarkEvents({ text: line, x: lineX, align, top: y, fontSize, colour: colors.background, motion, span, typing: overlay.typing, typeFrom: lineStart, ...measured }));
        }
        const steps =
          overlay.entrance === "drop"
            ? [{ from: span.start, to: span.end, text: getDropText(line, letters.slice(typedBefore, typedBefore + [...line].length), span.start, overlay.dropSpeed) }]
            : getTypedSteps(line, { start: lineStart, end: span.end }, overlay.typing, !isLeft);
        const isQuiet = overlay.entrance === "drop" || (!isLeft && overlay.typing !== null);
        // A left mark's padding pushes its text in, as an inline box's padding does in the render.
        const textX = isMarked && isLeft && context.layout !== undefined ? lineX + fontSize * MARK_PADDING_EM.x : lineX;
        events.push(...text({ x: textX, y }, lineAlign, fontSize, "heading", isLeft && overlay.entrance !== "drop" ? steps.map((step, index) => (index === 0 ? { ...step, from: span.start } : step)) : steps, isQuiet ? plain : motion));
        typedBefore += [...line].length;
        y += fontSize * lineHeight;
      });
      return events;
    }
    overlay.lines.forEach((line) => {
      // The lines type one after the other, as the render's characters do; a left line holds its place transparent
      // from the start, a centred one shows its typed part only (`getTypedSteps`).
      const lineStart = overlay.typing === null ? times.title : span.start + typedBefore * getTypingStep(overlay.typing);
      const steps = getTypedSteps(line, { start: lineStart, end: span.end }, overlay.typing, !isLeft);
      // A centred typed line has no hidden first step to carry the entrance: its letters appear as typed, as the render's.
      const isTypedCentre = !isLeft && overlay.typing !== null;
      events.push(...text({ x: lineX, y }, lineAlign, fontSize, "heading", isLeft ? steps.map((step, index) => (index === 0 ? { ...step, from: span.start } : step)) : steps, isTypedCentre ? plain : titleMotion));
      typedBefore += [...line].length;
      y += fontSize * lineHeight;
    });
    if (overlay.kind === "place_card" && overlay.subtitle !== null) {
      const from = times.subtitle ?? span.start;
      // A wrapped subtitle draws each of its lines one card line apart, on the same axis (RV-184 of an adopting app).
      (overlay.subtitleLines ?? [overlay.subtitle]).forEach((line, index) => {
        const lineY = y + fontSize * 0.12 + index * overlay.subtitleFontSize * OVERLAY_LINE_HEIGHT;
        events.push(...text({ x: lineX, y: lineY }, lineAlign, overlay.subtitleFontSize, "interface", [{ from, to: span.end, text: toAssText(line) }], from > span.start ? withFadeEntrance(motion) : motion));
      });
    }
    return events;
  }
  if (overlay.kind === "search_bar") {
    const searchPadX = r0(fontSize * SEARCH_BAR_PADDING_EM.x);
    const middle = box.top + box.height / 2;
    events.push(getShapeEvent(overlay, getGlassDrawing({ x: box.left + searchPadX, y: middle - fontSize / 2 }, fontSize), colors.accent, motion, 4));
    events.push(...text({ x: box.left + searchPadX + Math.round(fontSize * SEARCH_BAR_ICON_EM), y: middle }, 4, fontSize, "interface", getTypedSteps(overlay.text, span, overlay.typing)));
    return events;
  }
  if (overlay.kind === "counter") {
    // Laid out, the unit stands the render's gap after the number: a hard space widened to it.
    const gap = context.layout === undefined ? null : toDraftSpacing(overlay.fontSize * COUNTER_UNIT_GAP_EM - context.layout("heading", " ", overlay.unitFontSize, 0), 1);
    const space = gap === null ? " " : `{\\fsp${String(gap)}}\\h{\\fsp${String(toDraftSpacing(OVERLAY_LETTER_SPACING_EM.card, fontSize))}}`;
    const unit = overlay.unit === null ? "" : `{\\fs${context.toAssSize("heading", overlay.unitFontSize)}}${space}${toAssText(overlay.unit)}`;
    const show = (value: number) => `${formatOverlayNumber(value, overlay.decimals, context.locale)}${unit}`;
    // One step per render frame, each the value the render's tween shows in that frame.
    const steps: TextStep[] = getFrameSteps({ start: span.start, end: span.end, fps: FOOTAGE_FPS, valueAt: (seconds) => show(getCounterValueAt(overlay, seconds)) });
    const shown = steps.filter((step) => step.to > step.from);
    const { layout } = context;
    if (layout === undefined) return [...events, ...text({ x: centerX, y: box.top + box.height / 2 }, 5, fontSize, "heading", shown)];
    // The render's card follows its number: one card per width the count shows, the entrance on the first, the exit on the last.
    const cardFor = (value: string): OverlayBox => getCounterCard(overlay, value, layout);
    // The number alone: the unit's override tags start at the first brace.
    const values = shown.map((step) => {
      const brace = step.text.indexOf("{");
      return brace === -1 ? step.text : step.text.slice(0, brace);
    });
    const runs: { card: OverlayBox; from: number; to: number }[] = [];
    shown.forEach((step, index) => {
      const card = cardFor(values[index] as string);
      const last = runs[runs.length - 1];
      if (last !== undefined && last.card.width === card.width) last.to = step.to;
      else runs.push({ card, from: step.from, to: step.to });
    });
    const final = runs[runs.length - 1]?.card ?? cardFor(formatOverlayNumber(overlay.value, overlay.decimals, context.locale));
    const counted = { ...motion, card: final };
    const cards = runs.flatMap((run, index) => getCardShapeEvents(overlay, run.card, fontSize, colors, counted, context, { start: run.from, end: run.to, isFirst: index === 0, isLast: index === runs.length - 1 }));
    return [...cards, ...text({ x: centerX, y: final.top + final.height / 2 }, 5, fontSize, "heading", shown, counted)];
  }
  const isRight = overlay.side === "right";
  const x = isRight ? box.left + box.width - padX : box.left + padX;
  events.push(...text({ x, y: box.top + padY }, isRight ? 9 : 7, fontSize, "interface", getTypedSteps(overlay.text, span, overlay.typing)));
  if (overlay.place !== null) {
    events.push(...text({ x, y: box.top + padY + fontSize * OVERLAY_LINE_HEIGHT }, isRight ? 9 : 7, overlay.placeFontSize, "interface", [{ from: span.start, to: span.end, text: toAssText(overlay.place) }]));
  }
  return events;
}

/** An arrow or a highlight in its accent. */
function getMarkEvents(overlay: Extract<ResolvedOverlay, { kind: "arrow" | "highlight" }>, context: DraftContext): string[] {
  const at = `${toAssTime(overlay.start)},${toAssTime(overlay.end)}`;
  const accent = toTagColor(getOverlayColors(overlay, context.brand).accent);
  const fade = overlay.entrance === "none" ? `\\fad(0,${FADE_OUT_MS})` : FADE;
  const colour = overlay.colors.accent === undefined ? "" : `\\1c${accent}`;
  if (overlay.kind === "arrow") {
    return [`Dialogue: 3,${at},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${fade}${colour}\\p1}${getArrowDrawing(overlay.from, overlay.to, context.scale)}{\\p0}`];
  }
  // libass grows a drawing's border outwards only: the shape is inset by half the stroke and bordered by all of
  // it, so the stroke straddles the rectangle's edge as the render's SVG stroke does.
  const stroke = r0(STROKE_WIDTH * context.scale);
  const half = stroke / 2;
  const [left, top] = [overlay.rect.left + half, overlay.rect.top + half];
  const [right, bottom] = [overlay.rect.left + overlay.rect.width - half, overlay.rect.top + overlay.rect.height - half];
  const shape = `m ${r0(left)} ${r0(top)} l ${r0(right)} ${r0(top)} ${r0(right)} ${r0(bottom)} ${r0(left)} ${r0(bottom)}`;
  return [`Dialogue: 3,${at},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${fade}\\1a&HFF&\\3c${accent}\\bord${stroke}\\p1}${shape}{\\p0}`];
}

/** A polygon as an ASS drawing. */
function getPolygonDrawing(points: readonly OverlayPoint[]): string {
  const [first, ...rest] = points;
  if (first === undefined) return "";
  return `m ${r0(first.x)} ${r0(first.y)} l ${rest.map((point) => `${r0(point.x)} ${r0(point.y)}`).join(" ")}`;
}

/** A stroke along `points` `width` px wide as an ASS drawing: one quad per segment and a square cap at each joint. */
function getStrokeDrawing(points: readonly OverlayPoint[], width: number): string {
  const half = width / 2;
  const parts: string[] = [];
  points.slice(1).forEach((to, index) => {
    const from = points[index] as OverlayPoint;
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const n = { x: (-(to.y - from.y) / length) * half, y: ((to.x - from.x) / length) * half };
    const u = { x: ((to.x - from.x) / length) * half, y: ((to.y - from.y) / length) * half };
    parts.push(getPolygonDrawing([
      { x: from.x - u.x + n.x, y: from.y - u.y + n.y },
      { x: to.x + u.x + n.x, y: to.y + u.y + n.y },
      { x: to.x + u.x - n.x, y: to.y + u.y - n.y },
      { x: from.x - u.x - n.x, y: from.y - u.y - n.y },
    ]));
  });
  return parts.join(" ");
}

/**
 * A note: its paper's torn outline and a soft shadow (layer 3), turned by its tilt about its middle (`\org`, `\frz`);
 * a card's handwritten words each fading in on its said second, a strip's capitals typed in after it grows; the tick
 * drawn from the left after the last word (layer 4). A strip's grow is the same `NOTE_GROW_FROM_SCALE` to full size.
 */
function getNoteEvents(overlay: Extract<ResolvedOverlay, { kind: "note" }>, context: DraftContext): string[] {
  const colors = getNoteColors(overlay);
  const centre = getNoteCentre(overlay);
  const turn = `\\org(${r0(centre.x)},${r0(centre.y)})\\frz${overlay.tilt}`;
  const isStrip = overlay.noteStyle === "strip";
  const frame = { width: 1080 * context.scale, height: 1920 * context.scale };
  const easing = overlay.easing ?? "smooth";
  const grow: OverlayEntranceMotion = { kind: "tween", from: { opacity: 1, scale: NOTE_GROW_FROM_SCALE, y: 0, blur: 0 }, seconds: NOTE_GROW_SECONDS, ease: "power2.out" };
  const name = overlay.entrance ?? (isStrip ? "pop" : "none");
  const motion: DraftMotion = {
    name,
    entrance: isStrip && overlay.entrance === null ? grow : getEntranceMotion(name, easing, frame),
    exit: getExitMotion({ exit: overlay.exit ?? "auto", entrance: overlay.entrance ?? "fade", easing, frame }),
    card: overlay.box,
    scale: context.scale,
    isSnappy: easing === "snappy",
    isCardMoved: name === "pop",
  };
  const at = { isFirst: true, isLast: true, ms: toMs(overlay.end - overlay.start) };
  const shapeTags = getMotionTags(motion, { ...at, pos: { x: 0, y: 0 }, part: "card" });
  const time = `${toAssTime(overlay.start)},${toAssTime(overlay.end)}`;
  const paper = getPolygonDrawing(getNotePaperPoints(overlay));
  const shadowOffset = r0(6 * context.scale);
  const shadow = getPolygonDrawing(getNotePaperPoints({ ...overlay, box: { ...overlay.box, top: overlay.box.top + shadowOffset } }));
  const events = [
    `Dialogue: 3,${time},OverlayShape,,0,0,0,,{\\an7${shapeTags.position}${shapeTags.rest}${turn}\\blur${r0(10 * context.scale)}\\1c&H000000&\\1a&HB0&\\p1}${shadow}{\\p0}`,
    `Dialogue: 3,${time},OverlayShape,,0,0,0,,{\\an7${shapeTags.position}${shapeTags.rest}${turn}\\1c${toTagColor(colors.paper)}\\p1}${paper}{\\p0}`,
  ];
  const textBox = getNoteTextBox(overlay);
  const lineHeight = overlay.fontSize * NOTE_LINE_HEIGHT;
  const font = isStrip ? `${context.fonts.heading === undefined ? "" : `\\fn${context.fonts.heading}`}\\b1` : `\\fn${HAND_FONT.family}\\b0`;
  const textMotion = getPlainMotion(motion);
  // libass sizes the hand font by its ascent and descent: its \\fs is scaled so the letters match the render's.
  const assSize = isStrip ? context.toAssSize("heading", overlay.fontSize) : getHandFontAssSize(overlay.fontSize);
  const tags = `\\an7\\fs${assSize}${isStrip ? context.spacing(OVERLAY_LETTER_SPACING_EM.strip, overlay.fontSize) : ""}${font}\\1c${toTagColor(colors.ink)}${turn}`;
  getNoteWordsByLine(overlay).forEach((words, index) => {
    // A strip's heading font stands on the render's baseline; the hand font is sized to its own letters (`getHandFontAssSize`).
    const pos = { x: textBox.left, y: textBox.top + index * lineHeight + (isStrip ? context.lineShift("heading", overlay.fontSize, NOTE_LINE_HEIGHT) : 0) };
    const line = overlay.lines[index] as string;
    const span = { start: overlay.start, end: overlay.end };
    if (isStrip) {
      const before = overlay.lines.slice(0, index).join("").length;
      const typing = overlay.typing ?? 14;
      const steps = getTypedSteps(line, { start: overlay.start + before * getTypingStep(typing), end: overlay.end }, typing).map((step, stepIndex) => (stepIndex === 0 ? { ...step, from: overlay.start } : step));
      events.push(...getTextEvents({ layer: 4, style: "OverlayPlain", pos, tags, steps, motion: textMotion }));
      return;
    }
    const fade = 100;
    const shown = words.map((word) => `{\\alpha&HFF&\\t(${toMs(word.at - span.start)},${toMs(word.at - span.start) + fade},\\alpha&H00&)}${toAssText(word.text)}`).join(" ");
    events.push(...getTextEvents({ layer: 4, style: "OverlayPlain", pos, tags, steps: [{ from: span.start, to: span.end, text: shown }], motion: textMotion }));
  });
  if (overlay.tickAt !== null) {
    const points = getNoteTickPoints(overlay);
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const room = overlay.fontSize * 0.2;
    const clip = { x0: r0(Math.min(...xs) - room), y0: r0(Math.min(...ys) - room), x1: r0(Math.max(...xs) + room), y1: r0(Math.max(...ys) + room) };
    const draw = `${toClip({ ...clip, x1: clip.x0 })}\\t(0,${toMs(NOTE_TICK_SECONDS)},${toClip(clip)})`;
    const fade = motion.exit.kind === "none" ? "" : `\\fad(0,${FADE_OUT_MS})`;
    events.push(`Dialogue: 4,${toAssTime(overlay.tickAt)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)${fade}${draw}${turn}\\1c${toTagColor(colors.tick)}\\p1}${getStrokeDrawing(points, overlay.fontSize * 0.12)}{\\p0}`);
  }
  return events;
}

/** A drawing turned by `tilt` degrees clockwise about `centre` (ASS turns counter-clockwise), with the overlay's motion. */
function getTurnedShapeEvent(overlay: Pick<ResolvedOverlay, "start" | "end">, drawing: string, input: { colour: string; motion: DraftMotion; layer: number; centre: OverlayPoint; tilt: number }): string {
  const at = { isFirst: true, isLast: true, ms: toMs(overlay.end - overlay.start) };
  const { position, rest } = getMotionTags(input.motion, { ...at, pos: { x: 0, y: 0 }, part: "card" });
  const turn = `\\org(${r0(input.centre.x)},${r0(input.centre.y)})\\frz${r3(-input.tilt)}`;
  return `Dialogue: ${input.layer},${toAssTime(overlay.start)},${toAssTime(overlay.end)},OverlayShape,,0,0,0,,{\\an7${position}${rest}${turn}\\1c${toTagColor(input.colour)}\\p1}${drawing}{\\p0}`;
}

/** A sticker: its ring in the card's colour (layer 3), its accent badge (layer 4) and its icon in the card's colour (layer 5), turned by its tilt and popping about its middle. */
function getStickerEvents(overlay: Extract<ResolvedOverlay, { kind: "sticker" }>, context: DraftContext): string[] {
  const colors = getOverlayColors(overlay, context.brand);
  const { box, tilt } = overlay;
  const motion = getDraftMotion(overlay, overlay.entrance ?? "pop", box, context);
  const centre = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const radius = box.width / 2;
  const turned = (drawing: string, colour: string, layer: number) => getTurnedShapeEvent(overlay, drawing, { colour, motion, layer, centre, tilt });
  return [
    turned(getCircleDrawing(centre, radius), colors.background, 3),
    turned(getCircleDrawing(centre, radius * (1 - STICKER_RING_SHARE)), colors.accent, 4),
    turned(getStickerIconPolygons(overlay).map((polygon) => getPolygonDrawing(polygon)).join(" "), colors.background, 5),
  ];
}

/**
 * A progress mark: its card (layer 3), its bar's track in the text colour at a quarter (layer 4), its accent fill
 * clipped from the step before to this one along the render's ease (layer 5), and its count in the middle of its line.
 */
function getProgressEvents(overlay: Extract<ResolvedOverlay, { kind: "progress" }>, context: DraftContext): string[] {
  const colors = getOverlayColors(overlay, context.brand);
  const { box, fontSize } = overlay;
  const motion = getDraftMotion(overlay, overlay.entrance ?? "fade", box, context);
  const parts = getProgressParts(overlay);
  const { track } = parts;
  const bar = getRoundedRectDrawing(track, track.height / 2);
  const at = { isFirst: true, isLast: true, ms: toMs(overlay.end - overlay.start) };
  const { position, rest } = getMotionTags(motion, { ...at, pos: { x: 0, y: 0 }, part: "card" });
  const time = `${toAssTime(overlay.start)},${toAssTime(overlay.end)}`;
  const reach = (share: number) => ({ x0: r0(track.left), y0: r0(track.top), x1: r0(track.left + track.width * share), y1: r0(track.top + track.height) });
  const fillFrom = toMs(PROGRESS_FILL.delay);
  const fill = `${toClip(reach(parts.from))}${getEasedClipTags(reach(parts.from), reach(parts.to), { fromMs: fillFrom, toMs: fillFrom + toMs(PROGRESS_FILL.seconds), ease: PROGRESS_FILL.ease })}`;
  return [
    ...getCardShapeEvents(overlay, box, fontSize, colors, motion, context),
    `Dialogue: 4,${time},OverlayShape,,0,0,0,,{\\an7${position}${rest}\\1c${toTagColor(colors.foreground)}\\1a${toAssAlpha(0.25)}\\p1}${bar}{\\p0}`,
    `Dialogue: 5,${time},OverlayShape,,0,0,0,,{\\an7${position}${rest}${fill}\\1c${toTagColor(colors.accent)}\\p1}${bar}{\\p0}`,
    ...getTextEvents({
      layer: 6,
      style: "OverlayPlain",
      pos: { x: parts.textCentre.x, y: parts.textCentre.y + context.middleShift("heading", fontSize) },
      tags: `\\an5\\fs${context.toAssSize("heading", fontSize)}${context.spacing(OVERLAY_LETTER_SPACING_EM.card, fontSize)}${getTextTags(overlay, colors, context, "heading")}`,
      steps: [{ from: overlay.start, to: overlay.end, text: toAssText(parts.text) }],
      motion,
    }),
  ];
}

/**
 * An object box: its four accent corner brackets (`getObjectBoxBrackets`) at the rectangle and opacity of each film
 * frame (`getObjectBoxAt`, `getObjectBoxOpacity`), one event per frame that differs, as the render's linear tween.
 */
function getObjectBoxEvents(overlay: Extract<ResolvedOverlay, { kind: "object_box" }>, context: DraftContext): string[] {
  const { accent } = getOverlayColors(overlay, context.brand);
  const stroke = OBJECT_BOX_BRACKET.stroke * context.scale;
  const arm = getObjectBoxArm(overlay, context.scale);
  const steps = getFrameSteps({
    start: overlay.start,
    end: overlay.end,
    fps: FOOTAGE_FPS,
    valueAt: (seconds) => {
      const brackets = getObjectBoxBrackets(getObjectBoxAt(overlay, seconds), arm).map((points) => getStrokeDrawing(points, stroke));
      return `${toAssAlpha(getObjectBoxOpacity(overlay, seconds))}|${brackets.join(" ")}`;
    },
  });
  return steps.flatMap((step) => {
    const [alpha, drawing] = step.text.split("|") as [string, string];
    // A frame it is clear in draws nothing.
    if (alpha === "&HFF&") return [];
    return [`Dialogue: 3,${toAssTime(step.from)},${toAssTime(step.to)},OverlayShape,,0,0,0,,{\\an7\\pos(0,0)\\1c${toTagColor(accent)}\\1a${alpha}\\p1}${drawing}{\\p0}`];
  });
}

/** An end word: one big handwritten line at the top, no card, white with a soft shadow, its letters dropping in (or its own entrance). */
function getEndWordEvents(overlay: Extract<ResolvedOverlay, { kind: "end_word" }>, context: DraftContext): string[] {
  const name = overlay.entrance ?? "drop";
  const motion = getDraftMotion(overlay, name, overlay.box, context);
  const isDark = overlay.ink === "dark";
  const colour = isDark ? DARK_INK.color : (overlay.colors.text ?? "#ffffff");
  // Dark ink over a bright picture casts a light shadow (`DARK_INK`), white a dark one.
  const shadow = isDark ? "\\4c&HFFFFFF&\\4a&H8C&" : "\\4c&H000000&\\4a&H90&";
  const tags = `\\an8\\fs${getHandFontAssSize(overlay.fontSize)}\\fn${HAND_FONT.family}\\b0\\1c${toTagColor(colour)}\\shad${r0(3 * context.scale)}${shadow}`;
  const pos = { x: overlay.box.left + overlay.box.width / 2, y: overlay.box.top };
  const span = { start: overlay.start, end: overlay.end };
  if (name === "drop") {
    const text = getDropText(overlay.text, getDropLetterTimes(span.start, overlay.text, overlay.dropSpeed), span.start, overlay.dropSpeed);
    return getTextEvents({ layer: 4, style: "OverlayPlain", pos, tags, steps: [{ from: span.start, to: span.end, text }], motion: getPlainMotion(motion) });
  }
  return getTextEvents({ layer: 4, style: "OverlayPlain", pos, tags, steps: [{ from: span.start, to: span.end, text: toAssText(overlay.text) }], motion });
}

/**
 * `text` with the spaces it breaks at turned into `LINE_BREAK`, greedily as a browser breaks a line that does not fit
 * `width` (a word wider than a line stands alone); the text as it is when it fits on one line.
 */
function getWrappedText(text: string, width: number, fontSize: number, measure: (line: string, size: number) => number): string {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  return wrapDraftLine(words, width, fontSize, measure)
    .map((line) => line.join(" "))
    .join(LINE_BREAK);
}

/**
 * The overlays as ASS events, layers 3 and 4. `fonts` names the heading and interface families where they are not the
 * styles' own (the captions' font); `locale` groups a counter's number as the render does.
 */
export function buildDraftOverlayEvents(
  overlays: readonly ResolvedOverlay[],
  colors: OverlayColors,
  frame: { width: number; height: number },
  options: { fonts?: Partial<Record<OverlayFontRole, string>>; locale?: string; style?: BrandStyle; drawnFonts?: Record<DraftFontRole, DraftFont> } = {},
): string[] {
  const drawn = options.drawnFonts;
  const context: DraftContext = {
    brand: colors,
    scale: frame.width / 1080,
    locale: options.locale ?? "en-US",
    fonts: options.fonts ?? {},
    toAssSize: (role, cssPx) => (drawn === undefined ? cssPx : toDraftAssSize(cssPx, drawn[role].assScale)),
    measure: (role, text, cssPx, spacingEm) => (drawn === undefined ? estimateTextWidth(text, cssPx) : drawn[role].measure(text, cssPx) + getSpacingWidth(text, spacingEm, cssPx)),
    spacing: (spacingEm, cssPx) => (drawn === undefined || spacingEm === 0 ? "" : `\\fsp${String(toDraftSpacing(spacingEm, cssPx))}`),
    contentArea: (role) => drawn?.[role].contentArea ?? DEFAULT_CONTENT_AREA,
    lineShift: (role, cssPx, lineHeightEm) => (drawn === undefined ? 0 : getDraftLineShift(drawn[role], cssPx, lineHeightEm)),
    middleShift: (role, cssPx) => (drawn === undefined ? 0 : getDraftMiddleShift(drawn[role], cssPx)),
    ...(options.style === undefined ? {} : { style: options.style }),
    ...(drawn === undefined ? {} : { layout: (role: OverlayFontRole, text: string, cssPx: number, spacingEm: number) => drawn[role].measure(text, cssPx) + getSpacingWidth(text, spacingEm, cssPx) }),
  };
  return overlays.flatMap((overlay) => {
    if (isPictureOverlay(overlay)) return [];
    if (overlay.kind === "arrow" || overlay.kind === "highlight") return getMarkEvents(overlay, context);
    if (overlay.kind === "keyword" || overlay.kind === "lower_third" || overlay.kind === "list") return getSideTextEvents(overlay, context);
    if (overlay.kind === "note") return getNoteEvents(overlay, context);
    if (overlay.kind === "end_word") return getEndWordEvents(overlay, context);
    if (overlay.kind === "sticker") return getStickerEvents(overlay, context);
    if (overlay.kind === "progress") return getProgressEvents(overlay, context);
    if (overlay.kind === "object_box") return getObjectBoxEvents(overlay, context);
    return getCardEvents(overlay, context);
  });
}
