import { z } from "zod";

import { FOOTAGE_FPS, type Frame } from "./normalize.js";

/**
 * Panels: a segment's picture made of one to three clips playing at once, each in its own rectangle (a panel) on a
 * canvas. A panel is a clip from its own second, scaled to cover its rectangle and cropped at a focus point (so a
 * horizontal shot fills a 16:9 panel without bars). The canvas is a plain colour or a blurred copy of one panel.
 *
 * Named layouts place the panels so an editor need not count pixels: `single` (one 16:9 panel centred), `stack` (two
 * 16:9 panels, top and bottom, centred as a group), `side_by_side` (two vertical halves), `pip` (a small 9:16 panel in
 * a corner over a full-frame one) and `split` (three equal full-width bands, the split screen's own bands). A panel's
 * `box` (px of the film's frame) replaces its slot. Gap, corner radius and border are off by default.
 *
 * The draft (`draft.ts`) and the render's picture (`picture.ts`) build the panels with one filter builder
 * (`buildPanelsFilters`) from the same rectangles (`getPanelBoxes`, computed in the film's frame and scaled to the
 * drawn one), so both show the same picture. The segment's sound stays its own (its clip, or its `audio`): every
 * panel's picture is silent.
 */

export const PANEL_LAYOUTS = ["single", "stack", "side_by_side", "pip", "split"] as const;

export type PanelLayout = (typeof PANEL_LAYOUTS)[number];

/** How many panels each layout holds. */
export const PANEL_COUNTS: Record<PanelLayout, number> = { single: 1, stack: 2, side_by_side: 2, pip: 2, split: 3 };

/** The most panels a segment may play at once: each opens its own decoder in the draft and the render. */
export const MAX_PANELS = 3;

export const PIP_CORNERS = ["top_left", "top_right", "bottom_left", "bottom_right"] as const;

export type PipCorner = (typeof PIP_CORNERS)[number];

/** The smallest side of a panel, in px of the film's frame. */
export const MIN_PANEL_SIDE = 32;

/** A pip panel's width as a share of the frame's, and its side margin, in px of a 1080 px wide frame. */
const PIP_WIDTH_SHARE = 0.36;
const PIP_MARGIN = 48;
/** A pip panel's distance from the frame's top (clear of the platform's header) and foot (its buttons and captions). */
const PIP_TOP_SHARE = 0.1;
const PIP_FOOT_SHARE = 0.22;
/** How much a blurred canvas is shrunk before its blur (cheap and soft), and the blur's radius at that size. */
const BLUR_SHRINK = 4;
const BLUR_RADIUS = 10;

/** A rectangle of the frame, in px. */
export interface PanelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One panel: its clip, the second it starts from, where the crop sits in the shot, and an optional own rectangle. */
export interface EdlPanel {
  clip: string;
  /** Seconds in the trimmed clip where the panel's shot starts; it plays for the segment's length. */
  start: number;
  /** The point of the shot the crop keeps in view, as fractions of its width and height; absent: its middle. */
  focus?: { x: number; y: number };
  /** The panel's rectangle in px of the film's frame; absent: its slot in the layout. */
  box?: PanelBox;
}

/** What the panels lie on: a plain colour, or a blurred copy of one panel's shot filling the frame. */
export type PanelCanvas = { kind: "color"; color: string } | { kind: "blur"; panel: number };

/** A segment's panels (`EdlSegment.panels`). */
export interface EdlPanels {
  layout: PanelLayout;
  panels: EdlPanel[];
  /** Absent: black. */
  canvas?: PanelCanvas;
  /** Px of the film's frame between the panels of a `stack`, `side_by_side` or `split`; absent: 0. */
  gap?: number;
  /** Each panel's corner radius, in px of the film's frame (not on a panel that fills the frame); absent: square corners. */
  radius?: number;
  /** A line round each panel (not one that fills the frame), in px of the film's frame and a hex colour; absent: none. */
  border?: { width: number; color: string };
  /** The `pip` panel's corner; absent: `top_right`. */
  corner?: PipCorner;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const boxSchema = z.strictObject({
  x: z.number().int().min(0).describe("The panel's left edge, in px from the frame's left."),
  y: z.number().int().min(0).describe("The panel's top edge, in px from the frame's top."),
  width: z.number().int().min(MIN_PANEL_SIDE).describe("The panel's width in px."),
  height: z.number().int().min(MIN_PANEL_SIDE).describe("The panel's height in px."),
});

const colorSchema = z.string().regex(HEX_COLOR, "a colour is #rrggbb");

const panelSchema = z.strictObject({
  clip: z.string().min(1).describe("The panel's clip id."),
  start: z.number().min(0).describe("Seconds in that trimmed clip where the panel's shot starts; it plays for the segment's length."),
  focus: z
    .strictObject({
      x: z.number().min(0).max(1).describe("Across the shot: 0 its left, 1 its right."),
      y: z.number().min(0).max(1).describe("Down the shot: 0 its top, 1 its foot."),
    })
    .optional()
    .describe("The point of the shot the crop keeps in view, as fractions of its width and height (0 left/top, 1 right/foot); without it, the middle."),
  box: boxSchema.optional().describe("The panel's own rectangle in px of the film's frame (whole px, at least 32 px a side), inside the frame; without it, its slot in the layout."),
});

export const panelsSchema = z
  .strictObject({
    layout: z
      .enum(PANEL_LAYOUTS)
      .describe("single: one 16:9 panel centred; stack: two 16:9 panels top and bottom; side_by_side: two vertical halves; pip: a small 9:16 panel in a corner over a full-frame one (the first panel); split: three equal full-width bands."),
    panels: z.array(panelSchema).min(1).max(MAX_PANELS).describe("The panels in the layout's order (top to bottom, left to right; in pip the full-frame one first)."),
    canvas: z
      .discriminatedUnion("kind", [
        z.strictObject({ kind: z.literal("color").describe("A plain colour."), color: colorSchema.describe("The colour, #rrggbb.") }),
        z.strictObject({ kind: z.literal("blur").describe("A blurred copy of one panel's shot filling the frame."), panel: z.number().int().min(0).max(MAX_PANELS - 1).describe("Which panel's shot, counted from 0.") }),
      ])
      .optional()
      .describe("What the panels lie on: a colour (#rrggbb, the brand's or the preset's) or a blurred copy of one panel's shot; without it, black."),
    gap: z.number().int().min(0).max(120).optional().describe("Px between the panels of a stack, side_by_side or split; without it, none."),
    radius: z.number().int().min(0).max(120).optional().describe("Each panel's corner radius in px; without it, square corners."),
    border: z
      .strictObject({ width: z.number().int().min(1).max(24).describe("The line's width in px."), color: colorSchema.describe("The line's colour, #rrggbb.") })
      .optional()
      .describe("A line round each panel (px and #rrggbb); without it, none."),
    corner: z.enum(PIP_CORNERS).optional().describe("The pip panel's corner; without it, top_right. Only in pip."),
  })
  .describe(
    "Panels: the segment's picture is one to three clips playing at once, each in its own rectangle on a canvas; the segment's sound stays its own. Still (no camera, Ken Burns, zoom or stutter), not the cut's last segment, and the segment after it starts on a plain cut.",
  );

/** An even size of at least 2 px, as yuv420p needs. */
function toEven(value: number): number {
  return Math.max(2, 2 * Math.floor(value / 2));
}

/** The height of a full-width 16:9 panel in `frame`. */
function getWideHeight(frame: Frame): number {
  return toEven((frame.width * 9) / 16);
}

/** The three equal full-width bands of a `split` (each even, the last one taking what rounding leaves), with a gap between them. */
export function getSplitBoxes(frame: Frame, gap = 0): [PanelBox, PanelBox, PanelBox] {
  const band = toEven((frame.height - 2 * gap) / 3);
  const last = frame.height - 2 * band - 2 * gap;
  return [
    { x: 0, y: 0, width: frame.width, height: band },
    { x: 0, y: band + gap, width: frame.width, height: band },
    { x: 0, y: 2 * (band + gap), width: frame.width, height: last },
  ];
}

/** The layout's slots in `frame` (the film's), in the panels' order. */
export function getLayoutBoxes(layout: PanelLayout, frame: Frame, options: { gap?: number; corner?: PipCorner } = {}): PanelBox[] {
  const gap = options.gap ?? 0;
  const { width, height } = frame;
  if (layout === "single") {
    const wide = getWideHeight(frame);
    return [{ x: 0, y: toEven((height - wide) / 2), width, height: wide }];
  }
  if (layout === "stack") {
    const wide = getWideHeight(frame);
    const top = toEven((height - 2 * wide - gap) / 2);
    return [
      { x: 0, y: top, width, height: wide },
      { x: 0, y: top + wide + gap, width, height: wide },
    ];
  }
  if (layout === "side_by_side") {
    const half = toEven((width - gap) / 2);
    return [
      { x: 0, y: 0, width: half, height },
      { x: width - half, y: 0, width: half, height },
    ];
  }
  if (layout === "pip") {
    const scale = width / 1080;
    const small = toEven(width * PIP_WIDTH_SHARE);
    const tall = toEven((small * 16) / 9);
    const margin = toEven(PIP_MARGIN * scale);
    const corner = options.corner ?? "top_right";
    const x = corner.endsWith("left") ? margin : width - margin - small;
    const y = corner.startsWith("top") ? toEven(height * PIP_TOP_SHARE) : toEven(height - height * PIP_FOOT_SHARE - tall);
    return [
      { x: 0, y: 0, width, height },
      { x, y, width: small, height: tall },
    ];
  }
  return getSplitBoxes(frame, gap);
}

/** Every panel's rectangle in `frame` (the film's): its own `box`, or its slot in the layout. */
export function getPanelBoxes(panels: EdlPanels, frame: Frame): PanelBox[] {
  const slots = getLayoutBoxes(panels.layout, frame, { ...(panels.gap === undefined ? {} : { gap: panels.gap }), ...(panels.corner === undefined ? {} : { corner: panels.corner }) });
  return panels.panels.map((panel, index) => panel.box ?? (slots[index] as PanelBox));
}

/** A rectangle of `from` (the film's frame) in `to` (a drawn frame, the draft's), with even sides. */
export function scalePanelBox(box: PanelBox, from: Frame, to: Frame): PanelBox {
  if (from.width === to.width && from.height === to.height) return box;
  const scale = to.width / from.width;
  return { x: Math.round(box.x * scale), y: Math.round(box.y * scale), width: toEven(box.width * scale), height: toEven(box.height * scale) };
}

/**
 * What makes a segment's panels unusable in `frame` (the film's), beyond its clips' spans: a panel count the layout
 * does not hold, a corner outside `pip`, a blurred canvas of a missing panel, or a box past the frame. Empty when fine.
 */
export function findPanelsShapeProblems(panels: EdlPanels, frame: Frame, at: string): string[] {
  const problems: string[] = [];
  const count = PANEL_COUNTS[panels.layout];
  if (panels.panels.length !== count) problems.push(`${at}.panels: ${panels.layout} holds ${String(count)} panel${count === 1 ? "" : "s"}, not ${String(panels.panels.length)}`);
  if (panels.corner !== undefined && panels.layout !== "pip") problems.push(`${at}.corner: only a pip has a corner`);
  if (panels.canvas?.kind === "blur" && panels.canvas.panel >= panels.panels.length) problems.push(`${at}.canvas.panel: there is no panel ${String(panels.canvas.panel)}`);
  panels.panels.forEach((panel, index) => {
    const { box } = panel;
    if (box === undefined) return;
    if (box.x + box.width > frame.width || box.y + box.height > frame.height) {
      problems.push(`${at}.panels[${String(index)}].box: ${String(box.width)}x${String(box.height)} at ${String(box.x)},${String(box.y)} leaves the ${String(frame.width)}x${String(frame.height)} frame`);
    }
  });
  return problems;
}

/** `#rrggbb` as ffmpeg's `0xrrggbb`. */
function toFfmpegColor(color: string): string {
  return `0x${color.slice(1).toLowerCase()}`;
}

/** A gray mask of `box`'s size with corners of `radius` rounded off (white inside), one frame looped for ever. */
function buildRoundedMask(box: PanelBox, radius: number, output: string): string {
  const r = String(Math.min(radius, Math.floor(Math.min(box.width, box.height) / 2)));
  const inside = `255*lte(hypot(max(0\\,abs(X+0.5-W/2)-(W/2-${r}))\\,max(0\\,abs(Y+0.5-H/2)-(H/2-${r})))\\,${r})`;
  return `color=c=white:s=${String(box.width)}x${String(box.height)}:r=${String(FOOTAGE_FPS)}:d=${String(1 / FOOTAGE_FPS)},format=gray,geq=lum='${inside}',loop=loop=-1:size=1,setpts=N/${String(FOOTAGE_FPS)}/TB[${output}]`;
}

export interface PanelsFiltersInput {
  /** The panels' input labels (their clips, already seeked to each panel's start), in the panels' order. */
  inputs: readonly string[];
  panels: EdlPanels;
  /** The frame drawn (the draft's or the film's). */
  frame: Frame;
  /** The film's frame, which `box`, `gap`, `radius` and `border` are given in; absent: `frame`. */
  filmFrame?: Frame;
  /** Filters each panel runs after its crop (frame rate, length), the same for all. */
  fit: readonly string[];
  /** The label the composed picture goes out on (yuv420p, the frame's size). */
  output: string;
  /** A prefix for the graph's inner labels, unique in the graph. */
  prefix: string;
}

/** The filters that scale a shot to cover `box` and crop it at `focus`. */
export function getCoverCropFilters(box: Pick<PanelBox, "width" | "height">, focus: { x: number; y: number }): string[] {
  const size = `${String(box.width)}:${String(box.height)}`;
  return [`scale=${size}:force_original_aspect_ratio=increase`, `crop=${size}:(iw-ow)*${String(focus.x)}:(ih-oh)*${String(focus.y)}`, "setsar=1"];
}

/**
 * The filter chains (to join with `;`) that crop each panel's shot to its rectangle (scaled to cover it, the crop at
 * its focus), lay the panels in order on the canvas (a colour, or a blurred copy of one panel), with the optional
 * rounded corners and border, and bring the picture to the film's rate.
 */
export function buildPanelsFilters(input: PanelsFiltersInput): string[] {
  const { frame, panels, prefix: p } = input;
  const film = input.filmFrame ?? frame;
  const scale = frame.width / film.width;
  const boxes = getPanelBoxes(panels, film).map((box) => scalePanelBox(box, film, frame));
  const radius = Math.round((panels.radius ?? 0) * scale);
  const border = panels.border === undefined ? 0 : Math.max(1, Math.round(panels.border.width * scale));
  const blurOf = panels.canvas?.kind === "blur" ? panels.canvas.panel : -1;
  const chains: string[] = [];
  const size = `${String(frame.width)}x${String(frame.height)}`;
  boxes.forEach((box, index) => {
    const panel = panels.panels[index] as EdlPanel;
    const source = input.inputs[index] as string;
    const chain = [...getCoverCropFilters(box, panel.focus ?? { x: 0.5, y: 0.5 }), ...input.fit];
    if (index === blurOf) {
      // The canvas is the same shot, filling the frame: shrunk, blurred and grown back.
      chains.push(`[${source}]split=2[${p}s${String(index)}][${p}c]`);
      const small = { width: toEven(frame.width / BLUR_SHRINK), height: toEven(frame.height / BLUR_SHRINK) };
      chains.push(`[${p}c]${[...getCoverCropFilters(small, { x: 0.5, y: 0.5 }), `boxblur=${String(BLUR_RADIUS)}:2`, `scale=${String(frame.width)}:${String(frame.height)}`, "setsar=1", ...input.fit].join(",")}[${p}canvas]`);
      chains.push(`[${p}s${String(index)}]${chain.join(",")}[${p}p${String(index)}]`);
      return;
    }
    chains.push(`[${source}]${chain.join(",")}[${p}p${String(index)}]`);
  });
  if (blurOf === -1) {
    const color = panels.canvas?.kind === "color" ? toFfmpegColor(panels.canvas.color) : "0x000000";
    chains.push(`color=c=${color}:s=${size}:r=${String(FOOTAGE_FPS)},format=yuv420p,setsar=1[${p}canvas]`);
  }
  let under = `${p}canvas`;
  boxes.forEach((box, index) => {
    let picture = `${p}p${String(index)}`;
    // A panel that fills the frame (a pip's first) has no edge to round or line.
    const isFull = box.x === 0 && box.y === 0 && box.width === frame.width && box.height === frame.height;
    if (border > 0 && panels.border !== undefined && !isFull) {
      const frameBox = { x: box.x - border, y: box.y - border, width: box.width + 2 * border, height: box.height + 2 * border };
      const line = `${p}l${String(index)}`;
      if (radius > 0) {
        chains.push(`color=c=${toFfmpegColor(panels.border.color)}:s=${String(frameBox.width)}x${String(frameBox.height)}:r=${String(FOOTAGE_FPS)},format=yuva420p[${line}f]`);
        chains.push(buildRoundedMask(frameBox, radius + border, `${line}m`));
        chains.push(`[${line}f][${line}m]alphamerge=shortest=1[${line}]`);
      } else {
        chains.push(`color=c=${toFfmpegColor(panels.border.color)}:s=${String(frameBox.width)}x${String(frameBox.height)}:r=${String(FOOTAGE_FPS)},format=yuv420p[${line}]`);
      }
      chains.push(`[${under}][${line}]overlay=${String(frameBox.x)}:${String(frameBox.y)}:format=auto:shortest=1[${p}u${String(index)}]`);
      under = `${p}u${String(index)}`;
    }
    if (radius > 0 && !isFull) {
      chains.push(buildRoundedMask(box, radius, `${p}m${String(index)}`));
      chains.push(`[${picture}]format=yuva420p[${picture}a]`, `[${picture}a][${p}m${String(index)}]alphamerge=shortest=1[${picture}r]`);
      picture = `${picture}r`;
    }
    chains.push(`[${under}][${picture}]overlay=${String(box.x)}:${String(box.y)}:format=auto:shortest=1[${p}o${String(index)}]`);
    under = `${p}o${String(index)}`;
  });
  chains.push(`[${under}]format=yuv420p,setsar=1,settb=1/${String(FOOTAGE_FPS)},setpts=N,fps=${String(FOOTAGE_FPS)}[${input.output}]`);
  return chains;
}

/** The decoders a segment opens: its clip, a split's three bands, or one per panel. */
export function countSegmentDecoders(segment: { split?: { bands: readonly unknown[] } | undefined; panels?: { panels: readonly unknown[] } | undefined }): number {
  if (segment.panels !== undefined) return segment.panels.panels.length;
  return segment.split === undefined ? 1 : segment.split.bands.length;
}
