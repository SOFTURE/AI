import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { buildFootageDraftArgs } from "./draft.js";
import { diffEdl, validateEdl, type Edl, type EdlSegment } from "./edl.js";
import { buildFrameExpression, buildPanelsPicture, findPanelsMotionProblems, getEasedProgress, getPanelsMotion, hasPanelsMotion, type PanelPose } from "./panel-motion.js";
import { buildPanelsFilters, findPanelsShapeProblems, panelsSchema, type EdlPanels, type EdlPanelStep } from "./panels.js";
import { buildPicturePieceArgs, planFootagePicture } from "./picture.js";

const FRAME = { width: 1080, height: 1920 };
const TWO = [
  { clip: "hall", start: 0 },
  { clip: "villa", start: 1 },
];

/** A single panel growing into a stack: the second panel revealed from its top edge while the first moves up. */
const GROW: EdlPanels = { layout: "single", panels: TWO, steps: [{ at: 0.1, layout: "stack" }] };

const clips = [
  { id: "talk", duration: 8 },
  { id: "hall", duration: 8 },
  { id: "villa", duration: 8 },
];

/** A talking shot, three seconds of panels, and the talking shot again. */
const withPanels = (panels: EdlPanels, own: Partial<EdlSegment> = {}): Edl => ({
  version: 2,
  film: "trip",
  segments: [
    { id: "s1", clip: "talk", start: 0, end: 2, transition: "cut", motion: "none" },
    { id: "p1", clip: "talk", start: 2, end: 5, transition: "cut", motion: "none", panels, ...own },
    { id: "s2", clip: "talk", start: 5, end: 6, transition: "cut", motion: "none" },
  ],
});

/** Every frame's windows of one panel, as [top, bottom] (or null hidden). */
const getRows = (frames: PanelPose[][], panel: number): ([number, number] | null)[] =>
  frames.map((row) => {
    const window = row[panel]?.window ?? null;
    return window === null ? null : [window.y0, window.y1];
  });

describe("the panels' motion shape", () => {
  it("reads steps to a layout or to boxes, a follow per panel, an exit and the span's defaults, and refuses what is out of range", () => {
    const panels: EdlPanels = {
      layout: "single",
      panels: TWO,
      motion: { frames: 6, easing: "ease_in_out" },
      steps: [
        { at: 0.2, boxes: [{ x: 0, y: 700, width: 1080, height: 606 }, { x: 0, y: 656, width: 1080, height: 44 }], follow: [{ motion: "move" }, { motion: "reveal", edge: "top" }], frames: 4, easing: "linear_out" },
        { at: 1, layout: "stack" },
      ],
      exit: { panel: 0, at: 2, kind: "slide", edge: "right", others: "center", frames: 8 },
    };
    expect(panelsSchema.safeParse(panels).success).toBe(true);
    expect(panelsSchema.safeParse({ ...GROW, steps: [{ at: 0, layout: "stack", frames: 2 }] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: [{ at: 0, layout: "stack", frames: 13 }] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: [{ at: 0, layout: "stack", boxes: [null, null] }] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: [{ at: 0 }] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: [] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: Array.from({ length: 13 }, (_, index) => ({ at: index, layout: "stack" })) }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: [{ at: 0, layout: "stack", easing: "bounce" }] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, steps: [{ at: 0, layout: "stack", follow: [{ motion: "move", edge: "top" }] }] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, exit: { panel: 0, at: 1, kind: "fade" } }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...GROW, exit: { panel: 0, at: 1, kind: "cut", others: "spread" } }).success).toBe(false);
  });

  it("knows a span that moves from one that holds still", () => {
    expect(hasPanelsMotion(GROW)).toBe(true);
    expect(hasPanelsMotion({ exit: { panel: 0, at: 0, kind: "cut" } })).toBe(true);
    expect(hasPanelsMotion({})).toBe(false);
  });

  it("lets a moving span hold more panels than its first layout, but not fewer, and a still one only its layout's count", () => {
    expect(findPanelsShapeProblems(GROW, FRAME, "p")).toEqual([]);
    expect(findPanelsShapeProblems({ ...GROW, layout: "split" }, FRAME, "p")).toEqual(["p.panels: split holds 3 panels, not 2"]);
    expect(findPanelsShapeProblems({ layout: "single", panels: TWO }, FRAME, "p")).toEqual(["p.panels: single holds 1 panel, not 2"]);
  });
});

describe("the easing", () => {
  it("runs linear_out at a constant speed and slows into the target, and ease_in_out smoothly, neither past it", () => {
    expect([1, 2, 3, 4, 5].map((k) => Math.round(getEasedProgress("linear_out", k / 5) * 1000))).toEqual([220, 440, 660, 880, 1000]);
    expect([1, 2, 3, 4, 5].map((k) => Math.round(getEasedProgress("ease_in_out", k / 5) * 1000))).toEqual([104, 352, 648, 896, 1000]);
    expect(getEasedProgress("linear_out", 0)).toBe(0);
    expect(getEasedProgress("linear_out", 1.5)).toBe(1);
    expect(getEasedProgress("ease_in_out", -1)).toBe(0);
    for (let u = 0; u <= 1; u += 0.01) {
      expect(getEasedProgress("linear_out", u)).toBeLessThanOrEqual(1);
      expect(getEasedProgress("ease_in_out", u)).toBeLessThanOrEqual(1);
    }
  });
});

describe("the panels' motion, frame by frame", () => {
  it("moves the shown panel to its stack slot and reveals the hidden one from its slot's top edge, its picture pinned", () => {
    const motion = getPanelsMotion(GROW, FRAME);
    expect(motion.sizes).toEqual([{ width: 1080, height: 606 }, { width: 1080, height: 606 }]);
    expect(motion.frames).toHaveLength(9);
    expect(getRows(motion.frames, 0)).toEqual([[656, 1262], [656, 1262], [656, 1262], [656, 1262], [590, 1196], [524, 1130], [456, 1062], [390, 996], [354, 960]]);
    expect(getRows(motion.frames, 1)).toEqual([null, null, null, [960, 960], [960, 1094], [960, 1226], [960, 1360], [960, 1494], [960, 1566]]);
    // The moving panel's picture travels with its window; the revealed one's stays put.
    expect(motion.frames.map((row) => row[0]?.picture.y)).toEqual([656, 656, 656, 656, 590, 524, 456, 390, 354]);
    expect(motion.frames.slice(3).map((row) => row[1]?.picture)).toEqual(Array.from({ length: 6 }, () => ({ x: 0, y: 960 })));
  });

  it("steps through rectangles one after another, the move keeping its picture's offset and the reveal its pin", () => {
    const steps: EdlPanelStep[] = [
      { at: 0, frames: 3, boxes: [{ x: 0, y: 700, width: 1080, height: 606 }, { x: 0, y: 656, width: 1080, height: 44 }], follow: [{ motion: "move" }, { motion: "reveal", edge: "top" }] },
      { at: 0.2, frames: 3, boxes: [{ x: 0, y: 760, width: 1080, height: 606 }, { x: 0, y: 656, width: 1080, height: 104 }], follow: [{ motion: "move" }, { motion: "reveal" }] },
    ];
    const motion = getPanelsMotion({ layout: "single", panels: TWO, steps }, FRAME);
    expect(getRows(motion.frames, 0)).toEqual([[656, 1262], [672, 1278], [688, 1294], [700, 1306], [700, 1306], [700, 1306], [700, 1306], [722, 1328], [744, 1350], [760, 1366]]);
    expect(getRows(motion.frames, 1)).toEqual([[656, 656], [656, 672], [656, 688], [656, 700], [656, 700], [656, 700], [656, 700], [656, 722], [656, 744], [656, 760]]);
    expect(motion.frames.map((row) => row[1]?.picture.y)).toEqual(Array.from({ length: 10 }, () => 656));
  });

  it("reveals a hidden panel from its bottom, left or right edge, the picture against that edge", () => {
    const reveal = (edge: "bottom" | "left" | "right"): PanelPose | undefined =>
      getPanelsMotion({ layout: "single", panels: TWO, steps: [{ at: 0, frames: 3, boxes: [{ x: 0, y: 0, width: 1080, height: 606 }, { x: 100, y: 700, width: 400, height: 300 }], follow: [{ motion: "move" }, { motion: "reveal", edge }] }] }, FRAME).frames[1]?.[1];
    expect(reveal("bottom")).toEqual({ window: { x0: 100, y0: 890, x1: 500, y1: 1000 }, picture: { x: 100, y: 700 }, full: false });
    expect(reveal("left")?.window).toEqual({ x0: 100, y0: 700, x1: 246, y1: 1000 });
    expect(reveal("right")?.window).toEqual({ x0: 354, y0: 700, x1: 500, y1: 1000 });
    expect(reveal("right")?.picture).toEqual({ x: 100, y: 700 });
  });

  it("keeps a panel a step leaves in place, and reveals the pinned picture of a shown panel", () => {
    const motion = getPanelsMotion({ layout: "stack", panels: TWO, steps: [{ at: 0, frames: 3, boxes: [{ x: 0, y: 354, width: 1080, height: 606 }, { x: 0, y: 960, width: 1080, height: 300 }], follow: [{ motion: "move" }, { motion: "reveal" }] }] }, FRAME);
    expect(getRows(motion.frames, 0)).toEqual(Array.from({ length: 4 }, () => [354, 960]));
    expect(getRows(motion.frames, 1)).toEqual([[960, 1566], [960, 1454], [960, 1342], [960, 1260]]);
    expect(motion.frames.map((row) => row[1]?.picture.y)).toEqual([960, 960, 960, 960]);
  });

  it("slides a panel out past an edge while the other settles to the centre, then hides it", () => {
    const motion = getPanelsMotion({ layout: "stack", panels: TWO, exit: { panel: 0, at: 0, kind: "slide", others: "center", frames: 4 } }, FRAME);
    expect(motion.frames.map((row) => row[0]?.window?.x0 ?? null)).toEqual([0, -296, -594, -892, null]);
    expect(getRows(motion.frames, 1)).toEqual([[960, 1566], [876, 1482], [794, 1400], [710, 1316], [658, 1264]]);
    const out = (edge: "right" | "top" | "bottom"): PanelPose | undefined => getPanelsMotion({ layout: "stack", panels: TWO, exit: { panel: 0, at: 0, kind: "slide", edge, frames: 3 } }, FRAME).frames[2]?.[0];
    expect(out("right")?.window).toEqual({ x0: 792, y0: 354, x1: 1872, y1: 960 });
    expect(out("top")?.window).toEqual({ x0: 0, y0: -350, x1: 1080, y1: 256 });
    expect(out("bottom")?.window).toEqual({ x0: 0, y0: 1502, x1: 1080, y1: 2108 });
  });

  it("closes a shrinking panel to its centre and cuts the panel left to the full frame when it ends", () => {
    const motion = getPanelsMotion({ layout: "stack", panels: TWO, exit: { panel: 1, at: 0.1, kind: "shrink", others: "full", frames: 3, easing: "ease_in_out" } }, FRAME);
    expect(getRows(motion.frames, 1)).toEqual([[960, 1566], [960, 1566], [960, 1566], [960, 1566], [1038, 1488], [1186, 1342], null]);
    expect(motion.frames.map((row) => row[0]?.full)).toEqual([false, false, false, false, false, false, true]);
    expect(motion.frames[6]?.[0]?.window).toBeNull();
  });

  it("cuts a panel out at once, the other staying, or cutting to the full frame on that frame", () => {
    const stay = getPanelsMotion({ layout: "stack", panels: TWO, exit: { panel: 0, at: 0.1, kind: "cut" } }, FRAME);
    expect(getRows(stay.frames, 0)).toEqual([[354, 960], [354, 960], [354, 960], null]);
    expect(getRows(stay.frames, 1)).toEqual(Array.from({ length: 4 }, () => [960, 1566]));
    const full = getPanelsMotion({ layout: "stack", panels: TWO, exit: { panel: 0, at: 0.1, kind: "cut", others: "full" } }, FRAME);
    expect(full.frames[3]?.[1]).toEqual({ window: null, picture: { x: 0, y: 960 }, full: true });
    const centred = getPanelsMotion({ layout: "stack", panels: TWO, exit: { panel: 0, at: 0, kind: "cut", others: "center", frames: 3 } }, FRAME);
    expect(getRows(centred.frames, 1)).toEqual([[960, 1566], [850, 1456], [738, 1344], [658, 1264]]);
  });

  it("holds a still span on its first frame", () => {
    const motion = getPanelsMotion({ layout: "single", panels: [TWO[0]!], exit: { panel: 0, at: 0, kind: "cut" } }, FRAME);
    expect(motion.frames).toHaveLength(1);
    expect(motion.frames[0]?.[0]?.window).toBeNull();
  });

  it("sizes a picture by the panel's own size when a reveal stops short, and keeps a still edge on its odd px", () => {
    const panels: EdlPanels = { layout: "single", panels: [TWO[0]!, { ...TWO[1]!, size: { width: 1080, height: 607 } }], steps: [{ at: 0, frames: 3, boxes: [{ x: 0, y: 757, width: 1080, height: 606 }, { x: 0, y: 655, width: 1080, height: 100 }] }] };
    const motion = getPanelsMotion(panels, FRAME);
    expect(motion.sizes[1]).toEqual({ width: 1080, height: 606 });
    expect(getRows(motion.frames, 1)).toEqual([[655, 655], [655, 692], [655, 728], [655, 755]]);
    expect(findPanelsShapeProblems({ layout: "single", panels: [{ ...TWO[0]!, size: { width: 100, height: 100 } }] }, FRAME, "p")).toEqual(["p.panels[0].size: only panels with steps or an exit size a picture"]);
  });

  it("sizes a panel's picture by the largest rectangle it takes, and a never shown one at the frame", () => {
    const motion = getPanelsMotion({ layout: "single", panels: [...TWO, { clip: "cafe", start: 0 }], steps: [{ at: 0, layout: "side_by_side", follow: [{ motion: "reveal" }] }] }, FRAME);
    expect(motion.sizes).toEqual([{ width: 1080, height: 1920 }, { width: 540, height: 1920 }, { width: 1080, height: 1920 }]);
  });
});

describe("the panels' motion filters", () => {
  it("writes per-frame values as runs on the segment's frame (t times the rate), half a frame either side, a constant as itself", () => {
    expect(buildFrameExpression([5, 5, 7, 9, 9, 9])).toBe("between(t*30\\,-0.5\\,1.5)*5+between(t*30\\,1.5\\,2.5)*7+gte(t*30\\,2.5)*9");
    expect(buildFrameExpression([-2, 4])).toBe("between(t*30\\,-0.5\\,0.5)*(-2)+gte(t*30\\,0.5)*4");
    expect(buildFrameExpression([3, 3])).toBe("3");
    expect(buildFrameExpression([])).toBe("0");
  });

  it("draws a still span exactly as 0.61.0 did", () => {
    const panels: EdlPanels = { layout: "stack", panels: TWO };
    const input = { inputs: ["0:v", "1:v"], panels, frame: FRAME, fit: ["fps=30"], output: "out", prefix: "p" };
    expect(buildPanelsPicture(input)).toEqual(buildPanelsFilters(input));
  });

  it("cuts each picture by a mask moved per frame and places it per frame on the canvas", () => {
    const filters = buildPanelsPicture({ inputs: ["0:v", "1:v"], panels: { ...GROW, steps: [{ at: 0, layout: "stack", frames: 3 }] }, frame: FRAME, fit: ["fps=30"], output: "out", prefix: "p" });
    expect(filters[0]).toBe("[0:v]scale=1080:606:force_original_aspect_ratio=increase,crop=1080:606:(iw-ow)*0.5:(ih-oh)*0.5,setsar=1,fps=30,format=yuva420p[pp0]");
    expect(filters[1]).toBe("color=c=white:s=1080x606:r=30:d=0.03333333333333333,format=gray,geq=lum=0,loop=loop=-1:size=1,setpts=N/30/TB[pm0b]");
    expect(filters[2]).toBe("color=c=white:s=1080x606:r=30:d=0.03333333333333333,format=gray,geq=lum=255,loop=loop=-1:size=1,setpts=N/30/TB[pm0w]");
    expect(filters[5]).toBe("[pm0b][pm0w]overlay=x='0':y='0':eval=frame:shortest=1[pm01]");
    expect(filters[6]).toBe("[pm01][pm0r]overlay=x='1080':y=0:eval=frame:shortest=1[pm02]");
    expect(filters[7]).toBe("[pm02][pm0d]overlay=x=0:y='606':eval=frame:shortest=1[pm0]");
    expect(filters[8]).toBe("[pp0][pm0]alphamerge=shortest=1[pa0]");
    // The hidden panel's white plate waits off its picture, then sits at its corner; its bottom plate follows the reveal.
    expect(filters[14]).toBe("[pm1b][pm1w]overlay=x='between(t*30\\,-0.5\\,0.5)*1080+gte(t*30\\,0.5)*0':y='between(t*30\\,-0.5\\,0.5)*606+gte(t*30\\,0.5)*0':eval=frame:shortest=1[pm11]");
    expect(filters[16]).toBe("[pm12][pm1d]overlay=x=0:y='between(t*30\\,-0.5\\,0.5)*606+between(t*30\\,0.5\\,1.5)*222+between(t*30\\,1.5\\,2.5)*444+gte(t*30\\,2.5)*606':eval=frame:shortest=1[pm1]");
    expect(filters.slice(18)).toEqual([
      "color=c=0x000000:s=1080x1920:r=30,format=yuv420p,setsar=1[pcanvas]",
      "[pcanvas][pa0]overlay=x='0':y='between(t*30\\,-0.5\\,0.5)*656+between(t*30\\,0.5\\,1.5)*546+between(t*30\\,1.5\\,2.5)*434+gte(t*30\\,2.5)*354':eval=frame:format=auto:shortest=1[po0]",
      "[po0][pa1]overlay=x='0':y='960':eval=frame:format=auto:shortest=1[po1]",
      "[po1]format=yuv420p,setsar=1,settb=1/30,setpts=N,fps=30[out]",
    ]);
  });

  it("scales the moves and the pictures to the draft's frame, as a still panel's boxes", () => {
    const filters = buildPanelsPicture({ inputs: ["0:v", "1:v"], panels: { ...GROW, steps: [{ at: 0, layout: "stack", frames: 3 }] }, frame: { width: 540, height: 960 }, filmFrame: FRAME, fit: [], output: "out", prefix: "p" });
    expect(filters[0]).toBe("[0:v]scale=540:302:force_original_aspect_ratio=increase,crop=540:302:(iw-ow)*0.5:(ih-oh)*0.5,setsar=1,format=yuva420p[pp0]");
    expect(filters).toContain("[pcanvas][pa0]overlay=x='0':y='between(t*30\\,-0.5\\,0.5)*328+between(t*30\\,0.5\\,1.5)*273+between(t*30\\,1.5\\,2.5)*217+gte(t*30\\,2.5)*177':eval=frame:format=auto:shortest=1[po0]");
  });

  it("splits a panel's shot for a blurred canvas and a full-frame settle, the full picture on top from its frame", () => {
    const panels: EdlPanels = { layout: "stack", panels: TWO, canvas: { kind: "blur", panel: 1 }, exit: { panel: 0, at: 0, kind: "cut", others: "full" } };
    const filters = buildPanelsPicture({ inputs: ["0:v", "1:v"], panels, frame: FRAME, fit: ["fps=30"], output: "out", prefix: "p" });
    expect(filters).toContain("[1:v]split=3[ps1][pc][pf1]");
    expect(filters).toContain("[ps1]scale=1080:606:force_original_aspect_ratio=increase,crop=1080:606:(iw-ow)*0.5:(ih-oh)*0.5,setsar=1,fps=30,format=yuva420p[pp1]");
    expect(filters.some((filter) => filter.startsWith("color=c=0x"))).toBe(false);
    expect(filters.slice(-3)).toEqual([
      "[pf1]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920:(iw-ow)*0.5:(ih-oh)*0.5,setsar=1,fps=30[pf1p]",
      "[po1][pf1p]overlay=0:0:format=auto:shortest=1:enable='gte(t*30\\,-0.5)'[pf1o]",
      "[pf1o]format=yuv420p,setsar=1,settb=1/30,setpts=N,fps=30[out]",
    ]);
  });
});

describe("the panels' motion checks", () => {
  /** The span's problems in a 90-frame segment. */
  const check = (panels: EdlPanels): string[] => findPanelsMotionProblems(panels, FRAME, 90, "p");

  it("accepts a span that holds still or moves soundly", () => {
    expect(check({ layout: "stack", panels: TWO })).toEqual([]);
    expect(check(GROW)).toEqual([]);
    expect(check({ ...GROW, exit: { panel: 0, at: 1, kind: "slide", edge: "right", others: "center" } })).toEqual([]);
  });

  it("refuses radius and border with motion", () => {
    expect(check({ ...GROW, radius: 12 })).toEqual(["p: steps and an exit draw square, unlined panels; drop radius and border"]);
    expect(check({ ...GROW, border: { width: 2, color: "#ffffff" } })).toEqual(["p: steps and an exit draw square, unlined panels; drop radius and border"]);
  });

  it("refuses steps out of order or past the segment, a layout too big for the span and boxes that do not fit", () => {
    expect(check({ ...GROW, steps: [{ at: 1, layout: "stack" }, { at: 1.1, layout: "single" }] })).toEqual(["p.steps[1].at: starts at frame 33, before the step before it ends (frame 35)"]);
    expect(check({ ...GROW, steps: [{ at: 2.9, layout: "stack" }] })).toEqual(["p.steps[0]: ends at frame 92, past the segment's last frame (89)"]);
    expect(check({ ...GROW, steps: [{ at: 0, layout: "split" }] })).toEqual(["p.steps[0].layout: split holds 3 panels, the span has 2"]);
    expect(check({ ...GROW, steps: [{ at: 0, boxes: [{ x: 0, y: 0, width: 1080, height: 606 }] }] })).toEqual(["p.steps[0].boxes: 1 boxes for 2 panels", "p.panels[1]: never shown; reveal it in a step or drop it"]);
    expect(check({ ...GROW, steps: [{ at: 0, boxes: [{ x: 0, y: 0, width: 1080, height: 606 }, { x: 500, y: 0, width: 600, height: 400 }] }] })).toEqual(["p.steps[0].boxes[1]: 600x400 at 500,0 leaves the 1080x1920 frame"]);
    expect(check({ ...GROW, steps: [{ at: 0, layout: "stack", follow: [{ motion: "move" }, { motion: "reveal" }, { motion: "move" }] }] })).toEqual(["p.steps[0].follow: 3 entries for 2 panels"]);
  });

  it("refuses a step that hides a shown panel, a hidden panel entering by a move, and a panel never shown", () => {
    expect(check({ layout: "stack", panels: TWO, steps: [{ at: 0, boxes: [{ x: 0, y: 354, width: 1080, height: 606 }, null] }] })).toEqual(["p.steps[0].boxes[1]: panel 1 is shown; a step cannot hide it, its exit can"]);
    expect(check({ ...GROW, steps: [{ at: 0, layout: "stack", follow: [{ motion: "move" }, { motion: "move" }] }] })).toEqual(["p.steps[0].follow[1]: panel 1 enters hidden; it can only be revealed"]);
    expect(check({ ...GROW, steps: undefined, exit: { panel: 0, at: 0, kind: "cut" } })).toEqual(["p.panels[1]: never shown; reveal it in a step or drop it", "p.exit: the last shown panel cannot leave; end the panels on a cut instead"]);
  });

  it("refuses an exit before the steps end or past the segment, a missing panel, an edge off a slide and a full settle with two left", () => {
    expect(check({ ...GROW, exit: { panel: 0, at: 0.1, kind: "cut" } })).toEqual(["p.exit.at: starts at frame 3, before the last step ends (frame 8)"]);
    expect(check({ ...GROW, exit: { panel: 0, at: 2.9, kind: "slide" } })).toEqual(["p.exit: ends at frame 92, past the segment's last frame (89)"]);
    expect(check({ ...GROW, exit: { panel: 0, at: 2.97, kind: "cut" } })).toEqual([]);
    expect(check({ ...GROW, exit: { panel: 2, at: 1, kind: "cut" } })).toEqual(["p.exit.panel: there is no panel 2"]);
    expect(check({ ...GROW, exit: { panel: 0, at: 1, kind: "shrink", edge: "left" } })).toEqual(["p.exit.edge: only a slide has an edge"]);
    const three: EdlPanels = { layout: "split", panels: [...TWO, { clip: "cafe", start: 0 }], exit: { panel: 0, at: 1, kind: "cut", others: "full" } };
    expect(check(three)).toEqual(["p.exit.others: full needs one panel left, not 2"]);
  });

  it("refuses a window that leaves its picture, naming the frame", () => {
    const panels: EdlPanels = { layout: "single", panels: TWO, steps: [{ at: 0, frames: 3, boxes: [{ x: 0, y: 1000, width: 1080, height: 606 }, { x: 0, y: 300, width: 1080, height: 200 }], follow: [{ motion: "move" }, { motion: "reveal" }] }, { at: 0.2, frames: 3, boxes: [{ x: 0, y: 1300, width: 1080, height: 606 }, { x: 0, y: 200, width: 1080, height: 400 }], follow: [{ motion: "move" }, { motion: "reveal" }] }] };
    expect(check(panels)).toEqual(["p.panels[1]: its window leaves its picture at frame 7; move it, or reveal it from the edge it grows from"]);
  });
});

describe("the EDL with moving panels", () => {
  it("checks a moving span as part of the EDL and says what an edit changed about it", () => {
    const edl = withPanels({ ...GROW, exit: { panel: 0, at: 1, kind: "cut" } });
    expect(validateEdl(edl, clips, "trip")).toEqual([]);
    expect(diffEdl(withPanels({ layout: "stack", panels: TWO }), edl)).toEqual(["p1: panels single hall, villa, 1 step, panel 0 leaves on a cut"]);
    expect(diffEdl(edl, withPanels({ ...GROW, steps: [{ at: 0, layout: "stack" }, { at: 1, layout: "side_by_side" }] }))).toEqual(["p1: panels single hall, villa, 2 steps"]);
    expect(validateEdl(withPanels({ ...GROW, exit: { panel: 0, at: 2.9, kind: "slide" } }), clips, "trip")).toEqual(["segments[1].panels.exit: ends at frame 92, past the segment's last frame (89)"]);
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

describe.skipIf(!hasFfmpeg)("moving panels with ffmpeg: the draft and the render's picture draw the same frames", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  /** The film's frame; the draft is drawn at half its width, so every move is scaled. */
  const FILM = { width: 432, height: 768 };
  const DRAFT_WIDTH = 216;

  function make(name: string, source: string, size: { width: number; height: number }): string {
    const file = join(dir, `${name}.mp4`);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${source}=s=${String(size.width)}x${String(size.height)}:r=30:d=8`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "1", "-pix_fmt", "yuv420p", file], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`making ${name} failed: ${made.stderr}`);
    return file;
  }

  function readFrames(file: string): Buffer[] {
    const run = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=54:96", "-pix_fmt", "gray", "-f", "rawvideo", "-"], { maxBuffer: 64 * 1024 * 1024 });
    const size = 54 * 96;
    const frames: Buffer[] = [];
    for (let at = 0; at + size <= run.stdout.length; at += size) frames.push(run.stdout.subarray(at, at + size));
    return frames;
  }

  function diff(a: Buffer | undefined, b: Buffer | undefined): number {
    if (a === undefined || b === undefined) return Number.POSITIVE_INFINITY;
    let sum = 0;
    for (let index = 0; index < a.length; index++) sum += Math.abs((a[index] ?? 0) - (b[index] ?? 0));
    return sum / a.length;
  }

  /** The span drawn by the draft (at half size, from the cut's start) and by the render's picture piece (the span alone). */
  function drawBoth(panels: EdlPanels): { drafted: Buffer[]; pictured: Buffer[] } {
    const files = { talk: make("talk", "testsrc2", FILM), hall: make("hall", "testsrc", { width: 384, height: 216 }), villa: make("villa", "smptehdbars", { width: 384, height: 216 }) };
    const speech = join(dir, "speech.m4a");
    expect(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "6", "-c:a", "aac", speech]).status).toBe(0);
    const edl = withPanels(panels);
    expect(validateEdl(edl, clips, "trip", { frameHeight: FILM.height, frameWidth: FILM.width, cardHeight: 52 })).toEqual([]);
    const draftFile = join(dir, "draft.mp4");
    const draft = spawnSync("ffmpeg", buildFootageDraftArgs({ film: {}, edl, clips: files, speech, frame: FILM, width: DRAFT_WIDTH, captions: null, fontsDir: null, output: draftFile }), { encoding: "utf8" });
    expect(draft.status, draft.stderr).toBe(0);
    const pieceFile = join(dir, "piece.mp4");
    const [, piece] = planFootagePicture({}, edl);
    const picture = spawnSync("ffmpeg", buildPicturePieceArgs({ piece: piece!, clips: files, frame: FILM, output: pieceFile, encoder: { preset: "ultrafast" } }), { encoding: "utf8" });
    expect(picture.status, picture.stderr).toBe(0);
    return { drafted: readFrames(draftFile), pictured: readFrames(pieceFile) };
  }

  /** A stepped reveal in the film's 432x768 frame: the second panel grows down from a fixed top edge in six uneven steps while the first moves down below it, then the first leaves on a cut. */
  const STEPPED: EdlPanels = {
    layout: "single",
    panels: TWO,
    steps: [40, 76, 116, 180, 214, 242].map((reveal, index) => ({
      at: [0.2, 0.6, 0.9, 1.3, 1.6, 1.9][index] as number,
      boxes: [{ x: 0, y: 220 + reveal, width: 432, height: 242 }, { x: 0, y: 220, width: 432, height: reveal }],
      follow: [{ motion: "move" as const }, { motion: "reveal" as const, edge: "top" as const }],
    })),
    exit: { panel: 0, at: 2.4, kind: "cut" },
  };

  const cases: { name: string; panels: EdlPanels; moving: [number, number][] }[] = [
    { name: "a six-step reveal and a cut exit", panels: STEPPED, moving: [[6, 11], [18, 23], [27, 32], [39, 44], [48, 53], [57, 62], [71, 72]] },
    { name: "a slide out with the other settling to the centre", panels: { layout: "stack", panels: TWO, exit: { panel: 0, at: 1, kind: "slide", edge: "left", others: "center", frames: 6 } }, moving: [[29, 37]] },
    { name: "a move apart and a shrink with the other cutting to the full frame, on a colour canvas", panels: { layout: "stack", panels: TWO, canvas: { kind: "color", color: "#204060" }, steps: [{ at: 0.3, frames: 4, easing: "ease_in_out", boxes: [{ x: 0, y: 40, width: 432, height: 242 }, { x: 0, y: 486, width: 432, height: 242 }] }], exit: { panel: 1, at: 1.5, kind: "shrink", others: "full", frames: 4 } }, moving: [[9, 13], [45, 50]] },
  ];

  it.each(cases)("draws $name alike in the draft and the picture on every frame of every move", ({ panels, moving }) => {
    dir = mkdtempSync(join(tmpdir(), "panel-motion-"));
    const { drafted, pictured } = drawBoth(panels);
    expect(drafted).toHaveLength(180);
    expect(pictured).toHaveLength(90);
    for (const [from, to] of moving) for (let k = from; k <= to; k += 1) expect(diff(drafted[60 + k], pictured[k]), `frame ${String(k)}`).toBeLessThan(4);
    // Every move changes the picture: its first and last frames differ.
    for (const [from, to] of moving) expect(diff(pictured[from], pictured[to]), `move ${String(from)}-${String(to)}`).toBeGreaterThan(2);
    for (const k of [0, 45, 89]) expect(diff(drafted[60 + k], pictured[k]), `frame ${String(k)}`).toBeLessThan(4);
  }, 180_000);
});
