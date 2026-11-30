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
import { resolveEdlOverlays, type ResolvedOverlay } from "../src/footage/overlays.js";
import type { PreparedClip } from "../src/footage/pipeline.js";
import type { FootageProbe } from "../src/footage/probe.js";
import { DRAFT_FILTERS, readFfmpegListing } from "../src/footage/tools.js";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

/**
 * A tilted punch-in (`style.tilt`) turns the picture with its zoom about the same origin in the draft (ffmpeg's
 * `rotate` before `zoompan`, its window moved by what the turn about the middle puts the origin off) and in the render
 * (GSAP's `rotation` with its `scale` about the picture's `transform-origin`): a marker off the origin lands on the same
 * spot in both at the hold, and back on its own before and after. Its tilt is lowered to what the zoom covers.
 */

const require = createRequire(import.meta.url);
const FRAME = LAYOUTS["9:16"].frame;
const FPS = 30;
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };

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

const EDL: Edl = {
  version: 2,
  film: "street",
  segments: [{ id: "talk", clip: "marker", start: 0, end: 4, transition: "cut", motion: "none" }],
  overlays: [{ kind: "punch_in", at: 1, duration: 2, style: { tilt: 4 } }],
};

/** The marker's middle in the clip (px of 1080x1920), well off the zoom's origin (50 %, 42 %). */
const MARKER = { x: 780, y: 500 };
const ORIGIN = { x: 0.5 * FRAME.width, y: 0.42 * FRAME.height };

function getPunch(): Extract<ResolvedOverlay, { kind: "punch_in" }> {
  const result = resolveEdlOverlays({ film, edl: EDL, words: [], frame: FRAME, caption: CAPTION });
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays[0] as Extract<ResolvedOverlay, { kind: "punch_in" }>;
}

/** Where the marker stands at the hold: turned clockwise by the tilt and zoomed by the scale about the origin. */
function getHeldMarker(punch: { scale: number; tilt?: number }): { x: number; y: number } {
  const angle = ((punch.tilt ?? 0) * Math.PI) / 180;
  const [dx, dy] = [MARKER.x - ORIGIN.x, MARKER.y - ORIGIN.y];
  return { x: ORIGIN.x + punch.scale * (dx * Math.cos(angle) - dy * Math.sin(angle)), y: ORIGIN.y + punch.scale * (dx * Math.sin(angle) + dy * Math.cos(angle)) };
}

/** Seconds compared: before, at the hold and after the punch-in, with where the marker should stand then. */
function getMoments(punch: Extract<ResolvedOverlay, { kind: "punch_in" }>): [number, { x: number; y: number }][] {
  return [
    [0.5, MARKER],
    [1.8, getHeldMarker(punch)],
    [2.4, getHeldMarker(punch)],
    [3.5, MARKER],
  ];
}

const ffmpegFilters = (() => {
  const result = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  return result.status === 0 ? readFfmpegListing(result.stdout) : new Set<string>();
})();
const hasFfmpeg = DRAFT_FILTERS.every((filter) => ffmpegFilters.has(filter));

describe("a tilted punch-in resolves", () => {
  it("lowers a tilt the zoom cannot cover to what it covers, and keeps the punch-in's scale", () => {
    const punch = getPunch();
    expect(punch.scale).toBe(1.12);
    expect(punch.tilt).toBe(3.3);
  });
});

describe.runIf(hasFfmpeg)("the draft turns a tilted punch-in's picture about its origin, with ffmpeg", () => {
  let dir = "";
  let draft = "";
  const punch = getPunch();

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "tilted-punch-in-"));
    const marker = join(dir, "marker.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=white:s=1080x1920:r=30:d=5", "-f", "lavfi", "-i", "sine=d=5", "-vf", `drawbox=x=${MARKER.x - 40}:y=${MARKER.y - 40}:w=80:h=80:color=black:t=fill`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", marker]);
    if (made.status !== 0) throw new Error(`making the marker clip failed: ${made.stderr.toString()}`);
    const clip: PreparedClip = { clip: { id: "marker", source: marker, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }, source: marker, probe: {} as FootageProbe, file: marker, duration: 5 };
    const drafted = await renderFootageDraft(film, [clip], { kind: "ready", words: { marker: [] }, speech: { marker } }, EDL, { buildDir: join(dir, "build"), output: join(dir, "draft.mp4"), log: () => undefined });
    if (!drafted.ok) throw new Error(drafted.error);
    draft = drafted.value.output;
  }, 180_000);

  afterAll(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  /** The marker's middle in the draft's frame at `seconds`, in px of the 1080 px wide frame; and whether its corners show black. */
  function findDraftMarker(seconds: number): { x: number; y: number; corners: number } {
    const grabbed = spawnSync("ffmpeg", ["-v", "error", "-ss", String(seconds), "-i", draft, "-frames:v", "1", "-pix_fmt", "gray", "-f", "rawvideo", "-"], { maxBuffer: 540 * 960 + 1024 });
    let [sumX, sumY, count] = [0, 0, 0];
    for (let y = 0; y < 960; y++) {
      for (let x = 0; x < 540; x++) {
        if ((grabbed.stdout[y * 540 + x] ?? 255) >= 128) continue;
        // The frame's corners: black there would be the turned picture's edge showing.
        if (Math.min(x, 539 - x) < 6 && Math.min(y, 959 - y) < 6) continue;
        sumX += x;
        sumY += y;
        count++;
      }
    }
    const corners = [0, 539, 959 * 540, 959 * 540 + 539].filter((at) => (grabbed.stdout[at] ?? 255) < 128).length;
    return { x: ((sumX / count + 0.5) * FRAME.width) / 540, y: ((sumY / count + 0.5) * FRAME.height) / 960, corners };
  }

  it.each(getMoments(getPunch()))("shows the marker where the render's turn and zoom put it at %s s, no edge showing", (seconds, want) => {
    const got = findDraftMarker(seconds);
    expect(Math.hypot(got.x - want.x, got.y - want.y), `at ${String(seconds)} s: ${String(got.x)}, ${String(got.y)} vs ${String(want.x)}, ${String(want.y)}`).toBeLessThanOrEqual(4);
    expect(got.corners).toBe(0);
    expect(punch.tilt).toBe(3.3);
  });
});

describe.runIf(hasChromium)("the render turns a tilted punch-in's picture with its zoom, in Chromium", () => {
  let dir = "";
  let browser: Browser;
  let page: Page;

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "tilted-punch-in-render-"));
    mkdirSync(join(dir, "assets"));
    copyFileSync(require.resolve("gsap/dist/gsap.min.js"), join(dir, "assets", "gsap.min.js"));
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
      overlays: [getPunch()],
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

  /** Where the picture's transform puts the marker at film frame `frame`: its matrix applied about its transform origin. */
  async function findRenderMarker(frame: number): Promise<{ x: number; y: number }> {
    return page.evaluate(
      ({ at, marker }) => {
        (window as unknown as { __timelines: Record<string, { seek: (time: number, suppressEvents: boolean) => void }> }).__timelines.film?.seek(at, false);
        const picture = document.querySelector<HTMLElement>("#picture");
        if (picture === null) return { x: 0, y: 0 };
        const style = getComputedStyle(picture);
        const [ox, oy] = style.transformOrigin.split(" ").map((value) => Number.parseFloat(value)) as [number, number];
        const matrix = new DOMMatrix(style.transform);
        // The marker in the picture's own box (it fills the frame), turned and zoomed about the origin.
        const local = new DOMPoint(marker.x - ox, marker.y - oy).matrixTransform(matrix);
        return { x: local.x + ox, y: local.y + oy };
      },
      { at: frame / FPS, marker: MARKER },
    );
  }

  it("shows the marker at the same spots as the draft, within a pixel", async () => {
    for (const [seconds, want] of getMoments(getPunch())) {
      const got = await findRenderMarker(Math.round(seconds * FPS));
      expect(Math.hypot(got.x - want.x, got.y - want.y), `at ${String(seconds)} s`).toBeLessThanOrEqual(1);
    }
  });

  it("turns the picture by the punch-in's tilt at its hold, and back upright after", async () => {
    const angle = async (seconds: number) =>
      page.evaluate((at) => {
        (window as unknown as { __timelines: Record<string, { seek: (time: number, suppressEvents: boolean) => void }> }).__timelines.film?.seek(at, false);
        const picture = document.querySelector<HTMLElement>("#picture");
        const matrix = new DOMMatrix(picture === null ? "none" : getComputedStyle(picture).transform);
        return (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI;
      }, seconds);
    expect(await angle(2)).toBeCloseTo(3.3, 3);
    expect(await angle(3.5)).toBeCloseTo(0, 3);
    expect(await angle(0.5)).toBeCloseTo(0, 3);
  });
});
