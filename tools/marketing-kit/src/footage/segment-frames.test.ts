import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { composeFootage } from "./compose.js";
import { buildFootageDraftArgs, buildFootageDraftJoinArgs, buildFootageDraftPieceArgs, planFootageDraft, planFootageDraftPieces } from "./draft.js";
import { DRAWN_TRANSITIONS, STUTTER_FRAMES, getTransitionOverlapFrames } from "./drawn-transitions.js";
import { getEdlDuration, getFrameTime, getSegmentFrames, getSegmentStarts, type Edl, type EdlSegment } from "./edl.js";
import { DEFAULT_EDIT, DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { buildPictureConcatArgs, buildPictureList, buildPicturePieceArgs, getPictureFrames, planFootagePicture } from "./picture.js";

const FPS = 30;
const FRAME = { width: 1080, height: 1920 };

/** Six segments of 1.01 s: every cut after the first falls between two film frames (30.3, 60.6, 90.9, ... frames). */
function offFrameCut(transition: EdlSegment["transition"], extra: (index: number) => Partial<EdlSegment> = () => ({})): Edl {
  const clipIds = ["red", "green", "blue", "white", "red2", "green2"];
  return {
    version: 2,
    film: "street",
    segments: clipIds.map((clip, index) => ({ id: `s${String(index + 1)}`, clip, start: 0, end: 1.01, transition: index === 0 ? "cut" : index % 2 === 1 ? transition : "cut", motion: "none", ...extra(index) })),
  };
}

function compose(edl: Edl, hasPicture: boolean): string {
  const film = { id: "street", title: "Street", format: "9:16", language: "pl", clips: [], isolateVoice: false, cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null }, transitions: DEFAULT_TRANSITIONS, music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 }, captions: false, endCard: null } as unknown as FootageFilm;
  const clips = Object.fromEntries(edl.segments.map((segment) => [segment.clip, `assets/${segment.clip}.mp4`]));
  return composeFootage({
    film,
    edl,
    words: [],
    frame: FRAME,
    caption: { left: 60, right: 60, bottom: 300, fontSize: 60 } as never,
    headlineSize: 90,
    colors: { foreground: "#fff", background: "#000", muted: "#999", cta: "#f00", onCta: "#fff", captionBackground: "#000", captionText: "#fff", captionHighlight: "#ff0" } as never,
    fonts: { heading: null, body: null },
    assets: { clips, ...(hasPicture ? { picture: "assets/picture.mp4" } : {}), speech: "assets/speech.m4a", music: null, lastFrame: "assets/last.png", logo: null, sfx: {} },
    brandName: "Brand",
    locale: "pl",
  });
}

/** The times of the composition's segment-start sets and tweens on `#picture`. */
function getPictureTimes(html: string): number[] {
  return [...html.matchAll(/tl\.(?:set|fromTo)\("#picture", [^;]*?, ([\d.]+)\);/g)].map((match) => Number(match[1]));
}

describe("where a segment sits in the film's frames", () => {
  it("starts each segment on the frame its start rounds to and plays up to the next one, the cut's frames without a gap", () => {
    const edl = offFrameCut("cut");
    expect(getSegmentStarts(edl)).toEqual([0, 1.01, 2.02, 3.03, 4.04, 5.05]);
    expect(getSegmentFrames(edl)).toEqual([
      { frame: 0, frames: 30 },
      { frame: 30, frames: 31 },
      { frame: 61, frames: 30 },
      { frame: 91, frames: 30 },
      { frame: 121, frames: 31 },
      { frame: 152, frames: 30 },
    ]);
    expect(getSegmentFrames(edl).reduce((sum, placed) => sum + placed.frames, 0)).toBe(Math.round(getEdlDuration(edl) * FPS));
  });

  it("gives a frame-aligned cut its exact frames and a segment shorter than a frame one frame", () => {
    const aligned: Edl = { version: 2, film: "street", segments: [
      { id: "a", clip: "red", start: 0, end: 2, transition: "cut", motion: "none" },
      { id: "b", clip: "green", start: 1, end: 1.01, transition: "cut", motion: "none" },
      { id: "c", clip: "blue", start: 0, end: 1, transition: "cut", motion: "none" },
    ] };
    expect(getSegmentFrames(aligned)).toEqual([
      { frame: 0, frames: 60 },
      { frame: 60, frames: 1 },
      { frame: 60, frames: 30 },
    ]);
    expect(getSegmentFrames({ version: 2, film: "street", segments: [] })).toEqual([]);
  });

  it("matches the render's picture pieces and the draft's plans frame for frame", () => {
    for (const transition of [...DRAWN_TRANSITIONS, "fade", "cut", "stutter"] as const) {
      const edl = offFrameCut(transition);
      const placed = getSegmentFrames(edl);
      expect(planFootagePicture({}, edl).map(({ frame, frames }) => ({ frame, frames })), transition).toEqual(placed);
      expect(planFootageDraft({}, edl).map(({ frame, frames }) => ({ frame, frames })), transition).toEqual(placed);
    }
  });

  it("times a frame at the millisecond at or before it, never after", () => {
    expect([0, 1, 2, 3, 30, 61, 65, 196, 197, 245].map(getFrameTime)).toEqual([0, 0.033, 0.066, 0.1, 1, 2.033, 2.166, 6.533, 6.566, 8.166]);
    for (let frame = 0; frame < 10_000; frame++) {
      const time = getFrameTime(frame);
      expect(time).toBeLessThanOrEqual(frame / FPS);
      expect(time).toBeGreaterThan((frame - 1) / FPS);
    }
  });
});

describe("the composition over the cut's picture", () => {
  it("changes the zoom on the frame the picture changes segment, for every transition, a camera, a Ken Burns zoom and a zoom cut", () => {
    const camera = (index: number): Partial<EdlSegment> => (index === 3 ? { camera: { from: 1, to: 1.2, ease: "linear" } } : index === 4 ? { motion: "kenburns" } : {});
    for (const transition of [...DRAWN_TRANSITIONS, "fade", "cut", "zoom"] as const) {
      const edl = offFrameCut(transition, camera);
      const allowed = new Set(getSegmentFrames(edl).map((placed) => getFrameTime(placed.frame)));
      const times = getPictureTimes(compose(edl, true));
      expect(times.length, transition).toBeGreaterThanOrEqual(edl.segments.length);
      for (const time of times) expect(allowed.has(time), `${transition} at ${String(time)}`).toBe(true);
      // Every segment sets its zoom on its own first frame.
      for (const time of allowed) expect(times, `${transition} at ${String(time)}`).toContain(time);
    }
  });

  it("cuts a stutter to its framing on its sixth frame, and keeps separate videos on their own seconds", () => {
    const edl = offFrameCut("stutter");
    const html = compose(edl, true);
    // Segment 2 starts on frame 30 (1.01 s), its framing 5 frames later, on frame 35.
    expect(html).toContain(`tl.set("#picture", { scale: 1 }, 1);`);
    expect(html).toContain(`tl.set("#picture", { scale: 1.5 }, ${String(getFrameTime(30 + STUTTER_FRAMES))});`);
    expect(getFrameTime(30 + STUTTER_FRAMES)).toBe(1.166);
    const separate = compose(edl, false);
    expect(separate).toContain(`tl.set("#seg1", { scale: 1 }, 1.01);`);
    expect(separate).toContain(`tl.set("#seg1", { scale: 1.5 }, 1.177);`);
  });
});

describe("the draft's segments on the film's frames", () => {
  const argsFor = (edl: Edl) => ({ film: {}, edl, clips: Object.fromEntries(edl.segments.map((segment) => [segment.clip, `/clips/${segment.clip}.mp4`])), speech: "speech.m4a", frame: FRAME, captions: null, fontsDir: null, output: "draft.mp4" });
  const getGraph = (args: string[]): string[] => (args[args.indexOf("-filter_complex") + 1] as string).split(";");

  it("trims each segment's stream to its frames and the next transition's", () => {
    for (const transition of [...DRAWN_TRANSITIONS, "fade", "cut"] as const) {
      const edl = offFrameCut(transition);
      const plans = planFootageDraft({}, edl);
      const graph = getGraph(buildFootageDraftArgs(argsFor(edl)));
      plans.forEach((plan, index) => {
        const next = edl.segments[index + 1];
        const overlap = next === undefined ? 0 : getTransitionOverlapFrames(next, DEFAULT_EDIT.fadeFrames);
        expect(plan.streamFrames, `${transition} ${String(index)}`).toBe(plan.frames + overlap);
        expect(graph.find((part) => part.endsWith(`[v${String(index)}]`)), `${transition} ${String(index)}`).toContain(`,trim=end_frame=${String(plan.streamFrames)},`);
      });
    }
  });

  it("joins a fade at its segment's first frame for its whole frames", () => {
    const edl = offFrameCut("fade");
    const graph = getGraph(buildFootageDraftArgs(argsFor(edl)));
    expect(graph.filter((part) => part.includes("xfade"))).toEqual([
      "[v0][v1]xfade=transition=fade:duration=0.333333:offset=1[j1]",
      "[j2][v3]xfade=transition=fade:duration=0.333333:offset=3.033333[j3]",
      "[j4][v5]xfade=transition=fade:duration=0.333333:offset=5.066667[j5]",
    ]);
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0 && spawnSync("ffprobe", ["-version"]).status === 0;

/** The six clips' colours: a frame of each is told apart by its mean RGB. */
const COLOURS: Record<string, string> = { red: "red", green: "green", blue: "blue", white: "white", red2: "red", green2: "green" };
const RGB: Record<string, [number, number, number]> = { red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], white: [255, 255, 255] };

describe.skipIf(!hasFfmpeg)("a cut between frames with ffmpeg: the draft, in one run or in pieces, lands every segment on the render's frames", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  const SMALL = { width: 216, height: 384 };

  function makeClips(): Record<string, string> {
    const files: Record<string, string> = {};
    for (const [clip, colour] of Object.entries(COLOURS)) {
      const file = join(dir, `${clip}.mp4`);
      const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${colour}:s=${String(SMALL.width)}x${String(SMALL.height)}:r=30:d=4`, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "1", "-pix_fmt", "yuv420p", file], { encoding: "utf8" });
      if (made.status !== 0) throw new Error(`making ${clip} failed: ${made.stderr}`);
      files[clip] = file;
    }
    return files;
  }

  /** Every frame's mean colour. */
  function readColours(file: string): [number, number, number][] {
    const run = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-vf", "scale=1:1:flags=area", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], { maxBuffer: 64 * 1024 * 1024 });
    const colours: [number, number, number][] = [];
    for (let at = 0; at + 3 <= run.stdout.length; at += 3) colours.push([run.stdout[at] ?? 0, run.stdout[at + 1] ?? 0, run.stdout[at + 2] ?? 0]);
    return colours;
  }

  function isColour(rgb: [number, number, number] | undefined, colour: string): boolean {
    const want = RGB[colour] as [number, number, number];
    return rgb !== undefined && rgb.every((value, index) => Math.abs(value - (want[index] as number)) < 24);
  }

  function run(args: string[]): void {
    const result = spawnSync("ffmpeg", args, { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  }

  /** The draft in one run and in pieces of 1, 2 and 4 segments, then the render's picture, of one EDL. */
  function draw(edl: Edl, files: Record<string, string>): { name: string; colours: [number, number, number][] }[] {
    const speech = join(dir, "speech.m4a");
    run(["-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "8", "-c:a", "aac", speech]);
    const input = { film: {}, edl, clips: files, speech, frame: SMALL, width: SMALL.width, captions: null, fontsDir: null };
    const drawn: { name: string; colours: [number, number, number][] }[] = [];
    run(buildFootageDraftArgs({ ...input, output: join(dir, "single.mp4") }));
    drawn.push({ name: "single", colours: readColours(join(dir, "single.mp4")) });
    const plans = planFootageDraft({}, edl);
    for (const size of [1, 2, 4]) {
      const pieces = planFootageDraftPieces(plans, getEdlDuration(edl), size).map((piece, index) => {
        const output = join(dir, `piece-${String(size)}-${String(index)}.mp4`);
        run(buildFootageDraftPieceArgs({ ...input, piece, output }));
        return output;
      });
      const list = join(dir, `pieces-${String(size)}.txt`);
      writeFileSync(list, buildPictureList(pieces));
      const output = join(dir, `pieces-${String(size)}.mp4`);
      run(buildFootageDraftJoinArgs({ speech, captions: null, fontsDir: null, list, seconds: getEdlDuration(edl), width: SMALL.width, output }));
      drawn.push({ name: `pieces of ${String(size)}`, colours: readColours(output) });
    }
    const parts = planFootagePicture({}, edl).map((piece, index) => {
      const output = join(dir, `picture-${String(index)}.mp4`);
      run(buildPicturePieceArgs({ piece, clips: files, frame: SMALL, output, encoder: { preset: "ultrafast" } }));
      return output;
    });
    const list = join(dir, "picture.txt");
    writeFileSync(list, buildPictureList(parts));
    run(buildPictureConcatArgs(list, join(dir, "picture.mp4")));
    drawn.push({ name: "picture", colours: readColours(join(dir, "picture.mp4")) });
    return drawn;
  }

  it.each([...DRAWN_TRANSITIONS, "fade", "cut"].map((kind) => [kind]))("lands every segment of a cut with a %s between frames on the render's frames", (kind) => {
    dir = mkdtempSync(join(tmpdir(), "segment-frames-"));
    const edl = offFrameCut(kind as EdlSegment["transition"]);
    const files = makeClips();
    const placed = getSegmentFrames(edl);
    const total = getPictureFrames(planFootagePicture({}, edl));
    expect(total).toBe(182);
    for (const { name, colours } of draw(edl, files)) {
      expect(colours, name).toHaveLength(total);
      placed.forEach(({ frame, frames }, index) => {
        const segment = edl.segments[index] as EdlSegment;
        const colour = COLOURS[segment.clip] as string;
        const overlap = index === 0 ? 0 : kind === "cut" ? 0 : getTransitionOverlapFrames(segment, DEFAULT_EDIT.fadeFrames);
        // Once its transition is over, the segment shows alone up to its last frame; the frame before it is the last one's.
        expect(isColour(colours[frame + overlap], colour), `${name}: segment ${String(index)} at frame ${String(frame + overlap)}`).toBe(true);
        expect(isColour(colours[frame + frames - 1], colour), `${name}: segment ${String(index)} ends on frame ${String(frame + frames - 1)}`).toBe(true);
        if (index > 0) {
          const previous = COLOURS[(edl.segments[index - 1] as EdlSegment).clip] as string;
          expect(isColour(colours[frame - 1], previous), `${name}: segment ${String(index - 1)} ends on frame ${String(frame - 1)}`).toBe(true);
          // A hard cut's first frame is already the next segment.
          if (overlap === 0) expect(isColour(colours[frame], colour), `${name}: cut at frame ${String(frame)}`).toBe(true);
        }
      });
    }
  }, 180_000);
});
