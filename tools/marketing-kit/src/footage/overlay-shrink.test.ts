import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { composeFootage, getShrinkStageVars, type FootageComposeInput } from "./compose.js";
import { buildFootageDraftArgs, buildFootageDraftJoinArgs, buildShrinkFilters } from "./draft.js";
import { buildDraftOverlayEvents } from "./draft-overlays.js";
import { readEdl, type Edl, type EdlSegment } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import { getOverlayMarkup } from "./overlay-html.js";
import { OVERLAY_ENTRANCES_BY_KIND, OVERLAY_POSITIONS_BY_KIND, OVERLAY_SHRINK_FILLS, type EdlOverlay } from "./overlay-schema.js";
import { getOverlayBounds, getShrinkRect, isPictureOverlay, resolveEdlOverlays, type ResolveOverlaysInput, type ResolvedOverlay } from "./overlays.js";
import { SOUND_EFFECT_MOMENTS, planSoundEffects } from "./sound-effects.js";
import { readFfmpegListing } from "./tools.js";

/** The `shrink` overlay: its schema, its window, the clashes it refuses, its draft filters and its render stages. */

const film: FootageFilm = {
  id: "aside",
  title: "Aside",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: true,
  captionPreset: "reels",
  endCard: null,
};

const SEGMENTS: EdlSegment[] = [
  { id: "s1", clip: "talk", start: 0, end: 10, transition: "cut", motion: "none" },
  { id: "s2", clip: "talk", start: 20, end: 30, transition: "cut", motion: "none" },
];
const FRAME = LAYOUTS["9:16"].frame;
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const SHRINK: EdlOverlay = { kind: "shrink", at: 3, duration: 2 };

const edlWith = (overlays: EdlOverlay[]): Edl => ({ version: 2, film: "aside", segments: SEGMENTS, overlays });

function resolve(overlays: EdlOverlay[], changes: Partial<ResolveOverlaysInput> = {}) {
  return resolveEdlOverlays({ film, edl: edlWith(overlays), words: [], frame: FRAME, caption: CAPTION, ...changes });
}

function resolved(overlays: EdlOverlay[]): ResolvedOverlay[] {
  const result = resolve(overlays);
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays;
}

function problems(overlays: EdlOverlay[]): string[] {
  const result = resolve(overlays);
  return result.ok ? [] : result.problems;
}

type Shrink = Extract<ResolvedOverlay, { kind: "shrink" }>;

function shrinkOf(overlay: EdlOverlay): Shrink {
  const [first] = resolved([overlay]);
  if (first?.kind !== "shrink") throw new Error("expected a shrink");
  return first;
}

describe("the shrink's schema", () => {
  const error = (overlay: object) => {
    const result = readEdl({ version: 2, film: "aside", segments: SEGMENTS, overlays: [overlay] });
    return result.ok ? "" : result.error;
  };

  it("reads a bare shrink and one with every knob it takes", () => {
    expect(error(SHRINK)).toBe("");
    expect(error({ ...SHRINK, style: { size: "s", position: "middle", fill: "brand", colors: { card: "#112233" }, corner_radius: "m", tilt: -2, entrance: "pop" } })).toBe("");
    expect(OVERLAY_SHRINK_FILLS).toEqual(["black", "blur", "brand"]);
    expect(OVERLAY_POSITIONS_BY_KIND.shrink).toEqual(["bottom", "middle"]);
    expect(OVERLAY_ENTRANCES_BY_KIND.shrink).toEqual(["none", "pop"]);
  });

  it("refuses what a shrink cannot show, naming the field", () => {
    expect(error({ ...SHRINK, text: "Aside" })).toContain("text");
    expect(error({ ...SHRINK, style: { position: "top" } })).toContain("position");
    expect(error({ ...SHRINK, style: { entrance: "slide" } })).toContain("entrance");
    expect(error({ ...SHRINK, style: { exit: "fade" } })).toContain("overlays.0.style.exit: a shrink eases the picture itself; leave exit and easing out");
    expect(error({ ...SHRINK, style: { easing: "smooth" } })).toContain("overlays.0.style.easing: a shrink eases the picture itself; leave exit and easing out");
    expect(error({ ...SHRINK, style: { corner_radius: "pill" } })).toContain("a shrink's window takes none, s, m or l; leave pill out");
    expect(error({ ...SHRINK, style: { colors: { text: "#ffffff" } } })).toContain("a shrink paints only its brand backdrop, in card; leave text and accent out");
    expect(error({ ...SHRINK, style: { colors: { card: "#112233" } } })).toContain("a shrink's card colour paints its brand fill; give fill brand or leave colors out");
    expect(error({ ...SHRINK, style: { fill: "white" } })).toContain("fill");
    expect(error({ ...SHRINK, captions_yield: true })).toContain("a shrink takes its captions into its window; leave captions_yield out");
  });

  it("keeps the fill to the shrink and the tilt to the picture's kinds", () => {
    expect(error({ kind: "keyword", at: 1, duration: 1, text: "Go", style: { fill: "blur" } })).toContain("only a shrink has a backdrop round its window; leave fill out");
    expect(error({ kind: "keyword", at: 1, duration: 1, text: "Go", style: { tilt: 2 } })).toContain("only a punch_in or a shrink turns the picture; leave tilt out");
  });
});

describe("a shrink's window", () => {
  it("is 72, 79 or 86 % of the frame by size, centred across, even px, 59:41 above and below at the bottom", () => {
    expect(getShrinkRect(FRAME, "l", "bottom")).toEqual({ left: 152, top: 318, width: 776, height: 1380 });
    expect(getShrinkRect(FRAME, "m", "bottom")).toEqual({ left: 114, top: 240, width: 852, height: 1514 });
    expect(getShrinkRect(FRAME, "s", "bottom")).toEqual({ left: 76, top: 160, width: 928, height: 1650 });
    expect(getShrinkRect(FRAME, "l", "middle")).toEqual({ left: 152, top: 270, width: 776, height: 1380 });
    expect(getShrinkRect({ width: 540, height: 960 }, "l", "bottom")).toEqual({ left: 76, top: 160, width: 388, height: 690 });
  });

  it("resolves a bare shrink to size l at the bottom on black, square, upright, cut in hard", () => {
    expect(shrinkOf(SHRINK)).toEqual({ index: 0, segment: 0, kind: "shrink", start: 3, end: 5, rect: { left: 152, top: 318, width: 776, height: 1380 }, scale: 0.7185, fill: "black", radius: 0, pop: 0 });
  });

  it("resolves its knobs: the brand colour, the corner's px, the tilt and an 8-frame pop", () => {
    const shrink = shrinkOf({ ...SHRINK, style: { size: "m", position: "middle", fill: "brand", colors: { card: "#112233" }, corner_radius: "m", tilt: -2, entrance: "pop" } });
    expect(shrink).toMatchObject({ fill: "brand", color: "#112233", radius: 22, tilt: -2, pop: 0.267, rect: { left: 114, top: 204, width: 852, height: 1514 } });
    expect(shrinkOf({ ...SHRINK, duration: 0.4, style: { entrance: "pop" } }).pop).toBe(0.2);
    expect(shrinkOf({ ...SHRINK, style: { fill: "blur", tilt: 0 } })).not.toHaveProperty("tilt");
  });

  it("is a picture overlay: no drawn bounds, no ASS event, no overlay markup", () => {
    const shrink = shrinkOf(SHRINK);
    expect(isPictureOverlay(shrink)).toBe(true);
    expect(getOverlayBounds(shrink)).toBeNull();
    expect(getOverlayMarkup([shrink], { colors: { background: "#000000", foreground: "#ffffff", accent: "#ff0000" }, headingFont: "Inter", frame: FRAME }).html).toEqual([]);
    expect(buildDraftOverlayEvents([shrink], { background: "#000000", foreground: "#ffffff", accent: "#ff0000" }, FRAME)).toEqual([]);
  });
});

describe("a shrink shows alone, inside one segment", () => {
  it("refuses one across a cut", () => {
    expect(problems([{ kind: "shrink", at: 9, duration: 2 }]).join("\n")).toContain("a shrink stays in its segment");
  });

  it("refuses another overlay, a punch-in included, on screen with it", () => {
    expect(problems([SHRINK, { kind: "keyword", at: 4, duration: 1.5, text: "Aside" }])).not.toEqual([]);
    expect(problems([SHRINK, { kind: "punch_in", at: 4, duration: 1.5 }])).not.toEqual([]);
  });

  it("refuses a title or a progress mark during it, naming the shrink's span", () => {
    expect(problems([{ kind: "hook_title", at: 0, duration: 4, text: "Look" }, SHRINK])).toContain("overlays[0]: the hook title would show during the shrink overlays[1] (3-5 s); a shrink shows alone, so end it before or start it after");
    expect(problems([SHRINK, { kind: "progress", at: 4, duration: 2, value: 1, total: 3 }]).join("\n")).toContain("overlays[1]: the progress would show during the shrink overlays[0] (3-5 s)");
  });

  it("takes a title that ends before it and a punch-in after it", () => {
    expect(problems([{ kind: "hook_title", at: 0, duration: 2.5, text: "Look" }, SHRINK, { kind: "punch_in", at: 8, duration: 1 }])).toEqual([]);
  });
});

describe("a shrink's sound", () => {
  it("plays the shrink moment's default at its start", () => {
    expect(SOUND_EFFECT_MOMENTS).toContain("shrink");
    const plan = planSoundEffects({ edl: edlWith([SHRINK]), overlays: [shrinkOf(SHRINK)], words: [], seconds: 20, soundEffects: { volume: 1, underSpeech: 0.5, moments: { shrink: "shutter" }, files: { shutter: { path: "shutter.wav", seconds: 0.3 } } } });
    expect(plan.cues.map((cue) => [cue.moment, cue.t, cue.name])).toEqual([["shrink", 3, "shutter"]]);
  });
});

describe("the draft's shrink filters", () => {
  const DRAFT = { width: 540, height: 960 };

  it("cuts the shrink's frames, lays the window on a black canvas and scales it down for a hard cut", () => {
    expect(buildShrinkFilters({ from: "burned", to: "draft", shrinks: [shrinkOf(SHRINK)], frame: FRAME, draft: DRAFT, background: "#0c0c0d" })).toEqual([
      "[burned]split=2[sk0m][sk0s]",
      "[sk0s]trim=start_frame=90:end_frame=150,setpts=PTS-STARTPTS,split=2[sk0w][sk0b]",
      "[sk0b]scale=752:1336,drawbox=x=0:y=0:w=iw:h=ih:color=black@1:t=fill[sk0c]",
      "[sk0w]format=yuva444p[sk0p]",
      "[sk0c][sk0p]overlay=x=375.773-w/2:y=701.443-h/2:format=yuv444[sk0k]",
      "[sk0k]scale=540:960,format=yuva420p,setsar=1,setpts=PTS-STARTPTS[sk0w2]",
      "color=c=black@0:s=540x960:r=30,format=yuva420p,setsar=1,trim=end_frame=90[sk0z]",
      "[sk0z][sk0w2]concat=n=2:v=1:a=0[sk0l]",
      "[sk0m][sk0l]overlay=eof_action=pass:repeatlast=0[sk0o]",
      "[sk0o]null[draft]",
    ]);
  });

  it("rounds, turns, blurs or paints the brand and pops with the render's quadratic ease", () => {
    const blur = shrinkOf({ ...SHRINK, style: { fill: "blur", corner_radius: "l", tilt: 2, entrance: "pop" } });
    const brand = shrinkOf({ ...SHRINK, at: 12, style: { fill: "brand" } });
    const graph = buildShrinkFilters({ from: "burned", to: "draft", shrinks: [blur, brand], frame: FRAME, draft: DRAFT, background: "#abcdef" }).join(";");
    expect(graph).toContain("gblur=sigma=27.835,colorchannelmixer=rr=0.55:gg=0.55:bb=0.55[sk0c]");
    expect(graph).toContain("geq=lum='lum(X,Y)'");
    expect(graph).toContain("rotate=a=0.0349:c=none:ow=rotw(0.0349):oh=roth(0.0349)");
    expect(graph).toContain("zoompan=z='(1.3918*(1-min((1-pow(1-max(0,min(1,((90+on)/30-3)/0.267)),2)),(1-pow(max(0,min(1,(((90+on)/30-3)-1.733)/0.267)),2))))+min(");
    expect(graph).toContain("drawbox=x=0:y=0:w=iw:h=ih:color=0xabcdef@1:t=fill[sk1c]");
    expect(graph).toContain("[sk0o]split=2[sk1m][sk1s]");
    expect(graph.endsWith("[sk1o]null[draft]")).toBe(true);
  });

  it("burns the captions first, so they shrink with the picture; a draft with no shrink keeps its one caption filter", () => {
    const base = { film, edl: edlWith([SHRINK]), clips: { talk: "/clips/talk.mp4" }, speech: "/draft/speech.mp3", frame: FRAME, captions: "captions.ass", fontsDir: null, output: "/out/draft.mp4" };
    const graph = (args: string[]) => args[args.indexOf("-filter_complex") + 1] ?? "";
    const withShrink = graph(buildFootageDraftArgs({ ...base, overlays: [shrinkOf(SHRINK)], overlayColors: { background: "#123456" } }));
    expect(withShrink).toContain("ass=filename=captions.ass[burned];[burned]split=2[sk0m][sk0s]");
    expect(withShrink).toContain("[sk0o]null[draft]");
    const without = graph(buildFootageDraftArgs({ ...base, edl: edlWith([]) }));
    expect(without).toContain("ass=filename=captions.ass[draft]");
    expect(without).not.toContain("[burned]");
  });

  it("draws the windows in a pieces draft's join, over the joined picture", () => {
    const args = buildFootageDraftJoinArgs({ speech: "/draft/speech.mp3", captions: null, fontsDir: null, output: "/out/draft.mp4", list: "pieces.txt", seconds: 20, overlays: [shrinkOf(SHRINK)], frame: FRAME });
    const graph = args[args.indexOf("-filter_complex") + 1] ?? "";
    expect(graph).toContain("[0:v]null[burned];[burned]split=2[sk0m][sk0s]");
    expect(graph).toContain("[sk0o]null[draft]");
  });

  const filters = (() => {
    const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
    return result.status === 0 ? readFfmpegListing(result.stdout) : new Set<string>();
  })();

  it.runIf(["zoompan", "geq", "rotate", "gblur"].every((filter) => filters.has(filter)))("runs a rounded, turned, blurred pop in ffmpeg with the window's corners cut", () => {
    const shrink = shrinkOf({ kind: "shrink", at: 0.5, duration: 1, style: { fill: "blur", corner_radius: "l", tilt: 3, entrance: "pop" } });
    const graph = ["[0:v]null[burned]", ...buildShrinkFilters({ from: "burned", to: "shrunk", shrinks: [shrink], frame: FRAME, draft: DRAFT, background: "#000000" }), "[shrunk]select=eq(n\\,30)[draft]"].join(";");
    const run = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=white:s=540x960:r=30:d=2", "-filter_complex", graph, "-map", "[draft]", "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "-"], { maxBuffer: 540 * 960 + 1024 });
    expect(run.status, run.stderr.toString()).toBe(0);
    expect(run.stdout.length).toBe(540 * 960);
  });

  it("starts a window at the film's first frame with no clear lead", () => {
    const graph = buildShrinkFilters({ from: "burned", to: "draft", shrinks: [shrinkOf({ ...SHRINK, at: 0 })], frame: FRAME, draft: DRAFT, background: "#000000" }).join(";");
    expect(graph).toContain("[sk0k]scale=540:960,format=yuva420p,setsar=1,setpts=PTS-STARTPTS[sk0l]");
    expect(graph).not.toContain("concat");
  });

  it.runIf(["zoompan", "gblur", "concat", "color"].every((filter) => filters.has(filter)))("keeps ffmpeg's memory flat for a window late in a long draft instead of holding every frame before it", () => {
    // Distinct frames (testsrc2) are what the overlay held: 1800 frames of 540x960 before a window at 60 s took about
    // 1.6 GB. With the window led by clear frames of a source of its own the overlay holds none (a `tpad` lead held
    // them all under ffmpeg 7, whose lead waited for the window's first frame); the bound leaves room for ffmpeg.
    // CI runs it under ffmpeg 6 and in the footage worker image under ffmpeg 7.
    // Resolved inside the fixture's 20 s cut, then moved to 60 s: the filters read only its seconds and window.
    const shrink = { ...shrinkOf({ kind: "shrink", at: 3, duration: 2, style: { fill: "blur", entrance: "pop" } }), start: 60, end: 62 };
    const graph = ["[0:v]null[burned]", ...buildShrinkFilters({ from: "burned", to: "draft", shrinks: [shrink], frame: FRAME, draft: DRAFT, background: "#000000" })].join(";");
    const run = spawnSync("ffmpeg", ["-v", "info", "-nostats", "-benchmark", "-f", "lavfi", "-i", "testsrc2=s=540x960:r=30:d=63", "-filter_complex", graph, "-map", "[draft]", "-f", "null", "-"], { encoding: "utf8" });
    expect(run.status, run.stderr).toBe(0);
    const maxRss = Number(/maxrss=(\d+)(?:kB|KiB)/.exec(run.stderr)?.[1] ?? Number.NaN);
    expect(maxRss).toBeGreaterThan(0);
    expect(maxRss).toBeLessThan(400 * 1024);
    expect(/frame=\s*1890\b/.test(run.stderr)).toBe(true);
  }, 120_000);
});

describe("the render's shrink stages", () => {
  const COLORS: FootageComposeInput["colors"] = { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" };
  const compose = (overlays: ResolvedOverlay[], edl: Edl) =>
    composeFootage({
      film,
      edl,
      words: [{ text: "Aside", start: 3.1, end: 3.6 }],
      frame: FRAME,
      caption: LAYOUTS["9:16"].caption,
      headlineSize: 96,
      colors: COLORS,
      fonts: { heading: null, body: null },
      assets: { clips: { talk: "clips/talk.mp4" }, picture: "assets/picture.mp4", speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
      brandName: "Acme",
      locale: "en-US",
      overlays,
    });

  it("moves the stages about the frame's middle onto the window", () => {
    expect(getShrinkStageVars(shrinkOf(SHRINK), FRAME)).toEqual({ x: 0, y: 48, scaleX: 0.7185, scaleY: 0.7188 });
  });

  it("wraps the picture and the captions in stages only when the cut has a shrink", () => {
    const plain = compose([], edlWith([]));
    expect(plain).not.toContain('id="stage"');
    expect(plain).not.toContain(".stage{");
    const html = compose([shrinkOf(SHRINK)], edlWith([SHRINK]));
    expect(html).toContain('<div id="stage" class="stage">');
    expect(html).toContain('<div id="stage-captions" class="stage">');
    expect(html).toContain('tl.set("#stage, #stage-captions"');
  });

  it("eases a pop in and out with power1 and lays a brand or blurred backdrop under the stages", () => {
    const pop: EdlOverlay = { ...SHRINK, style: { entrance: "pop", fill: "brand", colors: { card: "#112233" } } };
    const html = compose([shrinkOf(pop)], edlWith([pop]));
    expect(html).toContain('ease: "power1.out"');
    expect(html).toContain('ease: "power1.in"');
    expect(html).toContain("#112233");
    const blur: EdlOverlay = { ...SHRINK, style: { fill: "blur" } };
    expect(compose([shrinkOf(blur)], edlWith([blur]))).toContain("shrinkblur");
  });
});
