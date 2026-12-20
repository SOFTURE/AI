import { FOOTAGE_FPS, type Frame } from "./normalize.js";
import {
  PANEL_COUNTS,
  PANEL_STEP_FRAMES,
  buildBlurCanvas,
  buildColorCanvas,
  buildPanelsFilters,
  getCoverCropFilters,
  getLayoutBoxes,
  toEven,
  type EdlPanel,
  type EdlPanelExit,
  type EdlPanels,
  type EdlPanelStep,
  type PanelBox,
  type PanelEasing,
  type PanelEdge,
  type PanelFollow,
  type PanelsFiltersInput,
} from "./panels.js";

/**
 * Panels that move: a panels span's timed steps (to another layout or to given rectangles) and one panel's exit
 * (`EdlPanels.steps`, `EdlPanels.exit`).
 *
 * Each panel is a picture (its shot cover-cropped once, at the largest rectangle it takes in the span, so nothing
 * zooms during a step) seen through a window (the rectangle it shows). A `move` translates the window and the picture
 * together; a `reveal` pins the picture and lets the window grow or shrink. `getPanelsMotion` works out every panel's
 * window and picture position on every frame in whole even px of the film's frame; `buildPanelsPicture` draws them for
 * the draft (scaled) and the render's picture alike: the window is an alpha mask the picture's size (black, a white
 * plate at the window's top-left corner, black plates at its right and bottom edges), its plates and the picture
 * placed per frame by `overlay` expressions on the segment's frame (`t` times the rate).
 */

/** A rectangle by its edges, in px. */
export interface PanelWindow {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * A growing panel on one frame (an exit's `grow`): its whole shot (the film's frame) scaled by `scale` with its
 * top-left corner at `x`, `y`, seen through `window`. It is drawn over the panels, in place of the panel's window.
 */
export interface PanelCover {
  window: PanelWindow;
  scale: number;
  x: number;
  y: number;
}

/**
 * A panel on one frame: its window (`null`: hidden), its picture's top-left corner, whether it has cut to the full
 * frame, and, while it grows into the full frame, its cover.
 */
export interface PanelPose {
  window: PanelWindow | null;
  picture: { x: number; y: number };
  full: boolean;
  cover?: PanelCover;
}

/** The panels' motion: each panel's picture size, and every panel's pose per frame from 0; the last frame's poses hold after it. */
export interface PanelsMotion {
  sizes: { width: number; height: number }[];
  frames: PanelPose[][];
}

/** Whether a span moves: it has steps or an exit. */
export function hasPanelsMotion(panels: Pick<EdlPanels, "steps" | "exit">): boolean {
  return panels.steps !== undefined || panels.exit !== undefined;
}

/** The share of a step's way done at `u` (0 to 1) of its frames; never past 1. */
export function getEasedProgress(easing: PanelEasing, u: number): number {
  const clamped = Math.min(1, Math.max(0, u));
  if (easing === "ease_in_out") return clamped * clamped * (3 - 2 * clamped);
  // Constant speed for four fifths of the time, then about half speed into the target.
  return clamped <= 0.8 ? clamped * 1.1 : 0.88 + (clamped - 0.8) * 0.6;
}

/** The nearest even number (yuv420p places pictures on even px). */
function toEvenPx(value: number): number {
  return 2 * Math.round(value / 2);
}

function toWindow(box: PanelBox): PanelWindow {
  return { x0: box.x, y0: box.y, x1: box.x + box.width, y1: box.y + box.height };
}

function isSameWindow(a: PanelWindow | null, b: PanelWindow | null): boolean {
  return a === null || b === null ? a === b : a.x0 === b.x0 && a.y0 === b.y0 && a.x1 === b.x1 && a.y1 === b.y1;
}

/** A step's frame count and easing, from the step, the span's defaults, or the kit's. */
function getTiming(panels: EdlPanels, own: { frames?: number | undefined; easing?: PanelEasing | undefined }): { frames: number; easing: PanelEasing } {
  return { frames: own.frames ?? panels.motion?.frames ?? PANEL_STEP_FRAMES.default, easing: own.easing ?? panels.motion?.easing ?? "linear_out" };
}

/** A time in the segment as its frame. */
export function toSegmentFrame(seconds: number): number {
  return Math.round(seconds * FOOTAGE_FPS);
}

/** The layout's slots for a span (its gap and pip corner). */
function getSpanSlots(panels: EdlPanels, layout: EdlPanels["layout"], frame: Frame): PanelBox[] {
  return getLayoutBoxes(layout, frame, { ...(panels.gap === undefined ? {} : { gap: panels.gap }), ...(panels.corner === undefined ? {} : { corner: panels.corner }) });
}

/** Each panel's window at the span's start: its own box, its slot in the first layout, or hidden past the layout's count. */
export function getFirstWindows(panels: EdlPanels, frame: Frame): (PanelWindow | null)[] {
  const slots = getSpanSlots(panels, panels.layout, frame);
  return panels.panels.map((panel, index) => {
    const box = panel.box ?? slots[index];
    return box === undefined ? null : toWindow(box);
  });
}

/** The windows a step sends each panel to; `undefined` keeps the panel's window (a layout without its slot, or `null` for a hidden one). */
export function getStepWindows(panels: EdlPanels, step: EdlPanelStep, frame: Frame): (PanelWindow | undefined)[] {
  const targets: (PanelBox | null | undefined)[] = "layout" in step ? getSpanSlots(panels, step.layout, frame) : step.boxes;
  return panels.panels.map((_, index) => {
    const box = targets[index];
    return box === undefined || box === null ? undefined : toWindow(box);
  });
}

/** The point of `window` a hidden panel is revealed from: a line along `edge`. */
function getEdgeLine(window: PanelWindow, edge: PanelEdge): PanelWindow {
  if (edge === "top") return { ...window, y1: window.y0 };
  if (edge === "bottom") return { ...window, y0: window.y1 };
  if (edge === "left") return { ...window, x1: window.x0 };
  return { ...window, x0: window.x1 };
}

/** A picture of `size` placed against `window`'s `edge` (centred along it), or centred on it. */
function placePicture(window: PanelWindow, size: { width: number; height: number }, edge: PanelEdge | "center"): { x: number; y: number } {
  const x = toEvenPx(window.x0 + (window.x1 - window.x0 - size.width) / 2);
  const y = toEvenPx(window.y0 + (window.y1 - window.y0 - size.height) / 2);
  if (edge === "top") return { x, y: window.y0 };
  if (edge === "bottom") return { x, y: window.y1 - size.height };
  if (edge === "left") return { x: window.x0, y };
  if (edge === "right") return { x: window.x1 - size.width, y };
  return { x, y };
}

function interpolate(from: PanelWindow, to: PanelWindow, share: number): PanelWindow {
  // An edge that does not move stays exactly where it is (an odd px included).
  const at = (a: number, b: number): number => (a === b ? a : toEvenPx(a + (b - a) * share));
  return { x0: at(from.x0, to.x0), y0: at(from.y0, to.y0), x1: at(from.x1, to.x1), y1: at(from.y1, to.y1) };
}

/** Each panel's picture size: its own `size`, else the largest window it takes in the span (its first one and each step's). */
function getPictureSizes(panels: EdlPanels, frame: Frame): { width: number; height: number }[] {
  const seen: PanelWindow[][] = panels.panels.map(() => []);
  const remember = (windows: readonly (PanelWindow | null | undefined)[]): void => {
    windows.forEach((window, index) => {
      if (window !== null && window !== undefined) seen[index]?.push(window);
    });
  };
  remember(getFirstWindows(panels, frame));
  for (const step of panels.steps ?? []) remember(getStepWindows(panels, step, frame));
  return seen.map((windows, index) => {
    const own = panels.panels[index]?.size;
    if (own !== undefined) return { width: toEven(own.width), height: toEven(own.height) };
    if (windows.length === 0) return { width: frame.width, height: frame.height };
    return { width: Math.max(...windows.map((window) => window.x1 - window.x0)), height: Math.max(...windows.map((window) => window.y1 - window.y0)) };
  });
}

/** One panel's path over a step: where its window goes, and its picture pinned or following. */
interface PanelPath {
  from: PanelWindow;
  to: PanelWindow;
  /** `null`: the picture stays where it is; else its offset from the window's top-left corner. */
  offset: { x: number; y: number } | null;
}

/** The poses of every frame of a step (`frames` frames after its start), from `start` (the poses at its first frame). */
function runPaths(start: PanelPose[], paths: (PanelPath | null)[], timing: { frames: number; easing: PanelEasing }): PanelPose[][] {
  const out: PanelPose[][] = [];
  for (let k = 1; k <= timing.frames; k += 1) {
    const share = getEasedProgress(timing.easing, k / timing.frames);
    out.push(
      start.map((pose, index) => {
        const path = paths[index];
        if (path === null || path === undefined) return pose;
        const window = k === timing.frames ? path.to : interpolate(path.from, path.to, share);
        const picture = path.offset === null ? pose.picture : { x: window.x0 + path.offset.x, y: window.y0 + path.offset.y };
        return { ...pose, window, picture };
      }),
    );
  }
  return out;
}

/** A panel's path that moves its window and picture together to `to`. */
function moveTo(pose: PanelPose, to: PanelWindow): PanelPath | null {
  if (pose.window === null) return null;
  return { from: pose.window, to, offset: { x: pose.picture.x - pose.window.x0, y: pose.picture.y - pose.window.y0 } };
}

/** The step's path for each panel, and the poses at its first frame (a revealed hidden panel's picture placed against its edge). */
function planStep(panels: EdlPanels, step: EdlPanelStep, poses: PanelPose[], sizes: { width: number; height: number }[], frame: Frame): { start: PanelPose[]; paths: (PanelPath | null)[] } {
  const targets = getStepWindows(panels, step, frame);
  const start = [...poses];
  const paths = poses.map((pose, index): PanelPath | null => {
    const target = targets[index];
    if (target === undefined) return null;
    const follow: PanelFollow = step.follow?.[index] ?? (pose.window === null ? { motion: "reveal" } : { motion: "move" });
    if (pose.window === null) {
      // A hidden panel enters only by a reveal: its picture against the edge it grows from.
      const edge = follow.motion === "reveal" ? (follow.edge ?? "top") : "top";
      const size = sizes[index] as { width: number; height: number };
      const from = getEdgeLine(target, edge);
      start[index] = { ...pose, window: from, picture: placePicture(target, size, edge) };
      return { from, to: target, offset: null };
    }
    if (isSameWindow(pose.window, target)) return null;
    if (follow.motion === "reveal") return { from: pose.window, to: target, offset: null };
    return moveTo(pose, target);
  });
  return { start, paths };
}

/** Where a sliding window ends: just past the frame's `edge`. */
function getSlideTarget(window: PanelWindow, edge: PanelEdge, frame: Frame): PanelWindow {
  if (edge === "left") return { x0: window.x0 - window.x1, y0: window.y0, x1: 0, y1: window.y1 };
  if (edge === "right") return { x0: frame.width, y0: window.y0, x1: frame.width + window.x1 - window.x0, y1: window.y1 };
  if (edge === "top") return { x0: window.x0, y0: window.y0 - window.y1, x1: window.x1, y1: 0 };
  return { x0: window.x0, y0: frame.height, x1: window.x1, y1: frame.height + window.y1 - window.y0 };
}

/** The exit's paths: the leaving panel's (a slide or a shrink; a cut has none), and the others' centre settle. */
function planExit(exit: EdlPanelExit, poses: PanelPose[], frame: Frame): (PanelPath | null)[] {
  const leaving = poses[exit.panel];
  const paths: (PanelPath | null)[] = poses.map(() => null);
  const window = leaving?.window ?? null;
  if (leaving !== undefined && window !== null) {
    if (exit.kind === "slide") paths[exit.panel] = moveTo(leaving, getSlideTarget(window, exit.edge ?? "left", frame));
    if (exit.kind === "shrink") {
      const x = toEvenPx((window.x0 + window.x1) / 2);
      const y = toEvenPx((window.y0 + window.y1) / 2);
      paths[exit.panel] = { from: window, to: { x0: x, y0: y, x1: x, y1: y }, offset: null };
    }
  }
  if (exit.others !== "center") return paths;
  const rest = poses.filter((pose, index) => index !== exit.panel && pose.window !== null).map((pose) => pose.window as PanelWindow);
  if (rest.length === 0) return paths;
  const left = Math.min(...rest.map((window) => window.x0));
  const top = Math.min(...rest.map((window) => window.y0));
  const dx = toEvenPx((frame.width - (Math.max(...rest.map((window) => window.x1)) - left)) / 2) - left;
  const dy = toEvenPx((frame.height - (Math.max(...rest.map((window) => window.y1)) - top)) / 2) - top;
  poses.forEach((pose, index) => {
    if (index === exit.panel || pose.window === null || (dx === 0 && dy === 0)) return;
    const { window } = pose;
    paths[index] = moveTo(pose, { x0: window.x0 + dx, y0: window.y0 + dy, x1: window.x1 + dx, y1: window.y1 + dy });
  });
  return paths;
}

/** The pose of the panel left growing into the full frame at `share` (0 to 1) of the grow, from `pose` (its pose when the exit starts). */
function getGrowCover(pose: PanelPose, size: { width: number; height: number }, focus: { x: number; y: number }, frame: Frame, share: number): PanelCover | undefined {
  if (pose.window === null) return undefined;
  // Its picture is its shot (the film's frame) cover-cropped to `size` at `focus`: the shot scaled by `from` with the crop's offset.
  const from = Math.max(size.width / frame.width, size.height / frame.height);
  const x0 = pose.picture.x - (frame.width * from - size.width) * focus.x;
  const y0 = pose.picture.y - (frame.height * from - size.height) * focus.y;
  const full = { x0: 0, y0: 0, x1: frame.width, y1: frame.height };
  return { window: interpolate(pose.window, full, share), scale: Math.round((from + (1 - from) * share) * 10_000) / 10_000, x: toEvenPx(x0 * (1 - share)), y: toEvenPx(y0 * (1 - share)) };
}

/**
 * Every panel's pose on every frame of the span, in px of `frame` (the film's): the first layout held, each step run
 * from its frame, then the exit. Frames past the last one hold its poses.
 */
export function getPanelsMotion(panels: EdlPanels, frame: Frame): PanelsMotion {
  const sizes = getPictureSizes(panels, frame);
  let poses: PanelPose[] = getFirstWindows(panels, frame).map((window, index) => ({
    window,
    picture: window === null ? { x: 0, y: 0 } : placePicture(window, sizes[index] as { width: number; height: number }, "center"),
    full: false,
  }));
  const frames: PanelPose[][] = [];
  /** Hold the current poses up to and including frame `last`. */
  const holdUntil = (last: number): void => {
    while (frames.length <= last) frames.push(poses);
  };
  for (const step of panels.steps ?? []) {
    const at = toSegmentFrame(step.at);
    holdUntil(at - 1);
    const { start, paths } = planStep(panels, step, poses, sizes, frame);
    poses = start;
    holdUntil(at);
    for (const next of runPaths(poses, paths, getTiming(panels, step))) {
      poses = next;
      frames.push(poses);
    }
  }
  const { exit } = panels;
  if (exit !== undefined) {
    const at = toSegmentFrame(exit.at);
    holdUntil(at - 1);
    const timing = getTiming(panels, exit);
    const paths = planExit(exit, poses, frame);
    if (exit.kind === "cut") poses = poses.map((pose, index) => (index === exit.panel ? { ...pose, window: null } : pose));
    const settle = (from: PanelPose[]): PanelPose[] => from.map((pose, index) => (index === exit.panel || pose.window === null ? pose : { ...pose, window: null, full: true }));
    if (exit.others === "full" && exit.kind === "cut") poses = settle(poses);
    holdUntil(at);
    const isGrowing = exit.others === "grow";
    const growFrom = poses;
    const moving = isGrowing || paths.some((path) => path !== null);
    if (moving) {
      const run = runPaths(poses, paths, timing);
      run.forEach((next, k) => {
        const isLast = k === run.length - 1;
        const leaving = isLast ? next.map((pose, index) => (index === exit.panel ? { ...pose, window: null } : pose)) : next;
        if (isLast) poses = exit.others === "full" || isGrowing ? settle(leaving) : leaving;
        else if (isGrowing) {
          const share = getEasedProgress(timing.easing, (k + 1) / timing.frames);
          poses = leaving.map((pose, index) => {
            const cover = index === exit.panel ? undefined : getGrowCover(growFrom[index] as PanelPose, sizes[index] as { width: number; height: number }, panels.panels[index]?.focus ?? { x: 0.5, y: 0.5 }, frame, share);
            return cover === undefined ? pose : { ...pose, cover };
          });
        } else poses = leaving;
        frames.push(poses);
      });
    }
  }
  holdUntil(0);
  return { sizes, frames };
}

/** The drawn size of a panel's picture: scaled with even sides, as a still panel's box (`scalePanelBox`). */
function scalePictureSize(size: { width: number; height: number }, scale: number): { width: number; height: number } {
  if (scale === 1) return size;
  return { width: toEven(size.width * scale), height: toEven(size.height * scale) };
}

/** The segment's frame as an expression: `t` times the rate (`overlay`'s `n` counts from 1 in some ffmpeg versions, `t` from 0 in all). */
const FRAME_AT = `t*${String(FOOTAGE_FPS)}`;

/** Frame `index`'s lower or upper bound for `FRAME_AT`, half a frame off so a rounding error in `t` cannot miss it. */
function toBound(index: number, side: -1 | 1): string {
  return String(index + side / 2);
}

/**
 * An overlay expression on the segment's frame giving `values[frame]`, and the last value after them: runs of equal
 * values joined. Commas escaped for a filter graph.
 */
export function buildFrameExpression(values: readonly number[]): string {
  const runs: { from: number; to: number; value: number }[] = [];
  values.forEach((value, index) => {
    const last = runs.at(-1);
    if (last !== undefined && last.value === value) last.to = index;
    else runs.push({ from: index, to: index, value });
  });
  if (runs.length <= 1) return String(runs[0]?.value ?? 0);
  const term = (value: number): string => (value < 0 ? `(${String(value)})` : String(value));
  return runs
    .map((run, index) => {
      if (index === runs.length - 1) return `gte(${FRAME_AT}\\,${toBound(run.from, -1)})*${term(run.value)}`;
      return `between(${FRAME_AT}\\,${toBound(run.from, -1)}\\,${toBound(run.to, 1)})*${term(run.value)}`;
    })
    .join("+");
}

/** A gray plate of `size` (0 black, 255 white), one frame looped for ever. */
function buildPlate(size: { width: number; height: number }, level: 0 | 255, output: string): string {
  return `color=c=white:s=${String(size.width)}x${String(size.height)}:r=${String(FOOTAGE_FPS)}:d=${String(1 / FOOTAGE_FPS)},format=gray,geq=lum=${String(level)},loop=loop=-1:size=1,setpts=N/${String(FOOTAGE_FPS)}/TB[${output}]`;
}

/** A pose in the drawn frame: the film's px scaled (the picture's size scaled by `scalePictureSize`). */
function scalePose(pose: PanelPose, scale: number): PanelPose {
  if (scale === 1) return pose;
  const at = (value: number): number => Math.round(value * scale);
  const scaleWindow = (window: PanelWindow): PanelWindow => ({ x0: at(window.x0), y0: at(window.y0), x1: at(window.x1), y1: at(window.y1) });
  const { window, cover } = pose;
  return {
    full: pose.full,
    picture: { x: at(pose.picture.x), y: at(pose.picture.y) },
    window: window === null ? null : scaleWindow(window),
    ...(cover === undefined ? {} : { cover: { ...cover, window: scaleWindow(cover.window), x: at(cover.x), y: at(cover.y) } }),
  };
}

/** A grow's frames for one panel: the first and last frame it draws on, and its cover on every frame (the nearest drawn one outside them). */
interface GrowLayer {
  index: number;
  from: number;
  to: number;
  covers: PanelCover[];
  label: string;
}

/** A panel's grow, if it has one: its cover on every frame, held before its first frame and after its last. */
function findGrowLayer(poses: PanelPose[][], index: number, label: string): GrowLayer | null {
  const from = poses.findIndex((row) => row[index]?.cover !== undefined);
  if (from === -1) return null;
  let to = from;
  while ((poses[to + 1]?.[index]?.cover) !== undefined) to += 1;
  const covers = poses.map((_, k) => poses[Math.min(to, Math.max(from, k))]?.[index]?.cover as PanelCover);
  return { index, from, to, covers, label };
}

/**
 * A growing panel's layer: its shot scaled per frame and placed on a frame-sized plate, cut by its window (a mask of
 * moving plates, as a panel's), drawn over `under` on its frames only.
 */
function buildGrowFilters(grow: GrowLayer, input: { frame: Frame; fit: readonly string[]; under: string; output: string }): string[] {
  const { frame, fit } = input;
  const l = grow.label;
  const expression = (pick: (cover: PanelCover) => number): string => `'${buildFrameExpression(grow.covers.map(pick))}'`;
  const isScaled = grow.covers.some((cover) => cover.scale !== 1);
  // The shot (the film's frame) scaled to the drawn frame, per frame while its scale changes; even sides, as yuv420p needs.
  const scale = isScaled
    ? `scale=w=${expression((cover) => toEven(frame.width * cover.scale))}:h=${expression((cover) => toEven(frame.height * cover.scale))}:eval=frame`
    : `scale=${String(frame.width)}:${String(frame.height)}`;
  const m = `${l}m`;
  return [
    `[${l}]${[...fit, scale, "setsar=1"].join(",")}[${l}s]`,
    buildColorCanvas({}, frame, `${l}b`),
    `[${l}b][${l}s]overlay=x=${expression((cover) => cover.x)}:y=${expression((cover) => cover.y)}:eval=frame:format=auto:shortest=1,format=yuva420p[${l}p]`,
    buildPlate(frame, 0, `${m}b`),
    buildPlate(frame, 255, `${m}w`),
    buildPlate(frame, 0, `${m}r`),
    buildPlate(frame, 0, `${m}d`),
    `[${m}b][${m}w]overlay=x=${expression((cover) => cover.window.x0)}:y=${expression((cover) => cover.window.y0)}:eval=frame:shortest=1[${m}1]`,
    `[${m}1][${m}r]overlay=x=${expression((cover) => cover.window.x1)}:y=0:eval=frame:shortest=1[${m}2]`,
    `[${m}2][${m}d]overlay=x=0:y=${expression((cover) => cover.window.y1)}:eval=frame:shortest=1[${m}]`,
    `[${l}p][${m}]alphamerge=shortest=1[${l}a]`,
    `[${input.under}][${l}a]overlay=0:0:format=auto:shortest=1:enable='between(${FRAME_AT}\\,${toBound(grow.from, -1)}\\,${toBound(grow.to, 1)})'[${input.output}]`,
  ];
}

/** The filters of a moving span: each panel's picture, cut by its moving window and placed per frame; a full settle's own full-frame picture on top. */
function buildMovingPanelsFilters(input: PanelsFiltersInput): string[] {
  const { frame, panels, prefix: p } = input;
  const film = input.filmFrame ?? frame;
  const scale = frame.width / film.width;
  const motion = getPanelsMotion(panels, film);
  const poses = motion.frames.map((row) => row.map((pose) => scalePose(pose, scale)));
  const blurOf = panels.canvas?.kind === "blur" ? panels.canvas.panel : -1;
  const chains: string[] = [];
  const fulls: { index: number; from: number; label: string }[] = [];
  const grows: GrowLayer[] = [];
  panels.panels.forEach((panel: EdlPanel, index) => {
    const source = input.inputs[index] as string;
    const fullFrom = poses.findIndex((row) => row[index]?.full === true);
    const grow = findGrowLayer(poses, index, `${p}g${String(index)}`);
    if (grow !== null) grows.push(grow);
    const outputs = [`${p}s${String(index)}`, ...(index === blurOf ? [`${p}c`] : []), ...(fullFrom === -1 ? [] : [`${p}f${String(index)}`]), ...(grow === null ? [] : [grow.label])];
    const shot = outputs.length === 1 ? source : (outputs[0] as string);
    if (outputs.length > 1) chains.push(`[${source}]split=${String(outputs.length)}${outputs.map((label) => `[${label}]`).join("")}`);
    if (index === blurOf) chains.push(buildBlurCanvas(`${p}c`, frame, input.fit, `${p}canvas`));
    if (fullFrom !== -1) fulls.push({ index, from: fullFrom, label: `${p}f${String(index)}` });
    const size = scalePictureSize(motion.sizes[index] as { width: number; height: number }, scale);
    const focus = panel.focus ?? { x: 0.5, y: 0.5 };
    chains.push(`[${shot}]${[...getCoverCropFilters(size, focus), ...input.fit, "format=yuva420p"].join(",")}[${p}p${String(index)}]`);
    // The window as a mask in the picture's px: a white plate from its top-left corner, black plates past its right and bottom edges.
    const relative = poses.map((row) => {
      const pose = row[index] as PanelPose;
      const { window } = pose;
      if (window === null || window.x1 <= window.x0 || window.y1 <= window.y0) return { x0: size.width, y0: size.height, x1: size.width, y1: size.height, px: pose.picture.x, py: pose.picture.y };
      return { x0: window.x0 - pose.picture.x, y0: window.y0 - pose.picture.y, x1: window.x1 - pose.picture.x, y1: window.y1 - pose.picture.y, px: pose.picture.x, py: pose.picture.y };
    });
    const m = `${p}m${String(index)}`;
    chains.push(buildPlate(size, 0, `${m}b`), buildPlate(size, 255, `${m}w`), buildPlate(size, 0, `${m}r`), buildPlate(size, 0, `${m}d`));
    const expression = (pick: (value: (typeof relative)[number]) => number): string => `'${buildFrameExpression(relative.map(pick))}'`;
    chains.push(`[${m}b][${m}w]overlay=x=${expression((value) => value.x0)}:y=${expression((value) => value.y0)}:eval=frame:shortest=1[${m}1]`);
    chains.push(`[${m}1][${m}r]overlay=x=${expression((value) => value.x1)}:y=0:eval=frame:shortest=1[${m}2]`);
    chains.push(`[${m}2][${m}d]overlay=x=0:y=${expression((value) => value.y1)}:eval=frame:shortest=1[${m}]`);
    chains.push(`[${p}p${String(index)}][${m}]alphamerge=shortest=1[${p}a${String(index)}]`);
  });
  if (blurOf === -1) chains.push(buildColorCanvas(panels, frame, `${p}canvas`));
  let under = `${p}canvas`;
  panels.panels.forEach((_, index) => {
    const x = buildFrameExpression(poses.map((row) => (row[index] as PanelPose).picture.x));
    const y = buildFrameExpression(poses.map((row) => (row[index] as PanelPose).picture.y));
    chains.push(`[${under}][${p}a${String(index)}]overlay=x='${x}':y='${y}':eval=frame:format=auto:shortest=1[${p}o${String(index)}]`);
    under = `${p}o${String(index)}`;
  });
  for (const grow of grows) {
    chains.push(...buildGrowFilters(grow, { frame, fit: input.fit, under, output: `${grow.label}o` }));
    under = `${grow.label}o`;
  }
  for (const full of fulls) {
    const panel = panels.panels[full.index] as EdlPanel;
    chains.push(`[${full.label}]${[...getCoverCropFilters({ width: toEven(frame.width), height: toEven(frame.height) }, panel.focus ?? { x: 0.5, y: 0.5 }), ...input.fit].join(",")}[${full.label}p]`);
    chains.push(`[${under}][${full.label}p]overlay=0:0:format=auto:shortest=1:enable='gte(${FRAME_AT}\\,${toBound(full.from, -1)})'[${full.label}o]`);
    under = `${full.label}o`;
  }
  chains.push(`[${under}]format=yuv420p,setsar=1,settb=1/${String(FOOTAGE_FPS)},setpts=N,fps=${String(FOOTAGE_FPS)}[${input.output}]`);
  return chains;
}

/** A panel's hold in frames of the segment (its first frame shown that long), 0 without one. */
export function getHoldFrames(panel: Pick<EdlPanel, "hold">): number {
  return panel.hold === undefined ? 0 : toSegmentFrame(panel.hold);
}

/**
 * The filters that draw a segment's panels: still ones as 0.61.0 drew them (`buildPanelsFilters`), moving ones by
 * their motion. A panel with a `hold` has its first frame cloned that many film frames before its shot plays, at the
 * film's rate whatever its clip's.
 */
export function buildPanelsPicture(input: PanelsFiltersInput): string[] {
  const holds: string[] = [];
  const inputs = input.inputs.map((label, index) => {
    const frames = getHoldFrames(input.panels.panels[index] ?? {});
    if (frames === 0) return label;
    const held = `${input.prefix}h${String(index)}`;
    // The clip's own rate first: tpad clones frames of the stream's rate, so a 60 fps clip would hold half as long.
    holds.push(`[${label}]setpts=PTS-STARTPTS,fps=${String(FOOTAGE_FPS)},tpad=start=${String(frames)}:start_mode=clone[${held}]`);
    return held;
  });
  const drawn = { ...input, inputs };
  return [...holds, ...(hasPanelsMotion(input.panels) ? buildMovingPanelsFilters(drawn) : buildPanelsFilters(drawn))];
}

/** A window's place, for a message. */
function describeWindow(window: PanelWindow): string {
  return `${String(window.x1 - window.x0)}x${String(window.y1 - window.y0)} at ${String(window.x0)},${String(window.y0)}`;
}

/**
 * What makes a span's steps and exit unusable in `frame` (the film's) for a segment of `segmentFrames` frames: a step
 * or exit out of order or past the segment, a step that hides a panel or a layout with more panels than the span, a
 * hidden panel entering by a move, a box past the frame, a panel never shown, a window leaving its picture, the last
 * panel leaving, a full settle with other than one panel left, an edge off a slide, and radius or border with motion.
 * Empty when fine (and for a span that holds still).
 */
export function findPanelsMotionProblems(panels: EdlPanels, frame: Frame, segmentFrames: number, at: string): string[] {
  if (!hasPanelsMotion(panels)) return [];
  const problems: string[] = [];
  const lastFrame = segmentFrames - 1;
  if (panels.radius !== undefined || panels.border !== undefined) problems.push(`${at}: steps and an exit draw square, unlined panels; drop radius and border`);
  let shown = getFirstWindows(panels, frame).map((window) => window !== null);
  let free = 0;
  (panels.steps ?? []).forEach((step, stepIndex) => {
    const where = `${at}.steps[${String(stepIndex)}]`;
    const start = toSegmentFrame(step.at);
    const end = start + getTiming(panels, step).frames;
    if (start < free) problems.push(`${where}.at: starts at frame ${String(start)}, before the step before it ends (frame ${String(free)})`);
    if (end > lastFrame) problems.push(`${where}: ends at frame ${String(end)}, past the segment's last frame (${String(lastFrame)})`);
    free = Math.max(free, end);
    if ("layout" in step && PANEL_COUNTS[step.layout] > panels.panels.length) problems.push(`${where}.layout: ${step.layout} holds ${String(PANEL_COUNTS[step.layout])} panels, the span has ${String(panels.panels.length)}`);
    if ("boxes" in step) {
      if (step.boxes.length !== panels.panels.length) problems.push(`${where}.boxes: ${String(step.boxes.length)} boxes for ${String(panels.panels.length)} panels`);
      step.boxes.forEach((box, boxIndex) => {
        if (box !== null && (box.x + box.width > frame.width || box.y + box.height > frame.height)) problems.push(`${where}.boxes[${String(boxIndex)}]: ${describeWindow(toWindow(box))} leaves the ${String(frame.width)}x${String(frame.height)} frame`);
      });
    }
    if ((step.follow?.length ?? 0) > panels.panels.length) problems.push(`${where}.follow: ${String(step.follow?.length ?? 0)} entries for ${String(panels.panels.length)} panels`);
    const targets = getStepWindows(panels, step, frame);
    shown = shown.map((isShown, index) => {
      const target = targets[index];
      if (isShown && target === undefined && "boxes" in step && step.boxes[index] === null) problems.push(`${where}.boxes[${String(index)}]: panel ${String(index)} is shown; a step cannot hide it, its exit can`);
      if (!isShown && target !== undefined && step.follow?.[index]?.motion === "move") problems.push(`${where}.follow[${String(index)}]: panel ${String(index)} enters hidden; it can only be revealed`);
      return isShown || target !== undefined;
    });
  });
  shown.forEach((isShown, index) => {
    if (!isShown) problems.push(`${at}.panels[${String(index)}]: never shown; reveal it in a step or drop it`);
  });
  const { exit } = panels;
  if (exit !== undefined) {
    const start = toSegmentFrame(exit.at);
    const moves = exit.kind !== "cut" || exit.others === "center" || exit.others === "grow";
    const end = moves ? start + getTiming(panels, exit).frames : start;
    if (start < free) problems.push(`${at}.exit.at: starts at frame ${String(start)}, before the last step ends (frame ${String(free)})`);
    if (end > lastFrame) problems.push(`${at}.exit: ends at frame ${String(end)}, past the segment's last frame (${String(lastFrame)})`);
    if (exit.edge !== undefined && exit.kind !== "slide") problems.push(`${at}.exit.edge: only a slide has an edge`);
    if (exit.panel >= panels.panels.length) problems.push(`${at}.exit.panel: there is no panel ${String(exit.panel)}`);
    else {
      const left = shown.filter((isShown, index) => isShown && index !== exit.panel).length;
      if (left === 0) problems.push(`${at}.exit: the last shown panel cannot leave; end the panels on a cut instead`);
      if ((exit.others === "full" || exit.others === "grow") && left > 1) problems.push(`${at}.exit.others: ${exit.others} needs one panel left, not ${String(left)}`);
    }
  }
  if (problems.length > 0) return problems;
  // Only on a sound plan: each window must stay inside its picture, else the canvas shows through.
  const motion = getPanelsMotion(panels, frame);
  panels.panels.forEach((_, index) => {
    const size = motion.sizes[index] as { width: number; height: number };
    const frameIndex = motion.frames.findIndex((row) => {
      const pose = row[index] as PanelPose;
      const { window } = pose;
      if (window === null || window.x1 <= window.x0 || window.y1 <= window.y0) return false;
      return window.x0 < pose.picture.x || window.y0 < pose.picture.y || window.x1 > pose.picture.x + size.width || window.y1 > pose.picture.y + size.height;
    });
    if (frameIndex !== -1) problems.push(`${at}.panels[${String(index)}]: its window leaves its picture at frame ${String(frameIndex)}; move it, or reveal it from the edge it grows from`);
  });
  return problems;
}
