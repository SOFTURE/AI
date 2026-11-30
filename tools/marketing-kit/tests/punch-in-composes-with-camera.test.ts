import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LAYOUTS } from "../src/compose/timeline.js";
import { getCameraScaleAt } from "../src/footage/camera.js";
import { composeFootage } from "../src/footage/compose.js";
import { renderFootageDraft } from "../src/footage/draft.js";
import type { Edl } from "../src/footage/edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "../src/footage/film.js";
import { resolveEdlOverlays } from "../src/footage/overlays.js";
import type { PreparedClip } from "../src/footage/pipeline.js";
import type { FootageProbe } from "../src/footage/probe.js";
import { DRAFT_FILTERS, readFfmpegListing } from "../src/footage/tools.js";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

/**
 * A punch-in multiplies its segment's own zoom (RMA-2 of an adopting app): on a push-in, a still framing and a stutter
 * the draft (ffmpeg's `zoompan`, measured on a marker clip) and the render (the composition's GSAP timeline in
 * Chromium, seeked frame by frame as a capture seeks it) show the same composed scale where the draft's linear ramps
 * and the render's `sine.inOut` agree: before, at the hold and after each punch-in.
 */

const require = createRequire(import.meta.url);
const FRAME = LAYOUTS["9:16"].frame;
const FPS = 30;

const film: FootageFilm = {
  id: "street",
  title: "Street",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: false,
  endCard: null,
};

const PUSH = { from: 1, to: 1.12, ease: "linear" as const };
const EDL: Edl = {
  version: 2,
  film: "street",
  segments: [
    { id: "push", clip: "marker", start: 0, end: 3, transition: "cut", motion: "none", camera: PUSH },
    { id: "framing", clip: "marker", start: 3, end: 5, transition: "cut", motion: "none", camera: { from: 1.3, to: 1.3, ease: "linear" } },
    { id: "stutter", clip: "marker", start: 5, end: 7, transition: "stutter", motion: "none" },
  ],
  overlays: [
    { kind: "punch_in", at: 1, duration: 1.2 },
    { kind: "punch_in", at: 3.5, duration: 1 },
    { kind: "punch_in", at: 5.5, duration: 1 },
  ],
};

/** What the composed scale should be at film second `t`: the segment's own zoom times the punch-in's 112 % (capped). */
function getExpectedScale(t: number): number {
  if (t < 3) return getCameraScaleAt(PUSH, 90, t * FPS) * (t >= 1.35 && t <= 1.85 ? 1.12 : 1);
  if (t < 5) return 1.3 * (t >= 3.85 && t <= 4.15 ? 1.12 : 1);
  // The stutter's 150 % leaves the punch-in 1.6 / 1.5.
  return t < 5 + 5 / FPS ? 1 : 1.5 * (t >= 5.85 && t <= 6.15 ? 1.0666 : 1);
}

/** Seconds compared: before, at the hold of and after each punch-in, and in a stutter's wide frames. */
const COMPARED = [0.5, 1.5, 1.7, 2.5, 3.2, 3.9, 4.1, 4.8, 5.1, 5.3, 5.9, 6.1, 6.8];

const ffmpegFilters = (() => {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  return result.status === 0 ? readFfmpegListing(result.stdout) : new Set<string>();
})();
const hasFfmpeg = DRAFT_FILTERS.every((filter) => ffmpegFilters.has(filter));

describe("the punch-ins resolve on every zoom of their segment", () => {
  it("resolves all three, the stutter's lowered to the cap", () => {
    const result = resolveEdlOverlays({ film, edl: EDL, words: [], frame: FRAME, caption: { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 } });
    expect(result.ok ? result.overlays.map((overlay) => (overlay.kind === "punch_in" ? overlay.scale : 0)) : result.problems).toEqual([1.12, 1.12, 1.0666]);
  });
});

describe.runIf(hasFfmpeg)("the draft composes a punch-in with its segment's zoom, with ffmpeg", () => {
  let dir = "";
  let draft = "";

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "punch-in-camera-"));
    // A white frame with a black 200 px square centred on the zoom origin (50 %, 42 %): the square grows with the zoom.
    const marker = join(dir, "marker.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=white:s=1080x1920:r=30:d=8", "-f", "lavfi", "-i", "sine=d=8", "-vf", "drawbox=x=440:y=706:w=200:h=200:color=black:t=fill", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", marker]);
    if (made.status !== 0) throw new Error(`making the marker clip failed: ${made.stderr.toString()}`);
    const clip: PreparedClip = { clip: { id: "marker", source: marker, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }, source: marker, probe: {} as FootageProbe, file: marker, duration: 8 };
    const drafted = await renderFootageDraft(film, [clip], { kind: "ready", words: { marker: [] }, speech: { marker } }, EDL, { buildDir: join(dir, "build"), output: join(dir, "draft.mp4"), log: () => undefined });
    if (!drafted.ok) throw new Error(drafted.error);
    draft = drafted.value.output;
  }, 180_000);

  afterAll(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  /** The square's width in the draft's frame at `seconds`, over the clip's 100 px at the draft's 540 px: the zoom. */
  function measureDraftScale(seconds: number): number {
    const grabbed = spawnSync("ffmpeg", ["-v", "error", "-ss", String(seconds), "-i", draft, "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "-"]);
    const row = Math.round(0.42 * 960) * 540;
    let dark = 0;
    for (let x = 0; x < 540; x++) if ((grabbed.stdout[row + x] ?? 255) < 128) dark++;
    return dark / 100;
  }

  it.each(COMPARED)("shows the composed zoom at %s s", (seconds) => {
    expect(Math.abs(measureDraftScale(seconds) - getExpectedScale(seconds))).toBeLessThanOrEqual(0.025);
  });
});

describe.runIf(hasChromium)("the render composes a punch-in with its segment's zoom, in Chromium", () => {
  let dir = "";
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "punch-in-camera-render-"));
    mkdirSync(join(dir, "assets"));
    copyFileSync(require.resolve("gsap/dist/gsap.min.js"), join(dir, "assets", "gsap.min.js"));
    const resolved = resolveEdlOverlays({ film, edl: EDL, words: [], frame: FRAME, caption: { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 } });
    if (!resolved.ok) throw new Error(resolved.problems.join("; "));
    const html = composeFootage({
      film,
      edl: EDL,
      words: [],
      frame: FRAME,
      caption: LAYOUTS["9:16"].caption,
      headlineSize: 96,
      colors: { background: "#0c0c0d", foreground: "#f2f3f5", muted: "#a3a6ad", accent: "#cff26b", cta: "#2dd4bf", onCta: "#0c0c0d", captionBackground: "#ecf1f7", captionText: "#0c0c0d", captionHighlight: "#059669" },
      fonts: { heading: null, body: null },
      assets: { clips: { marker: "clips/marker.mp4" }, picture: "assets/picture.mp4", speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
      brandName: "Acme",
      locale: "en-US",
      overlays: resolved.overlays,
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

  /** The picture's scale at the film frame `frame`, the timeline seeked with its callbacks as a capture seeks it. */
  async function readRenderScale(frame: number): Promise<number> {
    return page.evaluate((at) => {
      (window as unknown as { __timelines: Record<string, { seek: (time: number, suppressEvents: boolean) => void }> }).__timelines.film?.seek(at, false);
      const picture = document.querySelector<HTMLElement>("#picture");
      return picture === null ? 0 : new DOMMatrix(getComputedStyle(picture).transform).a;
    }, frame / FPS);
  }

  it("shows the composed zoom at the same seconds as the draft, within a thousandth", async () => {
    for (const seconds of COMPARED) expect(Math.abs((await readRenderScale(Math.round(seconds * FPS))) - getExpectedScale(seconds)), `at ${String(seconds)} s`).toBeLessThanOrEqual(0.001);
  });

  it("rises and falls with the punch-in on the push-in, frame after frame, never below the move", async () => {
    let previous = 0;
    for (let frame = 30; frame <= 41; frame++) {
      const scale = await readRenderScale(frame);
      expect(scale).toBeGreaterThanOrEqual(previous);
      expect(scale).toBeGreaterThanOrEqual(getCameraScaleAt(PUSH, 90, frame) - 0.0001);
      previous = scale;
    }
    // Seeking back to the start shows the move's first frame again.
    expect(await readRenderScale(0)).toBeCloseTo(1, 4);
  });
});
