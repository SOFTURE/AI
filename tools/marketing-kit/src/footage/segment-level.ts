import { rmSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import type { Edl, EdlSegment } from "./edl.js";
import { FOOTAGE_SAMPLE_RATE } from "./normalize.js";
import { runFfmpeg, runProcess } from "./process.js";

/**
 * A segment's own sound level (`EdlSegment.level`): a gain in dB on everything the segment plays (its own sound, a
 * borrowed one and the layers under it), an optional peak limiter that tames loud transients (claps, jumps, a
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
  })
  .describe("The segment's own sound level: a gain, a peak limiter and a match to a reference span. Without it, the sound as it is.");

/** Whether a level changes nothing: no gain, no limiter, no match. */
export function isNeutralLevel(level: EdlLevel | undefined): boolean {
  return level === undefined || (level.gainDb === 0 && level.peakCeilingDb === undefined && level.match === undefined);
}

function roundTo(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale || 0;
}

/**
 * The ffmpeg filter of a resolved level: the gain, then (with a ceiling) a lookahead limiter at 4x the film's rate,
 * its delay compensated and no auto level, aimed `LIMITER_HEADROOM_DB` under the ceiling. Empty for a neutral level.
 * Throws for a level whose match was not resolved (`resolveSegmentLevels`).
 */
export function getLevelFilter(level: EdlLevel | undefined, segmentId: string): string {
  if (level === undefined) return "";
  if (level.match !== undefined) throw new Error(`Segment ${segmentId}: its level's match is not resolved; run resolveSegmentLevels before building the speech track.`);
  const parts: string[] = [];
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

/** A measuring pass (`ebur128` with true peak, nothing written) over `file`, or only over `span` of it. */
export function buildSoundLoudnessArgs(file: string, span?: { start: number; end: number }): string[] {
  const trim = span === undefined ? "" : `atrim=start=${String(span.start)}:end=${String(span.end)},asetpts=PTS-STARTPTS,`;
  return ["-hide_banner", "-nostats", "-v", "verbose", "-i", file, "-map", "0:a:0", "-vn", "-af", `${trim}aformat=sample_rates=${String(FOOTAGE_SAMPLE_RATE)}:channel_layouts=stereo,ebur128=peak=true:framelog=verbose`, "-f", "null", "-"];
}

/** Measures `file` (or `span` of it); null for silence. Throws naming `step` when ffmpeg fails. */
export async function measureSoundLoudness(step: string, file: string, options: { span?: { start: number; end: number }; signal?: AbortSignal } = {}): Promise<SoundLoudness | null> {
  const outcome = await runProcess({ command: "ffmpeg", args: buildSoundLoudnessArgs(file, options.span), ...(options.signal === undefined ? {} : { signal: options.signal }) });
  if (outcome.kind === "not-started") throw new Error(`${step}: ffmpeg could not start (${outcome.error}).`);
  if (outcome.code !== 0) throw new Error(`${step}: ffmpeg failed measuring ${file}: ${outcome.stderr.split("\n").slice(-3).join(" ").trim()}`);
  return readSoundLoudness(outcome.stderr);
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

/**
 * The cut with every level's match resolved to a plain gain: the reference span's loudest short-term loudness is
 * measured, then the segment's own as the speech track plays it through its limiter, and the gain is the difference
 * (plus the level's own `gainDb`), clamped to `SEGMENT_GAIN_DB_RANGE`; where the limiter takes some of a raised gain
 * back, the segment is measured again and the gain corrected, at most `MATCH_PASSES` passes. A silent reference or
 * segment keeps the level's own gain. The cut is returned as it is when no level has a match.
 */
export async function resolveSegmentLevels(edl: Edl, options: ResolveLevelsOptions): Promise<{ edl: Edl; matches: LevelMatchReport[] }> {
  if (!edl.segments.some((segment) => segment.level?.match !== undefined)) return { edl, matches: [] };
  const matches: LevelMatchReport[] = [];
  const signal = options.signal === undefined ? {} : { signal: options.signal };
  const segments: EdlSegment[] = [];
  for (const segment of edl.segments) {
    const { level } = segment;
    if (level?.match === undefined) {
      segments.push(segment);
      continue;
    }
    const { match } = level;
    const peakCeilingDb = level.peakCeilingDb ?? DEFAULT_MATCH_PEAK_CEILING;
    const reference = await measureSoundLoudness(`Matching ${segment.id}'s level`, getSource(options.sources, match.clip, segment.id), { span: match, ...signal });
    const file = join(options.dir, `level-${segment.id}.wav`);
    const measure = async (gainDb: number): Promise<SoundLoudness | null> => {
      const single: Edl = { ...edl, segments: [{ ...segment, level: { gainDb, peakCeilingDb } }] };
      delete single.overlays;
      delete single.captionRanges;
      try {
        await runFfmpeg(`Measuring ${segment.id}'s level`, options.buildArgs(single, file), { ...signal, output: file });
        return await measureSoundLoudness(`Measuring ${segment.id}'s level`, file, signal);
      } finally {
        rmSync(file, { force: true });
      }
    };
    const own = reference === null ? null : await measure(0);
    if (reference === null || own === null) {
      segments.push({ ...segment, level: { gainDb: level.gainDb, peakCeilingDb } });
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
    segments.push({ ...segment, level: { gainDb, peakCeilingDb } });
  }
  return { edl: { ...edl, segments }, matches };
}
