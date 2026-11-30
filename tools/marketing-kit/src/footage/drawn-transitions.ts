import type { Frame } from "./normalize.js";
import { FOOTAGE_FPS } from "./normalize.js";

/**
 * Drawn transitions between two shots, the same frames in the draft (`draft.ts`) and the render's picture
 * (`picture.ts`): both give the outgoing segment a tail that plays on under the incoming one, as a dissolve does, and
 * blend the tail with the incoming head through `buildDrawnTransitionFilters`. Nothing is taken from outside the code:
 * the paper's grain is ffmpeg's noise, its torn edge a sum of sines.
 *
 * - `whip`: the outgoing shot slides left faster and faster under a growing horizontal blur (8 frames), the incoming
 *   one slides in from the right still blurred, lands from 110 % and comes sharp (6 frames). No sound of its own.
 * - `card`: the incoming shot appears in the middle as a small card (a quarter of the frame, tilted 3°, rounded
 *   corners) and grows over the outgoing one until it fills the frame, eased out.
 * - `paper`: a paper grain settles over the outgoing shot (4 frames), then a torn edge opens from the middle onto the
 *   incoming one (8 frames).
 * - `zoom_blur`: the outgoing shot zooms in under a growing blur (5 frames), the incoming one starts zoomed in and
 *   blurred and settles back to the full frame, sharp (5 frames).
 * - `slide`: the incoming shot slides in over the outgoing one from the side its `direction` names, eased out.
 * - `push`: the incoming shot pushes the outgoing one out of the frame towards `direction`, eased out.
 * - `glitch`: 3 frames of the outgoing shot and 3 of the incoming one, each shifted sideways and split into its colour
 *   channels by a different amount, settling on the incoming shot.
 * - `light_leak`: a warm flare washes over the frame from its top left corner while the shots dissolve under it.
 * - `spin`: the outgoing shot turns away (up to 12°) and the incoming one turns back in, zoomed just enough to keep the
 *   corners filled, blurred about the cut.
 * - `match_cut`: the incoming shot fades in over 7 frames, its subject laid on the outgoing one's (`match`), and eases
 *   to its own place by the last frame; without `match` a short dissolve.
 *
 * The `stutter` is not drawn here: it is a scale (the first `STUTTER_FRAMES` frames at the full frame, then the
 * segment's tight framing), set where the other zooms are (`getSegmentScales`, the draft's zoom).
 */

export const DRAWN_TRANSITIONS = ["whip", "card", "paper", "zoom_blur", "slide", "push", "glitch", "light_leak", "spin", "match_cut"] as const;

export type DrawnTransition = (typeof DRAWN_TRANSITIONS)[number];

/** Each drawn transition's length in frames at 30 fps (the reference reels, measured). */
export const DRAWN_TRANSITION_FRAMES: Readonly<Record<DrawnTransition, number>> = {
  whip: 14,
  card: 13,
  paper: 12,
  zoom_blur: 10,
  slide: 12,
  push: 12,
  glitch: 6,
  light_leak: 14,
  spin: 12,
  match_cut: 8,
};

/** Where a `slide` or a `push` moves: `left` brings the incoming shot in from the right edge, moving left. */
export const TRANSITION_DIRECTIONS = ["left", "right", "up", "down"] as const;

export type TransitionDirection = (typeof TRANSITION_DIRECTIONS)[number];

/** The direction a `slide` or a `push` takes when the segment names none. */
export const DEFAULT_TRANSITION_DIRECTION: TransitionDirection = "left";

/** The drawn transitions that move towards a direction. */
export const DIRECTED_TRANSITIONS: readonly DrawnTransition[] = ["slide", "push"];

/** A point of the frame, in fractions of its width (`x`) and height (`y`). */
export interface TransitionPoint {
  x: number;
  y: number;
}

/**
 * Where a `match_cut`'s subject is: `from` on the outgoing shot's last frame, `to` on the incoming shot's first one
 * (fractions of the frame). The incoming shot starts moved so `to` lies on `from`, then eases to its own place.
 */
export interface TransitionMatch {
  from: TransitionPoint;
  to: TransitionPoint;
}

/** How a drawn transition is drawn beyond its kind: a slide's or a push's direction, a match cut's subject. */
export interface DrawnTransitionStyle {
  direction?: TransitionDirection;
  match?: TransitionMatch;
}

/** The whip's outgoing half; the rest of its frames are the incoming shot landing. */
export const WHIP_OUT_FRAMES = 8;

/** The paper's grain fade-in over the outgoing shot, before the tear opens. */
export const PAPER_FADE_FRAMES = 4;

/** How many frames a stutter shows the full frame before its tight framing. */
export const STUTTER_FRAMES = 5;

/** The stutter's tight framing when the segment sets no camera of its own. */
export const STUTTER_SCALE = 1.5;

/** How far the whip slides on each side, as a share of the frame's width. */
const WHIP_TRAVEL = 0.6;
/** The whip's horizontal blur on its outgoing frames, as a share of the frame's width (0: sharp). */
const WHIP_OUT_BLUR = [0, 0, 0, 0.002, 0.006, 0.014, 0.028, 0.05] as const;
/** The whip's blur on its incoming frames, falling to sharp. */
const WHIP_IN_BLUR = [0.042, 0.022, 0.01, 0.004, 0.0015, 0] as const;
/** The whip's landing zoom on the incoming shot. */
const WHIP_LANDING_SCALE = 1.1;

/** The card's first size (a share of the frame), tilt in radians (3°) and corner radius (a share of the width). */
const CARD_START_SCALE = 0.25;
const CARD_START_TILT = 0.0524;
const CARD_CORNER = 0.035;

/** The paper's colour, how strongly its grain multiplies the outgoing shot, how far the tear opens and its rim. */
const PAPER_COLOR = "0xEDE6D8";
const PAPER_STRENGTH = 0.55;
const PAPER_OPEN = 0.62;
const PAPER_RIM = 0.012;
/** The torn edge across the height: a sum of sines (amplitude as a share of the width, frequency, phase). */
const PAPER_TEAR: readonly (readonly [number, number, number])[] = [
  [0.035, 31, 1.3],
  [0.02, 83, 0.7],
  [0.012, 197, 2.1],
  [0.006, 421, 0.4],
];
/** The paper's white at the torn rim (luma, limited range). */
const PAPER_RIM_LUMA = 232;

/** The zoom blur's outgoing frames, its tightest zoom at the cut and its blur on each frame (shares of the width). */
const ZOOM_BLUR_OUT_FRAMES = 5;
const ZOOM_BLUR_SCALE = 1.3;
const ZOOM_BLUR_OUT = [0, 0.002, 0.006, 0.013, 0.024] as const;
const ZOOM_BLUR_IN = [0.02, 0.011, 0.005, 0.0015, 0] as const;

/** The glitch's outgoing frames, each frame's sideways shift and its colour split (shares of the width). */
const GLITCH_OUT_FRAMES = 3;
const GLITCH_SHIFT = [0.02, -0.06, 0.11, -0.08, 0.035, 0] as const;
const GLITCH_SPLIT = [0.008, 0.02, 0.035, 0.028, 0.012, 0] as const;

/** The light leak's colour (limited-range Y, Cb, Cr of a warm orange) and its strongest wash at mid-transition. */
const LEAK_COLOR = "0xFFB060";
const LEAK_STRENGTH = 0.8;

/** The spin's outgoing frames, its widest turn in radians (12°) and its blur at the turn (a share of the width). */
const SPIN_OUT_FRAMES = 6;
const SPIN_ANGLE = 0.2094;
const SPIN_OUT_BLUR = [0, 0, 0.002, 0.005, 0.01, 0.016] as const;
const SPIN_IN_BLUR = [0.014, 0.008, 0.004, 0.0015, 0, 0] as const;

/** The frames a match cut takes to fade the incoming shot in fully. */
const MATCH_FADE_FRAMES = 7;

const r4 = (value: number): number => Math.round(value * 10000) / 10000 || 0;

/** A segment's drawn style: its `direction` and its `match`, only those it sets. */
export function getDrawnTransitionStyle(segment: DrawnTransitionStyle): DrawnTransitionStyle {
  return { ...(segment.direction === undefined ? {} : { direction: segment.direction }), ...(segment.match === undefined ? {} : { match: segment.match }) };
}

/** Whether a transition is one of the drawn ones. */
export function isDrawnTransition(transition: string): transition is DrawnTransition {
  return (DRAWN_TRANSITIONS as readonly string[]).includes(transition);
}

/** The frames the outgoing segment plays on under the incoming one: a fade's own or the film's, a drawn transition's own, else 0. */
export function getTransitionOverlapFrames(segment: { transition: string; fadeFrames?: number | undefined }, filmFadeFrames: number): number {
  if (segment.transition === "fade") return segment.fadeFrames ?? filmFadeFrames;
  return isDrawnTransition(segment.transition) ? DRAWN_TRANSITION_FRAMES[segment.transition] : 0;
}

export interface DrawnTransitionFiltersInput extends DrawnTransitionStyle {
  kind: DrawnTransition;
  /** The outgoing tail's label: exactly the transition's frames, the frame's size, yuv420p at 30 fps. */
  outgoing: string;
  /** The incoming head's label, the same. */
  incoming: string;
  /** The label the blended frames go out on (as many frames, yuv420p, 30 fps). */
  output: string;
  frame: Frame;
  /** A prefix for the graph's inner labels, unique in the graph. */
  prefix: string;
}

/** The filter chains (to join with `;`) that blend an outgoing tail and an incoming head into the transition's frames. */
export function buildDrawnTransitionFilters(input: DrawnTransitionFiltersInput): string[] {
  switch (input.kind) {
    case "whip":
      return buildWhipFilters(input);
    case "card":
      return buildCardFilters(input);
    case "paper":
      return buildPaperFilters(input);
    case "zoom_blur":
      return buildZoomBlurFilters(input);
    case "slide":
      return buildSlideFilters(input);
    case "push":
      return buildPushFilters(input);
    case "glitch":
      return buildGlitchFilters(input);
    case "light_leak":
      return buildLightLeakFilters(input);
    case "spin":
      return buildSpinFilters(input);
    case "match_cut":
      return buildMatchCutFilters(input);
  }
}

/**
 * The film's time base with every frame numbered on it, after a `trim`, a blend or a `concat`: each frame then has its
 * place, so a `concat` lays the pieces end to end. (An `fps` filter here drops the last frame of a stream whose frames
 * carry no duration, as `overlay`, `blend` and `interleave` leave them.)
 */
export const FRAME_TIMING = `settb=1/${FOOTAGE_FPS},setpts=N`;

/** The closing filters every transition ends on: the film's pixel format, square pixels and frame rate. */
function closeStream(): string {
  return `format=yuv420p,setsar=1,${FRAME_TIMING}`;
}

/** One `gblur` per frame of `sigmas` (shares of the width), horizontal only, on that frame alone; none for a sharp frame. */
function blurSteps(sigmas: readonly number[], width: number): string[] {
  return sigmas.flatMap((share, frame) => (share > 0 ? [`gblur=sigma=${r4(share * width)}:sigmaV=0:enable='eq(n,${String(frame)})'`] : []));
}

function buildWhipFilters(input: DrawnTransitionFiltersInput): string[] {
  const { width: w, height: h } = input.frame;
  const p = input.prefix;
  const inFrames = DRAWN_TRANSITION_FRAMES.whip - WHIP_OUT_FRAMES;
  const last = WHIP_OUT_FRAMES - 1;
  const land = inFrames - 1;
  // The slide wraps the shot around (a strip of the shot beside itself), so the blur streaks never show an edge.
  const out = [`hstack`, `crop=w=${w}:h=${h}:x='${w}*${WHIP_TRAVEL}*pow(n/${last},2)':y=0`, ...blurSteps(WHIP_OUT_BLUR, w), "setpts=PTS-STARTPTS", FRAME_TIMING];
  const into = [
    `hstack`,
    `crop=w=${w}:h=${h}:x='${w}*(1-${WHIP_TRAVEL}*pow(1-(n+1)/${inFrames},2))':y=0`,
    `zoompan=z='${WHIP_LANDING_SCALE}-${r4(WHIP_LANDING_SCALE - 1)}*(1-pow(1-on/${land},2))':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=${w}x${h}:fps=${FOOTAGE_FPS}`,
    ...blurSteps(WHIP_IN_BLUR, w),
    "setpts=PTS-STARTPTS",
    FRAME_TIMING,
  ];
  return [
    `[${input.outgoing}]trim=end_frame=${WHIP_OUT_FRAMES},setpts=PTS-STARTPTS,split[${p}o1][${p}o2]`,
    `[${p}o1][${p}o2]${out.join(",")}[${p}out]`,
    `[${input.incoming}]trim=start_frame=${WHIP_OUT_FRAMES}:end_frame=${DRAWN_TRANSITION_FRAMES.whip},setpts=PTS-STARTPTS,split[${p}i1][${p}i2]`,
    `[${p}i1][${p}i2]${into.join(",")}[${p}in]`,
    `[${p}out][${p}in]concat=n=2:v=1:a=0,${closeStream()}[${input.output}]`,
  ];
}

/** The card's size, tilt and corner on frame `k` (0-based) of `frames`, eased out (`1 - (1 - t)^2`) to the full frame. */
export function getCardFrame(k: number, frames: number = DRAWN_TRANSITION_FRAMES.card): { scale: number; tilt: number; corner: number } {
  const eased = 1 - (1 - (k + 1) / frames) ** 2;
  return { scale: r4(CARD_START_SCALE + (1 - CARD_START_SCALE) * eased), tilt: r4(CARD_START_TILT * (1 - eased)), corner: r4(CARD_CORNER * (1 - eased)) };
}

/** An even size of at least 2 px, as yuv420p needs. */
function toEven(value: number): number {
  return Math.max(2, 2 * Math.floor(value / 2));
}

function buildCardFilters(input: DrawnTransitionFiltersInput): string[] {
  const { width: w, height: h } = input.frame;
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.card;
  // Each frame is its own chain at a fixed size: a size that changes mid-stream breaks `geq` and `rotate`.
  const labels = Array.from({ length: frames }, (_, k) => `${p}c${String(k)}`);
  const chains = labels.map((label, k) => {
    const { scale, tilt, corner } = getCardFrame(k, frames);
    const radius = r4(corner * w);
    const chain = [`trim=start_frame=${String(k)}:end_frame=${String(k + 1)}`, `scale=${String(toEven(w * scale))}:${String(toEven(h * scale))}`];
    if (radius >= 0.5) {
      chain.push(`geq=lum='lum(X,Y)':cb='cb(X,Y)':cr='cr(X,Y)':a='255*lte(hypot(max(0,abs(X-W/2)-(W/2-${radius})),max(0,abs(Y-H/2)-(H/2-${radius}))),${radius})'`);
    }
    if (tilt > 0) chain.push(`rotate=${tilt}:c=black@0:ow=rotw(${tilt}):oh=roth(${tilt})`);
    chain.push(`pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black@0`, "setsar=1");
    return `[${p}s${String(k)}]${chain.join(",")}[${label}]`;
  });
  return [
    `[${input.incoming}]trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuva420p,split=${frames}${labels.map((_, k) => `[${p}s${String(k)}]`).join("")}`,
    ...chains,
    // One-frame chains keep their own times, so `interleave` lays them out in order (a `concat` of them drops frames).
    `${labels.map((label) => `[${label}]`).join("")}interleave=nb_inputs=${frames}[${p}card]`,
    `[${input.outgoing}]trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuv420p[${p}under]`,
    `[${p}under][${p}card]overlay=0:0:format=auto,${closeStream()}[${input.output}]`,
  ];
}

/** The paper's tear: a sum of sines along the height, as a share of the width (the `blend` expression's `Y` and `H`). */
function getTearExpression(): string {
  return `(${PAPER_TEAR.map(([amplitude, frequency, phase]) => `${amplitude}*sin(Y/H*${frequency}+${phase})`).join("+")})`;
}

/** How far the tear has opened on frame `N` (the `blend` expression's frame), as a share of the width; closed during the grain's fade. */
function getOpenExpression(frames: number): string {
  const opening = frames - PAPER_FADE_FRAMES;
  return `if(lt(N,${PAPER_FADE_FRAMES}),-1,${PAPER_OPEN}*(0.5-0.5*cos(PI*(N-${PAPER_FADE_FRAMES}+1)/${opening})))`;
}

function buildPaperFilters(input: DrawnTransitionFiltersInput): string[] {
  const { width: w, height: h } = input.frame;
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.paper;
  const strength = `min(1,(N+1)/${PAPER_FADE_FRAMES})*${PAPER_STRENGTH}`;
  // Below 0 inside the tear (the incoming shot), up to the rim the torn paper's white, beyond it the papered shot.
  const edge = `(abs(X/W-0.5)-(${getOpenExpression(frames)})-${getTearExpression()})`;
  const tear = (rim: number): string => `'if(lt(${edge},0),A,if(lt(${edge},${PAPER_RIM}),${String(rim)},B))'`;
  return [
    // A static grain (no temporal noise) softened more along the height, as paper fibres run.
    `color=c=${PAPER_COLOR}:s=${w}x${h}:r=${FOOTAGE_FPS},trim=end_frame=${frames},format=yuv420p,noise=c0s=28:c0f=a,gblur=sigma=${r4(Math.max(0.6, w / 900))}:sigmaV=${r4(Math.max(1.5, w / 360))}[${p}grain]`,
    `[${input.outgoing}]trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuv420p[${p}under]`,
    `[${input.incoming}]trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuv420p[${p}over]`,
    `[${p}under][${p}grain]blend=c0_expr='A*(1-${strength})+A*B/255*${strength}':c1_expr='A*(1-${strength})+B*${strength}':c2_expr='A*(1-${strength})+B*${strength}'[${p}papered]`,
    `[${p}over][${p}papered]blend=c0_expr=${tear(PAPER_RIM_LUMA)}:c1_expr=${tear(128)}:c2_expr=${tear(128)},${closeStream()}[${input.output}]`,
  ];
}

/** `1 - (1 - (n + 1) / frames)^2` as an ffmpeg expression of the frame number `variable`: 0 before the first frame, 1 on the last. */
function getEaseOutExpression(frames: number, variable: string): string {
  return `(1-pow(1-(${variable}+1)/${String(frames)},2))`;
}

/** One `gblur` per frame of `sigmas` (shares of the width), both ways, on that frame alone; none for a sharp frame. */
function blurBothSteps(sigmas: readonly number[], width: number): string[] {
  return sigmas.flatMap((share, frame) => (share > 0 ? [`gblur=sigma=${r4(share * width)}:enable='eq(n,${String(frame)})'`] : []));
}

/** A centred zoom of `expression` (a scale of the frame number `on`), at the frame's own size. */
function zoomAtCentre(expression: string, frame: Frame): string {
  return `zoompan=z='${expression}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=${String(frame.width)}x${String(frame.height)}:fps=${FOOTAGE_FPS}`;
}

function buildZoomBlurFilters(input: DrawnTransitionFiltersInput): string[] {
  const p = input.prefix;
  const total = DRAWN_TRANSITION_FRAMES.zoom_blur;
  const inFrames = total - ZOOM_BLUR_OUT_FRAMES;
  const rise = r4(ZOOM_BLUR_SCALE - 1);
  const out = [zoomAtCentre(`1+${String(rise)}*pow(on/${String(ZOOM_BLUR_OUT_FRAMES - 1)},2)`, input.frame), ...blurBothSteps(ZOOM_BLUR_OUT, input.frame.width), FRAME_TIMING];
  const into = [zoomAtCentre(`${String(ZOOM_BLUR_SCALE)}-${String(rise)}*(1-pow(1-on/${String(inFrames - 1)},2))`, input.frame), ...blurBothSteps(ZOOM_BLUR_IN, input.frame.width), FRAME_TIMING];
  return [
    `[${input.outgoing}]trim=end_frame=${String(ZOOM_BLUR_OUT_FRAMES)},setpts=PTS-STARTPTS,${out.join(",")}[${p}out]`,
    `[${input.incoming}]trim=start_frame=${String(ZOOM_BLUR_OUT_FRAMES)}:end_frame=${String(total)},setpts=PTS-STARTPTS,${into.join(",")}[${p}in]`,
    `[${p}out][${p}in]concat=n=2:v=1:a=0,${closeStream()}[${input.output}]`,
  ];
}

/** The incoming shot's place on frame `n` of a slide: off the frame on the side it comes from, eased onto it. */
function getSlideOffset(direction: TransitionDirection, frames: number): { x: string; y: string } {
  const rest = `(1-${getEaseOutExpression(frames, "n")})`;
  switch (direction) {
    case "left":
      return { x: `W*${rest}`, y: "0" };
    case "right":
      return { x: `-W*${rest}`, y: "0" };
    case "up":
      return { x: "0", y: `H*${rest}` };
    case "down":
      return { x: "0", y: `-H*${rest}` };
  }
}

function buildSlideFilters(input: DrawnTransitionFiltersInput): string[] {
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.slide;
  const { x, y } = getSlideOffset(input.direction ?? DEFAULT_TRANSITION_DIRECTION, frames);
  return [
    `[${input.outgoing}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}under]`,
    `[${input.incoming}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}over]`,
    `[${p}under][${p}over]overlay=x='${x}':y='${y}':eval=frame,${closeStream()}[${input.output}]`,
  ];
}

function buildPushFilters(input: DrawnTransitionFiltersInput): string[] {
  const { width: w, height: h } = input.frame;
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.push;
  const direction = input.direction ?? DEFAULT_TRANSITION_DIRECTION;
  const eased = getEaseOutExpression(frames, "n");
  // The two shots side by side (or stacked), and a window the frame's size moving from the outgoing one to the incoming one.
  const isAcross = direction === "left" || direction === "right";
  const isOutgoingFirst = direction === "left" || direction === "up";
  const [first, second] = isOutgoingFirst ? [`${p}o`, `${p}i`] : [`${p}i`, `${p}o`];
  const travel = isOutgoingFirst ? eased : `(1-${eased})`;
  const window = isAcross ? `crop=w=${String(w)}:h=${String(h)}:x='${String(w)}*${travel}':y=0` : `crop=w=${String(w)}:h=${String(h)}:x=0:y='${String(h)}*${travel}'`;
  return [
    `[${input.outgoing}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}o]`,
    `[${input.incoming}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}i]`,
    `[${first}][${second}]${isAcross ? "hstack" : "vstack"},${window},${closeStream()}[${input.output}]`,
  ];
}

/** One step per frame of `shares` (of the width) as `filter(pixels)`, on that frame alone; none for a zero step. */
function frameSteps(shares: readonly number[], width: number, filter: (pixels: number) => string): string[] {
  return shares.flatMap((share, frame) => {
    const pixels = Math.round(share * width);
    return pixels === 0 ? [] : [`${filter(pixels)}:enable='eq(n,${String(frame)})'`];
  });
}

/** The glitch's sideways shift of frame `n`, as a share of the width (the shot wraps round, so no edge shows). */
function getGlitchShiftExpression(): string {
  return GLITCH_SHIFT.reduceRight<string>((rest, share, frame) => `if(eq(n,${String(frame)}),${String(share < 0 ? 1 + share : share)},${rest})`, "0");
}

function buildGlitchFilters(input: DrawnTransitionFiltersInput): string[] {
  const { width: w, height: h } = input.frame;
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.glitch;
  const shifted = [`hstack`, `crop=w=${String(w)}:h=${String(h)}:x='${String(w)}*${getGlitchShiftExpression()}':y=0`, ...frameSteps(GLITCH_SPLIT, w, (pixels) => `rgbashift=rh=${String(-pixels)}:bh=${String(pixels)}`), FRAME_TIMING];
  return [
    `[${input.outgoing}]trim=end_frame=${String(GLITCH_OUT_FRAMES)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}out]`,
    `[${input.incoming}]trim=start_frame=${String(GLITCH_OUT_FRAMES)}:end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}in]`,
    `[${p}out][${p}in]concat=n=2:v=1:a=0,${FRAME_TIMING},split[${p}g1][${p}g2]`,
    `[${p}g1][${p}g2]${shifted.join(",")},${closeStream()}[${input.output}]`,
  ];
}

function buildLightLeakFilters(input: DrawnTransitionFiltersInput): string[] {
  const { width: w, height: h } = input.frame;
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.light_leak;
  // The dissolve: eased in and out across the transition, the incoming shot whole on its last frame.
  const mix = `(0.5-0.5*cos(PI*(N+1)/${String(frames)}))`;
  // The wash: strongest mid-transition, from the top left corner, gone on the last frame.
  const wash = `(${String(LEAK_STRENGTH)}*sin(PI*(N+1)/${String(frames)})*max(0,min(1,1.25-X/W-0.5*Y/H)))`;
  return [
    `color=c=${LEAK_COLOR}:s=${String(w)}x${String(h)}:r=${String(FOOTAGE_FPS)},trim=end_frame=${String(frames)},format=yuv420p,${FRAME_TIMING}[${p}leak]`,
    `[${input.outgoing}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}under]`,
    `[${input.incoming}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}over]`,
    `[${p}over][${p}under]blend=all_expr='A*${mix}+B*(1-${mix})'[${p}mixed]`,
    `[${p}mixed][${p}leak]blend=all_expr='A*(1-${wash})+B*${wash}',${closeStream()}[${input.output}]`,
  ];
}

/** The spin's turn on frame `n`, in radians: away from 0 on the outgoing frames, back from the other side on the incoming ones. */
function getSpinAngleExpression(isOutgoing: boolean, frames: number, variable: string): string {
  return isOutgoing ? `${String(SPIN_ANGLE)}*pow(${variable}/${String(frames - 1)},2)` : `-${String(SPIN_ANGLE)}*pow(1-(${variable}+1)/${String(frames)},2)`;
}

/** The zoom that keeps a frame turned by `angle` filling the frame: `cos a + (long side / short side) sin |a|`. */
function getSpinCoverExpression(angle: string, frame: Frame): string {
  const ratio = r4(Math.max(frame.width, frame.height) / Math.min(frame.width, frame.height));
  return `cos(${angle})+${String(ratio)}*sin(abs(${angle}))`;
}

function buildSpinFilters(input: DrawnTransitionFiltersInput): string[] {
  const p = input.prefix;
  const total = DRAWN_TRANSITION_FRAMES.spin;
  const inFrames = total - SPIN_OUT_FRAMES;
  const side = (isOutgoing: boolean, frames: number, blur: readonly number[]): string => {
    // `rotate` and `zoompan` number the same frames (`n`, `on`), so the zoom follows the turn frame by frame.
    return [
      `rotate=a='${getSpinAngleExpression(isOutgoing, frames, "n")}':c=black:ow=iw:oh=ih`,
      zoomAtCentre(getSpinCoverExpression(getSpinAngleExpression(isOutgoing, frames, "on"), input.frame), input.frame),
      ...blurBothSteps(blur, input.frame.width),
      FRAME_TIMING,
    ].join(",");
  };
  return [
    `[${input.outgoing}]trim=end_frame=${String(SPIN_OUT_FRAMES)},setpts=PTS-STARTPTS,format=yuv420p,${side(true, SPIN_OUT_FRAMES, SPIN_OUT_BLUR)}[${p}out]`,
    `[${input.incoming}]trim=start_frame=${String(SPIN_OUT_FRAMES)}:end_frame=${String(total)},setpts=PTS-STARTPTS,format=yuv420p,${side(false, inFrames, SPIN_IN_BLUR)}[${p}in]`,
    `[${p}out][${p}in]concat=n=2:v=1:a=0,${closeStream()}[${input.output}]`,
  ];
}

/** How far a match cut's incoming shot starts from its own place, in px (its subject laid on the outgoing one's). */
export function getMatchOffset(match: TransitionMatch | undefined, frame: Frame): { x: number; y: number } {
  if (match === undefined) return { x: 0, y: 0 };
  return { x: Math.round((match.from.x - match.to.x) * frame.width), y: Math.round((match.from.y - match.to.y) * frame.height) };
}

function buildMatchCutFilters(input: DrawnTransitionFiltersInput): string[] {
  const p = input.prefix;
  const frames = DRAWN_TRANSITION_FRAMES.match_cut;
  const offset = getMatchOffset(input.match, input.frame);
  const rest = `(1-${getEaseOutExpression(frames, "n")})`;
  const fade = `min(1,(N+1)/${String(MATCH_FADE_FRAMES)})`;
  return [
    `[${input.outgoing}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING},split[${p}u1][${p}u2]`,
    `[${input.incoming}]trim=end_frame=${String(frames)},setpts=PTS-STARTPTS,format=yuv420p,${FRAME_TIMING}[${p}in]`,
    // The incoming shot moved onto the outgoing one's subject (the outgoing shot fills what it leaves open), then faded in.
    `[${p}u1][${p}in]overlay=x='${String(offset.x)}*${rest}':y='${String(offset.y)}*${rest}':eval=frame[${p}moved]`,
    `[${p}moved][${p}u2]blend=all_expr='A*${fade}+B*(1-${fade})',${closeStream()}[${input.output}]`,
  ];
}
