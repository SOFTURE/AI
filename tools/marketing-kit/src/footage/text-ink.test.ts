import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { LAYOUTS } from "../compose/timeline.js";
import { composeFootage, type FootageComposeInput } from "./compose.js";
import { buildFootageDraftCaptions } from "./draft.js";
import { buildDraftOverlayEvents } from "./draft-overlays.js";
import type { Edl } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import type { EdlOverlay } from "./overlay-schema.js";
import { getOverlayMarkup } from "./overlay-html.js";
import { getTitleContentBox, resolveEdlOverlays, type ResolvedOverlay } from "./overlays.js";
import {
  buildGreyCropArgs,
  chooseTextInk,
  createGreyCropReader,
  DARK_INK_CSS,
  findFilmTextInks,
  getBareTextAreas,
  getLuminanceContrast,
  getTextInkSamples,
  measureTextInks,
  toRelativeLuminance,
  type BareTextArea,
  type TextInkSample,
} from "./text-ink.js";

const FRAME = LAYOUTS["9:16"].frame;
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const SEGMENTS: Edl["segments"] = [
  { id: "s1", clip: "talk", start: 10, end: 20, transition: "cut", motion: "none" },
  { id: "s2", clip: "sky", start: 0, end: 10, transition: "cut", motion: "none" },
];
const FILES = { talk: "/clips/talk.mp4", sky: "/clips/sky.mp4" };

const film: FootageFilm = {
  id: "trip",
  title: "Trip",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: false,
  captionPreset: "reels",
  endCard: null,
};

function resolve(overlays: EdlOverlay[]): ResolvedOverlay[] {
  const result = resolveEdlOverlays({ film, edl: { version: 2, film: "trip", segments: SEGMENTS, overlays }, words: [], frame: FRAME, caption: CAPTION });
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays;
}

/** `count` grey levels of `level`, then `brightCount` of 235. */
const levels = (level: number, count: number, brightCount = 0): number[] => [...Array<number>(count).fill(level), ...Array<number>(brightCount).fill(235)];

describe("chooseTextInk", () => {
  it("keeps white over a dark and over a mid picture", () => {
    expect(chooseTextInk(levels(30, 100))).toBe("light");
    expect(chooseTextInk(levels(126, 100))).toBe("light");
  });

  it("turns dark over a white sky and over a mostly bright picture", () => {
    expect(chooseTextInk(levels(235, 100))).toBe("dark");
    expect(chooseTextInk(levels(40, 40, 60))).toBe("dark");
  });

  it("keeps white when only a quarter of the picture under the text is bright", () => {
    expect(chooseTextInk(levels(40, 75, 25))).toBe("light");
  });

  it("keeps white with nothing to judge", () => {
    expect(chooseTextInk([])).toBe("light");
  });

  it("turns dark exactly where white's contrast against the median falls below 2.2:1", () => {
    const threshold = Array.from({ length: 220 }, (_, i) => i + 16).find((level) => getLuminanceContrast(1, toRelativeLuminance(level)) < 2.2) as number;
    expect(chooseTextInk(levels(threshold - 1, 9))).toBe("light");
    expect(chooseTextInk(levels(threshold, 9))).toBe("dark");
  });
});

describe("toRelativeLuminance", () => {
  it("maps video-range black and white to 0 and 1, clamping outside", () => {
    expect(toRelativeLuminance(16)).toBe(0);
    expect(toRelativeLuminance(235)).toBe(1);
    expect(toRelativeLuminance(0)).toBe(0);
    expect(toRelativeLuminance(255)).toBe(1);
  });
});

describe("getBareTextAreas", () => {
  it("lists a highlight hook title's place row over its content box", () => {
    const [hook] = resolve([{ kind: "hook_title", at: 1, duration: 3, text: "Ha Long Bay cruise", place: "Ha Long, Vietnam", style: { backdrop: "highlight" } }]);
    if (hook?.kind !== "hook_title") throw new Error("a hook title");
    const content = getTitleContentBox(hook);
    expect(getBareTextAreas({ overlays: [hook], frame: FRAME })).toEqual([
      { key: "place:0", start: 1, end: 4, box: { left: content.left, top: content.top, width: content.width, height: Math.ceil(hook.placeFontSize * 1.3) } },
    ]);
  });

  it("lists nothing for a carded hook title, a highlight hook without a place, or a carded kind", () => {
    const overlays = resolve([
      { kind: "hook_title", at: 1, duration: 3, text: "Ha Long Bay cruise", place: "Ha Long" },
      { kind: "keyword", at: 5, duration: 2, text: "cheap", style: { backdrop: "highlight" } },
    ]);
    const plain = resolve([{ kind: "hook_title", at: 1, duration: 3, text: "Ha Long Bay cruise", style: { backdrop: "highlight" } }]);
    expect(getBareTextAreas({ overlays: [...overlays, ...plain], frame: FRAME })).toEqual([]);
  });

  it("lists an end word without its own text colour, never one the caller coloured", () => {
    const [plain] = resolve([{ kind: "end_word", at: 17, duration: 2, text: "Go" }]);
    const [coloured] = resolve([{ kind: "end_word", at: 17, duration: 2, text: "Go", style: { colors: { text: "#ff0000" } } }]);
    if (plain?.kind !== "end_word") throw new Error("an end word");
    expect(getBareTextAreas({ overlays: [plain, coloured as ResolvedOverlay], frame: FRAME })).toEqual([{ key: "overlay:0", start: 17, end: 19, box: plain.box }]);
  });

  it("lists each phrase caption chunk on its band, from its top or up from its foot", () => {
    const hung = { top: 1290, left: 120, right: 120, fontSize: 64 };
    const footed = { ...hung, bottom: 420 };
    const height = Math.ceil(2 * 64 * 1.18);
    expect(getBareTextAreas({ overlays: [], frame: FRAME, captions: { spans: [{ start: 0, end: 1.5 }, { start: 1.5, end: 3 }], places: [hung, footed], lines: 2 } })).toEqual([
      { key: "caption:0", start: 0, end: 1.5, box: { left: 120, top: 1290, width: FRAME.width - 240, height } },
      { key: "caption:1", start: 1.5, end: 3, box: { left: 120, top: FRAME.height - 420 - height, width: FRAME.width - 240, height } },
    ]);
  });
});

describe("getTextInkSamples", () => {
  const edl: Edl = { version: 2, film: "trip", segments: SEGMENTS };
  const area = (start: number, end: number, box = { left: 100, top: 200, width: 500, height: 100 }): BareTextArea => ({ key: "caption:0", start, end, box });

  it("samples at 15, 50 and 85 % of the span, each film second in its segment's clip, the box grown by a tenth", () => {
    expect(getTextInkSamples(area(8, 12), { edl, clipFiles: FILES, frame: FRAME })).toEqual([
      { file: "/clips/talk.mp4", seconds: 18.6, box: { left: 50, top: 190, width: 600, height: 120 } },
      { file: "/clips/sky.mp4", seconds: 0, box: { left: 50, top: 190, width: 600, height: 120 } },
      { file: "/clips/sky.mp4", seconds: 1.4, box: { left: 50, top: 190, width: 600, height: 120 } },
    ]);
  });

  it("keeps the grown box inside the frame", () => {
    const [sample] = getTextInkSamples(area(0, 1, { left: 0, top: 0, width: FRAME.width, height: 50 }), { edl, clipFiles: FILES, frame: FRAME });
    expect(sample?.box).toEqual({ left: 0, top: 0, width: FRAME.width, height: 55 });
  });

  it("gives no sample in a split screen or panels, for a clip with no file, or for a box with no room", () => {
    const composed: Edl = {
      ...edl,
      segments: [
        { ...(SEGMENTS[0] as Edl["segments"][number]), split: { clips: ["a", "b", "c"] } as never },
        { ...(SEGMENTS[1] as Edl["segments"][number]), panels: { layout: "two" } as never },
      ],
    };
    expect(getTextInkSamples(area(1, 15), { edl: composed, clipFiles: FILES, frame: FRAME })).toEqual([]);
    expect(getTextInkSamples(area(1, 5), { edl, clipFiles: { sky: "/clips/sky.mp4" }, frame: FRAME })).toEqual([]);
    expect(getTextInkSamples(area(1, 5, { left: 10, top: 10, width: 0, height: 0 }), { edl, clipFiles: FILES, frame: FRAME })).toEqual([]);
  });
});

describe("measureTextInks", () => {
  const edl: Edl = { version: 2, film: "trip", segments: SEGMENTS };
  const areas: BareTextArea[] = [
    { key: "place:0", start: 11, end: 14, box: { left: 100, top: 200, width: 500, height: 60 } },
    { key: "caption:0", start: 1, end: 3, box: { left: 120, top: 1290, width: 840, height: 152 } },
  ];

  it("turns a text over the bright clip dark, keeps the other light, and names the dark one", async () => {
    const read = (sample: TextInkSample) => Promise.resolve(new Uint8Array(48 * 6).fill(sample.file.endsWith("sky.mp4") ? 230 : 40));
    const measured = await measureTextInks({ areas, edl, clipFiles: FILES, frame: FRAME, read });
    expect([...measured.inks]).toEqual([
      ["place:0", "dark"],
      ["caption:0", "light"],
    ]);
    expect(measured.lines).toEqual(["text ink: place:0 (11-14 s) is dark over a bright picture"]);
  });

  it("keeps a text light when its picture cannot be read, with a line", async () => {
    const read = (sample: TextInkSample) => (sample.file.endsWith("sky.mp4") ? Promise.reject(new Error("no such file")) : Promise.resolve(new Uint8Array(10).fill(235)));
    const measured = await measureTextInks({ areas, edl, clipFiles: FILES, frame: FRAME, read });
    expect([...measured.inks]).toEqual([
      ["place:0", "light"],
      ["caption:0", "dark"],
    ]);
    expect(measured.lines).toEqual(["text ink: place:0 kept light, the picture under it could not be read (no such file)", "text ink: caption:0 (1-3 s) is dark over a bright picture"]);
  });

  it("answers nothing for no texts", async () => {
    const measured = await measureTextInks({ areas: [], edl, clipFiles: FILES, frame: FRAME, read: () => Promise.reject(new Error("never")) });
    expect(measured).toEqual({ inks: new Map(), lines: [] });
  });
});

describe("buildGreyCropArgs", () => {
  it("seeks, crops the box, scales it to 48 px wide grey and writes raw levels", () => {
    expect(buildGreyCropArgs({ file: "/c.mp4", seconds: 1.5, box: { left: 10, top: 20, width: 300, height: 40 } }, "/t/o.gray")).toEqual([
      "-v",
      "error",
      "-y",
      "-ss",
      "1.5",
      "-i",
      "/c.mp4",
      "-frames:v",
      "1",
      "-vf",
      "crop=300:40:10:20,scale=48:-2,format=gray",
      "-f",
      "rawvideo",
      "/t/o.gray",
    ]);
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("createGreyCropReader with ffmpeg", () => {
  const dir = mkdtempSync(join(tmpdir(), "text-ink-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("reads a white top over a black bottom: dark ink up there, light below, and leaves no crop behind", async () => {
    const clip = join(dir, "sky.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=white:s=1080x960:d=1,format=yuv420p", "-f", "lavfi", "-i", "color=black:s=1080x960:d=1,format=yuv420p", "-filter_complex", "[0][1]vstack", "-c:v", "libx264", "-pix_fmt", "yuv420p", clip]);
    expect(made.status).toBe(0);
    const read = createGreyCropReader(join(dir, "crops"));
    const sky = await read({ file: clip, seconds: 0.5, box: { left: 100, top: 100, width: 800, height: 200 } });
    const ground = await read({ file: clip, seconds: 0.5, box: { left: 100, top: 1500, width: 800, height: 200 } });
    expect(sky.length).toBe(48 * 12);
    expect(chooseTextInk(sky)).toBe("dark");
    expect(chooseTextInk(ground)).toBe("light");
    expect(spawnSync("ls", [join(dir, "crops")]).stdout.toString()).toBe("");
  });

  it("throws when the clip cannot be read", async () => {
    await expect(createGreyCropReader(join(dir, "crops"))({ file: join(dir, "missing.mp4"), seconds: 0, box: { left: 0, top: 0, width: 10, height: 10 } })).rejects.toThrow();
  });
});

const WORDS = [
  { text: "Hello", start: 0.1, end: 0.5 },
  { text: "there.", start: 2.0, end: 2.4 },
];
const OVERLAY_COLORS = { background: "#101820", foreground: "#f2f3f5", accent: "#ff3d7f" };
const captioned: FootageFilm = { ...film, captions: true };

/** The ink set on an overlay's bare text: a hook title's place row, an end word; null when none is set. */
const inkOf = (overlay: ResolvedOverlay): string | null => (overlay.kind === "hook_title" ? (overlay.placeInk ?? null) : overlay.kind === "end_word" ? (overlay.ink ?? null) : null);

describe("findFilmTextInks", () => {
  const edl: Edl = { version: 2, film: "trip", segments: SEGMENTS };

  it("sets a dark place row and end word, and a dark ink per phrase chunk over the bright clip", async () => {
    const overlays = resolve([
      { kind: "hook_title", at: 0.5, duration: 3, text: "Ha Long Bay cruise", place: "Ha Long", style: { backdrop: "highlight" } },
      { kind: "end_word", at: 12, duration: 2, text: "Go" },
    ]);
    const read = (sample: TextInkSample) => Promise.resolve(new Uint8Array(48).fill(sample.file.endsWith("sky.mp4") ? 230 : 40));
    const inked = await findFilmTextInks({ film: captioned, edl, words: WORDS, overlays, frame: FRAME, caption: CAPTION, clipFiles: FILES, read });
    expect(inked.overlays.map(inkOf)).toEqual([null, "dark"]);
    expect(inked.captionInks).toEqual(["light", "light"]);
    const bright = await findFilmTextInks({ film: captioned, edl, words: WORDS, overlays, frame: FRAME, caption: CAPTION, clipFiles: FILES, read: () => Promise.resolve(new Uint8Array(48).fill(230)) });
    expect(bright.overlays.map(inkOf)).toEqual(["dark", "dark"]);
    expect(bright.captionInks).toEqual(["dark", "dark"]);
  });

  it("measures no caption of a highlight or ribbon film, and none without captions", async () => {
    let reads = 0;
    const read = () => {
      reads += 1;
      return Promise.resolve(new Uint8Array(48).fill(230));
    };
    for (const shown of [{ ...captioned, captionStyle: "highlight" as const }, { ...captioned, captionStyle: "ribbon" as const }]) {
      expect((await findFilmTextInks({ film: shown, edl, words: WORDS, overlays: [], frame: FRAME, caption: CAPTION, clipFiles: FILES, read })).captionInks).toEqual(["light", "light"]);
    }
    expect((await findFilmTextInks({ film, edl, words: WORDS, overlays: [], frame: FRAME, caption: CAPTION, clipFiles: FILES, read })).captionInks).toEqual([]);
    expect(reads).toBe(0);
  });
});

describe("drawing in dark ink", () => {
  const [hook, end] = resolve([
    { kind: "hook_title", at: 0.5, duration: 3, text: "Ha Long Bay cruise", place: "Ha Long", style: { backdrop: "highlight" } },
    { kind: "end_word", at: 12, duration: 2, text: "Go" },
  ]) as [Extract<ResolvedOverlay, { kind: "hook_title" }>, Extract<ResolvedOverlay, { kind: "end_word" }>];
  const markup = (overlays: ResolvedOverlay[]) => getOverlayMarkup(overlays, { colors: OVERLAY_COLORS, headingFont: "Inter", frame: FRAME }).html.join("");

  it("renders the place row and the end word dark with a light shadow, and as before in light ink", () => {
    const placeStyle = /class="ov-place" style="([^"]*)"/.exec(markup([{ ...hook, placeInk: "dark" }]))?.[1] ?? "";
    expect(placeStyle.endsWith(`;${DARK_INK_CSS}`)).toBe(true);
    expect(markup([hook])).not.toContain(DARK_INK_CSS);
    expect(markup([{ ...end, ink: "dark" }])).toContain(`<div class="ov-endword ov-hand nb" style="${DARK_INK_CSS}">`);
    expect(markup([end])).toContain('<div class="ov-endword ov-hand nb" style="color:#ffffff">');
  });

  it("drafts the place row and the end word dark, the end word's shadow light", () => {
    const draft = (overlays: ResolvedOverlay[]) => buildDraftOverlayEvents(overlays, OVERLAY_COLORS, FRAME).join("\n");
    expect(draft([{ ...hook, placeInk: "dark" }])).toContain("{\\1c&H111111&}Ha Long");
    expect(draft([hook])).not.toContain("\\1c&H111111&");
    expect(draft([{ ...end, ink: "dark" }])).toContain("\\1c&H111111&\\shad3\\4c&HFFFFFF&\\4a&H8C&");
    expect(draft([end])).toContain("\\1c&HFFFFFF&\\shad3\\4c&H000000&\\4a&H90&");
  });

  it("composes a dark phrase chunk with its class and rule, and adds nothing when every chunk is light", () => {
    const edl: Edl = { version: 2, film: "trip", segments: SEGMENTS };
    const input = (changes: Partial<FootageComposeInput> = {}): FootageComposeInput => ({
      film: captioned,
      edl,
      words: WORDS,
      frame: FRAME,
      caption: CAPTION,
      headlineSize: 96,
      colors: { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" },
      fonts: { heading: null, body: null },
      assets: { clips: { talk: "clips/talk.mp4", sky: "clips/sky.mp4" }, speech: "s.mp3", music: null, lastFrame: "last.jpg", logo: null, sfx: {} },
      brandName: "Acme",
      locale: "en-US",
      ...changes,
    });
    const dark = composeFootage(input({ captionInks: ["light", "dark"] }));
    expect(dark).toContain('<p class="phrase">Hello</p>');
    expect(dark).toContain('<p class="phrase dark">there.</p>');
    expect(dark).toContain(`.phrase.dark{${DARK_INK_CSS}}`);
    const light = composeFootage(input());
    expect(light).not.toContain("phrase dark");
    expect(light).not.toContain(".phrase.dark");
    expect(composeFootage(input({ captionInks: ["light", "light"] }))).toBe(light);
  });

  it("drafts a dark phrase chunk with dark letters and a light outline and shadow", () => {
    const edl: Edl = { version: 2, film: "trip", segments: SEGMENTS };
    const lines = (inks?: ("light" | "dark")[]) =>
      (buildFootageDraftCaptions({ film: captioned, edl, words: WORDS, caption: CAPTION, frame: FRAME, ...(inks === undefined ? {} : { captionInks: inks }) }) ?? "").split("\n").filter((line) => line.startsWith("Dialogue:"));
    expect(lines(["light", "dark"])).toEqual([lines()[0], (lines()[1] as string).replace(",,there.", ",,{\\1c&H111111&\\3c&HFFFFFF&\\4c&HFFFFFF&}there.")]);
    expect(lines(["light", "light"])).toEqual(lines());
  });
});
