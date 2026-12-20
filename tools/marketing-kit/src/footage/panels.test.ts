import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { composeFootage } from "./compose.js";
import { buildFootageDraftArgs, estimateFootageDraftMemory } from "./draft.js";
import { diffEdl, readEdl, validateEdl, type Edl, type EdlSegment } from "./edl.js";
import {
  MAX_PANELS,
  PANEL_COUNTS,
  buildPanelsFilters,
  countSegmentDecoders,
  findPanelsShapeProblems,
  getCoverCropFilters,
  getLayoutBoxes,
  getPanelBoxes,
  getSplitBoxes,
  panelsSchema,
  scalePanelBox,
  type EdlPanels,
} from "./panels.js";
import { buildPicturePieceArgs, planFootagePicture } from "./picture.js";
import { getSplitBandHeights } from "./split-screen.js";

const FRAME = { width: 1080, height: 1920 };

const STACK: EdlPanels = {
  layout: "stack",
  panels: [
    { clip: "hall", start: 0 },
    { clip: "villa", start: 1, focus: { x: 0.5, y: 0.2 } },
  ],
};

const clips = [
  { id: "talk", duration: 8 },
  { id: "hall", duration: 8 },
  { id: "villa", duration: 8 },
  { id: "cafe", duration: 8 },
];

/** A talking shot, panels over its speech, and the talking shot again. */
const withPanels = (panels: Partial<EdlSegment> = {}, after: Partial<EdlSegment> = {}): Edl => ({
  version: 2,
  film: "trip",
  segments: [
    { id: "s1", clip: "talk", start: 0, end: 2, transition: "cut", motion: "none" },
    { id: "p1", clip: "talk", start: 2, end: 4, transition: "cut", motion: "none", panels: STACK, ...panels },
    { id: "s2", clip: "talk", start: 4, end: 6, transition: "cut", motion: "none", ...after },
  ],
});

describe("the panels' shape", () => {
  it("reads every layout with its knobs, and refuses an unknown layout, four panels, a bad colour, a box too small and a focus past the shot", () => {
    expect(panelsSchema.safeParse({ ...STACK, canvas: { kind: "color", color: "#1a2b3c" }, gap: 12, radius: 24, border: { width: 4, color: "#ffffff" } }).success).toBe(true);
    expect(panelsSchema.safeParse({ layout: "pip", panels: [{ clip: "a", start: 0 }, { clip: "b", start: 0, box: { x: 10, y: 10, width: 200, height: 300 } }], corner: "bottom_left", canvas: { kind: "blur", panel: 0 } }).success).toBe(true);
    expect(panelsSchema.safeParse({ ...STACK, layout: "grid" }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...STACK, panels: [...STACK.panels, ...STACK.panels] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...STACK, canvas: { kind: "color", color: "black" } }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...STACK, panels: [{ clip: "a", start: 0, box: { x: 0, y: 0, width: 31, height: 100 } }, STACK.panels[1]] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...STACK, panels: [{ clip: "a", start: 0, focus: { x: 1.2, y: 0.5 } }, STACK.panels[1]] }).success).toBe(false);
    expect(panelsSchema.safeParse({ ...STACK, extra: true }).success).toBe(false);
    expect(MAX_PANELS).toBe(3);
    expect(PANEL_COUNTS).toEqual({ single: 1, stack: 2, side_by_side: 2, pip: 2, split: 3 });
  });

  it("places a single 16:9 panel centred and a stack of two centred as a group, with and without a gap", () => {
    expect(getLayoutBoxes("single", FRAME)).toEqual([{ x: 0, y: 656, width: 1080, height: 606 }]);
    expect(getLayoutBoxes("stack", FRAME)).toEqual([
      { x: 0, y: 354, width: 1080, height: 606 },
      { x: 0, y: 960, width: 1080, height: 606 },
    ]);
    expect(getLayoutBoxes("stack", FRAME, { gap: 20 })).toEqual([
      { x: 0, y: 344, width: 1080, height: 606 },
      { x: 0, y: 970, width: 1080, height: 606 },
    ]);
  });

  it("halves the frame side by side, the right half on the frame's edge", () => {
    expect(getLayoutBoxes("side_by_side", FRAME)).toEqual([
      { x: 0, y: 0, width: 540, height: 1920 },
      { x: 540, y: 0, width: 540, height: 1920 },
    ]);
    expect(getLayoutBoxes("side_by_side", FRAME, { gap: 10 })).toEqual([
      { x: 0, y: 0, width: 534, height: 1920 },
      { x: 546, y: 0, width: 534, height: 1920 },
    ]);
  });

  it("puts a pip's small 9:16 panel in each corner, clear of the header and the buttons, over a full frame", () => {
    const full = { x: 0, y: 0, width: 1080, height: 1920 };
    expect(getLayoutBoxes("pip", FRAME)).toEqual([full, { x: 644, y: 192, width: 388, height: 688 }]);
    expect(getLayoutBoxes("pip", FRAME, { corner: "top_left" })[1]).toEqual({ x: 48, y: 192, width: 388, height: 688 });
    expect(getLayoutBoxes("pip", FRAME, { corner: "bottom_left" })[1]).toEqual({ x: 48, y: 808, width: 388, height: 688 });
    expect(getLayoutBoxes("pip", FRAME, { corner: "bottom_right" })[1]).toEqual({ x: 644, y: 808, width: 388, height: 688 });
  });

  it("gives the split layout the split screen's own three bands", () => {
    const boxes = getLayoutBoxes("split", FRAME);
    expect(boxes.map((box) => box.height)).toEqual(getSplitBandHeights(FRAME));
    expect(boxes).toEqual([
      { x: 0, y: 0, width: 1080, height: 640 },
      { x: 0, y: 640, width: 1080, height: 640 },
      { x: 0, y: 1280, width: 1080, height: 640 },
    ]);
    expect(getSplitBoxes({ width: 540, height: 959 })).toEqual([
      { x: 0, y: 0, width: 540, height: 318 },
      { x: 0, y: 318, width: 540, height: 318 },
      { x: 0, y: 636, width: 540, height: 323 },
    ]);
    expect(getSplitBoxes(FRAME, 12).map((box) => [box.y, box.height])).toEqual([[0, 632], [644, 632], [1288, 632]]);
  });

  it("takes a panel's own box over its slot, and scales boxes to the draft's frame with even sides", () => {
    const own = { x: 100, y: 200, width: 501, height: 301 };
    const panels: EdlPanels = { ...STACK, panels: [STACK.panels[0]!, { ...STACK.panels[1]!, box: own }] };
    expect(getPanelBoxes(panels, FRAME)).toEqual([{ x: 0, y: 354, width: 1080, height: 606 }, own]);
    expect(scalePanelBox(own, FRAME, { width: 540, height: 960 })).toEqual({ x: 50, y: 100, width: 250, height: 150 });
    expect(scalePanelBox(own, FRAME, FRAME)).toBe(own);
  });

  it("refuses a count the layout does not hold, a corner off a pip, a blur of a missing panel and a box past the frame", () => {
    expect(findPanelsShapeProblems(STACK, FRAME, "p")).toEqual([]);
    expect(findPanelsShapeProblems({ layout: "single", panels: STACK.panels }, FRAME, "p")).toEqual(["p.panels: single holds 1 panel, not 2"]);
    expect(findPanelsShapeProblems({ layout: "split", panels: STACK.panels }, FRAME, "p")).toEqual(["p.panels: split holds 3 panels, not 2"]);
    expect(findPanelsShapeProblems({ ...STACK, corner: "top_left" }, FRAME, "p")).toEqual(["p.corner: only a pip has a corner"]);
    expect(findPanelsShapeProblems({ ...STACK, canvas: { kind: "blur", panel: 2 } }, FRAME, "p")).toEqual(["p.canvas.panel: there is no panel 2"]);
    const past: EdlPanels = { ...STACK, panels: [STACK.panels[0]!, { ...STACK.panels[1]!, box: { x: 900, y: 0, width: 200, height: 200 } }] };
    expect(findPanelsShapeProblems(past, FRAME, "p")).toEqual(["p.panels[1].box: 200x200 at 900,0 leaves the 1080x1920 frame"]);
  });

  it("counts one decoder per panel, a split's bands, or the clip", () => {
    expect(countSegmentDecoders({ panels: STACK })).toBe(2);
    expect(countSegmentDecoders({ split: { bands: [1, 2, 3] } })).toBe(3);
    expect(countSegmentDecoders({})).toBe(1);
    expect(estimateFootageDraftMemory({ edl: withPanels(), frame: FRAME, assembly: "single" }).decoders).toBe(4);
  });
});

describe("the panels' filters", () => {
  it("crops each shot to cover its box at its focus", () => {
    expect(getCoverCropFilters({ width: 540, height: 304 }, { x: 0.25, y: 0.75 })).toEqual(["scale=540:304:force_original_aspect_ratio=increase", "crop=540:304:(iw-ow)*0.25:(ih-oh)*0.75", "setsar=1"]);
  });

  it("lays a stack on a black canvas at the draft's size, the boxes scaled from the film's frame", () => {
    const filters = buildPanelsFilters({ inputs: ["0:v", "1:v"], panels: STACK, frame: { width: 540, height: 960 }, filmFrame: FRAME, fit: ["fps=30"], output: "out", prefix: "p" });
    expect(filters).toEqual([
      "[0:v]scale=540:302:force_original_aspect_ratio=increase,crop=540:302:(iw-ow)*0.5:(ih-oh)*0.5,setsar=1,fps=30[pp0]",
      "[1:v]scale=540:302:force_original_aspect_ratio=increase,crop=540:302:(iw-ow)*0.5:(ih-oh)*0.2,setsar=1,fps=30[pp1]",
      "color=c=0x000000:s=540x960:r=30,format=yuv420p,setsar=1[pcanvas]",
      "[pcanvas][pp0]overlay=0:177:format=auto:shortest=1[po0]",
      "[po0][pp1]overlay=0:480:format=auto:shortest=1[po1]",
      "[po1]format=yuv420p,setsar=1,settb=1/30,setpts=N,fps=30[out]",
    ]);
  });

  it("draws a colour canvas, rounded corners and a border behind each panel", () => {
    const panels: EdlPanels = { layout: "single", panels: [{ clip: "hall", start: 0 }], canvas: { kind: "color", color: "#1A2B3C" }, radius: 20, border: { width: 4, color: "#FFFFFF" } };
    const filters = buildPanelsFilters({ inputs: ["0:v"], panels, frame: FRAME, fit: [], output: "out", prefix: "p" });
    expect(filters[1]).toBe("color=c=0x1a2b3c:s=1080x1920:r=30,format=yuv420p,setsar=1[pcanvas]");
    expect(filters[2]).toBe("color=c=0xffffff:s=1088x614:r=30,format=yuva420p[pl0f]");
    expect(filters[3]).toContain("color=c=white:s=1088x614:r=30:d=0.03333333333333333,format=gray,geq=lum='255*lte(hypot(max(0\\,abs(X+0.5-W/2)-(W/2-24))");
    expect(filters[3]).toMatch(/,loop=loop=-1:size=1,setpts=N\/30\/TB\[pl0m\]$/);
    expect(filters.slice(4)).toEqual([
      "[pl0f][pl0m]alphamerge=shortest=1[pl0]",
      "[pcanvas][pl0]overlay=-4:652:format=auto:shortest=1[pu0]",
      "color=c=white:s=1080x606:r=30:d=0.03333333333333333,format=gray,geq=lum='255*lte(hypot(max(0\\,abs(X+0.5-W/2)-(W/2-20))\\,max(0\\,abs(Y+0.5-H/2)-(H/2-20)))\\,20)',loop=loop=-1:size=1,setpts=N/30/TB[pm0]",
      "[pp0]format=yuva420p[pp0a]",
      "[pp0a][pm0]alphamerge=shortest=1[pp0r]",
      "[pu0][pp0r]overlay=0:656:format=auto:shortest=1[po0]",
      "[po0]format=yuv420p,setsar=1,settb=1/30,setpts=N,fps=30[out]",
    ]);
  });

  it("draws a plain border without a mask when the corners are square", () => {
    const panels: EdlPanels = { layout: "single", panels: [{ clip: "hall", start: 0 }], border: { width: 6, color: "#000000" } };
    const filters = buildPanelsFilters({ inputs: ["0:v"], panels, frame: { width: 540, height: 960 }, filmFrame: FRAME, fit: [], output: "out", prefix: "p" });
    expect(filters.slice(2, 4)).toEqual(["color=c=0x000000:s=546x308:r=30,format=yuv420p[pl0]", "[pcanvas][pl0]overlay=-3:325:format=auto:shortest=1[pu0]"]);
  });

  it("leaves a panel that fills the frame square and unlined, rounding and lining only the pip's small one", () => {
    const panels: EdlPanels = { layout: "pip", panels: [{ clip: "villa", start: 0 }, { clip: "hall", start: 0 }], radius: 20, border: { width: 4, color: "#ffffff" } };
    const filters = buildPanelsFilters({ inputs: ["0:v", "1:v"], panels, frame: FRAME, fit: [], output: "out", prefix: "p" });
    expect(filters).toContain("[pcanvas][pp0]overlay=0:0:format=auto:shortest=1[po0]");
    expect(filters.filter((filter) => filter.includes("alphamerge"))).toEqual(["[pl1f][pl1m]alphamerge=shortest=1[pl1]", "[pp1a][pm1]alphamerge=shortest=1[pp1r]"]);
  });

  it("blurs one panel's own shot into the canvas", () => {
    const panels: EdlPanels = { ...STACK, canvas: { kind: "blur", panel: 1 } };
    const filters = buildPanelsFilters({ inputs: ["0:v", "1:v"], panels, frame: FRAME, fit: ["fps=30"], output: "out", prefix: "p" });
    expect(filters.slice(1, 4)).toEqual([
      "[1:v]split=2[ps1][pc]",
      "[pc]scale=270:480:force_original_aspect_ratio=increase,crop=270:480:(iw-ow)*0.5:(ih-oh)*0.5,setsar=1,boxblur=10:2,scale=1080:1920,setsar=1,fps=30[pcanvas]",
      "[ps1]scale=1080:606:force_original_aspect_ratio=increase,crop=1080:606:(iw-ow)*0.5:(ih-oh)*0.2,setsar=1,fps=30[pp1]",
    ]);
    expect(filters.some((filter) => filter.startsWith("color="))).toBe(false);
  });
});

describe("the EDL with panels", () => {
  it("reads and accepts panels over speech, and says what an edit changed about them", () => {
    const edl = withPanels();
    expect(readEdl(edl)).toEqual({ ok: true, edl });
    expect(validateEdl(edl, clips, "trip")).toEqual([]);
    expect(diffEdl(withPanels({ panels: undefined }), edl)).toEqual(["p1: panels stack hall, villa"]);
    expect(diffEdl(edl, withPanels({ panels: undefined }))).toEqual(["p1: one shot again"]);
    const added: Edl = { ...edl, segments: [...edl.segments.slice(0, 1), ...edl.segments.slice(2)] };
    expect(diffEdl(added, edl)).toEqual(["added p1 (talk 2–4 s, panels stack hall, villa)"]);
  });

  it("refuses a panel's unknown or too short clip, a wrong count and a box past the bounds' frame", () => {
    const panels: EdlPanels = { layout: "stack", panels: [{ clip: "nowhere", start: 0 }, { clip: "villa", start: 7 }] };
    expect(validateEdl(withPanels({ panels }), clips, "trip")).toEqual(['segments[1].panels.panels[0].clip: no clip "nowhere" in the film', "segments[1].panels.panels[1].end: 9 s is past the clip's end (8.00 s)"]);
    expect(validateEdl(withPanels({ panels: { ...STACK, layout: "single" } }), clips, "trip")).toEqual(["segments[1].panels.panels: single holds 1 panel, not 2"]);
    const boxed: EdlPanels = { ...STACK, panels: [STACK.panels[0]!, { ...STACK.panels[1]!, box: { x: 400, y: 0, width: 200, height: 200 } }] };
    expect(validateEdl(withPanels({ panels: boxed }), clips, "trip")).toEqual([]);
    expect(validateEdl(withPanels({ panels: boxed }), clips, "trip", { frameHeight: 960, cardHeight: 52 })).toEqual(["segments[1].panels.panels[1].box: 200x200 at 400,0 leaves the 540x960 frame"]);
  });

  it("refuses a camera, Ken Burns, a zoom or a stutter, a split on the same segment, the cut's end and a fade after them", () => {
    expect(validateEdl(withPanels({ camera: { from: 1, to: 1.1 } as never }), clips, "trip")).toContain("segments[1].panels: panels hold still; drop the segment's camera");
    expect(validateEdl(withPanels({ motion: "kenburns" }), clips, "trip")).toEqual(["segments[1].panels: panels hold still; set motion to none"]);
    expect(validateEdl(withPanels({ transition: "stutter" }), clips, "trip")).toContain("segments[1].panels: panels hold still; start them on a cut or a fade, not a stutter");
    expect(validateEdl(withPanels({ transition: "fade" }), clips, "trip")).toEqual([]);
    const split = { layout: "split3" as const, bands: [{ clip: "hall", start: 0, label: "A" }, { clip: "villa", start: 0, label: "B" }, { clip: "cafe", start: 0, label: "C" }] as const };
    expect(validateEdl(withPanels({ split: { layout: split.layout, bands: [...split.bands] } as never }), clips, "trip")).toContain("segments[1].panels: a segment is a split screen or panels, not both; drop one");
    const last: Edl = { ...withPanels(), segments: withPanels().segments.slice(0, 2) };
    expect(validateEdl(last, clips, "trip")).toEqual(["segments[1].panels: panels cannot end the cut (the end card's backdrop is one shot); put a full shot after them"]);
    expect(validateEdl(withPanels({}, { transition: "push" }), clips, "trip")).toEqual(['segments[1].panels: the segment after panels starts on a push; start "s2" on a cut']);
  });

  it("plans the panels' picture piece and refuses to compose them without the cut's picture", () => {
    const [, piece] = planFootagePicture({}, withPanels());
    expect(piece?.panels).toEqual(STACK);
    expect(planFootagePicture({}, withPanels())[0]?.panels).toBeUndefined();
    const args = buildPicturePieceArgs({ piece: piece!, clips: { talk: "/c/talk.mp4", hall: "/c/hall.mp4", villa: "/c/villa.mp4" }, frame: FRAME, output: "/o.mp4" });
    expect(args.filter((arg, index) => args[index - 1] === "-i")).toEqual(["/c/hall.mp4", "/c/villa.mp4"]);
    expect(args[args.indexOf("-filter_complex") + 1]).toContain("[pno1]format=yuv420p,setsar=1,settb=1/30,setpts=N,fps=30[panels];[panels]null[picture]");
    const [, faded] = planFootagePicture({}, withPanels({ transition: "fade" }));
    const fadedArgs = buildPicturePieceArgs({ piece: faded!, clips: { talk: "/c/talk.mp4", hall: "/c/hall.mp4", villa: "/c/villa.mp4" }, frame: FRAME, output: "/o.mp4" });
    // The outgoing tail is the third input, after the two panels.
    expect(fadedArgs.filter((arg, index) => fadedArgs[index - 1] === "-i")).toEqual(["/c/hall.mp4", "/c/villa.mp4", "/c/talk.mp4"]);
    expect(fadedArgs[fadedArgs.indexOf("-filter_complex") + 1]).toContain("[2:v]");
    expect(() =>
      composeFootage({
        film: { id: "trip", title: "Trip", format: "9:16", language: "en", clips: [], isolateVoice: false, cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null }, transitions: { cut: "cut" } as never, music: { source: { kind: "none" }, volume: 0.3, duckedVolume: 0.1 }, captions: false, captionPreset: "reels", captionStyle: "highlight", captionMaxWords: 4, endCard: null },
        edl: withPanels(),
        assets: { clips: { talk: "talk.mp4", hall: "hall.mp4", villa: "villa.mp4" }, audio: "audio.m4a" },
        captions: [],
      } as never),
    ).toThrow("The EDL has panels, which need the cut's picture (assets.picture).");
  });

  it("gives the draft one input per panel, the sound after them", () => {
    const args = buildFootageDraftArgs({ film: {}, edl: withPanels(), clips: { talk: "/c/talk.mp4", hall: "/c/hall.mp4", villa: "/c/villa.mp4" }, speech: "/s.m4a", frame: FRAME, width: 540, captions: null, fontsDir: null, output: "/d.mp4" });
    expect(args.filter((arg, index) => args[index - 1] === "-i")).toEqual(["/c/talk.mp4", "/c/hall.mp4", "/c/villa.mp4", "/c/talk.mp4", "/s.m4a"]);
    expect(args[args.indexOf("-filter_complex") + 1]).toContain("[2:v]scale=540:302:force_original_aspect_ratio=increase,crop=540:302:(iw-ow)*0.5:(ih-oh)*0.2,setsar=1,setpts=PTS-STARTPTS");
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

describe.skipIf(!hasFfmpeg)("panels with ffmpeg: the draft and the render's picture draw the same picture", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  /** The film's frame; the draft is drawn at half its width, so every box is scaled. */
  const FILM = { width: 432, height: 768 };
  const DRAFT_WIDTH = 216;

  /**
   * A shot tagged BT.709, as the film's normalized clips are: the draft and the picture then take it as it is under
   * ffmpeg 6 and 7, so a plain cut can be compared with the shot itself.
   */
  function make(name: string, source: string, size: { width: number; height: number }): string {
    const file = join(dir, `${name}.mp4`);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${source}=s=${String(size.width)}x${String(size.height)}:r=30:d=8`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "1", "-pix_fmt", "yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", file], { encoding: "utf8" });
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

  /** The panels drawn by the draft (at half size) and by the render's picture piece, as grey frames. */
  function drawBoth(panels: EdlPanels, files: Record<string, string>): { drafted: Buffer[]; pictured: Buffer[] } {
    const speech = join(dir, "speech.m4a");
    expect(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "6", "-c:a", "aac", speech]).status).toBe(0);
    const edl = withPanels({ panels });
    const draftFile = join(dir, "draft.mp4");
    const draft = spawnSync("ffmpeg", buildFootageDraftArgs({ film: {}, edl, clips: files, speech, frame: FILM, width: DRAFT_WIDTH, captions: null, fontsDir: null, output: draftFile }), { encoding: "utf8" });
    expect(draft.status, draft.stderr).toBe(0);
    const pieceFile = join(dir, "piece.mp4");
    const [, piece] = planFootagePicture({}, edl);
    const picture = spawnSync("ffmpeg", buildPicturePieceArgs({ piece: piece!, clips: files, frame: FILM, output: pieceFile, encoder: { preset: "ultrafast" } }), { encoding: "utf8" });
    expect(picture.status, picture.stderr).toBe(0);
    return { drafted: readFrames(draftFile), pictured: readFrames(pieceFile) };
  }

  const layouts: { name: string; panels: EdlPanels }[] = [
    { name: "single on a colour", panels: { layout: "single", panels: [{ clip: "hall", start: 0 }], canvas: { kind: "color", color: "#204060" } } },
    { name: "stack", panels: STACK },
    { name: "side_by_side with a gap and a border", panels: { layout: "side_by_side", panels: [{ clip: "hall", start: 0, focus: { x: 0.2, y: 0.5 } }, { clip: "villa", start: 0 }], gap: 16, border: { width: 4, color: "#ffffff" } } },
    { name: "pip with rounded corners on a blurred canvas", panels: { layout: "pip", panels: [{ clip: "villa", start: 0 }, { clip: "hall", start: 1 }], corner: "bottom_left", radius: 24, canvas: { kind: "blur", panel: 0 } } },
    { name: "split", panels: { layout: "split", panels: [{ clip: "hall", start: 0 }, { clip: "villa", start: 0 }, { clip: "cafe", start: 0 }] } },
  ];

  it.each(layouts)("draws $name alike in the draft and the picture, every frame of the segment, unlike its one shot", ({ panels }) => {
    dir = mkdtempSync(join(tmpdir(), "panels-"));
    // Landscape shots in portrait panels and the other way round: every crop covers its box, so no bar shows.
    const files = { talk: make("talk", "testsrc2", FILM), hall: make("hall", "testsrc", { width: 384, height: 216 }), villa: make("villa", "smptehdbars", { width: 384, height: 216 }), cafe: make("cafe", "rgbtestsrc", FILM) };
    const { drafted, pictured } = drawBoth(panels, files);
    expect(drafted).toHaveLength(180);
    expect(pictured).toHaveLength(60);
    for (const k of [0, 15, 30, 59]) expect(diff(drafted[60 + k], pictured[k]), `frame ${String(k)}`).toBeLessThan(4);
    expect(diff(drafted[90], readFrames(files.talk)[90])).toBeGreaterThan(10);
    // The talking shot comes back on a plain cut after the panels.
    expect(diff(drafted[125], readFrames(files.talk)[125])).toBeLessThan(4);
  }, 120_000);
});
