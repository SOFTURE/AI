import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { CAPTION_LINE_HEIGHT, type CaptionLayout } from "../compose/timeline.js";
import type { TimedWord } from "../voice/voiceover.js";
import { getCaptionChunkLayouts, getCaptionSpans, getFootageCaptionChunks } from "./captions.js";
import { findSegmentAt, getEdlDuration, getSegmentStarts, type Edl } from "./edl.js";
import type { FootageFilm } from "./film.js";
import type { Frame } from "./normalize.js";
import { getTitleContentBox, type OverlayBox, type ResolvedOverlay } from "./overlays.js";
import { runFfmpeg } from "./process.js";

/**
 * Text the film draws straight on the picture, with no card, pill, mark or paper of its own (a highlight hook title's
 * place row, an end word, a `phrase` caption), is white with a soft dark shadow. Over a bright picture (a white sky,
 * snow, a lit wall) white is lost, so the draft and the render look at the picture under each such text while it
 * shows and draw it dark there instead (`TextInk`).
 */

/** The ink of a bare text: `light` (white, a soft dark shadow; the default) or `dark` (near-black, a soft light shadow). */
export type TextInk = "light" | "dark";

/** The dark ink's colour and the soft light shadow it is drawn with. */
export const DARK_INK = { color: "#111111", shadow: "rgba(255,255,255,.45)" } as const;

/** The render's CSS for a text in dark ink: the colour and its soft light shadow, in place of white's dark one. */
export const DARK_INK_CSS = `color:${DARK_INK.color};text-shadow:0 2px 8px ${DARK_INK.shadow}`;

/**
 * White's least contrast against the picture under a text (WCAG ratio) before the text turns dark. White with its
 * shadow still reads at a little over 2:1; below, the picture is bright enough (relative luminance above ~0.43) that
 * dark ink reads better. Measured against the median of the picture, so a dark text never lands on a mostly dark one.
 */
export const LIGHT_INK_MIN_CONTRAST = 2.2;

/** The width a crop under a text is scaled down to before it is read: its brightness, not its detail, matters. */
const CROP_WIDTH = 48;
/** How far a text's box is grown on each side (a part of its size), for the shadow and a little camera move. */
const AREA_PAD = 0.1;
/** Where in a text's span the picture is sampled (parts of its length). */
const SAMPLE_POINTS = [0.15, 0.5, 0.85] as const;
/** The most ffmpeg reads at once. */
const READ_CONCURRENCY = 4;

/** One bare text: what it is (`key`), the film seconds it shows and its box in film px. */
export interface BareTextArea {
  /** `overlay:<index>` (an end word), `place:<index>` (a hook title's place row) or `caption:<chunk>`. */
  key: string;
  start: number;
  end: number;
  box: OverlayBox;
}

/** A clip second and the box to read there, for one sample of one text. */
export interface TextInkSample {
  file: string;
  seconds: number;
  box: OverlayBox;
}

/** Reads a sample's crop as grey levels (0-255, video range); throws when ffmpeg cannot. */
export type GreyCropReader = (sample: TextInkSample) => Promise<Uint8Array>;

/** The relative luminance (0-1) of a video-range grey level (16 black, 235 white), through the sRGB curve. */
export function toRelativeLuminance(level: number): number {
  const value = Math.min(1, Math.max(0, (level - 16) / 219));
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** The WCAG contrast ratio of two relative luminances (`getContrastRatio` in `config/colors.ts` takes two colours). */
export function getLuminanceContrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * The ink a text reads best in over these grey levels: `light` unless white's contrast against their median luminance
 * is below `LIGHT_INK_MIN_CONTRAST` and dark ink's is higher. No levels: `light`.
 */
export function chooseTextInk(levels: ArrayLike<number>): TextInk {
  if (levels.length === 0) return "light";
  const sorted = Array.from(levels).sort((a, b) => a - b);
  const median = toRelativeLuminance(sorted[Math.floor((sorted.length - 1) / 2)] as number);
  const white = getLuminanceContrast(1, median);
  const dark = getLuminanceContrast(toRelativeLuminance(16 + 219 * 0.067), median);
  return white < LIGHT_INK_MIN_CONTRAST && dark > white ? "dark" : "light";
}

/** The caption band of a chunk in `place`: `lines` lines from its top, or up from its foot. */
function getCaptionArea(place: CaptionLayout, frame: Frame, lines: number): OverlayBox {
  const height = Math.ceil(lines * place.fontSize * CAPTION_LINE_HEIGHT);
  const top = place.bottom === undefined ? place.top : frame.height - place.bottom - height;
  return { left: place.left, top, width: frame.width - place.left - place.right, height };
}

/**
 * Every text drawn straight on the picture: a highlight hook title's place row, an end word without its own text
 * colour (one the caller set is kept), and each `phrase` caption chunk (`captions`: their spans and boxes, only for
 * that style). Carded texts are not listed.
 */
export function getBareTextAreas(input: {
  overlays: readonly ResolvedOverlay[];
  frame: Frame;
  captions?: { spans: readonly { start: number; end: number }[]; places: readonly CaptionLayout[]; lines: number };
}): BareTextArea[] {
  const areas: BareTextArea[] = [];
  for (const overlay of input.overlays) {
    if (overlay.kind === "hook_title" && overlay.backdrop === "highlight" && overlay.place !== null) {
      const content = getTitleContentBox(overlay);
      areas.push({ key: `place:${String(overlay.index)}`, start: overlay.start, end: overlay.end, box: { left: content.left, top: content.top, width: content.width, height: Math.ceil(overlay.placeFontSize * 1.3) } });
    }
    if (overlay.kind === "end_word" && overlay.colors.text === undefined) areas.push({ key: `overlay:${String(overlay.index)}`, start: overlay.start, end: overlay.end, box: overlay.box });
  }
  const captions = input.captions;
  if (captions !== undefined) {
    captions.spans.forEach((span, chunk) => {
      const place = captions.places[chunk];
      if (place !== undefined) areas.push({ key: `caption:${String(chunk)}`, start: span.start, end: span.end, box: getCaptionArea(place, input.frame, captions.lines) });
    });
  }
  return areas;
}

/** `box` grown by `AREA_PAD` on each side and kept inside the frame, rounded to whole px. */
function padBox(box: OverlayBox, frame: Frame): OverlayBox {
  const left = Math.max(0, Math.round(box.left - box.width * AREA_PAD));
  const top = Math.max(0, Math.round(box.top - box.height * AREA_PAD));
  const right = Math.min(frame.width, Math.round(box.left + box.width * (1 + AREA_PAD)));
  const bottom = Math.min(frame.height, Math.round(box.top + box.height * (1 + AREA_PAD)));
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/**
 * The clip samples under one text: at `SAMPLE_POINTS` of its span, each film second mapped to its segment's clip
 * second. A second in a split screen or panels (a composed picture), in a clip with no file, or a box with no room
 * gives no sample.
 */
export function getTextInkSamples(area: BareTextArea, input: { edl: Edl; clipFiles: Readonly<Record<string, string>>; frame: Frame }): TextInkSample[] {
  const box = padBox(area.box, input.frame);
  if (box.width < 2 || box.height < 2) return [];
  const starts = getSegmentStarts(input.edl);
  return SAMPLE_POINTS.flatMap((point) => {
    const seconds = area.start + (area.end - area.start) * point;
    const index = findSegmentAt(input.edl, seconds);
    const segment = input.edl.segments[index];
    if (segment === undefined || segment.split !== undefined || segment.panels !== undefined) return [];
    const file = input.clipFiles[segment.clip];
    if (file === undefined) return [];
    const at = Math.min(segment.end, Math.max(segment.start, segment.start + (seconds - (starts[index] as number))));
    return [{ file, seconds: Math.round(at * 1000) / 1000, box }];
  });
}

/** Runs `work` over `items`, at most `limit` at once, answering in order. */
async function mapLimited<T, R>(items: readonly T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const lanes = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index] as T);
    }
  });
  await Promise.all(lanes);
  return results;
}

/** What `measureTextInks` found: the ink of every bare text by its key, and a line per text that turned dark or could not be read. */
export interface TextInks {
  inks: Map<string, TextInk>;
  lines: string[];
}

/**
 * The ink of every bare text (`getBareTextAreas`) from the picture under it: its samples (`getTextInkSamples`) read
 * by `read` and judged together (`chooseTextInk`). A text whose samples cannot be read keeps `light`, with a line.
 */
export async function measureTextInks(input: { areas: readonly BareTextArea[]; edl: Edl; clipFiles: Readonly<Record<string, string>>; frame: Frame; read: GreyCropReader }): Promise<TextInks> {
  const inks = new Map<string, TextInk>();
  const lines: string[] = [];
  const jobs = input.areas.map((area) => ({ area, samples: getTextInkSamples(area, input) }));
  const reads = await mapLimited(
    jobs.flatMap((job, index) => job.samples.map((sample) => ({ index, sample }))),
    READ_CONCURRENCY,
    async ({ index, sample }) => {
      try {
        return { index, levels: await input.read(sample), error: null };
      } catch (error) {
        return { index, levels: null, error: error instanceof Error ? error.message : String(error) };
      }
    },
  );
  jobs.forEach((job, index) => {
    const own = reads.filter((read) => read.index === index);
    const failed = own.find((read) => read.levels === null);
    if (failed !== undefined) {
      inks.set(job.area.key, "light");
      lines.push(`text ink: ${job.area.key} kept light, the picture under it could not be read (${failed.error ?? ""})`);
      return;
    }
    const levels = own.flatMap((read) => Array.from(read.levels as Uint8Array));
    const ink = chooseTextInk(levels);
    inks.set(job.area.key, ink);
    if (ink === "dark") lines.push(`text ink: ${job.area.key} (${String(job.area.start)}-${String(job.area.end)} s) is dark over a bright picture`);
  });
  return { inks, lines };
}

/** The ffmpeg arguments that write a sample's crop, scaled to `CROP_WIDTH`, as raw grey levels to `output`. */
export function buildGreyCropArgs(sample: TextInkSample, output: string): string[] {
  const { left, top, width, height } = sample.box;
  const crop = `crop=${String(width)}:${String(height)}:${String(left)}:${String(top)}`;
  return ["-v", "error", "-y", "-ss", String(sample.seconds), "-i", sample.file, "-frames:v", "1", "-vf", `${crop},scale=${String(CROP_WIDTH)}:-2,format=gray`, "-f", "rawvideo", output];
}

/** A `GreyCropReader` that runs ffmpeg, writing each crop in `dir` and removing it after reading. */
export function createGreyCropReader(dir: string, signal?: AbortSignal): GreyCropReader {
  let count = 0;
  return async (sample) => {
    mkdirSync(dir, { recursive: true });
    count += 1;
    const output = join(dir, `ink-${String(count)}.gray`);
    try {
      await runFfmpeg(`The picture under a text in ${sample.file} at ${String(sample.seconds)} s`, buildGreyCropArgs(sample, output), {
        output,
        onFailure: () => undefined,
        ...(signal === undefined ? {} : { signal }),
      });
      return new Uint8Array(readFileSync(output));
    } finally {
      rmSync(output, { force: true });
    }
  };
}

/** What `findFilmTextInks` answers: the overlays with their bare texts' inks set, each caption chunk's ink, the log lines. */
export interface FilmTextInks {
  overlays: ResolvedOverlay[];
  /** One ink per caption chunk (`getFootageCaptionChunks`), all `light` unless the film's captions are `phrase`s. */
  captionInks: TextInk[];
  lines: string[];
}

/**
 * The inks of a film's bare texts (`getBareTextAreas`) from its prepared clips: a highlight hook title's place row
 * (`placeInk`), an end word (`ink`) and its `phrase` caption chunks (`captionInks`). The draft and the render call it
 * after the overlays resolve, so both draw every text in the same ink.
 */
export async function findFilmTextInks(input: {
  film: FootageFilm;
  edl: Edl;
  words: TimedWord[];
  overlays: readonly ResolvedOverlay[];
  frame: Frame;
  caption: CaptionLayout;
  clipFiles: Readonly<Record<string, string>>;
  read: GreyCropReader;
}): Promise<FilmTextInks> {
  const isPhrase = input.film.captions && (input.film.captionStyle ?? "phrase") === "phrase";
  const chunks = input.film.captions ? getFootageCaptionChunks(input.film, input.words) : [];
  const captions = isPhrase
    ? { spans: getCaptionSpans(chunks, getEdlDuration(input.edl)), places: getCaptionChunkLayouts(chunks, input.edl, input.caption), lines: input.film.captionMaxLines ?? 2 }
    : undefined;
  const areas = getBareTextAreas({ overlays: input.overlays, frame: input.frame, ...(captions === undefined ? {} : { captions }) });
  const measured = await measureTextInks({ areas, edl: input.edl, clipFiles: input.clipFiles, frame: input.frame, read: input.read });
  const isDark = (key: string): boolean => measured.inks.get(key) === "dark";
  const overlays = input.overlays.map((overlay): ResolvedOverlay => {
    if (overlay.kind === "hook_title" && isDark(`place:${String(overlay.index)}`)) return { ...overlay, placeInk: "dark" };
    if (overlay.kind === "end_word" && isDark(`overlay:${String(overlay.index)}`)) return { ...overlay, ink: "dark" };
    return overlay;
  });
  return { overlays, captionInks: chunks.map((_, chunk) => (isDark(`caption:${String(chunk)}`) ? "dark" : "light")), lines: measured.lines };
}
