import { rmSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import type { Edl, EdlSegment } from "./edl.js";
import { FOOTAGE_SAMPLE_RATE } from "./normalize.js";
import { runFfmpeg, runProcess } from "./process.js";

/**
 * A segment's own sound level (`EdlSegment.level`): an optional gate that lowers the sound between its loud moments
 * (the room's noise between a crowd's jumps) while the hits play as they are, a gain in dB on everything the segment
 * plays (its own sound, a borrowed one and the layers under it), an optional peak limiter that tames loud transients (claps, jumps, a
 * landing) under a true peak ceiling, and an optional match that brings the segment's loudest stretch to the loudest
 * stretch of a reference span (a sound reel's music), measured as EBU R128 short-term loudness rather than integrated
 * loudness, so a clip whose loudness lives in its transients is matched by how loud it sounds. The level is applied
 * to the segment's part of the speech track, before the track's own loudness pass, which moves the whole track by one
 * gain and so keeps the balance the levels set.
 */

/** The quietest and the loudest gain a segment's level takes, in dB. */
export const SEGMENT_GAIN_DB_RANGE = { min: -40, max: 20 } as const;

/** The lowest and the highest true peak ceiling of a segment's limiter, in dBTP (`alimiter`'s floor is -24 dB). */
export const SEGMENT_PEAK_CEILING_RANGE = { min: -24, max: -0.5 } as const;

/** The ceiling a match holds the segment's peaks at when its level names none, in dBTP. */
export const DEFAULT_MATCH_PEAK_CEILING = -3;

/** The limiter aims this far under its ceiling: resampling back to the film's rate adds a little inter-sample overshoot. */
const LIMITER_HEADROOM_DB = 0.3;

/** The limiter runs at 4x the film's rate, so it holds the true peak rather than the sample peak. */
const LIMITER_RATE = FOOTAGE_SAMPLE_RATE * 4;

/** Loudness under this is silence: a match against it changes nothing. */
const SILENCE_LUFS = -70;

/** How close to the reference a match must land, in LU, before it stops measuring again. */
const MATCH_PRECISION = 0.5;

/** How many measuring passes one match may take (the first, then corrections where the limiter took gain back). */
const MATCH_PASSES = 3;

/** How far a gate lowers the sound between the hits, in dB: a little (3) to nearly silence (40). */
export const SEGMENT_GATE_REDUCTION_RANGE = { min: 3, max: 40 } as const;

/** The lowest and the highest gate threshold a level may name, in dBFS. */
export const SEGMENT_GATE_THRESHOLD_RANGE = { min: -70, max: -1 } as const;

/** How far a gate lowers the sound between the hits when its level names nothing else, in dB. */
export const DEFAULT_GATE_REDUCTION_DB = 15;

/** The gate is a soft downward expander rather than a hard switch: each dB under the threshold takes this many off. */
const GATE_RATIO = 4;

/** How fast the gate opens on a hit, in ms: fast enough to keep the hit's attack. */
const GATE_ATTACK_MS = 3;

/** How slowly it closes after a hit, in ms: the hit's tail rings out and the room fades down, never cut off. */
const GATE_RELEASE_MS = 300;

/** The window the sound's peaks are read in when a gate's threshold is resolved: 20 ms at the film's rate. */
const GATE_WINDOW_SAMPLES = Math.round(FOOTAGE_SAMPLE_RATE / 50);

/** A gate's threshold sits this share of the way from the sound's floor (its median window) up to its loudest hit, in dB. */
const GATE_THRESHOLD_SHARE = 0.5;

/** The hits must rise at least this far above the floor, in dB, or the gate is left off: nothing stands out to keep. */
const GATE_MIN_CONTRAST_DB = 9;

/** A window quieter than this is silence, in dBFS. */
const SILENCE_DBFS = -120;

/**
 * A gate on a segment's sound: the hits (claps, jumps, landings) play as they are, and the sound between them (the
 * room, a crowd's murmur) is lowered by `reductionDb`, opening in a few ms on a hit and closing over 300 ms after it,
 * so the room fades down and up rather than cutting to silence.
 */
export interface EdlLevelGate {
  /** How far the sound between the hits is lowered, in dB (`SEGMENT_GATE_REDUCTION_RANGE`). */
  reductionDb: number;
  /** The peak level in dBFS above which the sound counts as a hit; absent: read from the sound (`resolveSegmentLevels`). */
  thresholdDb?: number;
}

/** A span of a source clip a segment's loudness is matched to. */
export interface EdlLevelMatch {
  /** The clip whose sound is the reference (a sound reel's music: `snd`). */
  clip: string;
  /** Seconds in that trimmed clip. */
  start: number;
  end: number;
}

/** A segment's own sound level. */
export interface EdlLevel {
  /** The gain on the segment's sound, in dB (0: as it is); with `match`, added on top of the matched gain. */
  gainDb: number;
  /** A true peak limiter after the gain, at this ceiling in dBTP; absent: none (a match uses `DEFAULT_MATCH_PEAK_CEILING`). */
  peakCeilingDb?: number;
  /** Bring the segment's loudest short-term stretch to that of this span; absent: no match. */
  match?: EdlLevelMatch;
  /** Lower the sound between the segment's hits, before the gain; absent: no gate. */
  gate?: EdlLevelGate;
}

export const levelSchema = z
  .strictObject({
    gainDb: z
      .number()
      .min(SEGMENT_GAIN_DB_RANGE.min)
      .max(SEGMENT_GAIN_DB_RANGE.max)
      .default(0)
      .describe(`The gain on the segment's sound in dB (${String(SEGMENT_GAIN_DB_RANGE.min)} to ${String(SEGMENT_GAIN_DB_RANGE.max)}, default 0); with match, added on top of the matched gain.`),
    peakCeilingDb: z
      .number()
      .min(SEGMENT_PEAK_CEILING_RANGE.min)
      .max(SEGMENT_PEAK_CEILING_RANGE.max)
      .optional()
      .describe(`A true peak limiter after the gain at this ceiling in dBTP (${String(SEGMENT_PEAK_CEILING_RANGE.min)} to ${String(SEGMENT_PEAK_CEILING_RANGE.max)}): tames loud transients. Without it none, or ${String(DEFAULT_MATCH_PEAK_CEILING)} with match.`),
    match: z
      .strictObject({
        clip: z.string().min(1).describe("The clip whose sound is the reference, e.g. a sound reel's music."),
        start: z.number().min(0).describe("Seconds in that trimmed clip where the reference starts."),
        end: z.number().positive().describe("Seconds in that trimmed clip where it ends."),
      })
      .optional()
      .describe("Brings the segment's loudest short-term (3 s) loudness to that of this span, its peaks held by the limiter. Without it, no match."),
    gate: z
      .strictObject({
        reductionDb: z
          .number()
          .min(SEGMENT_GATE_REDUCTION_RANGE.min)
          .max(SEGMENT_GATE_REDUCTION_RANGE.max)
          .default(DEFAULT_GATE_REDUCTION_DB)
          .describe(`How far the sound between the hits is lowered in dB (${String(SEGMENT_GATE_REDUCTION_RANGE.min)} to ${String(SEGMENT_GATE_REDUCTION_RANGE.max)}, default ${String(DEFAULT_GATE_REDUCTION_DB)}).`),
        thresholdDb: z
          .number()
          .min(SEGMENT_GATE_THRESHOLD_RANGE.min)
          .max(SEGMENT_GATE_THRESHOLD_RANGE.max)
          .optional()
          .describe(`The peak level in dBFS above which the sound counts as a hit (${String(SEGMENT_GATE_THRESHOLD_RANGE.min)} to ${String(SEGMENT_GATE_THRESHOLD_RANGE.max)}). Without it, read from the sound: halfway in dB from its floor up to its loudest hit.`),
      })
      .optional()
      .describe("A gate: the hits (claps, jumps, landings) play as they are and the sound between them is lowered, fading down and up rather than cut. Applied before the gain. Without it, no gate."),
  })
  .describe("The segment's own sound level: a gain, a peak limiter and a match to a reference span. Without it, the sound as it is.");

/** Whether a level changes nothing: no gain, no limiter, no match, no gate. */
export function isNeutralLevel(level: EdlLevel | undefined): boolean {
  return level === undefined || (level.gainDb === 0 && level.peakCeilingDb === undefined && level.match === undefined && level.gate === undefined);
}

function roundTo(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale || 0;
}

/**
 * The ffmpeg filter of a resolved gate: a soft downward expander on the louder channel's peaks, opening in
 * `GATE_ATTACK_MS` and closing over `GATE_RELEASE_MS`, never lowering the sound by more than its reduction.
 */
function getGateFilter(gate: EdlLevelGate & { thresholdDb: number }): string {
  const threshold = roundTo(10 ** (gate.thresholdDb / 20), 6);
  const range = roundTo(10 ** (-gate.reductionDb / 20), 6);
  return `agate=mode=downward:detection=peak:link=maximum:threshold=${String(threshold)}:range=${String(range)}:ratio=${String(GATE_RATIO)}:attack=${String(GATE_ATTACK_MS)}:release=${String(GATE_RELEASE_MS)}`;
}

/**
 * The ffmpeg filter of a resolved level: the gate first (on the sound as recorded), the gain, then (with a ceiling) a lookahead limiter at 4x the film's rate,
 * its delay compensated and no auto level, aimed `LIMITER_HEADROOM_DB` under the ceiling. Empty for a neutral level.
 * Throws for a level whose match or gate threshold was not resolved (`resolveSegmentLevels`).
 */
export function getLevelFilter(level: EdlLevel | undefined, segmentId: string): string {
  if (level === undefined) return "";
  if (level.match !== undefined) throw new Error(`Segment ${segmentId}: its level's match is not resolved; run resolveSegmentLevels before building the speech track.`);
  const parts: string[] = [];
  if (level.gate !== undefined) {
    const { thresholdDb } = level.gate;
    if (thresholdDb === undefined) throw new Error(`Segment ${segmentId}: its level's gate has no threshold; run resolveSegmentLevels before building the speech track.`);
    parts.push(getGateFilter({ ...level.gate, thresholdDb }));
  }
  if (level.gainDb !== 0) parts.push(`volume=${String(roundTo(level.gainDb, 2))}dB`);
  if (level.peakCeilingDb !== undefined) {
    const limit = roundTo(10 ** ((Math.max(SEGMENT_PEAK_CEILING_RANGE.min, level.peakCeilingDb - LIMITER_HEADROOM_DB)) / 20), 5);
    parts.push(`aresample=${String(LIMITER_RATE)}`, `alimiter=limit=${String(limit)}:level=false:latency=true`, `aresample=${String(FOOTAGE_SAMPLE_RATE)}`);
  }
  return parts.join(",");
}

/** A sound's loudness as `ebur128` measures it: the loudest short-term (3 s) value, integrated, true peak; null for silence. */
export interface SoundLoudness {
  shortTermMax: number;
  integrated: number;
  truePeak: number;
}

const NUMBER = String.raw`(-?(?:\d+(?:\.\d+)?|inf))`;

/** Reads `ebur128`'s verbose frame log and its summary; null when the sound is silent or nothing was printed. */
export function readSoundLoudness(stderr: string): SoundLoudness | null {
  let shortTermMax = -Infinity;
  for (const match of stderr.matchAll(new RegExp(String.raw`\bS:\s*${NUMBER}`, "g"))) {
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > shortTermMax) shortTermMax = value;
  }
  const summary = stderr.lastIndexOf("Summary:");
  if (summary < 0) return null;
  const tail = stderr.slice(summary);
  const integrated = Number(new RegExp(String.raw`I:\s*${NUMBER}\s*LUFS`).exec(tail)?.[1]);
  const truePeak = Number(new RegExp(String.raw`Peak:\s*${NUMBER}\s*dBFS`).exec(tail)?.[1]);
  if (!Number.isFinite(integrated) || integrated <= SILENCE_LUFS) return null;
  return { shortTermMax: Number.isFinite(shortTermMax) && shortTermMax > SILENCE_LUFS ? shortTermMax : integrated, integrated, truePeak: Number.isFinite(truePeak) ? truePeak : 0 };
}

/** A stretch of a sound, in seconds from its start. */
export interface SoundSpan {
  start: number;
  end: number;
}

/** What a loudness pass reads besides the file: one span or several, and the audio stream. */
export interface SoundLoudnessArgsOptions {
  /**
   * The audio stream to read (`FootageProbe.audioStream`, an index among the file's audio streams), the first by
   * default: a clip whose first stream ffmpeg cannot decode (an iPhone's spatial audio) is measured on the one it can.
   */
  audioStream?: number;
}

/** Options of `measureSoundLoudness`: one `span`, or several `spans` measured as one sound, and the audio stream. */
export interface SoundLoudnessOptions extends SoundLoudnessArgsOptions {
  span?: SoundSpan;
  /**
   * Several stretches measured together, as if played one after another with nothing between them (the speech spans
   * of a clip, without the silence between the words). An empty list measures nothing and answers null. Not with `span`.
   */
  spans?: readonly SoundSpan[];
  signal?: AbortSignal;
}

function checkSpan(span: SoundSpan): void {
  if (!Number.isFinite(span.start) || !Number.isFinite(span.end) || span.start < 0 || span.end <= span.start) {
    throw new Error(`A loudness span must start at 0 s or later and end after its start: ${String(span.start)} to ${String(span.end)} s.`);
  }
}

/** The filter that keeps only `spans` of a sound, joined end to end: a trim for one, a select for several. */
function getSpanFilter(spans: readonly SoundSpan[]): string {
  for (const span of spans) checkSpan(span);
  const [only] = spans;
  if (spans.length === 1 && only !== undefined) return `atrim=start=${String(only.start)}:end=${String(only.end)},asetpts=PTS-STARTPTS,`;
  const kept = spans.map((span) => `between(t,${String(span.start)},${String(span.end)})`).join("+");
  return `aselect='${kept}',asetpts=N/SR/TB,`;
}

/**
 * A measuring pass (`ebur128` with true peak, nothing written) over `file`, or only over `span` of it, or over several
 * spans joined end to end (one pass, gated as one sound).
 */
export function buildSoundLoudnessArgs(file: string, span?: SoundSpan | readonly SoundSpan[], options: SoundLoudnessArgsOptions = {}): string[] {
  const spans = span === undefined ? [] : "start" in span ? [span] : span;
  const trim = spans.length === 0 ? "" : getSpanFilter(spans);
  const map = `0:a:${String(options.audioStream ?? 0)}`;
  return ["-hide_banner", "-nostats", "-v", "verbose", "-i", file, "-map", map, "-vn", "-af", `${trim}aformat=sample_rates=${String(FOOTAGE_SAMPLE_RATE)}:channel_layouts=stereo,ebur128=peak=true:framelog=verbose`, "-f", "null", "-"];
}

/**
 * Measures `file` (or `span` of it, or its `spans` as one sound); null for silence and for an empty `spans`. Throws
 * naming `step` when ffmpeg fails, and for a span that ends before it starts or both `span` and `spans`.
 */
export async function measureSoundLoudness(step: string, file: string, options: SoundLoudnessOptions = {}): Promise<SoundLoudness | null> {
  if (options.span !== undefined && options.spans !== undefined) throw new Error(`${step}: measure either one span or several spans of ${file}, not both.`);
  if (options.spans?.length === 0) return null;
  const spans = options.spans ?? options.span;
  const args = buildSoundLoudnessArgs(file, spans, options.audioStream === undefined ? {} : { audioStream: options.audioStream });
  const outcome = await runProcess({ command: "ffmpeg", args, ...(options.signal === undefined ? {} : { signal: options.signal }) });
  if (outcome.kind === "not-started") throw new Error(`${step}: ffmpeg could not start (${outcome.error}).`);
  if (outcome.code !== 0) throw new Error(`${step}: ffmpeg failed measuring ${file}: ${outcome.stderr.split("\n").slice(-3).join(" ").trim()}`);
  return readSoundLoudness(outcome.stderr);
}

/** Reads the per-window peaks `buildSoundWindowsArgs` prints, in dBFS, a silent window as `SILENCE_DBFS`. */
export function readSoundWindows(stderr: string): number[] {
  const peaks: number[] = [];
  for (const match of stderr.matchAll(new RegExp(String.raw`lavfi\.astats\.Overall\.Peak_level=${NUMBER}`, "g"))) {
    const value = Number(match[1]);
    peaks.push(Number.isFinite(value) ? Math.max(SILENCE_DBFS, value) : SILENCE_DBFS);
  }
  return peaks;
}

/** A pass that prints the sound's peak in every 20 ms window (`astats`), nothing written. */
export function buildSoundWindowsArgs(file: string): string[] {
  const windows = `asetnsamples=n=${String(GATE_WINDOW_SAMPLES)}:p=0,astats=metadata=1:reset=1:measure_overall=Peak_level:measure_perchannel=none,ametadata=mode=print:key=lavfi.astats.Overall.Peak_level`;
  return ["-hide_banner", "-nostats", "-v", "info", "-i", file, "-map", "0:a:0", "-vn", "-af", `aformat=sample_rates=${String(FOOTAGE_SAMPLE_RATE)}:channel_layouts=stereo,${windows}`, "-f", "null", "-"];
}

/** The peaks of `file`'s 20 ms windows, in dBFS. Throws naming `step` when ffmpeg fails. */
export async function measureSoundWindows(step: string, file: string, options: { signal?: AbortSignal } = {}): Promise<number[]> {
  const outcome = await runProcess({ command: "ffmpeg", args: buildSoundWindowsArgs(file), ...(options.signal === undefined ? {} : { signal: options.signal }) });
  if (outcome.kind === "not-started") throw new Error(`${step}: ffmpeg could not start (${outcome.error}).`);
  if (outcome.code !== 0) throw new Error(`${step}: ffmpeg failed measuring ${file}: ${outcome.stderr.split("\n").slice(-3).join(" ").trim()}`);
  return readSoundWindows(outcome.stderr);
}

/** The middle value of the windows' peaks: the sound's floor, where it sits most of the time between the hits. */
function getMedian(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[middle] as number) : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}

/** Where a sound's floor and its loudest hit sit, and the gate threshold between them; null when nothing stands out. */
export interface GateThreshold {
  floorDb: number;
  peakDb: number;
  /** Null when the hits rise less than `GATE_MIN_CONTRAST_DB` over the floor (or the sound is silent): the gate is left off. */
  thresholdDb: number | null;
}

/**
 * A gate's threshold from the peaks of a sound's 20 ms windows: the floor is their median (between the hits is where
 * the sound spends most of its time), the loudest window is the hit, and the threshold sits `GATE_THRESHOLD_SHARE` of
 * the way up in dB, held inside `SEGMENT_GATE_THRESHOLD_RANGE` (a nearly silent sound's threshold stops at its floor).
 * Null threshold for a silent sound or one whose hits rise less than `GATE_MIN_CONTRAST_DB`.
 */
export function findGateThreshold(peaks: readonly number[]): GateThreshold {
  const heard = peaks.filter((peak) => peak > SILENCE_DBFS);
  if (heard.length === 0) return { floorDb: SILENCE_DBFS, peakDb: SILENCE_DBFS, thresholdDb: null };
  const floorDb = roundTo(getMedian(heard), 1);
  const peakDb = roundTo(Math.max(...heard), 1);
  if (peakDb - floorDb < GATE_MIN_CONTRAST_DB) return { floorDb, peakDb, thresholdDb: null };
  const thresholdDb = roundTo(Math.min(SEGMENT_GATE_THRESHOLD_RANGE.max, Math.max(SEGMENT_GATE_THRESHOLD_RANGE.min, floorDb + (peakDb - floorDb) * GATE_THRESHOLD_SHARE)), 1);
  return { floorDb, peakDb, thresholdDb };
}

/** What a resolved gate did, for the build log. */
export interface LevelGateReport {
  segment: string;
  /** The sound's floor between the hits before the gate (median 20 ms peak), in dBFS. */
  floorDb: number;
  /** Its loudest hit, in dBFS. */
  peakDb: number;
  /** The threshold the gate took; null: left off, nothing stood out. */
  thresholdDb: number | null;
  reductionDb: number;
  /** The floor after the gate, in dBFS; null when the gate was left off. */
  afterDb: number | null;
}

/** A plain-language line of a gate for the build log. */
export function describeLevelGate(report: LevelGateReport): string {
  if (report.thresholdDb === null || report.afterDb === null) {
    return `level: ${report.segment} gate left off: no hit stands out of its sound (loudest ${String(report.peakDb)} dBFS over a floor of ${String(report.floorDb)} dBFS).`;
  }
  return `level: ${report.segment} gate: the sound between the hits ${String(report.floorDb)} → ${String(report.afterDb)} dBFS (lowered by up to ${String(report.reductionDb)} dB), hits above ${String(report.thresholdDb)} dBFS kept (loudest ${String(report.peakDb)} dBFS).`;
}

/** What a resolved match did, for the build log. */
export interface LevelMatchReport {
  segment: string;
  /** The reference span's loudest short-term loudness, in LUFS. */
  reference: number;
  /** The segment's before the gain (through the limiter), in LUFS. */
  before: number;
  /** After the resolved gain and the limiter, in LUFS. */
  after: number;
  gainDb: number;
  peakCeilingDb: number;
}

/** A plain-language line of a match for the build log. */
export function describeLevelMatch(report: LevelMatchReport): string {
  return `level: ${report.segment} matched to its reference (short-term max ${String(report.reference)} LUFS): ${String(report.before)} → ${String(report.after)} LUFS by ${String(report.gainDb)} dB, peaks held at ${String(report.peakCeilingDb)} dBTP.`;
}

/** What `resolveSegmentLevels` needs besides the cut. */
export interface ResolveLevelsOptions {
  /** The sound sources the speech track is cut from (`buildSpeechArgs`'s `sources`). */
  sources: Record<string, string>;
  /** A folder for the measuring passes' scratch files. */
  dir: string;
  /**
   * Builds a one-segment speech track (`buildSpeechArgs` with the film's cut options) into `output`: the segment is
   * measured exactly as the speech track will play it.
   */
  buildArgs: (edl: Edl, output: string) => string[];
  signal?: AbortSignal;
}

function getSource(sources: Record<string, string>, clip: string, segmentId: string): string {
  const source = sources[clip];
  if (source === undefined) throw new Error(`Segment ${segmentId}: no audio for clip "${clip}" its level is matched to.`);
  return source;
}

function isUnresolvedLevel(level: EdlLevel | undefined): boolean {
  return level?.match !== undefined || (level?.gate !== undefined && level.gate.thresholdDb === undefined);
}

/**
 * The cut with every level's gate and match resolved. A gate without a threshold gets one read from the segment as the
 * speech track plays it (`findGateThreshold`), or is left off when no hit stands out; the floor is measured again
 * through the gate for the log. A match becomes a plain gain: the reference span's loudest short-term loudness is
 * measured, then the segment's own as the speech track plays it through its gate and limiter, and the gain is the
 * difference (plus the level's own `gainDb`), clamped to `SEGMENT_GAIN_DB_RANGE`; where the limiter takes some of a
 * raised gain back, the segment is measured again and the gain corrected, at most `MATCH_PASSES` passes. A silent
 * reference or segment keeps the level's own gain. The cut is returned as it is when no level needs resolving.
 */
export async function resolveSegmentLevels(edl: Edl, options: ResolveLevelsOptions): Promise<{ edl: Edl; matches: LevelMatchReport[]; gates: LevelGateReport[] }> {
  if (!edl.segments.some((segment) => isUnresolvedLevel(segment.level))) return { edl, matches: [], gates: [] };
  const matches: LevelMatchReport[] = [];
  const gates: LevelGateReport[] = [];
  const signal = options.signal === undefined ? {} : { signal: options.signal };
  const segments: EdlSegment[] = [];
  for (const segment of edl.segments) {
    if (!isUnresolvedLevel(segment.level)) {
      segments.push(segment);
      continue;
    }
    const file = join(options.dir, `level-${segment.id}.wav`);
    const play = async <T>(level: EdlLevel | undefined, read: () => Promise<T>): Promise<T> => {
      const played: EdlSegment = { ...segment };
      if (level === undefined) delete played.level;
      else played.level = level;
      const single: Edl = { ...edl, segments: [played] };
      delete single.overlays;
      delete single.captionRanges;
      try {
        await runFfmpeg(`Measuring ${segment.id}'s level`, options.buildArgs(single, file), { ...signal, output: file });
        return await read();
      } finally {
        rmSync(file, { force: true });
      }
    };
    let level = segment.level as EdlLevel;
    if (level.gate !== undefined && level.gate.thresholdDb === undefined) {
      const { reductionDb } = level.gate;
      const found = findGateThreshold(await play(undefined, () => measureSoundWindows(`Measuring ${segment.id}'s gate`, file, signal)));
      if (found.thresholdDb === null) {
        level = { ...level };
        delete level.gate;
        gates.push({ segment: segment.id, ...found, reductionDb, afterDb: null });
      } else {
        const gate = { reductionDb, thresholdDb: found.thresholdDb };
        const after = findGateThreshold(await play({ gainDb: 0, gate }, () => measureSoundWindows(`Measuring ${segment.id}'s gate`, file, signal)));
        level = { ...level, gate };
        gates.push({ segment: segment.id, ...found, reductionDb, afterDb: after.floorDb });
      }
    }
    if (level.match === undefined) {
      segments.push({ ...segment, level });
      continue;
    }
    const { match, gate } = level;
    const peakCeilingDb = level.peakCeilingDb ?? DEFAULT_MATCH_PEAK_CEILING;
    const keep = gate === undefined ? {} : { gate };
    const reference = await measureSoundLoudness(`Matching ${segment.id}'s level`, getSource(options.sources, match.clip, segment.id), { span: match, ...signal });
    const measure = (gainDb: number): Promise<SoundLoudness | null> => play({ gainDb, peakCeilingDb, ...keep }, () => measureSoundLoudness(`Measuring ${segment.id}'s level`, file, signal));
    const own = reference === null ? null : await measure(0);
    if (reference === null || own === null) {
      segments.push({ ...segment, level: { gainDb: level.gainDb, peakCeilingDb, ...keep } });
      continue;
    }
    const clamp = (value: number): number => roundTo(Math.min(SEGMENT_GAIN_DB_RANGE.max, Math.max(SEGMENT_GAIN_DB_RANGE.min, value)), 2);
    const aim = reference.shortTermMax + level.gainDb;
    let gainDb = clamp(aim - own.shortTermMax);
    let reached = own.shortTermMax + gainDb;
    for (let pass = 1; pass < MATCH_PASSES && gainDb > 0; pass++) {
      const measured = await measure(gainDb);
      if (measured === null) break;
      reached = measured.shortTermMax;
      if (Math.abs(aim - reached) <= MATCH_PRECISION) break;
      const next = clamp(gainDb + aim - reached);
      if (next === gainDb) break;
      gainDb = next;
    }
    matches.push({ segment: segment.id, reference: roundTo(reference.shortTermMax, 1), before: roundTo(own.shortTermMax, 1), after: roundTo(reached, 1), gainDb, peakCeilingDb });
    segments.push({ ...segment, level: { gainDb, peakCeilingDb, ...keep } });
  }
  return { edl: { ...edl, segments }, matches, gates };
}
