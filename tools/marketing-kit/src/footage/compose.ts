import type { BrandColors } from "../config/colors.js";
import type { SfxEvent } from "../config/schema.js";
import type { ComposeFont } from "../compose/compose.js";
import { assertLocalReferences, escapeHtml, fontFaces, fontStack } from "../compose/html.js";
import { CAPTION_LETTER_SPACING_EM, CAPTION_LINE_HEIGHT, CAPTION_RIBBON_LETTER_SPACING_EM, getCaptionPillCss, getCaptionPositionCss, toCssEm, type CaptionLayout } from "../compose/timeline.js";
import type { TimedWord } from "../voice/voiceover.js";
import { CAPTION_HIGHLIGHT_BOX_PADDING_EM, CAPTION_HIGHLIGHT_BOX_RADIUS, CAPTION_HIGHLIGHT_SECONDS, CAPTION_UNDERLINE_EM, getCaptionEntranceTween, getCaptionHighlight } from "./caption-highlight.js";
import { DARK_INK_CSS, type TextInk } from "./text-ink.js";
import { CAPTION_SAFE_ZONES, getCaptionYieldTweens, isCaptionLostToYield, getCaptionChunkLayouts, getCaptionRibbonTilt, getCaptionSpans, getFootageCaptionChunks, isSameCaptionPlace, toCaptionDisplayText, type CaptionSpan } from "./captions.js";
import { getCameraGsapEase, getCameraMoveFrames, getCameraMoveSeconds, getCameraOrigin, getCameraScaleAt, isCameraMoving, toTransformOrigin } from "./camera.js";
import { STUTTER_FRAMES, STUTTER_SCALE } from "./drawn-transitions.js";
import type { SoundPitch } from "./film.js";
import { getEdlDuration, getFrameTime, getSegmentFrames, getSegmentStarts, type Edl, type EdlSegment } from "./edl.js";
import {
  CAPTION_MIN_FONT_SCALE,
  CAPTION_RIBBON,
  DEFAULT_EDIT,
  DEFAULT_END_CARD_SECONDS,
  DEFAULT_LOGO_END_CARD_FADE_SECONDS,
  getEndCardSeconds,
  getFootageEdit,
  type FootageEdit,
  type FootageFilm,
  type LogoFootageEndCard,
} from "./film.js";
import { FOOTAGE_FPS } from "./normalize.js";
import { getOverlayMarkup } from "./overlay-html.js";
import { getCaptionYieldWindows, SHRINK_BLUR, type ResolvedOverlay } from "./overlays.js";
import { getCaptionCornerRadius, getCornerRadiusCss, getStyleBorderCss, getStylePadding, getStyleShadowCss, type BrandStyle } from "./brand-style.js";
import { CAPTION_PILL_PADDING } from "../compose/timeline.js";

const r3 = (value: number): number => Math.round(value * 1000) / 1000 || 0;
const r4 = (value: number): number => Math.round(value * 10000) / 10000 || 0;

/**
 * The HyperFrames composition of a footage film (the same 0.8.85 contract as `composeFilm`): one `<video>` clip per
 * EDL segment over the normalized clip with its media start, the transitions (`fade` cross-fades from the segment
 * before over `fadeFrames`, `zoom` punches in by `zoomPercent` on alternate jump cuts, eased over `zoomEaseFrames`, `whoosh` plays the whoosh
 * sound, `stutter` holds the full frame for `STUTTER_FRAMES` and then its tight framing; the drawn transitions (`whip`, `card`,
 * `paper`, `zoom_blur`, `slide`, `push`, `glitch`, `light_leak`, `spin`, `match_cut`) are in the picture, and the per-segment videos without one play them as plain cuts), a slow zoom on `kenburns` segments, the captions (plain phrases, or the word-highlight pill), the end card
 * over the cut's last frame (the full card, or the short logo card; its whoosh only with `isEndCardWhoosh`), the cut
 * speech track and the ducked music.
 */

const COMPOSITION_ID = "film";
/** The default cross-fade's length (`DEFAULT_EDIT.fadeFrames` at 30 fps); the outgoing segment plays on under the incoming one for this long. */
export const FADE_SECONDS = r3(DEFAULT_EDIT.fadeFrames / FOOTAGE_FPS);
/** How far a segment marked `kenburns` zooms when the film's `kenBurnsPercent` is 0 (a hand edit asked for it). */
const HAND_KEN_BURNS_PERCENT = 4;
/** The full end card's length after the cut when it sets no `seconds` (`DEFAULT_END_CARD_SECONDS`). */
export const END_CARD_SECONDS = DEFAULT_END_CARD_SECONDS;
/** The logo card's line, in px. */
const LOGO_CARD_LINE_SIZE = 64;
/** The largest box the logo card's logo is drawn in, in px: an SVG fills it, a PNG is never drawn past its own pixels. */
const LOGO_CARD_MARK = { width: 720, height: 480 };

export interface FootageComposeAssets {
  /** The normalized clips by id (read when there is no `picture`). */
  clips: Record<string, string>;
  /**
   * The cut's picture in film time (`planFootagePicture`, cross-fades drawn in): the composition then plays it as one
   * `<video>` and zooms that one element, instead of one `<video>` per segment. One video keeps hyperframes' frame
   * extraction to one ffmpeg and its Chrome renderer lean (issue #1030). Absent: one `<video>` per segment.
   */
  picture?: string;
  /** The cut speech track (as long as the cut). */
  speech: string;
  /** The ducked music track, or null for none. */
  music: string | null;
  /** The cut's last frame, under the end card. */
  lastFrame: string;
  /** The end card's logo (the logo card's own, else the brand's), an SVG or a PNG; null for the brand name alone. */
  logo: string | null;
  sfx: Partial<Record<SfxEvent, string>>;
  /**
   * The cut's sound effects (`planSoundEffects`), their `src` relative to the composition, played after the built-in
   * events' cues; absent: none.
   */
  soundEffects?: readonly FootageSfxCue[];
}

export interface FootageComposeInput {
  film: FootageFilm;
  edl: Edl;
  /** The film's words in film time (`remapWords`), for the captions. */
  words: TimedWord[];
  frame: { width: number; height: number };
  caption: CaptionLayout;
  /** The end card's headline size. */
  headlineSize: number;
  colors: BrandColors;
  /** The heading font (titles, keywords, numbers), the body font (captions) and the interface font (labels, lists); null falls back to the body font. */
  fonts: { heading: ComposeFont | null; body: ComposeFont | null; interface?: ComposeFont | null };
  assets: FootageComposeAssets;
  brandName: string;
  locale: string;
  /** The EDL's overlays, resolved (`resolveEdlOverlays`); absent or empty: none, and the composition is as without them. */
  overlays?: ResolvedOverlay[];
  /** The brand's style (`FootageBrand.style`): the pill's and the cards' radius, padding, shadow and border; absent: as before. */
  style?: BrandStyle;
  /** Each caption chunk's ink (`findFilmTextInks`): a `phrase` chunk over a bright picture in dark ink; absent: all light. */
  captionInks?: readonly TextInk[];
}

/** The film's length: the cut plus the end card (`getEndCardSeconds`). */
export function getFootageFilmSeconds(film: Pick<FootageFilm, "endCard">, edl: Edl): number {
  return r3(getEdlDuration(edl) + getEndCardSeconds(film.endCard));
}

/**
 * The picture scale each segment starts at: `zoom` cuts alternate between punched in (`zoomPercent`) and back out; a
 * segment with a `camera` starts at its camera's `from`; a `stutter` holds its camera's framing or `STUTTER_SCALE`
 * once its wide frames are over.
 */
export function getSegmentScales(edl: Edl, zoomPercent = DEFAULT_EDIT.zoomPercent): number[] {
  const scales: number[] = [];
  edl.segments.forEach((segment, index) => {
    const previous = scales[index - 1] ?? 1;
    if (segment.camera !== undefined) scales.push(segment.camera.from);
    else if (segment.transition === "stutter") scales.push(STUTTER_SCALE);
    else scales.push(segment.transition === "zoom" && index > 0 ? (previous === 1 ? zoomPercent / 100 : 1) : 1);
  });
  return scales;
}

/** How far a Ken Burns zoom goes over its segment: the film's `kenBurnsPercent`, or the hand-made films' 4 %. */
export function getKenBurnsFactor(edit: Pick<FootageEdit, "kenBurnsPercent">): number {
  return 1 + (edit.kenBurnsPercent > 0 ? edit.kenBurnsPercent : HAND_KEN_BURNS_PERCENT) / 100;
}

/**
 * The tightest scale a segment's own zoom takes once a punch-in may start (after a zoom cut's ease and a stutter's
 * wide frames): its camera's larger end, the end of its Ken Burns zoom, else its scale (`getSegmentScales`). A
 * punch-in multiplies it.
 */
export function getSegmentTightestScale(edl: Edl, index: number, edit: Pick<FootageEdit, "zoomPercent" | "kenBurnsPercent">): number {
  const segment = edl.segments[index];
  const scale = getSegmentScales(edl, edit.zoomPercent)[index] ?? 1;
  if (segment?.camera !== undefined) return Math.max(segment.camera.from, segment.camera.to);
  return segment?.motion === "kenburns" ? r4(scale * getKenBurnsFactor(edit)) : scale;
}

/** Whether a segment's own zoom changes over it (a camera move or a Ken Burns zoom): a punch-in on it is drawn frame by frame. */
export function isSegmentZoomMoving(segment: EdlSegment): boolean {
  return isCameraMoving(segment.camera) || (segment.camera === undefined && segment.motion === "kenburns");
}

/** GSAP's `sine.inOut`, which the render's punch-in tweens ease with. */
function easeSineInOut(progress: number): number {
  return -(Math.cos(Math.PI * progress) - 1) / 2;
}

/** How far a punch-in has risen at film second `t`: 0 before it, 1 at its hold, eased in and back out as the render's tweens. */
function getPunchInLift(punch: Extract<ResolvedOverlay, { kind: "punch_in" }>, t: number): number {
  if (t <= punch.start) return 0;
  const fall = r3(punch.end - punch.ease);
  if (t >= fall) return 1 - easeSineInOut(Math.min((t - fall) / punch.ease, 1));
  return t < punch.start + punch.ease ? easeSineInOut((t - punch.start) / punch.ease) : 1;
}

/** One scale the render sets at a film second. */
export interface ComposedScaleSet {
  t: number;
  scale: number;
  /** The picture's turn in degrees, clockwise, when a punch-in tilts it (each punch-in's `tilt` times its lift); absent: none. */
  rotation?: number;
}

/** What `getComposedScaleSets` reads: the segment, where it starts in the film, its starting scale and its punch-ins. */
export interface ComposedScaleInput {
  segment: EdlSegment;
  /** The film second the segment starts at. */
  start: number;
  /** The scale it starts at (`getSegmentScales`). */
  scale: number;
  /** How far its Ken Burns zoom goes (`getKenBurnsFactor`). */
  kenBurnsFactor: number;
  punches: readonly Extract<ResolvedOverlay, { kind: "punch_in" }>[];
}

/**
 * A punch-in over a moving zoom (a camera move, Ken Burns): the picture's scale at every film frame from the
 * segment's start to the later of the move's end and the last punch-in's end, the move's scale times the punch-ins'
 * lift, as the draft's `zoompan` multiplies them. GSAP tweens on one property overwrite each other, so the render
 * sets these in place of the move's and the punch-ins' tweens; each set sits at its frame's second floored to the
 * millisecond, so a capture seeking that frame passes it.
 */
export function getComposedScaleSets(input: ComposedScaleInput): ComposedScaleSet[] {
  const { segment, start, scale, punches } = input;
  const length = segment.end - segment.start;
  const { camera } = segment;
  const moveFrames = camera === undefined ? Math.max(1, Math.round(length * FOOTAGE_FPS)) : getCameraMoveFrames(camera, length);
  const own = (local: number): number => {
    if (camera !== undefined) return getCameraScaleAt(camera, moveFrames, local * FOOTAGE_FPS);
    return scale + (scale * input.kenBurnsFactor - scale) * Math.min(local / length, 1);
  };
  const until = Math.max(start + moveFrames / FOOTAGE_FPS, ...punches.map((punch) => punch.end));
  const isTilted = punches.some((punch) => punch.tilt !== undefined);
  const end = start + length;
  const sets: ComposedScaleSet[] = [];
  for (let frame = Math.ceil(start * FOOTAGE_FPS - 1e-6); frame / FOOTAGE_FPS <= until + 1e-6 && frame / FOOTAGE_FPS < end - 1e-6; frame += 1) {
    const t = frame / FOOTAGE_FPS;
    const lift = punches.reduce((sum, punch) => sum + (punch.scale - 1) * getPunchInLift(punch, t), 0);
    const set: ComposedScaleSet = { t: Math.max(start, Math.floor(t * 1000 + 1e-6) / 1000), scale: r4(own(t - start) * (1 + lift)) };
    if (isTilted) set.rotation = r3(punches.reduce((sum, punch) => sum + (punch.tilt ?? 0) * getPunchInLift(punch, t), 0));
    sets.push(set);
  }
  return sets;
}

/** The frames a segment's cut cross-fades over: its own `fadeFrames` or the film's on a `fade` after the first segment, else 0. */
export function getSegmentFadeFrames(edl: Pick<Edl, "segments">, index: number, edit: Pick<FootageEdit, "fadeFrames">): number {
  const segment: EdlSegment | undefined = edl.segments[index];
  if (segment === undefined || index === 0 || segment.transition !== "fade") return 0;
  return segment.fadeFrames ?? edit.fadeFrames;
}

/**
 * The frames each segment's zoom eases over (`zoomEaseFrames`, at most the segment's own frames): a `zoom` cut after
 * the first segment that changes the scale and is not `kenburns` (its slow zoom owns the scale); 0 for every other.
 */
export function getSegmentZoomEases(edl: Edl, edit: Pick<FootageEdit, "zoomPercent" | "zoomEaseFrames">): number[] {
  const scales = getSegmentScales(edl, edit.zoomPercent);
  return edl.segments.map((segment, index) => {
    const isEased = edit.zoomEaseFrames > 0 && index > 0 && segment.transition === "zoom" && segment.motion !== "kenburns" && segment.camera === undefined && scales[index - 1] !== scales[index];
    return isEased ? Math.max(1, Math.min(edit.zoomEaseFrames, Math.floor((segment.end - segment.start) * FOOTAGE_FPS))) : 0;
  });
}

/** One sound effect the film plays: its file, when it starts, its linear volume and how long it plays, in seconds. */
export interface FootageSfxCue {
  src: string;
  t: number;
  volume: number;
  /** Seconds it plays on the film's timeline (with a tempo: played seconds). */
  dur: number;
  /** The sound's tempo (`SoundSpeed`); absent: as it is. The film's mix stretches it (`buildFilmMixArgs`). */
  tempo?: number;
  pitch?: SoundPitch;
}

/**
 * The film's sound effects in film time: a whoosh before every `whoosh` cut, and the end card's whoosh and pop with
 * `isEndCardWhoosh` (the pop only when it starts before the film's end); an event without a file in `sfx` plays nothing. The composition and the film's mix
 * (`buildFilmMixArgs`) both play these.
 */
export function getFootageSfxCues(film: FootageFilm, edl: Edl, sfx: Partial<Record<SfxEvent, string>>): FootageSfxCue[] {
  const starts = getSegmentStarts(edl);
  const cutEnd = getEdlDuration(edl);
  const edit = getFootageEdit(film);
  const cues: FootageSfxCue[] = [];
  const play = (event: SfxEvent, t: number, volume: number, dur: number) => {
    const src = sfx[event];
    if (src !== undefined) cues.push({ src, t: r3(Math.max(0, t)), volume, dur });
  };
  edl.segments.forEach((segment, index) => {
    if (segment.transition === "whoosh" && index > 0) play("whoosh", (starts[index] as number) - 0.1, 0.45, 0.57);
  });
  if (film.endCard !== null && edit.isEndCardWhoosh) {
    play("whoosh", cutEnd, 0.3, 0.57);
    const pop = r3(cutEnd + 0.9);
    if (pop < getFootageFilmSeconds(film, edl)) play("pop", pop, 0.35, 0.72);
  }
  return cues;
}

export function composeFootage(input: FootageComposeInput): string {
  const { film, edl, words, frame, colors: c, fonts, assets, caption: captionBox } = input;
  const starts = getSegmentStarts(edl);
  const cutEnd = getEdlDuration(edl);
  const end = getFootageFilmSeconds(film, edl);
  const edit = getFootageEdit(film);
  const scales = getSegmentScales(edl, edit.zoomPercent);
  const eases = getSegmentZoomEases(edl, edit);
  const fadeSecondsAt = (index: number): number => r3(getSegmentFadeFrames(edl, index, edit) / FOOTAGE_FPS);
  // A film with a camera anchors its zooms per segment; one without keeps the stylesheet's origin (and its markup).
  const hasCamera = edl.segments.some((segment) => segment.camera !== undefined);
  const originOf = (segment: EdlSegment): string => toTransformOrigin(getCameraOrigin(segment.camera));
  const kenBurnsScale = getKenBurnsFactor(edit);
  const punchesOf = (index: number): Extract<ResolvedOverlay, { kind: "punch_in" }>[] =>
    (input.overlays ?? []).filter((overlay): overlay is Extract<ResolvedOverlay, { kind: "punch_in" }> => overlay.kind === "punch_in" && overlay.segment === index);
  // A punch-in over a moving zoom is set frame by frame with it (`getComposedScaleSets`); the rest keep their tweens.
  const isComposed = edl.segments.map((segment, index) => isSegmentZoomMoving(segment) && punchesOf(index).length > 0);
  // A tilted punch-in turns the picture: each segment then opens upright, so no turn carries over a cut.
  const upright = (input.overlays ?? []).some((overlay) => overlay.kind === "punch_in" && overlay.tilt !== undefined) ? ", rotation: 0" : "";

  const picture = assets.picture;
  // A split screen is drawn only into the cut's picture (`planFootagePicture`); one video per segment cannot show it.
  if (picture === undefined && edl.segments.some((segment) => segment.split !== undefined)) throw new Error("The EDL has a split screen, which needs the cut's picture (assets.picture).");
  if (picture === undefined && edl.segments.some((segment) => segment.panels !== undefined)) throw new Error("The EDL has panels, which need the cut's picture (assets.picture).");
  const segments =
    picture === undefined
      ? edl.segments.map((segment, index) => {
          const src = assets.clips[segment.clip];
          if (src === undefined) throw new Error(`The EDL names clip "${segment.clip}", which the film has no file for.`);
          const tail = fadeSecondsAt(index + 1);
          const start = starts[index] as number;
          const duration = r3(segment.end - segment.start + tail);
          const scale = scales[index] as number;
          const origin = segment.camera === undefined ? "" : `;transform-origin:${originOf(segment)}`;
          const style = scale === 1 && origin === "" ? "" : ` style="transform:scale(${scale})${origin}"`;
          return `<video id="seg${index}" class="clip shot" src="${escapeHtml(src)}" data-start="${start}" data-media-start="${segment.start}" data-duration="${duration}"${style} muted playsinline></video>`;
        })
      : [`<video id="picture" class="clip shot" src="${escapeHtml(picture)}" data-start="0" data-media-start="0" data-duration="${cutEnd}" muted playsinline></video>`];

  // The cut's picture changes segment on whole frames (`planFootagePicture`): its zoom changes on the same frame, so a
  // cut between two frames never shows a segment's first frame at the last one's zoom (or a drawn transition's tail
  // zoomed twice). Separate videos start at their own seconds.
  const placed = getSegmentFrames(edl);
  const tweens: string[] = [];
  edl.segments.forEach((segment, index) => {
    const frame = (placed[index] as { frame: number }).frame;
    const start = picture === undefined ? (starts[index] as number) : getFrameTime(frame);
    const scale = scales[index] as number;
    const target = picture === undefined ? `#seg${index}` : "#picture";
    // One video carries every segment: each one sets the zoom it starts at (a fade is already in the picture).
    const isStutter = segment.transition === "stutter";
    // A stutter shows the full frame first, then cuts to its framing.
    const opening = isStutter ? 1 : scale;
    if (picture !== undefined) tweens.push(hasCamera ? `tl.set("#picture", { scale: ${opening}${upright}, transformOrigin: "${originOf(segment)}" }, ${start});` : `tl.set("#picture", { scale: ${opening}${upright} }, ${start});`);
    if (isStutter) {
      if (picture === undefined) tweens.push(`tl.set("${target}", { scale: 1 }, ${start});`);
      tweens.push(`tl.set("${target}", { scale: ${scale} }, ${picture === undefined ? r3(start + STUTTER_FRAMES / FOOTAGE_FPS) : getFrameTime(frame + STUTTER_FRAMES)});`);
    }
    if (picture === undefined && segment.transition === "fade" && index > 0) {
      tweens.push(`tl.fromTo("${target}", { opacity: 0 }, { opacity: 1, duration: ${fadeSecondsAt(index)}, ease: "none", immediateRender: false }, ${start});`);
    }
    if (isComposed[index] === true) {
      for (const set of getComposedScaleSets({ segment, start, scale, kenBurnsFactor: kenBurnsScale, punches: punchesOf(index) })) {
        tweens.push(`tl.set("${target}", { scale: ${set.scale}${set.rotation === undefined ? "" : `, rotation: ${set.rotation}`} }, ${set.t});`);
      }
      return;
    }
    const { camera } = segment;
    if (camera !== undefined && isCameraMoving(camera)) {
      const seconds = getCameraMoveSeconds(camera, segment.end - segment.start);
      tweens.push(`tl.fromTo("${target}", { scale: ${camera.from} }, { scale: ${camera.to}, duration: ${seconds}, ease: "${getCameraGsapEase(camera.ease)}", immediateRender: false }, ${start});`);
    }
    const ease = eases[index] as number;
    if (ease > 0) {
      // Eases from the scale on screen before the cut, so the punch-in (or back out) reads as one move of the camera.
      tweens.push(
        `tl.fromTo("${target}", { scale: ${scales[index - 1] as number} }, { scale: ${scales[index] as number}, duration: ${r3(ease / FOOTAGE_FPS)}, ease: "power1.out", immediateRender: false }, ${start});`,
      );
    }
    if (segment.motion === "kenburns") {
      tweens.push(
        `tl.fromTo("${target}", { scale: ${scale} }, { scale: ${r3(scale * kenBurnsScale)}, duration: ${r3(segment.end - segment.start)}, ease: "none", immediateRender: false }, ${start});`,
      );
    }
  });

  // --- Overlays: the punch-in zooms the segment's picture (eased in, held, eased back), the others are clips of their own ---
  const overlays = input.overlays ?? [];
  for (const overlay of overlays) {
    if (overlay.kind !== "punch_in" || isComposed[overlay.segment] === true) continue;
    const target = picture === undefined ? `#seg${overlay.segment}` : "#picture";
    const base = scales[overlay.segment] as number;
    const peak = r3(base * overlay.scale);
    // A tilted punch-in turns the picture with its zoom, about the same origin, along the same ease.
    const [level, turned] = overlay.tilt === undefined ? ["", ""] : [", rotation: 0", `, rotation: ${overlay.tilt}`];
    tweens.push(
      `tl.fromTo("${target}", { scale: ${base}${level} }, { scale: ${peak}${turned}, duration: ${overlay.ease}, ease: "sine.inOut", immediateRender: false }, ${overlay.start});`,
      `tl.fromTo("${target}", { scale: ${peak}${turned} }, { scale: ${base}${level}, duration: ${overlay.ease}, ease: "sine.inOut", immediateRender: false }, ${r3(overlay.end - overlay.ease)});`,
    );
  }

  // --- Shrinks: the picture and the captions, each in a stage of its own, drop into the window together ---
  const shrinks = overlays.filter((overlay): overlay is Extract<ResolvedOverlay, { kind: "shrink" }> => overlay.kind === "shrink");
  const shrink = getShrinkMarkup(shrinks, { frame, colors: c, picture, edl, starts, clips: assets.clips });
  tweens.push(...shrink.tweens);

  // --- Captions: plain phrases, the pill that lights each word, or the turned ribbon ---
  const isHighlight = film.captionStyle === "highlight";
  const isRibbon = film.captionStyle === "ribbon";
  const highlight = isHighlight ? getCaptionHighlight(film, c) : ({ ok: true, look: { style: "text", color: c.captionHighlight } } as const);
  // The pipeline refuses such a film before it composes; reaching here is a bug.
  if (!highlight.ok) throw new Error(`composeFootage: ${highlight.error}`);
  const look = highlight.look;
  const isBox = isHighlight && look.style === "box";
  const isUnderline = isHighlight && look.style === "underline";
  const entrance = getCaptionEntranceTween(film.captionEntrance);
  const caption = getFootageCaptionChunks(film, words);
  const spans = getCaptionSpans(caption, cutEnd);
  const boxes = getCaptionChunkLayouts(caption, edl, captionBox);
  const yieldWindows = film.captions ? getCaptionYieldWindows(overlays) : [];
  // A card an overlay it gives way to leaves only a moment of is not drawn (no flash as the overlay leaves).
  const isLost = caption.map((_, i) => isCaptionLostToYield(spans[i] as CaptionSpan, yieldWindows));
  const captionHtml = caption
    .map((chunk, i) => {
      if (isLost[i] === true) return "";
      const { start, end: stop } = spans[i] as CaptionSpan;
      const place = boxes[i] ?? captionBox;
      // A chunk in a segment's own box overrides the shared rule's anchor; one in the film's box is written as before.
      const style = isSameCaptionPlace(place, captionBox) ? "" : ` style="${place.bottom === undefined ? `bottom:auto;top:${place.top}px` : `top:auto;bottom:${place.bottom}px`}"`;
      const box = isRibbon
        ? `<p class="ribbon"><span class="rb">${escapeHtml(toCaptionDisplayText(film, chunk.words.map((w) => w.text).join(" "), input.locale))}</span></p>`
        : isHighlight
        ? `<p class="pill">${chunk.words.map((w, j) => `<span id="cw${i}_${j}">${isBox ? `<i class="hl" id="cb${i}_${j}"></i>` : ""}${isUnderline ? `<i class="ul" id="cu${i}_${j}"></i>` : ""}${escapeHtml(w.text)}</span>`).join(" ")}</p>`
        : `<p class="phrase${input.captionInks?.[i] === "dark" ? " dark" : ""}">${escapeHtml(chunk.words.map((w) => w.text).join(" "))}</p>`;
      return `<div id="cap${i}" class="clip caption${isRibbon ? " turned" : ""}" data-start="${start}" data-duration="${r3(stop - start)}"${style}>${box}</div>`;
    })
    .filter((html) => html !== "")
    .join("\n  ");

  // The captions give way to an overlay that asks for it (`captions_yield`): faded out while it shows.
  const captionYield = getCaptionYieldTweens(yieldWindows);
  const captionFit = film.captions && film.captionMaxLines !== undefined ? getCaptionFitScript(film.captionMaxLines, Math.round(captionBox.fontSize * CAPTION_MIN_FONT_SCALE)) : "";

  // --- Sound ---
  const sfx = [...getFootageSfxCues(film, edl, assets.sfx), ...(assets.soundEffects ?? [])];
  const audio = [
    `<audio id="speech" src="${escapeHtml(assets.speech)}" data-start="0" data-duration="${cutEnd}" data-volume="1"></audio>`,
    ...(assets.music === null ? [] : [`<audio id="music" src="${escapeHtml(assets.music)}" data-start="0" data-duration="${end}" data-volume="1"></audio>`]),
    ...sfx.map((s, i) => `<audio id="sfx${i}" src="${escapeHtml(s.src)}" data-start="${s.t}" data-duration="${s.dur}" data-volume="${s.volume}"></audio>`),
  ].join("\n  ");

  const tail = r3(end - cutEnd);
  const endCard = film.endCard;
  const lastFrameHtml = `<img id="last" class="clip shot" src="${escapeHtml(assets.lastFrame)}" data-start="${cutEnd}" data-duration="${tail}" />`;
  // The full card's entrances were timed for 3 s; a shorter card plays them faster, so the last one ends on screen.
  const pace = endCard === null ? 1 : Math.min(1, getEndCardSeconds(endCard) / DEFAULT_END_CARD_SECONDS);
  const paced = (seconds: number): number => r3(seconds * pace);
  const endCardHtml =
    endCard === null
      ? ""
      : endCard.layout === "logo"
        ? `${lastFrameHtml}
  ${getLogoCardHtml(endCard, assets.logo, input.brandName)}`
        : `${lastFrameHtml}
  <div class="shade" id="shade"></div>
  <div class="endcard">
    <div class="brand" id="ec-brand">${assets.logo === null ? "" : `<img class="logo" src="${escapeHtml(assets.logo)}" alt="" />`}<span>${escapeHtml(input.brandName)}</span></div>
    <p class="headline" id="ec-headline">${escapeHtml(endCard.headline)}</p>
    <p class="url" id="ec-url">${escapeHtml(endCard.url)}</p>
    ${endCard.note.length > 0 ? `<p class="note" id="ec-note">${escapeHtml(endCard.note)}</p>` : ""}
  </div>`;
  const endCardTweens =
    endCard === null
      ? []
      : endCard.layout === "logo"
        ? [`tl.fromTo("#ec-logo-card", { opacity: 0 }, { opacity: 1, duration: ${r3(endCard.fadeSeconds ?? DEFAULT_LOGO_END_CARD_FADE_SECONDS)}, ease: "none" }, ${cutEnd});`]
        : [
            `tl.fromTo("#shade", { opacity: 0 }, { opacity: 0.82, duration: ${paced(0.45)}, ease: "power2.out" }, ${cutEnd});`,
            `tl.fromTo("#ec-brand", { y: 30, opacity: 0 }, { y: 0, opacity: 1, duration: ${paced(0.5)}, ease: "power3.out" }, ${r3(cutEnd + paced(0.3))});`,
            `tl.fromTo("#ec-headline", { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: ${paced(0.6)}, ease: "power3.out" }, ${r3(cutEnd + paced(0.45))});`,
            `tl.fromTo("#ec-url", { y: 30, opacity: 0, scale: 0.94 }, { y: 0, opacity: 1, scale: 1, duration: ${paced(0.55)}, ease: "power3.out" }, ${r3(cutEnd + paced(0.9))});`,
            ...(endCard.note.length > 0 ? [`tl.fromTo("#ec-note", { opacity: 0 }, { opacity: 1, duration: ${paced(0.5)}, ease: "power2.out" }, ${r3(cutEnd + paced(1.3))});`] : []),
          ];
  const logoBox = getLogoCardBox(film, frame);

  const bodyFont = fontStack(fonts.body, "sans-serif");
  const headingFont = fonts.heading === null ? bodyFont : fontStack(fonts.heading, "sans-serif");
  const interfaceFont = fonts.interface == null ? bodyFont : fontStack(fonts.interface, "sans-serif");
  const faces = [...fontFaces(fonts.body), ...fontFaces(fonts.heading), ...fontFaces(fonts.interface ?? null)];
  const overlayMarkup = getOverlayMarkup(overlays, { colors: c, headingFont, interfaceFont, locale: input.locale, frame, ...(input.style === undefined ? {} : { style: input.style }) });

  return assertLocalReferences(`<!doctype html>
<html lang="${escapeHtml(input.locale)}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=${frame.width}, height=${frame.height}" />
<title>${escapeHtml(film.title)}</title>
<script src="assets/gsap.min.js"></script>
<style>
${faces.join("\n")}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:${frame.width}px;height:${frame.height}px;overflow:hidden;background:#000}
#root{position:relative;width:${frame.width}px;height:${frame.height}px;overflow:hidden;background:#000;font-family:${bodyFont};color:${c.foreground}}
.shot{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 42%}
.shade{position:absolute;inset:0;background:${c.background};opacity:0}
.caption{position:absolute;left:${captionBox.left}px;right:${captionBox.right}px;${getCaptionPositionCss(captionBox)};display:flex;justify-content:center}
.pill{${getCaptionPillCss(captionBox.fontSize)};border-radius:22px;background:${c.captionBackground};box-shadow:0 14px 44px rgba(0,0,0,.5);color:${c.captionText}}
${input.style === undefined ? "" : `${getStyledPillCss(input.style, look.style === "box" ? look.box : c.captionHighlight)}\n`}.pill span{display:inline-block}
${isBox ? `.pill{position:relative;z-index:0}
.pill span{position:relative}
.hl{position:absolute;top:0;bottom:0;left:-${CAPTION_HIGHLIGHT_BOX_PADDING_EM}em;right:-${CAPTION_HIGHLIGHT_BOX_PADDING_EM}em;z-index:-1;border-radius:${CAPTION_HIGHLIGHT_BOX_RADIUS}px;background:${look.box};opacity:0}
` : ""}${isUnderline ? `.pill span{position:relative}
.ul{position:absolute;left:0;right:0;top:${CAPTION_UNDERLINE_EM.top}em;height:${CAPTION_UNDERLINE_EM.thickness}em;border-radius:${CAPTION_UNDERLINE_EM.thickness / 2}em;background:${look.color};opacity:0}
` : ""}${isRibbon ? `${getRibbonCaptionCss(captionBox.fontSize, getCaptionRibbonTilt(film), { background: c.captionBackground, text: c.captionText })}\n` : ""}.phrase{font-weight:650;font-size:${captionBox.fontSize}px;line-height:${CAPTION_LINE_HEIGHT};letter-spacing:${toCssEm(CAPTION_LETTER_SPACING_EM)};text-align:center;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.55),0 0 18px rgba(0,0,0,.35)}
${input.captionInks?.includes("dark") === true ? `.phrase.dark{${DARK_INK_CSS}}\n` : ""}.endcard{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 80px;text-align:center}
.brand{display:flex;justify-content:center;align-items:center;gap:18px;font-family:${headingFont};font-size:46px}
.logo{height:60px;width:auto}
.headline{font-family:${headingFont};font-weight:500;font-size:${input.headlineSize}px;letter-spacing:-.025em;line-height:1.02;margin-top:44px}
.url{display:inline-block;margin-top:40px;padding:20px 38px;border-radius:${input.style === undefined ? "999px" : getCornerRadiusCss(input.style.cornerRadius)};font-size:44px;font-weight:600;color:${c.onCta};background:${c.cta}}
.note{margin-top:26px;font-size:30px;color:${c.muted}}
.logocard{position:absolute;inset:0;background:${c.background};opacity:0}
.logobox{position:absolute;top:${logoBox.top}px;bottom:${logoBox.bottom}px;left:${logoBox.left}px;right:${logoBox.right}px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:48px;text-align:center}
.mark{display:block;max-width:min(100%,${LOGO_CARD_MARK.width}px);max-height:${LOGO_CARD_MARK.height}px;width:auto;height:auto}
.mark.vector{width:min(100%,${LOGO_CARD_MARK.width}px);height:${LOGO_CARD_MARK.height}px;object-fit:contain}
.markname{font-family:${headingFont};font-weight:600;font-size:96px;letter-spacing:-.02em}
.logoline{font-family:${headingFont};font-weight:600;font-size:${LOGO_CARD_LINE_SIZE}px;line-height:1.15;letter-spacing:-.01em}
${overlayMarkup.css.map((rule) => `${rule}\n`).join("")}${shrink.css.map((rule) => `${rule}\n`).join("")}</style>
</head>
<body>
<div id="root" data-composition-id="${COMPOSITION_ID}" data-start="0" data-duration="${end}" data-width="${frame.width}" data-height="${frame.height}">
  ${shrinks.length === 0 ? segments.join("\n  ") : `${shrink.fills.map((element) => `${element}\n  `).join("")}<div id="stage" class="stage">\n  ${segments.join("\n  ")}\n  </div>`}
  ${endCardHtml}
  ${overlayMarkup.html.map((element) => `${element}\n  `).join("")}${shrinks.length === 0 ? captionHtml : `<div id="stage-captions" class="stage">\n  ${captionHtml}\n  </div>`}
  ${audio}
</div>
${captionFit}<script>
const tl = gsap.timeline({ paused: true });
${tweens.join("\n")}
const captions = ${JSON.stringify(isHighlight ? caption.map((chunk, i) => (isLost[i] === true ? [] : chunk.words.map((w) => w.start))) : isRibbon ? caption.map((chunk, i) => (isLost[i] === true ? [] : [chunk.start])) : [])};
captions.forEach((words, i) => {
  if (words.length === 0) return;
${entrance === null ? "" : `  tl.fromTo("#cap" + i + " ${isRibbon ? ".ribbon" : ".pill"}", ${toTweenVars(entrance.from)}, ${toTweenVars(entrance.to)}, Math.max(0, words[0] - 0.05));\n`}${
  isRibbon
    ? ""
    : look.style === "underline"
    ? `  words.forEach((t, j) => tl.fromTo("#cu" + i + "_" + j, { opacity: 0 }, { opacity: 1, duration: 0.06, immediateRender: false }, t).to("#cu" + i + "_" + j, { opacity: 0, duration: 0.2 }, t + ${CAPTION_HIGHLIGHT_SECONDS}));`
    : look.style === "box"
    ? `  words.forEach((t, j) => {
    tl.fromTo("#cb" + i + "_" + j, { opacity: 0 }, { opacity: 1, duration: 0.06, immediateRender: false }, t).to("#cb" + i + "_" + j, { opacity: 0, duration: 0.2 }, t + ${CAPTION_HIGHLIGHT_SECONDS});
    tl.fromTo("#cw" + i + "_" + j, { color: "${c.captionText}" }, { color: "${look.text}", duration: 0.06, immediateRender: false }, t).to("#cw" + i + "_" + j, { color: "${c.captionText}", duration: 0.2 }, t + ${CAPTION_HIGHLIGHT_SECONDS});
  });`
    : `  words.forEach((t, j) => tl.fromTo("#cw" + i + "_" + j, { color: "${c.captionText}" }, { color: "${look.color}", duration: 0.06, immediateRender: false }, t).to("#cw" + i + "_" + j, { color: "${c.captionText}", duration: 0.2 }, t + 0.32));`
}
});
${captionYield.map((tween) => `${tween}\n`).join("")}${overlayMarkup.tweens.map((tween) => `${tween}\n`).join("")}${endCardTweens.join("\n")}
tl.set({}, {}, ${end});
window.__timelines = window.__timelines || {};
window.__timelines["${COMPOSITION_ID}"] = tl;
</script>
</body>
</html>
`);
}

/** The stages a shrink moves: the picture's and the captions', so the captions keep their place inside the window. */
const SHRINK_TARGETS = "#stage, #stage-captions";

/** A shrink's stage transform at its window, about the frame's middle (GSAP's default origin), as tween vars. */
export function getShrinkStageVars(shrink: Extract<ResolvedOverlay, { kind: "shrink" }>, frame: { width: number; height: number }): { x: number; y: number; scaleX: number; scaleY: number } {
  const scaleX = shrink.rect.width / frame.width;
  const scaleY = shrink.rect.height / frame.height;
  return { x: r3(shrink.rect.left - (frame.width / 2) * (1 - scaleX)), y: r3(shrink.rect.top - (frame.height / 2) * (1 - scaleY)), scaleX: r4(scaleX), scaleY: r4(scaleY) };
}

/**
 * The shrinks' backdrops, CSS and tweens: a `brand` fill is a timed full-frame block of its colour, a `blur` fill a
 * timed copy of the picture over the shrink's span, blurred and darkened, under the stages; `black` is the root's own.
 * At its start a shrink turns and rounds the stages (both constant over it) and moves them into its window, at once or
 * over its `pop` (`power1.out, a quadratic ease`), and back at its end (or over its last `pop`, `power1.in`).
 */
function getShrinkMarkup(
  shrinks: readonly Extract<ResolvedOverlay, { kind: "shrink" }>[],
  input: { frame: { width: number; height: number }; colors: BrandColors; picture: string | undefined; edl: Edl; starts: readonly number[]; clips: Record<string, string> },
): { fills: string[]; css: string[]; tweens: string[] } {
  if (shrinks.length === 0) return { fills: [], css: [], tweens: [] };
  const { frame } = input;
  const blur = r3((SHRINK_BLUR.radius * frame.width) / 1080);
  const css = [".stage{position:absolute;inset:0;overflow:hidden}", ".shrinkfill{position:absolute;inset:0}", `.shrinkblur{filter:blur(${String(blur)}px) brightness(${String(SHRINK_BLUR.brightness)})}`];
  const fills: string[] = [];
  const tweens: string[] = [];
  for (const shrink of shrinks) {
    const span = `data-start="${String(shrink.start)}" data-duration="${String(r3(shrink.end - shrink.start))}"`;
    if (shrink.fill === "brand") fills.push(`<div id="sf${String(shrink.index)}" class="clip shrinkfill" ${span} style="background:${shrink.color ?? input.colors.background}"></div>`);
    if (shrink.fill === "blur") {
      const segment = input.edl.segments[shrink.segment] as EdlSegment;
      const [src, media] = input.picture === undefined ? [input.clips[segment.clip] ?? "", r3(segment.start + shrink.start - (input.starts[shrink.segment] as number))] : [input.picture, shrink.start];
      fills.push(`<video id="sf${String(shrink.index)}" class="clip shot shrinkblur" src="${escapeHtml(src)}" ${span.replace("data-duration", `data-media-start="${String(media)}" data-duration`)} muted playsinline></video>`);
    }
    const window = getShrinkStageVars(shrink, frame);
    const held = `x: ${String(window.x)}, y: ${String(window.y)}, scaleX: ${String(window.scaleX)}, scaleY: ${String(window.scaleY)}`;
    const full = "x: 0, y: 0, scaleX: 1, scaleY: 1";
    const look = [`rotation: ${String(shrink.tilt ?? 0)}`, ...(shrink.radius > 0 ? [`borderRadius: "${String(r3(shrink.radius / window.scaleX))}px / ${String(r3(shrink.radius / window.scaleY))}px"`] : [])].join(", ");
    const plain = ["rotation: 0", ...(shrink.radius > 0 ? ['borderRadius: "0px"'] : [])].join(", ");
    if (shrink.pop === 0) {
      tweens.push(`tl.set("${SHRINK_TARGETS}", { ${held}, ${look} }, ${String(shrink.start)});`, `tl.set("${SHRINK_TARGETS}", { ${full}, ${plain} }, ${String(shrink.end)});`);
      continue;
    }
    tweens.push(
      `tl.set("${SHRINK_TARGETS}", { ${look} }, ${String(shrink.start)});`,
      `tl.fromTo("${SHRINK_TARGETS}", { ${full} }, { ${held}, duration: ${String(shrink.pop)}, ease: "power1.out", immediateRender: false }, ${String(shrink.start)});`,
      `tl.fromTo("${SHRINK_TARGETS}", { ${held} }, { ${full}, duration: ${String(shrink.pop)}, ease: "power1.in", immediateRender: false }, ${String(r3(shrink.end - shrink.pop))});`,
      `tl.set("${SHRINK_TARGETS}", { ${plain} }, ${String(shrink.end)});`,
    );
  }
  return { fills, css, tweens };
}

/** Tween vars as the page's script writes them: `{ y: 14, opacity: 0 }`, strings quoted. */
function toTweenVars(vars: Record<string, number | string>): string {
  return `{ ${Object.entries(vars).map(([key, value]) => `${key}: ${typeof value === "string" ? JSON.stringify(value) : String(value)}`).join(", ")} }`;
}

/**
 * A `ribbon` caption's rules: the caption box turned `tilt` degrees (counter-clockwise positive, as the draft turns it)
 * about its middle; its capitals bold and centred, each wrapped line on its own flat strip of `background`
 * (`box-decoration-break: clone` repeats the strip's padding and corner on every line).
 */
export function getRibbonCaptionCss(fontSize: number, tilt: number, colors: { background: string; text: string }): string {
  const { lineHeight, padding, radius, weight } = CAPTION_RIBBON;
  return [
    `.caption.turned{transform:rotate(${String(-tilt)}deg);transform-origin:50% 50%}`,
    `.ribbon{font-weight:${String(weight)};font-size:${String(fontSize)}px;line-height:${String(lineHeight)};letter-spacing:${toCssEm(CAPTION_RIBBON_LETTER_SPACING_EM)};text-align:center;color:${colors.text}}`,
    `.rb{background:${colors.background};padding:${String(padding.y)}em ${String(padding.x)}em;border-radius:${String(radius)}px;-webkit-box-decoration-break:clone;box-decoration-break:clone}`,
  ].join("\n");
}

/** The caption pill's rule in the brand's style, after the pill's own: its radius, padding, shadow and border in `accent`. */
export function getStyledPillCss(style: BrandStyle, accent: string): string {
  const pad = getStylePadding(CAPTION_PILL_PADDING, style.padding);
  return `.pill{border-radius:${getCornerRadiusCss(getCaptionCornerRadius(style))};padding:${String(pad.y)}px ${String(pad.x)}px;box-shadow:${getStyleShadowCss(style)};border:${getStyleBorderCss(style, accent)}}`;
}

/**
 * The logo card (`layout: "logo"`): the brand's background over the whole frame, the logo (an SVG drawn as a vector to
 * fill its box, a PNG at most at its own size, so neither is drawn soft) or the brand name, and the optional line.
 */
function getLogoCardHtml(card: LogoFootageEndCard, logo: string | null, brandName: string): string {
  const isVector = logo !== null && /\.svg$/i.test(logo);
  const mark = logo === null ? `<span class="markname">${escapeHtml(brandName)}</span>` : `<img class="mark${isVector ? " vector" : ""}" src="${escapeHtml(logo)}" alt="" />`;
  const line = card.line.trim().length > 0 ? `<p class="logoline">${escapeHtml(card.line)}</p>` : "";
  return `<div class="logocard" id="ec-logo-card"><div class="logobox">${mark}${line}</div></div>`;
}

/**
 * Where the logo card's content sits, in px from the frame's edges: a 9:16 film keeps it inside its caption preset's
 * safe zone (`CAPTION_SAFE_ZONES`, `all` without a preset), centred between equal sides; other frames keep 80 px.
 */
export function getLogoCardBox(film: Pick<FootageFilm, "format" | "captionPreset">, frame: { width: number; height: number }): { top: number; bottom: number; left: number; right: number } {
  if (film.format !== "9:16" || frame.height !== 1920) return { top: 80, bottom: 80, left: 80, right: 80 };
  const zone = CAPTION_SAFE_ZONES[film.captionPreset ?? "all"];
  const side = Math.max(zone.left, zone.right);
  return { top: zone.top, bottom: zone.bottom, left: side, right: side };
}

/**
 * A page script that shrinks each caption's font in 1 px steps until its text takes at most `maxLines` lines, or the
 * font reaches `minFontSize`. Only the browser knows how the font wraps, so it measures there: once at load and again
 * when the fonts are ready (hyperframes waits for them before the first frame). Hidden clips keep their layout.
 */
function getCaptionFitScript(maxLines: number, minFontSize: number): string {
  return `<script>
(() => {
  const captionMaxLines = ${maxLines}, captionMinFontSize = ${minFontSize};
  const countLines = (el) => {
    const style = getComputedStyle(el);
    return Math.round((el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)) / parseFloat(style.lineHeight));
  };
  const fit = () => document.querySelectorAll(".caption > p").forEach((el) => {
    el.style.fontSize = "";
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (countLines(el) > captionMaxLines && size > captionMinFontSize) {
      size -= 1;
      el.style.fontSize = size + "px";
    }
  });
  fit();
  if (document.fonts) document.fonts.ready.then(fit);
})();
</script>
`;
}
