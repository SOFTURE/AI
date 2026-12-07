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
import { buildFootageDraftCaptions, FOOTAGE_DRAFT_FONT, loadFootageDraftFonts } from "../src/footage/draft.js";
import type { Edl } from "../src/footage/edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "../src/footage/film.js";
import { HAND_FONT } from "../src/footage/hand-font.js";
import type { EdlOverlay } from "../src/footage/overlay-schema.js";
import { getOverlayBounds, resolveEdlOverlays, type ResolvedOverlay } from "../src/footage/overlays.js";
import { readFfmpegListing } from "../src/footage/tools.js";
import { CHROMIUM_PATH, hasChromium } from "./chromium.js";

/**
 * A hook title's place label (its pin and "city, country" on the row above the title) never touches the title (an
 * adopting app's published reel showed the first line's highlight mark over the place's letters). The same cut is
 * drawn by the render's composition in Chromium (1080x1920, scaled to 540x960) and by the draft's ASS through libass:
 * the scene blue, the marks and cards red, the pin green, the text near white, no shadows. For each title, the
 * place's letters (the first run of text rows from the card's top) end above the first red row of the marks (a
 * highlight backdrop) with clear rows between, or above the title's letters (a card), in both.
 */

const require = createRequire(import.meta.url);
const FRAME = LAYOUTS["9:16"].frame;
const DRAFT = { width: 540, height: 960 };
const SCENE = "#3366aa";
const MARK = "#cc3333";
const PIN = "#22aa44";
const CAPTION = { top: 1290, bottom: 420, left: 120, right: 120, fontSize: 64 };

/** The kit's own fixture fonts: DejaVu Sans Bold for the body and the interface, Caveat SemiBold for the headings. */
const BODY: BrandFont = { family: "DejaVu Sans", fallback: "sans-serif", files: [{ path: FOOTAGE_DRAFT_FONT.file, weight: "700", style: "normal", unicodeRange: null }] };
const HEADING: BrandFont = { family: "Caveat", fallback: "cursive", files: [{ path: HAND_FONT.file, weight: "600", style: "normal", unicodeRange: null }] };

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
  captionStyle: "highlight",
  captionMaxWords: 4,
  endCard: null,
};

/** Every look a place label sits in: a highlight backdrop (centred, left, each size, one and two lines) and a card. */
const TITLES: { name: string; overlay: EdlOverlay; isMarked: boolean }[] = [
  { name: "highlight, centred, two lines", overlay: { kind: "hook_title", at: 0, duration: 2.6, text: "A shopping bag for a backpack?", place: "Warsaw, Poland", style: { entrance: "fade", backdrop: "highlight" } }, isMarked: true },
  { name: "highlight, left", overlay: { kind: "hook_title", at: 3, duration: 2.6, text: "A shopping bag for a backpack?", place: "Warsaw, Poland", style: { entrance: "fade", backdrop: "highlight", align: "left" } }, isMarked: true },
  { name: "highlight, small", overlay: { kind: "hook_title", at: 6, duration: 2.6, text: "Bag for a backpack", place: "Warsaw, Poland", style: { entrance: "fade", backdrop: "highlight", size: "s" } }, isMarked: true },
  { name: "highlight, large, one line", overlay: { kind: "hook_title", at: 9, duration: 2.6, text: "Packed", place: "Gdansk, Poland", style: { entrance: "fade", backdrop: "highlight", size: "l" } }, isMarked: true },
  { name: "highlight, typed", overlay: { kind: "hook_title", at: 12, duration: 2.6, text: "Packed for Asia", place: "Krakow, Poland", style: { entrance: "type", typing_speed: 30, backdrop: "highlight" } }, isMarked: true },
  { name: "card", overlay: { kind: "hook_title", at: 15, duration: 2.6, text: "A shopping bag for a backpack?", place: "Warsaw, Poland", style: { entrance: "fade" } }, isMarked: false },
];

const EDL: Edl = { version: 2, film: "trip", segments: [{ id: "s1", clip: "talk", start: 0, end: 18, transition: "cut", motion: "none" }], overlays: TITLES.map((title) => title.overlay) };

const COLORS = {
  background: MARK,
  foreground: "#f2f3f5",
  muted: "#a3a6ad",
  accent: PIN,
  cta: "#2dd4bf",
  onCta: "#0c0c0d",
  captionBackground: SCENE,
  captionText: "#f2f3f5",
  captionHighlight: "#f2f3f5",
};

const STYLE = { cornerRadius: "m", padding: "m", shadow: "none", border: "none" } as const;

const canBurn = (() => {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-filters"], { encoding: "utf8" });
  return run.status === 0 && readFfmpegListing(run.stdout).has("ass");
})();

function getOverlays(): ResolvedOverlay[] {
  const result = resolveEdlOverlays({ film, edl: EDL, words: [], frame: FRAME, caption: CAPTION, style: STYLE });
  if (!result.ok) throw new Error(result.problems.join("; "));
  return result.overlays;
}

type Rgb = [number, number, number];

function getPixel(frame: Buffer, x: number, y: number): Rgb {
  const at = (y * DRAFT.width + x) * 3;
  return [frame[at] ?? 0, frame[at + 1] ?? 0, frame[at + 2] ?? 0];
}

/** The near-white text (the place's letters and the title's), apart from the scene, the marks and the pin. */
const isText = ([r, g, b]: Rgb) => Math.min(r, g, b) >= 150;
/** The marks' or the card's red. */
const isMark = ([r, g, b]: Rgb) => r > 150 && g < 110 && b < 110;

/** Each row of `box` (draft px): whether it holds text and whether it holds the marks' red. */
function readRows(frame: Buffer, box: { left: number; top: number; right: number; bottom: number }): { y: number; hasText: boolean; hasMark: boolean }[] {
  const rows = [];
  for (let y = Math.max(0, box.top); y < Math.min(DRAFT.height, box.bottom); y++) {
    let [hasText, hasMark] = [false, false];
    for (let x = Math.max(0, box.left); x < Math.min(DRAFT.width, box.right); x++) {
      const pixel = getPixel(frame, x, y);
      hasText ||= isText(pixel);
      hasMark ||= isMark(pixel);
    }
    rows.push({ y, hasText, hasMark });
  }
  return rows;
}

/**
 * Where the place's letters end and the title starts, in draft px, from the card's top down: the place is the first
 * run of text rows (rows with text, separated by at least two rows without); the title starts at the first red row of
 * a mark (`isMarked`) or at the next run of text rows (a card, whose red is behind both).
 */
function findPlaceAndTitle(frame: Buffer, box: { left: number; top: number; right: number; bottom: number }, isMarked: boolean): { placeBottom: number; titleTop: number } | null {
  const rows = readRows(frame, box);
  const firstText = rows.findIndex((row) => row.hasText);
  if (firstText < 0) return null;
  let end = firstText;
  for (let index = firstText; index < rows.length; index++) {
    const row = rows[index];
    if (row === undefined) break;
    if (row.hasText) end = index;
    else if (index - end >= 2) break;
  }
  const placeBottom = rows[end]?.y ?? 0;
  if (isMarked) {
    const mark = rows.find((row) => row.hasMark);
    return mark === undefined ? null : { placeBottom, titleTop: mark.y };
  }
  const title = rows.slice(end + 1).find((row) => row.hasText);
  return title === undefined ? null : { placeBottom, titleTop: title.y };
}

/** A PNG scaled to the draft's size as raw RGB. */
function toDraftRgb(input: Buffer): Buffer {
  const run = spawnSync("ffmpeg", ["-v", "error", "-i", "-", "-vf", `scale=${DRAFT.width}:${DRAFT.height}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { input, maxBuffer: DRAFT.width * DRAFT.height * 3 + 1024 });
  if (run.status !== 0) throw new Error(run.stderr.toString());
  return run.stdout;
}

describe("a hook title's place label keeps clear of its title in the layout", () => {
  it("makes a highlighted title's card taller by the wider gap under its place, and a card's by the card gap", () => {
    const overlays = getOverlays();
    const [marked, card] = [overlays[0], overlays[5]];
    if (marked?.kind !== "hook_title" || card?.kind !== "hook_title") throw new Error("two hook titles");
    expect(marked.backdrop).toBe("highlight");
    expect(card.backdrop).toBeUndefined();
    // Both are the same title and place at the same size: only the gap under the place differs.
    expect(marked.lines).toEqual(card.lines);
    expect(marked.fontSize).toBe(card.fontSize);
    // The card's height is rounded to whole px.
    expect(Math.abs(marked.box.height - card.box.height - marked.fontSize * (0.3 - 0.12))).toBeLessThanOrEqual(1);
    // The other overlays an app places against the hook title meet its whole card, place row included.
    expect(getOverlayBounds(marked)).toEqual(marked.box);
  });
});

/**
 * The heading fonts the titles are drawn in: the fixture Caveat as it is, and the same font with a tall content area
 * (1.45 em, as many serif display faces have: the render's `ascent-override` and `descent-override`, the draft's
 * `contentArea`), whose highlight marks reach furthest above their lines.
 */
const HEADING_METRICS = [
  { name: "the fixture heading font", contentArea: null },
  { name: "a heading font with a tall content area", contentArea: { ascentEm: 1.1, descentEm: 0.35 } },
] as const;

describe.runIf(hasChromium && canBurn).each(HEADING_METRICS)("a hook title's place label never touches its title, in the render and the draft, in $name", ({ contentArea }) => {
  let browser: Browser;
  let page: Page;
  let dir: string;
  const overlays = getOverlays();

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "hook-place-clear-"));
    mkdirSync(join(dir, "assets", "fonts"), { recursive: true });
    mkdirSync(join(dir, "fonts"));
    copyFileSync(require.resolve("gsap/dist/gsap.min.js"), join(dir, "assets", "gsap.min.js"));
    for (const file of [FOOTAGE_DRAFT_FONT.file, HAND_FONT.file]) {
      copyFileSync(file, join(dir, "assets", "fonts", basename(file)));
      copyFileSync(file, join(dir, "fonts", basename(file)));
    }
    const loaded = loadFootageDraftFonts({ body: BODY, heading: HEADING, interface: BODY });
    const fonts = contentArea === null ? loaded : { ...loaded, heading: { ...loaded.heading, contentArea } };
    const face = (font: BrandFont) => ({ family: font.family, fallback: font.fallback, faces: font.files.map((file) => ({ src: `assets/fonts/${basename(file.path)}`, weight: file.weight, style: file.style, unicodeRange: null })) });
    const html = composeFootage({
      film,
      edl: EDL,
      words: [],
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
    // Only the overlays may differ from the scene: no picture, no shadows, the place label fully opaque.
    const plain = `<style>html,body,.clip{background:${SCENE}!important}video,img,#picture{visibility:hidden!important}*{box-shadow:none!important;text-shadow:none!important}.ov-place{opacity:1!important}</style>`;
    const metrics = contentArea === null ? html : html.replace(`@font-face{font-family:"${HEADING.family}";`, `@font-face{font-family:"${HEADING.family}";ascent-override:${String(Math.round(contentArea.ascentEm * 100))}%;descent-override:${String(Math.round(contentArea.descentEm * 100))}%;`);
    expect(metrics === html).toBe(contentArea === null);
    writeFileSync(join(dir, "index.html"), metrics.replace("</head>", `${plain}</head>`));
    const ass = buildFootageDraftCaptions({ film, edl: EDL, words: [], caption: CAPTION, frame: FRAME, fonts, colors: COLORS, overlays, overlayColors: { background: MARK, foreground: COLORS.foreground, accent: PIN }, style: STYLE });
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
      ["-v", "error", "-f", "lavfi", "-i", `color=c=0x${SCENE.slice(1)}:s=${DRAFT.width}x${DRAFT.height}:d=18:r=30`, "-ss", String(seconds), "-vf", "ass=captions.ass:fontsdir=fonts", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
      { cwd: dir, maxBuffer: DRAFT.width * DRAFT.height * 3 + 1024 },
    );
    if (run.status !== 0) throw new Error(run.stderr.toString());
    return run.stdout;
  }

  it.each(TITLES.map((title, index) => [title.name, index] as const))("keeps the place label clear of the title (%s)", async (name, index) => {
    const title = TITLES[index];
    const overlay = overlays[index];
    if (title === undefined || overlay?.kind !== "hook_title") throw new Error(`no hook title ${name}`);
    const seconds = overlay.start + 2.1;
    const scale = DRAFT.width / FRAME.width;
    // The card's box with a margin round it, in draft px: the marks may reach a little past it.
    const margin = Math.round(overlay.fontSize * scale * 0.5);
    const box = {
      left: Math.floor(overlay.box.left * scale) - margin,
      top: Math.floor(overlay.box.top * scale) - margin,
      right: Math.ceil((overlay.box.left + overlay.box.width) * scale) + margin,
      bottom: Math.ceil((overlay.box.top + overlay.box.height) * scale) + margin,
    };
    for (const [engine, frame] of [["render", await grabRender(seconds)], ["draft", grabDraft(seconds)]] as const) {
      const found = findPlaceAndTitle(frame, box, title.isMarked);
      expect(found, `${engine}: ${name}`).not.toBeNull();
      if (found === null) return;
      // At least three clear rows (about six px of the full frame) between the place's letters and the title.
      expect(found.titleTop - found.placeBottom, `${engine}: ${name}: place ends at ${String(found.placeBottom)}, title starts at ${String(found.titleTop)}`).toBeGreaterThanOrEqual(4);
    }
  });
});
