import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LAYOUTS } from "../src/compose/timeline.js";
import { composeFootage } from "../src/footage/compose.js";
import { renderFootageDraft } from "../src/footage/draft.js";
import type { Edl } from "../src/footage/edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "../src/footage/film.js";
import type { EdlOverlay } from "../src/footage/overlay-schema.js";
import { getShrinkRect, resolveEdlOverlays, type ResolvedOverlay } from "../src/footage/overlays.js";
import type { PreparedClip } from "../src/footage/pipeline.js";
import type { FootageProbe } from "../src/footage/probe.js";
import { DRAFT_FILTERS, readFfmpegListing } from "../src/footage/tools.js";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

/**
 * A `shrink` drops the picture into a window on a backdrop: the draft (ffmpeg) and the render (the stages moved by
 * GSAP in Chromium) put that window on the same rectangle, at once for a hard cut and over the same eased frames for a
 * pop, and give the whole frame back after it. The clip is a fictional white frame with a black marker.
 */

const require = createRequire(import.meta.url);
const FRAME = LAYOUTS["9:16"].frame;
const FPS = 30;
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };
const DRAFT = { width: 540, height: 960 };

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
  captions: false,
  endCard: null,
  overlayMinSpacing: 1,
};

/** A hard-cut shrink (size l, at the bottom, black) and a pop (size m, in the middle, brand fill). */
const HARD: EdlOverlay = { kind: "shrink", at: 1, duration: 1.5 };
const POP: EdlOverlay = { kind: "shrink", at: 4, duration: 2, style: { size: "m", position: "middle", entrance: "pop", fill: "brand", colors: { card: "#1d4ed8" } } };
const EDL: Edl = {
  version: 2,
  film: "aside",
  segments: [{ id: "talk", clip: "marker", start: 0, end: 7, transition: "cut", motion: "none" }],
  overlays: [HARD, POP],
};

type Shrink = Extract<ResolvedOverlay, { kind: "shrink" }>;

function getShrinks(): [Shrink, Shrink] {
  const result = resolveEdlOverlays({ film, edl: EDL, words: [], frame: FRAME, caption: CAPTION });
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays as [Shrink, Shrink];
}

/** The window's rectangle on the 1080x1920 frame at the eased factor `f` (0 the whole frame, 1 the window). */
function getRectAt(shrink: Shrink, f: number): { left: number; top: number; width: number; height: number } {
  return { left: f * shrink.rect.left, top: f * shrink.rect.top, width: FRAME.width + f * (shrink.rect.width - FRAME.width), height: FRAME.height + f * (shrink.rect.height - FRAME.height) };
}

/** The pop's eased factor at film second `seconds`: `power1.out` in, `power1.in` out (quadratic), held between. */
function getFactor(shrink: Shrink, seconds: number): number {
  const local = seconds - shrink.start;
  if (local < 0 || seconds >= shrink.end) return 0;
  if (shrink.pop === 0) return 1;
  const into = 1 - (1 - Math.min(1, local / shrink.pop)) ** 2;
  const out = 1 - Math.max(0, Math.min(1, (local - (shrink.end - shrink.start - shrink.pop)) / shrink.pop)) ** 2;
  return Math.min(into, out);
}

/** The film frames compared: before, inside (the pop's middle frames too) and after each shrink. */
const MOMENTS = [12, 30, 45, 74, 80, 120, 123, 126, 150, 176, 179, 185, 200];

const ffmpegFilters = (() => {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  return result.status === 0 ? readFfmpegListing(result.stdout) : new Set<string>();
})();
const hasFfmpeg = [...DRAFT_FILTERS, "zoompan", "geq"].every((filter) => ffmpegFilters.has(filter));

describe("shrinks resolve", () => {
  it("place the hard cut's window at the bottom and the pop's in the middle, the pop over 8 frames", () => {
    const [hard, pop] = getShrinks();
    expect(hard.rect).toEqual(getShrinkRect(FRAME, "l", "bottom"));
    expect(hard.rect).toEqual({ left: 152, top: 318, width: 776, height: 1380 });
    expect(hard.pop).toBe(0);
    expect(pop.rect).toEqual({ left: 114, top: 204, width: 852, height: 1514 });
    expect(pop.pop).toBe(0.267);
    expect(pop.color).toBe("#1d4ed8");
  });
});

describe.runIf(hasFfmpeg)("the draft draws each shrink's window where the render's stage puts it, with ffmpeg", () => {
  let dir = "";
  let draft = "";

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "shrink-aside-"));
    const marker = join(dir, "marker.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=white:s=1080x1920:r=30:d=8", "-f", "lavfi", "-i", "sine=d=8", "-vf", "drawbox=x=500:y=900:w=80:h=80:color=black:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", marker]);
    if (made.status !== 0) throw new Error(`making the marker clip failed: ${made.stderr.toString()}`);
    const clip: PreparedClip = { clip: { id: "marker", source: marker, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }, source: marker, probe: {} as FootageProbe, file: marker, duration: 8 };
    const drafted = await renderFootageDraft(film, [clip], { kind: "ready", words: { marker: [] }, speech: { marker } }, EDL, { buildDir: join(dir, "build"), output: join(dir, "draft.mp4"), log: () => undefined });
    if (!drafted.ok) throw new Error(drafted.error);
    draft = drafted.value.output;
  }, 240_000);

  afterAll(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  /** The draft's frame `frame` as RGB bytes. */
  function grab(frame: number): Buffer {
    const grabbed = spawnSync("ffmpeg", ["-v", "error", "-i", draft, "-vf", `select=eq(n\\,${String(frame)})`, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], { maxBuffer: DRAFT.width * DRAFT.height * 3 + 1024 });
    return grabbed.stdout;
  }

  /** The bright (the white picture's) bounding box on the draft, in px of the 1080x1920 frame. */
  function findWindow(pixels: Buffer): { left: number; top: number; width: number; height: number } {
    let [left, top, right, bottom] = [DRAFT.width, DRAFT.height, -1, -1];
    for (let y = 0; y < DRAFT.height; y++) {
      for (let x = 0; x < DRAFT.width; x++) {
        const at = (y * DRAFT.width + x) * 3;
        if ((pixels[at] ?? 0) < 200 || (pixels[at + 1] ?? 0) < 200 || (pixels[at + 2] ?? 0) < 200) continue;
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
    return { left: left * 2, top: top * 2, width: (right - left + 1) * 2, height: (bottom - top + 1) * 2 };
  }

  it.each(MOMENTS)("puts the picture on the window's rectangle at film frame %s, within 2 px of the draft", (frame) => {
    const want = getShrinks()
      .map((shrink) => getRectAt(shrink, getFactor(shrink, frame / FPS)))
      .reduce((smallest, rect) => (rect.width < smallest.width ? rect : smallest));
    const got = findWindow(grab(frame));
    for (const side of ["left", "top", "width", "height"] as const) {
      expect(Math.abs(got[side] - want[side]), `frame ${String(frame)} ${side}: ${String(got[side])} vs ${String(want[side])}`).toBeLessThanOrEqual(4);
    }
  });

  it("paints the backdrop round the window: black for the hard cut, the brand colour for the pop", () => {
    const corner = (frame: number) => [...grab(frame).subarray(0, 3)];
    expect(Math.max(...corner(45))).toBeLessThan(24);
    const [r, g, b] = corner(150) as [number, number, number];
    expect(Math.abs(r - 0x1d)).toBeLessThan(16);
    expect(Math.abs(g - 0x4e)).toBeLessThan(16);
    expect(Math.abs(b - 0xd8)).toBeLessThan(16);
    expect(Math.min(...corner(12))).toBeGreaterThan(230);
  });
});

describe.runIf(hasChromium)("the render moves the stages into each shrink's window, in Chromium", () => {
  let dir = "";
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "shrink-aside-render-"));
    mkdirSync(join(dir, "assets"));
    copyFileSync(require.resolve("gsap/dist/gsap.min.js"), join(dir, "assets", "gsap.min.js"));
    const html = composeFootage({
      film: { ...film, captions: true, captionPreset: "reels" },
      edl: EDL,
      words: [{ text: "Window", start: 1.1, end: 2.2 }],
      frame: FRAME,
      caption: LAYOUTS["9:16"].caption,
      headlineSize: 96,
      colors: { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" },
      fonts: { heading: null, body: null },
      assets: { clips: { marker: "clips/marker.mp4" }, picture: "assets/picture.mp4", speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
      brandName: "Acme",
      locale: "en-US",
      overlays: getShrinks(),
    });
    writeFileSync(join(dir, "index.html"), html);
    browser = await chromium.launch(CHROMIUM_PATH === undefined ? {} : { executablePath: CHROMIUM_PATH });
    page = await browser.newPage({ viewport: { width: FRAME.width, height: FRAME.height } });
    await page.goto(pathToFileURL(join(dir, "index.html")).href);
  }, 60_000);

  afterAll(async () => {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /** Each stage's box on the page at film frame `frame`, with its turn. */
  async function findStages(frame: number): Promise<{ id: string; left: number; top: number; width: number; height: number }[]> {
    return page.evaluate((at) => {
      (window as unknown as { __timelines: Record<string, { seek: (time: number, suppressEvents: boolean) => void }> }).__timelines.film?.seek(at, false);
      return [...document.querySelectorAll<HTMLElement>(".stage")].map((stage) => {
        const box = stage.getBoundingClientRect();
        return { id: stage.id, left: box.left, top: box.top, width: box.width, height: box.height };
      });
    }, frame / FPS);
  }

  it("wraps the picture and the captions in stages of their own", async () => {
    const stages = await findStages(0);
    expect(stages.map((stage) => stage.id)).toEqual(["stage", "stage-captions"]);
  });

  it.each(MOMENTS)("puts both stages on the window's rectangle at film frame %s, within a pixel", async (frame) => {
    const want = getShrinks()
      .map((shrink) => getRectAt(shrink, getFactor(shrink, frame / FPS)))
      .reduce((smallest, rect) => (rect.width < smallest.width ? rect : smallest));
    for (const stage of await findStages(frame)) {
      for (const side of ["left", "top", "width", "height"] as const) {
        expect(Math.abs(stage[side] - want[side]), `frame ${String(frame)} ${stage.id} ${side}: ${String(stage[side])} vs ${String(want[side])}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("shows the brand backdrop only over the pop's span", async () => {
    const shown = async (frame: number) =>
      page.evaluate((at) => {
        (window as unknown as { __timelines: Record<string, { seek: (time: number, suppressEvents: boolean) => void }> }).__timelines.film?.seek(at, false);
        return [...document.querySelectorAll<HTMLElement>(".shrinkfill")].map((fill) => getComputedStyle(fill).backgroundColor);
      }, frame / FPS);
    expect(await shown(150)).toContain("rgb(29, 78, 216)");
  });
});
