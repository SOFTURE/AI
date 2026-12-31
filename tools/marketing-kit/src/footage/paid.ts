import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

import { err, ok, type TtsResult } from "../voice/provider.js";
import { footageCacheKey, getFootageCachePath, hashFile } from "./cache.js";
import { getFootageFilmSeconds } from "./compose.js";
import { readEdl, type Edl } from "./edl.js";
import { getFilmKeyTerms } from "./keyterms.js";
import { getEndCardSeconds, type FootageClip, type FootageFilm } from "./film.js";
import { findFootageProblems, getTrimmedDuration, probeFile } from "./probe.js";
import type { FootageProviders, FootageRates, PaidStepKind } from "./providers.js";
import {
  getPlanOptions,
  getSpeechRangeCache,
  planSpeechRanges,
  type PlanSpeechRangesOptions,
  type SpeechRangeCacheResolver,
  type SpeechRangeClip,
  type SpeechRangeSkip,
} from "./speech-ranges.js";

/**
 * Where each paid result of a footage film is cached, shared by the pipeline and by the questions an app asks before
 * a run: is this step cached (`findCachedStep`), and what will the film cost (`estimateFootageFilm`). Neither question
 * normalizes a clip or calls a provider.
 */

export interface FootageCacheOptions {
  /** The paid cache's root; files are in `<cacheDir>/<film id>/`. */
  cacheDir: string;
  providers: FootageProviders;
  /** The film's build folder: downloaded URL clips (`sources/`) and the cut (`edl.json`) are looked up there. */
  buildDir?: string;
  /** The cut, when the caller holds it; otherwise `<buildDir>/edl.json` is read. Video-scored music depends on it. */
  edl?: Edl;
}

export interface CacheEntry {
  key: string;
  path: string;
}

export const isUrl = (source: string): boolean => /^https?:\/\//i.test(source);

export function getEdlPath(buildDir: string, isPlaceholder: boolean): string {
  return join(buildDir, isPlaceholder ? "edl.placeholder.json" : "edl.json");
}

/** The extensions a downloaded clip keeps; any other becomes `.mp4`, so ffmpeg never picks a demuxer by it. */
export const DOWNLOAD_EXTENSIONS: readonly string[] = [".mp4", ".mov", ".m4v", ".webm", ".mkv"];

/**
 * Where a URL clip's checked copy (`checkDownloadedClip`) lies inside `dir` (`<buildDir>/sources`): a hash of the URL,
 * `-checked`, and the URL's extension when it is a video one of {@link DOWNLOAD_EXTENSIONS}, else `.mp4`. The suffix
 * keeps a copy an earlier version downloaded without the check from being read. A playlist extension (`.m3u8`) would make ffmpeg
 * open the copy as a playlist, with what it references.
 */
export function getDownloadPath(url: string, dir: string): string {
  const name = createHash("sha256").update(url).digest("hex").slice(0, 16);
  const urlExtension = extname(new URL(url).pathname).toLowerCase();
  const extension = DOWNLOAD_EXTENSIONS.includes(urlExtension) ? urlExtension : ".mp4";
  return join(/* turbopackIgnore: true */ dir, `${name}-checked${extension}`);
}

/** The clip's local file: the file itself, or a URL's downloaded copy in the build folder; null when there is none yet. */
export function findLocalSource(clip: Pick<FootageClip, "source">, buildDir: string | undefined): string | null {
  if (!isUrl(clip.source)) return existsSync(clip.source) ? clip.source : null;
  if (buildDir === undefined) return null;
  const file = getDownloadPath(clip.source, join(buildDir, "sources"));
  return existsSync(file) ? file : null;
}

/** The cache identity of a clip's source part from the SHA-256 of its file's bytes (hex) and its trim. */
export function getClipCacheKeyFromHash(sha256: string, clip: Pick<FootageClip, "trim">): string {
  return footageCacheKey("transcript", { source: sha256, trim: clip.trim });
}

/** The cache identity of a clip's source part: its bytes and its trim. */
export async function getClipCacheKey(source: string, clip: Pick<FootageClip, "trim">): Promise<string> {
  return getClipCacheKeyFromHash(await hashFile(source), clip);
}

/** The cleaned voice of a clip; null when the film does not isolate the voice. */
export function getIsolatedCache(film: FootageFilm, clipKey: string, options: Pick<FootageCacheOptions, "cacheDir" | "providers">): CacheEntry | null {
  if (!film.isolateVoice) return null;
  const key = footageCacheKey("isolated", { clip: clipKey, provider: options.providers.isolation.id });
  return { key, path: getFootageCachePath(options.cacheDir, film.id, "isolated", key) };
}

export function getTranscriptCache(film: FootageFilm, clipKey: string, options: Pick<FootageCacheOptions, "cacheDir" | "providers">): CacheEntry {
  const { stt } = options.providers;
  const keyTerms = getFilmKeyTerms(film);
  // Key terms join the key only when there are any, so a transcript bought without them keeps its key.
  const withKeyTerms = keyTerms.ok && keyTerms.terms.length > 0 ? { keyTerms: keyTerms.terms } : {};
  const key = footageCacheKey("transcript", { clip: clipKey, isolated: film.isolateVoice, provider: stt.id, model: stt.model, language: film.language, ...withKeyTerms });
  return { key, path: getFootageCachePath(options.cacheDir, film.id, "transcript", key) };
}

/** Music generated from the film's prompt: keyed by the prompt, so a re-cut never pays again. */
export function getPromptMusicCache(film: FootageFilm, options: Pick<FootageCacheOptions, "cacheDir" | "providers">): CacheEntry {
  const source = film.music.source;
  const prompt = source.kind === "prompt" ? source.prompt : "";
  const { music } = options.providers;
  const key = footageCacheKey("music", { prompt, provider: music.id, model: music.model });
  return { key, path: getFootageCachePath(options.cacheDir, film.id, "music", key) };
}

/** Music scored to the cut: keyed by the cut and the clips' bytes. `clipKeys` maps every clip id to its cache key. */
export function getVideoMusicCache(film: FootageFilm, edl: Edl, clipKeys: Record<string, string>, options: Pick<FootageCacheOptions, "cacheDir" | "providers">): CacheEntry {
  const source = film.music.source;
  const { music } = options.providers;
  const description = source.kind === "video" ? source.description : "";
  const tags = source.kind === "video" ? source.tags : [];
  // The music is scored to the picture alone: ids and sound spans stay out, so an EDL from before ids keeps its key.
  const segments = edl.segments.map(({ clip, start, end, transition, motion }) => ({ clip, start, end, transition, motion }));
  const key = footageCacheKey("music", { segments, clips: clipKeys, description, tags, provider: music.id, model: music.model });
  return { key, path: getFootageCachePath(options.cacheDir, film.id, "music", key) };
}

/** The cut the caller passed, or the one in the build folder; null when there is none (or it does not read). */
function findEdl(options: FootageCacheOptions): Edl | null {
  if (options.edl !== undefined) return options.edl;
  if (options.buildDir === undefined) return null;
  const path = getEdlPath(options.buildDir, false);
  if (!existsSync(path)) return null;
  try {
    const read = readEdl(JSON.parse(readFileSync(path, "utf8")) as unknown);
    return read.ok ? read.edl : null;
  } catch {
    // A broken EDL file is reported by the run that reads it; here it only means the cut is unknown.
    return null;
  }
}

/** Every clip's cache key; null when a clip has no local file yet. */
async function getClipKeys(film: FootageFilm, buildDir: string | undefined): Promise<Record<string, string> | null> {
  const keys: Record<string, string> = {};
  for (const clip of film.clips) {
    const source = findLocalSource(clip, buildDir);
    if (source === null) return null;
    keys[clip.id] = await getClipCacheKey(source, clip);
  }
  return keys;
}

/** Whether the film's music is already paid for; free music (none, a file) needs nothing, so it counts as cached. */
async function isMusicCached(film: FootageFilm, options: FootageCacheOptions): Promise<boolean> {
  const source = film.music.source;
  if (source.kind === "none" || source.kind === "file") return true;
  if (source.kind === "prompt") return existsSync(getPromptMusicCache(film, options).path);
  const edl = findEdl(options);
  if (edl === null) return false;
  const clipKeys = await getClipKeys(film, options.buildDir);
  return clipKeys !== null && existsSync(getVideoMusicCache(film, edl, clipKeys, options).path);
}

/**
 * Whether a paid step costs nothing now because its result is in the cache, without network or ffmpeg. `item` is a
 * clip id (`transcribe`, `isolate`) or `film` (`music`). An unknown clip, a step the film does not take (isolation
 * when it keeps the raw voice), a URL clip not downloaded yet and video-scored music without a cut answer false.
 */
export async function findCachedStep(film: FootageFilm, step: PaidStepKind, item: string, options: FootageCacheOptions): Promise<boolean> {
  if (step === "music") return isMusicCached(film, options);
  const clip = film.clips.find((entry) => entry.id === item);
  if (clip === undefined || clip.role !== "talk") return false;
  const source = findLocalSource(clip, options.buildDir);
  if (source === null) return false;
  const clipKey = await getClipCacheKey(source, clip);
  const entry = step === "isolate" ? getIsolatedCache(film, clipKey, options) : getTranscriptCache(film, clipKey, options);
  return entry !== null && existsSync(entry.path);
}

export interface FootageEstimateItem {
  step: PaidStepKind;
  /** A clip id, or `film` for the music. */
  item: string;
  provider: string;
  units: number;
  unit: "seconds";
  /** `units` × the step's rate; 0 when cached. */
  credits: number;
  cached: boolean;
  /** The range of the clip an `isolate: "segments"` item prices, in seconds of the trimmed clip; absent: the whole clip. */
  range?: { start: number; end: number };
  /**
   * Set on an `isolate: "segments"` range that will not be sent: shorter than the provider's minimum even after
   * merging and widening (`units` and `credits` 0).
   */
  skipped?: SpeechRangeSkip;
}

export interface FootageEstimate {
  items: FootageEstimateItem[];
  totalCredits: number;
}

/**
 * What a caller already knows of a clip's local file, so an estimate need not open it. Both facts must belong to the
 * exact file the clip names: `duration` as `probeFile` read it, `sha256` as `hashFile` answers it.
 */
export interface KnownClipFile {
  /** The file's length in seconds (`FootageProbe.duration`). */
  duration?: number;
  /** The SHA-256 of the file's bytes, 64 lowercase hex digits. */
  sha256?: string;
}

export interface EstimateFootageOptions extends FootageCacheOptions {
  rates: FootageRates;
  signal?: AbortSignal;
  /**
   * By clip id, what the caller already stores of the clip's local file. A clip with a `duration` is not probed (no
   * ffprobe process) and a talking clip with a `sha256` is not read for its hash; each fact is taken alone. A fact
   * that cannot be one (a length that is not a number above 0, a hash that is not 64 lowercase hex digits) is
   * ignored and the clip is probed or hashed as without it. The file must still exist.
   */
  knownFiles?: Readonly<Record<string, KnownClipFile>>;
  /**
   * What voice isolation is priced on: `clips` (default) the whole talking clips when the film isolates the voice;
   * `segments` only the ranges the cut hears (`isolateSpeechRanges`), one item per range, whatever `isolateVoice`
   * says. `segments` needs the cut (`edl`, or `<buildDir>/edl.json`).
   */
  isolate?: "clips" | "segments";
  /** Seconds around each sound span with `isolate: "segments"`; default `DEFAULT_SPEECH_RANGE_MARGIN`. */
  margin?: number;
  /** Ranges of a clip at most this many seconds apart are priced as one with `isolate: "segments"`, as `isolateSpeechRanges` merges them. */
  mergeGap?: PlanSpeechRangesOptions["mergeGap"];
  /** Seconds a range shorter than the provider's minimum is widened past it with `isolate: "segments"`. */
  minPad?: number;
  /** Where a range's cleaned voice is cached with `isolate: "segments"`, as `isolateSpeechRanges` takes it; default `getSpeechRangeCache`. */
  rangeCache?: SpeechRangeCacheResolver;
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** The usable facts of a clip from `knownFiles`: null for each one that is absent or cannot be what it claims. */
function readKnownFile(known: KnownClipFile | undefined): { duration: number | null; sha256: string | null } {
  const duration = known?.duration;
  const sha256 = known?.sha256;
  return {
    duration: typeof duration === "number" && Number.isFinite(duration) && duration > 0 ? duration : null,
    sha256: typeof sha256 === "string" && SHA256_HEX.test(sha256) ? sha256 : null,
  };
}

/**
 * Every clip's length, and every problem at once as `probeFootage` words them: a known length is taken as it is, any
 * other clip is probed.
 */
async function readClipLengths(
  clips: FootageClip[],
  files: Record<string, string>,
  options: Pick<EstimateFootageOptions, "knownFiles" | "signal">,
): Promise<{ ok: true; clips: { clip: FootageClip; duration: number }[] } | { ok: false; errors: string[] }> {
  const read: { clip: FootageClip; duration: number }[] = [];
  const errors: string[] = [];
  for (const clip of clips) {
    let duration = readKnownFile(options.knownFiles?.[clip.id]).duration;
    if (duration === null) {
      const result = await probeFile(files[clip.id] ?? clip.source, options.signal === undefined ? {} : { signal: options.signal });
      if (!result.ok) {
        errors.push(`clip "${clip.id}": ${result.error}`);
        continue;
      }
      duration = result.probe.duration;
    }
    for (const problem of findFootageProblems(clip, { duration })) errors.push(`clip "${clip.id}": ${problem}`);
    read.push({ clip, duration });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, clips: read };
}

const round = (value: number, digits: number): number => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale || 0;
};

/**
 * What a footage film will cost in the caller's credits, before anything runs: every clip probed from a local file
 * (the clip's own file, or a URL clip's checked copy in `<buildDir>/sources` that `prepareFootage` leaves; a clip
 * whose length and hash the caller hands over in `knownFiles` is neither probed nor read), nothing
 * downloaded, nothing normalized, no provider called. A URL clip with no checked copy yet fails the estimate without
 * its URL being read: run `prepareFootage` first. Talking clips need speech to text (and
 * isolation when the film cleans the voice); generated music lasts the cut's length when the cut is known, else the
 * clips' length plus the end card. A cached step costs 0. With key terms, transcription costs `rates.transcribe` plus
 * the keyterm surcharge `rates.keyTerms`; invalid key terms fail the estimate.
 */
export async function estimateFootageFilm(film: FootageFilm, options: EstimateFootageOptions): Promise<TtsResult<FootageEstimate>> {
  if (film.clips.length === 0) return err(`footage film ${film.id} has no clips.`);
  const keyTerms = getFilmKeyTerms(film);
  if (!keyTerms.ok) return err(`footage film ${film.id}: ${keyTerms.errors.join(" ")}`);
  const surcharge = keyTerms.terms.length === 0 ? 0 : (options.rates.keyTerms ?? 0);
  const rates: Record<PaidStepKind, number> = { ...options.rates, transcribe: options.rates.transcribe + surcharge };
  const files: Record<string, string> = {};
  for (const clip of film.clips) {
    const local = findLocalSource(clip, options.buildDir);
    if (local === null && isUrl(clip.source)) return err(`clip "${clip.id}": not downloaded yet; prepareFootage downloads and checks it before an estimate.`);
    if (local === null) return err(`clip "${clip.id}": no file at ${clip.source}`);
    files[clip.id] = local;
  }
  const lengths = await readClipLengths(film.clips, files, options);
  if (!lengths.ok) return err(lengths.errors.join("\n"));
  const items: FootageEstimateItem[] = [];
  const add = (step: PaidStepKind, item: string, provider: string, units: number, cached: boolean): void => {
    items.push({ step, item, provider, units: round(units, 3), unit: "seconds", credits: cached ? 0 : round(units * rates[step], 2), cached });
  };
  const isSegments = options.isolate === "segments";
  const edl = findEdl(options);
  if (isSegments && edl === null) return err(`footage film ${film.id}: isolating segments needs the cut (edl, or edl.json in the build folder).`);
  const clipKeys: Record<string, string | null> = {};
  const rangeClips: SpeechRangeClip[] = [];
  let clipSeconds = 0;
  for (const { clip, duration } of lengths.clips) {
    const seconds = getTrimmedDuration(clip, { duration });
    clipSeconds += seconds;
    if (clip.role !== "talk") continue;
    const source = findLocalSource(clip, options.buildDir);
    const knownHash = readKnownFile(options.knownFiles?.[clip.id]).sha256;
    const clipKey = knownHash !== null ? getClipCacheKeyFromHash(knownHash, clip) : source === null ? null : await getClipCacheKey(source, clip);
    clipKeys[clip.id] = clipKey;
    rangeClips.push({ id: clip.id, role: clip.role, duration: seconds });
    const isolated = clipKey === null ? null : getIsolatedCache(film, clipKey, options);
    if (film.isolateVoice && !isSegments) add("isolate", clip.id, options.providers.isolation.id, seconds, isolated !== null && existsSync(isolated.path));
    const transcript = clipKey === null ? null : getTranscriptCache(film, clipKey, options);
    add("transcribe", clip.id, options.providers.stt.id, seconds, transcript !== null && existsSync(transcript.path));
  }
  if (isSegments && edl !== null) {
    const provider = options.providers.isolation.id;
    for (const range of planSpeechRanges(edl, rangeClips, getPlanOptions(options, options.providers.isolation))) {
      if (range.skip !== undefined) {
        items.push({ step: "isolate", item: range.clip, provider, units: 0, unit: "seconds", credits: 0, cached: false, range: { start: range.startMs / 1000, end: range.endMs / 1000 }, skipped: range.skip });
        continue;
      }
      const clipKey = clipKeys[range.clip] ?? null;
      const cache = clipKey === null ? null : (options.rangeCache?.(range, clipKey) ?? getSpeechRangeCache(film.id, clipKey, range, { cacheDir: options.cacheDir, provider }));
      const cached = cache !== null && existsSync(cache.path);
      add("isolate", range.clip, provider, (range.endMs - range.startMs) / 1000, cached);
      const item = items.at(-1);
      if (item !== undefined) item.range = { start: range.startMs / 1000, end: range.endMs / 1000 };
    }
  }
  const music = film.music.source;
  if (music.kind === "prompt" || music.kind === "video") {
    const seconds = edl === null ? clipSeconds + getEndCardSeconds(film.endCard) : getFootageFilmSeconds(film, edl);
    add("music", "film", options.providers.music.id, seconds, await isMusicCached(film, options));
  }
  return ok({ items, totalCredits: round(items.reduce((sum, item) => sum + item.credits, 0), 2) });
}

/**
 * What isolating only the cut's ranges will cost (`isolateSpeechRanges`), for a confirmation step: the `isolate` items
 * of `estimateFootageFilm` with `isolate: "segments"`, one per range as it will be sent, a cached range at 0, a range
 * shorter than the provider's minimum marked `skipped` at 0. Like `estimateFootageFilm`, it reads only local clip files.
 */
export async function estimateSpeechRanges(film: FootageFilm, options: Omit<EstimateFootageOptions, "isolate">): Promise<TtsResult<FootageEstimate>> {
  const estimate = await estimateFootageFilm(film, { ...options, isolate: "segments" });
  if (!estimate.ok) return estimate;
  const items = estimate.value.items.filter((item) => item.step === "isolate");
  return ok({ items, totalCredits: round(items.reduce((sum, item) => sum + item.credits, 0), 2) });
}
