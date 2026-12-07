import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LAYOUTS } from "../src/compose/timeline.js";
import type { BrandFont } from "../src/config/config.js";
import { composeFootage } from "../src/footage/compose.js";
import { buildFootageDraftCaptions, FOOTAGE_DRAFT_FONT, loadFootageDraftFonts, type FootageDraftFonts } from "../src/footage/draft.js";
import type { Edl } from "../src/footage/edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "../src/footage/film.js";
import { HAND_FONT } from "../src/footage/hand-font.js";
import type { EdlOverlay } from "../src/footage/overlay-schema.js";
import { resolveEdlOverlays, type ResolvedOverlay } from "../src/footage/overlays.js";
import { readFfmpegListing } from "../src/footage/tools.js";
import type { TimedWord } from "../src/voice/voiceover.js";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

/**
 * The draft draws the checklist, the sticker, the progress mark and the object box as the render does: the same cut
 * drawn by the render's composition in Chromium (1080x1920, scaled to 540x960) and by the draft's ASS through libass
 * (540x960), the cards in red and the accent in green, no shadows. At each moment the red and the green of the live
 * overlay must stand where the render's do within 1 % of the frame and cover as much of it (within a third), so a
 * checklist's ticks, a progress bar's fill and an object box's way are on the same frames in both.
 */

const require = createRequire(import.meta.url);
const FRAME = LAYOUTS["9:16"].frame;
const DRAFT = { width: 540, height: 960 };
const SCENE = "#3366aa";
const CARD = "#cc3333";
const ACCENT = "#33bb33";
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };

const BODY: BrandFont = { family: "DejaVu Sans", fallback: "sans-serif", files: [{ path: FOOTAGE_DRAFT_FONT.file, weight: "700", style: "normal", unicodeRange: null }] };
const HEADING: BrandFont = { family: "Caveat", fallback: "cursive", files: [{ path: HAND_FONT.file, weight: "600", style: "normal", unicodeRange: null }] };

const film: FootageFilm = {
  id: "pack",
  title: "Pack",
  format: "9:16",
  language: "en",
  clips: [],
  isolateVoice: false,
  cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
  transitions: DEFAULT_TRANSITIONS,
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: false,
  captionPreset: "reels",
  captionStyle: "highlight",
  captionMaxWords: 4,
  endCard: null,
};

const OVERLAYS: EdlOverlay[] = [
  { kind: "list", at: 0, duration: 4, items: ["Passport", "Charger", "Rain jacket"], item_at: [1, 2, 3], style: { list_layout: "checklist", entrance: "fade" } },
  { kind: "sticker", at: 4.5, duration: 2.5, icon: "star", anchor: { x: 700, y: 640 } },
  { kind: "progress", at: 7.5, duration: 2.5, value: 3, total: 15 },
  { kind: "object_box", at: 10.5, duration: 3, anchor: { x: 200, y: 420, width: 320, height: 300 }, anchor_to: { x: 520, y: 700, width: 260, height: 240 } },
  { kind: "sticker", at: 14, duration: 2.5, icon: "heart", anchor: { x: 360, y: 900 }, style: { size: "l", entrance: "fade" } },
];

const EDL: Edl = { version: 2, film: "pack", segments: [{ id: "s1", clip: "talk", start: 0, end: 17, transition: "cut", motion: "none" }], overlays: OVERLAYS };
const WORDS: TimedWord[] = [];

const COLORS = {
  background: CARD,
  foreground: "#f2f3f5",
  muted: "#a3a6ad",
  accent: ACCENT,
  cta: "#2dd4bf",
  onCta: "#0c0c0d",
  captionBackground: SCENE,
  captionText: "#f2f3f5",
  captionHighlight: "#f2f3f5",
};

const STYLE = { cornerRadius: "m", padding: "m", shadow: "none", border: "none" } as const;

/** Moments: a checklist before, between and after its ticks; a sticker in; a progress bar filling and full; an object box on its way. */
const MOMENTS = [0.7, 1.6, 2.6, 3.6, 5.5, 7.95, 8.6, 9.5, 11, 12, 13, 15.2];

const canBurn = (() => {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  return run.status === 0 && readFfmpegListing(run.stdout).has("ass");
})();

function getOverlays(): ResolvedOverlay[] {
  const result = resolveEdlOverlays({ film, edl: EDL, words: WORDS, frame: FRAME, caption: CAPTION, style: STYLE });
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays;
}

/** A PNG scaled to the draft's size as raw RGB. */
function toDraftRgb(input: Buffer): Buffer {
  const run = spawnSync("ffmpeg", ["-v", "error", "-i", "-", "-vf", `scale=${DRAFT.width}:${DRAFT.height}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { input, maxBuffer: DRAFT.width * DRAFT.height * 3 + 1024 });
  if (run.status !== 0) throw new Error(run.stderr.toString());
  return run.stdout;
}

/** With `DRAFT_RENDER_EVIDENCE` set to a folder, each moment is written there: the render (scaled) left, the draft right. */
function saveEvidence(seconds: number, render: Buffer, draft: Buffer): void {
  const folder = process.env.DRAFT_RENDER_EVIDENCE;
  if (folder === undefined || folder === "") return;
  const size = `${String(DRAFT.width)}x${String(DRAFT.height)}`;
  const graph = `[0:v]crop=${String(DRAFT.width)}:${String(DRAFT.height)}:0:0[a];[0:v]crop=${String(DRAFT.width)}:${String(DRAFT.height)}:0:${String(DRAFT.height)}[b];[a][b]hstack`;
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${String(DRAFT.width)}x${String(DRAFT.height * 2)}`, "-i", "-", "-filter_complex", graph, join(folder, `new-overlays-${seconds.toFixed(2)}s-render-vs-draft-${size}.png`)], { input: Buffer.concat([render, draft]) });
  if (run.status !== 0) throw new Error(run.stderr.toString());
}

type Paint = "card" | "accent" | "ink";

/** The colours a frame holds: the scene, black (a page not drawn yet), and the three paints an overlay uses. */
const REFERENCES: { paint: Paint | null; rgb: [number, number, number] }[] = [
  { paint: null, rgb: [0x33, 0x66, 0xaa] },
  { paint: null, rgb: [0, 0, 0] },
  { paint: "card", rgb: [0xcc, 0x33, 0x33] },
  { paint: "accent", rgb: [0x33, 0xbb, 0x33] },
  { paint: "ink", rgb: [0xf2, 0xf3, 0xf5] },
];

/** Which paint a pixel is nearest to (an edge's blend goes to whichever side it is closer to, alike in both frames). */
function getPaint(r: number, g: number, b: number): Paint | null {
  let best = REFERENCES[0] as (typeof REFERENCES)[number];
  let bestDistance = Infinity;
  for (const reference of REFERENCES) {
    const distance = (r - reference.rgb[0]) ** 2 + (g - reference.rgb[1]) ** 2 + (b - reference.rgb[2]) ** 2;
    if (distance < bestDistance) [best, bestDistance] = [reference, distance];
  }
  return best.paint;
}

interface Patch {
  left: number;
  top: number;
  right: number;
  bottom: number;
  count: number;
}

/** The bounding box and pixel count of one paint in a frame, or null when it has none. */
function findPaint(frame: Buffer, paint: Paint): Patch | null {
  let patch: Patch | null = null;
  for (let y = 0; y < DRAFT.height; y++) {
    for (let x = 0; x < DRAFT.width; x++) {
      const at = (y * DRAFT.width + x) * 3;
      if (getPaint(frame[at] ?? 0, frame[at + 1] ?? 0, frame[at + 2] ?? 0) !== paint) continue;
      patch = patch === null ? { left: x, top: y, right: x, bottom: y, count: 1 } : { left: Math.min(patch.left, x), top: Math.min(patch.top, y), right: Math.max(patch.right, x), bottom: Math.max(patch.bottom, y), count: patch.count + 1 };
    }
  }
  return patch;
}

describe.runIf(hasChromium && canBurn)("the draft draws the new overlays as the render does, at half its resolution", () => {
  let browser: Browser;
  let page: Page;
  let dir: string;
  const overlays = getOverlays();

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "new-overlays-match-render-"));
    mkdirSync(join(dir, "assets", "fonts"), { recursive: true });
    mkdirSync(join(dir, "fonts"));
    copyFileSync(require.resolve("gsap/dist/gsap.min.js"), join(dir, "assets", "gsap.min.js"));
    for (const file of [FOOTAGE_DRAFT_FONT.file, HAND_FONT.file]) {
      copyFileSync(file, join(dir, "assets", "fonts", basename(file)));
      copyFileSync(file, join(dir, "fonts", basename(file)));
    }
    const fonts: FootageDraftFonts = loadFootageDraftFonts({ body: BODY, heading: HEADING, interface: BODY });
    const face = (font: BrandFont) => ({ family: font.family, fallback: font.fallback, faces: font.files.map((file) => ({ src: `assets/fonts/${basename(file.path)}`, weight: file.weight, style: file.style, unicodeRange: null })) });
    const html = composeFootage({
      film,
      edl: EDL,
      words: WORDS,
      frame: FRAME,
      caption: CAPTION,
      headlineSize: 96,
      colors: COLORS,
      fonts: { heading: face(HEADING), body: face(BODY), interface: face(BODY) },
      assets: { clips: { talk: "clips/talk.mp4" }, picture: "assets/picture.mp4", speech: "assets/speech.mp3", music: null, lastFrame: "assets/last.jpg", logo: null, sfx: {} },
      brandName: "Acme",
      locale: "en-US",
      overlays,
      style: STYLE,
    });
    const plain = `<style>html,body,.clip{background:${SCENE}!important}video,img,#picture{visibility:hidden!important}*{box-shadow:none!important;text-shadow:none!important}</style>`;
    writeFileSync(join(dir, "index.html"), html.replace("</head>", `${plain}</head>`));
    const ass = buildFootageDraftCaptions({ film, edl: EDL, words: WORDS, caption: CAPTION, frame: FRAME, fonts, colors: COLORS, overlays, overlayColors: { background: CARD, foreground: COLORS.foreground, accent: ACCENT }, style: STYLE });
    writeFileSync(join(dir, "captions.ass"), ass ?? "");
    browser = await chromium.launch(CHROMIUM_PATH === undefined ? {} : { executablePath: CHROMIUM_PATH });
    page = await browser.newPage({ viewport: { width: FRAME.width, height: FRAME.height } });
    await page.goto(pathToFileURL(join(dir, "index.html")).href);
    await page.evaluate(() => document.fonts.ready);
  });

  afterAll(async () => {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  });

  async function grabRender(seconds: number): Promise<Buffer> {
    await page.evaluate((at) => {
      (window as unknown as { __timelines: Record<string, { seek: (t: number, suppress?: boolean) => void }> }).__timelines.film?.seek(at, false);
      document.querySelectorAll<HTMLElement>(".clip").forEach((clip) => {
        if (clip.dataset.start === undefined) return;
        const start = Number(clip.dataset.start);
        clip.style.visibility = start <= at && at < start + Number(clip.dataset.duration) ? "visible" : "hidden";
      });
    }, seconds);
    return toDraftRgb(await page.screenshot());
  }

  function grabDraft(seconds: number): Buffer {
    const run = spawnSync(
      "ffmpeg",
      ["-v", "error", "-f", "lavfi", "-i", `color=c=0x${SCENE.slice(1)}:s=${DRAFT.width}x${DRAFT.height}:d=17:r=30`, "-ss", String(seconds), "-vf", "ass=captions.ass:fontsdir=fonts", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
      { cwd: dir, maxBuffer: DRAFT.width * DRAFT.height * 3 + 1024 },
    );
    if (run.status !== 0) throw new Error(run.stderr.toString());
    return run.stdout;
  }

  it("centres the checklist without a side on the frame's axis in the render and in the draft alike", async () => {
    const list = overlays[0] as Extract<ResolvedOverlay, { kind: "list" }>;
    expect(list.isCentred).toBe(true);
    for (const [name, frame] of [["render", await grabRender(2.6)], ["draft", grabDraft(2.6)]] as const) {
      const card = findPaint(frame, "card");
      expect(card, `${name}: card drawn`).not.toBeNull();
      const middle = ((card?.left ?? 0) + (card?.right ?? 0) + 1) / 2;
      expect(Math.abs(middle - DRAFT.width / 2), `${name}: card middle ${String(middle)} of ${String(DRAFT.width)}`).toBeLessThanOrEqual(DRAFT.width * 0.01);
    }
  });

  it.each(MOMENTS)("draws the overlay live at %s s where the render draws it, as much of it", async (seconds) => {
    const render = await grabRender(seconds);
    const draft = grabDraft(seconds);
    saveEvidence(seconds, render, draft);
    const live = overlays.filter((overlay) => overlay.start <= seconds && seconds < overlay.end);
    expect(live).toHaveLength(1);
    const name = `${(live[0] as ResolvedOverlay).kind} at ${String(seconds)} s`;
    for (const paint of ["card", "accent", "ink"] as const) {
      const [want, got] = [findPaint(render, paint), findPaint(draft, paint)];
      expect(got === null, `${name}: ${paint} drawn`).toBe(want === null);
      if (want === null || got === null) continue;
      const near = (a: number, b: number, side: string, of: number) => expect(Math.abs(a - b), `${name}: ${paint} ${side} ${String(a)} vs ${String(b)}`).toBeLessThanOrEqual(of * 0.01);
      near(got.left, want.left, "left", DRAFT.width);
      near(got.right, want.right, "right", DRAFT.width);
      near(got.top, want.top, "top", DRAFT.height);
      near(got.bottom, want.bottom, "bottom", DRAFT.height);
      // A 4 px stroke at half a pixel's offset counts 3 or 4 px wide: a third apart is that, a missing fill or tick is more.
      expect(Math.abs(got.count - want.count) / want.count, `${name}: ${paint} pixels ${String(got.count)} vs ${String(want.count)}`).toBeLessThanOrEqual(0.35);
    }
  });
});
