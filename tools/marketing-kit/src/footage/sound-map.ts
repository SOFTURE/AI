import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";

import { runFfmpeg } from "./process.js";
import { getBand, getFrameEnergies, getRunningMedian, toPowerDb } from "./sound-analysis.js";

/**
 * A sound's map: what a film cut to a piece of music (a trend's sound, a library track) can cut on. One ffmpeg pass
 * decodes the span to mono float PCM; the rest is plain TypeScript over the samples, no library and no paid call:
 * - onsets: where the sound's energy jumps (full band and the kick's low band), each placed on the sample where its
 *   attack crosses half its peak, so a click or a kick lands within a millisecond or two;
 * - the tempo: the onsets' strength autocorrelated over 60 to 190 BPM (leaning towards 120 against octave errors),
 *   then each beat tracked onto the nearest onset, so a track whose tempo wanders a little still gets its real hits;
 *   every fourth beat from the loudest phase is a downbeat;
 * - the drop: the largest rise of loudness from the two seconds before to the two after, placed on its strongest onset;
 * - the sections: the span split where the loudness changes by `SECTION_CHANGE_DB`, each `silence`, `quiet`, `build`,
 *   `drop` or `steady`; the strong hits; the silences.
 * Words (a spoken "no ... yes" of a trend, a lyric) come from a transcription the caller runs; `toSoundWords` places
 * them in the span's time and `describeSoundMap` reads the whole map in one short paragraph.
 */

/** The rate the map decodes at: enough for kicks, claps and hats, a quarter of the film's rate. */
export const SOUND_MAP_SAMPLE_RATE = 22_050;

/** The energy frame and its hop in samples: 23 ms frames every 5.8 ms. */
const FRAME_LENGTH = 512;
const HOP = 128;

/** The slowest and fastest tempo the map reads, in BPM. */
export const SOUND_MAP_TEMPO_RANGE = { min: 60, max: 190 } as const;

/** The tempo the autocorrelation leans towards, against doubled or halved readings. */
const PREFERRED_BPM = 120;

/** An onset rises at least this much (dB over two hops); quieter flickers are no onset. */
const MIN_ONSET_RISE_DB = 6;

/** A strong hit rises this much above the median onset, and at least `MIN_HIT_RISE_DB`. */
const HIT_OVER_MEDIAN_DB = 6;
const MIN_HIT_RISE_DB = 12;

/** The most strong hits a map lists (the strongest, in time order). */
export const MAX_SOUND_HITS = 32;

/** Two onsets closer than this are one. */
const MIN_ONSET_GAP_SECONDS = 0.05;

/** A beat is taken onto an onset this far from where the tempo expects it, at most (as a part of the beat). */
const BEAT_SNAP_SHARE = 0.15;

/** Loudness windows for the sections and the drop. */
const LOUDNESS_STEP_SECONDS = 0.25;
const DROP_REACH_SECONDS = 2;

/** The least rise of loudness that is a drop, and the least change that starts a new section. */
export const DROP_MIN_RISE_DB = 6;
export const SECTION_CHANGE_DB = 6;

/** Sections are at least this long. */
const MIN_SECTION_SECONDS = 2;

/** Below this level (dBFS) the sound is silent; a silence lasts at least `SOUND_MAP_MIN_SILENCE_SECONDS`. */
export const SOUND_MAP_SILENCE_DB = -50;
export const SOUND_MAP_MIN_SILENCE_SECONDS = 0.3;

/** A section this much under the loudest one is quiet. */
const QUIET_UNDER_DB = 12;

/** A section that grows this much from its first third to its last is a build. */
const BUILD_RISE_DB = 4;

/** The floor of a frame's energy, so silence stays finite and its flicker never reads as an onset. */
const FLOOR_DB = -80;

export type SoundSectionKind = "silence" | "quiet" | "build" | "drop" | "steady";

/** One beat in the span's time, in seconds; a downbeat starts a bar of four. */
export interface SoundBeat {
  time: number;
  isDownbeat: boolean;
}

export interface SoundSection {
  start: number;
  end: number;
  kind: SoundSectionKind;
  /** The section's loudness in dBFS (the mean power of its windows). */
  loudnessDb: number;
}

export interface SoundTempo {
  bpm: number;
  /** The time between two beats, in seconds. */
  beatSeconds: number;
  /** The share of beats that landed on an onset: 1 for a click track, low for a loose tempo. */
  confidence: number;
}

/** A transcribed word in the span's time. */
export interface SoundWord {
  text: string;
  start: number;
  end: number;
}

/** What a film cut to a sound can cut on, every time in seconds from the span's start. */
export interface SoundMap {
  seconds: number;
  /** Null when the sound has no steady pulse (fewer than four onsets, or none the tempo explains). */
  tempo: SoundTempo | null;
  beats: SoundBeat[];
  sections: SoundSection[];
  /** The largest rise of loudness, on its strongest onset; null when nothing rises `DROP_MIN_RISE_DB`. */
  drop: number | null;
  /** The strongest onsets (accents, the drop), in time order. */
  hits: number[];
  silences: { start: number; end: number }[];
}

interface Onset {
  time: number;
  /** The rise of energy in dB. */
  strength: number;
}

function r3(value: number): number {
  return Math.round(value * 1000) / 1000 || 0;
}

function r1(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}

/** Each frame's energy in dB, floored. */
function getFlooredEnergies(samples: Float64Array): Float64Array {
  const energies = getFrameEnergies(samples, FRAME_LENGTH, HOP);
  for (let index = 0; index < energies.length; index++) energies[index] = Math.max(FLOOR_DB, energies[index] as number);
  return energies;
}

/** The onset strength per frame: the positive rise over two hops of the full band and of the low band, the larger. */
function getOnsetStrength(full: Float64Array, low: Float64Array): Float64Array {
  const strength = new Float64Array(full.length);
  for (let index = 2; index < full.length; index++) {
    const fullRise = (full[index] as number) - (full[index - 2] as number);
    const lowRise = (low[index] as number) - (low[index - 2] as number);
    strength[index] = Math.max(0, fullRise, lowRise);
  }
  return strength;
}

/**
 * Where an attack near `approximate` starts: the samples are read in 1 ms blocks around it (40 ms before, 20 ms after),
 * the block with the highest peak found, and the attack walked back while the blocks stay over half that peak.
 */
function findAttack(mono: Float32Array, sampleRate: number, approximate: number): number {
  const block = Math.max(1, Math.round(sampleRate / 1000));
  const from = Math.max(0, Math.round((approximate - 0.04) * sampleRate));
  const to = Math.min(mono.length, Math.round((approximate + 0.02) * sampleRate));
  const peaks: number[] = [];
  for (let start = from; start < to; start += block) {
    let peak = 0;
    for (let index = start; index < Math.min(to, start + block); index++) peak = Math.max(peak, Math.abs(mono[index] as number));
    peaks.push(peak);
  }
  let top = 0;
  for (let index = 1; index < peaks.length; index++) if ((peaks[index] as number) > (peaks[top] as number)) top = index;
  const half = (peaks[top] as number) / 2;
  let first = top;
  while (first > 0 && (peaks[first - 1] as number) >= half) first -= 1;
  return (from + first * block) / sampleRate;
}

/** The onsets: local peaks of the strength over its running median, each placed on its attack. */
function findOnsets(mono: Float32Array, sampleRate: number, strength: Float64Array): Onset[] {
  const reach = Math.round((0.05 * sampleRate) / HOP);
  const median = getRunningMedian(strength, Math.round(sampleRate / HOP));
  const onsets: Onset[] = [];
  for (let index = 0; index < strength.length; index++) {
    const value = strength[index] as number;
    if (value < Math.max(MIN_ONSET_RISE_DB, (median[index] as number) + 3)) continue;
    let isPeak = true;
    for (let other = Math.max(0, index - reach); other <= Math.min(strength.length - 1, index + reach) && isPeak; other++) {
      const near = strength[other] as number;
      if (near > value || (near === value && other < index)) isPeak = false;
    }
    if (!isPeak) continue;
    // The rise over two hops ends with the frame's last hop: the new samples entered there.
    const time = findAttack(mono, sampleRate, (index * HOP + FRAME_LENGTH - HOP) / sampleRate);
    const last = onsets[onsets.length - 1];
    // A second rise within the gap is the same sound's (a click's ring, a kick's body): the first one stands.
    if (last !== undefined && time - last.time < MIN_ONSET_GAP_SECONDS) continue;
    onsets.push({ time, strength: value });
  }
  return onsets;
}

/** Each value replaced by the mean of the values within `reach` on each side. */
function smooth(values: Float64Array, reach: number): Float64Array {
  const sums = new Float64Array(values.length + 1);
  for (let index = 0; index < values.length; index++) sums[index + 1] = (sums[index] as number) + (values[index] as number);
  return values.map((_, index) => {
    const from = Math.max(0, index - reach);
    const to = Math.min(values.length, index + reach + 1);
    return ((sums[to] as number) - (sums[from] as number)) / (to - from);
  });
}

/** The beat's length in seconds from the strength's autocorrelation, leaning towards `PREFERRED_BPM`; null without a pulse. */
function findBeatSeconds(strength: Float64Array, sampleRate: number): number | null {
  const frameRate = sampleRate / HOP;
  let mean = 0;
  for (const value of strength) mean += value;
  mean /= Math.max(1, strength.length);
  // Smoothed over about 40 ms, so a beat played a little early or late still lines up with its neighbours.
  const centred = smooth(strength, Math.round((0.02 * sampleRate) / HOP)).map((value) => value - mean);
  const minLag = Math.floor((60 / SOUND_MAP_TEMPO_RANGE.max) * frameRate);
  const maxLag = Math.min(centred.length - 1, Math.ceil((60 / SOUND_MAP_TEMPO_RANGE.min) * frameRate));
  const scores: number[] = [];
  for (let lag = 0; lag <= maxLag + 1; lag++) {
    let sum = 0;
    for (let index = 0; index + lag < centred.length; index++) sum += (centred[index] as number) * (centred[index + lag] as number);
    scores.push(sum / Math.max(1, centred.length - lag));
  }
  // A sound shorter than the slowest beat has no tempo to read.
  if (maxLag < minLag) return null;
  let best = minLag;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const bpm = (60 * frameRate) / lag;
    const lean = Math.exp(-0.5 * (Math.log2(bpm / PREFERRED_BPM) / 0.9) ** 2);
    const score = (scores[lag] as number) * lean;
    if (score > bestScore) {
      best = lag;
      bestScore = score;
    }
  }
  // A parabola through the peak and its neighbours places the lag between frames.
  const before = scores[best - 1] as number;
  const at = scores[best] as number;
  const after = scores[best + 1] as number;
  // Leaning can pick a lag off the raw peak; the shift then stays within half a frame.
  const curve = Math.min(before - 2 * at + after, -1e-12);
  const shift = Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / curve));
  return (best + shift) / frameRate;
}

/** The onset nearest `time` within `reach`, or null. */
function findNearestOnset(onsets: readonly Onset[], time: number, reach: number): Onset | null {
  let low = 0;
  let high = onsets.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((onsets[middle] as Onset).time < time) low = middle + 1;
    else high = middle;
  }
  let nearest: Onset | null = null;
  for (const candidate of [onsets[low - 1], onsets[low]]) {
    if (candidate === undefined || Math.abs(candidate.time - time) > reach) continue;
    if (nearest === null || Math.abs(candidate.time - time) < Math.abs(nearest.time - time)) nearest = candidate;
  }
  return nearest;
}

/** The onset whose grid (every `beat` seconds both ways) meets the most onset strength: the beats' phase. */
function findAnchor(onsets: readonly Onset[], beat: number, seconds: number): Onset {
  const reach = beat * BEAT_SNAP_SHARE;
  let anchor = onsets[0] as Onset;
  let bestScore = -1;
  for (const candidate of onsets) {
    let score = 0;
    for (let time = candidate.time - Math.floor(candidate.time / beat) * beat; time < seconds; time += beat) score += findNearestOnset(onsets, time, reach)?.strength ?? 0;
    if (score > bestScore + 1e-9) {
      anchor = candidate;
      bestScore = score;
    }
  }
  return anchor;
}

/** A run of this many beats without an onset ends the tracking in that direction. */
const MAX_MISSED_BEATS = 4;

/**
 * The beats from the anchor both ways, each taken onto the nearest onset when one is near, else kept on the grid; the
 * tracking stops after `MAX_MISSED_BEATS` misses in a row and the grid beats past the last onset are dropped, so a
 * sound that starts late or stops early has no beats in its silence.
 */
function trackBeats(onsets: readonly Onset[], options: { anchor: Onset; beat: number; seconds: number }): { times: number[]; matched: number } {
  const { anchor, beat, seconds } = options;
  const reach = beat * BEAT_SNAP_SHARE;
  const times = [anchor.time];
  let matched = 1;
  for (const direction of [1, -1]) {
    let last = anchor.time;
    const found: { time: number; isOnset: boolean }[] = [];
    for (let missed = 0; missed < MAX_MISSED_BEATS; ) {
      const expected = last + direction * beat;
      if (expected < 0 || expected >= seconds) break;
      const onset = findNearestOnset(onsets, expected, reach);
      last = onset?.time ?? expected;
      missed = onset === null ? missed + 1 : 0;
      found.push({ time: last, isOnset: onset !== null });
    }
    while (found.length > 0 && found[found.length - 1]?.isOnset === false) found.pop();
    matched += found.filter((entry) => entry.isOnset).length;
    times.push(...found.map((entry) => entry.time));
  }
  times.sort((a, b) => a - b);
  return { times, matched };
}

/** The beat's length refined by a line through the tracked beats (their index against their time); `fallback` for one beat. */
export function fitBeatSeconds(times: readonly number[], fallback: number): number {
  const indexes = times.map((time) => Math.round((time - (times[0] as number)) / fallback));
  const count = times.length;
  const meanIndex = indexes.reduce((sum, value) => sum + value, 0) / count;
  const meanTime = times.reduce((sum, value) => sum + value, 0) / count;
  let covariance = 0;
  let variance = 0;
  for (let index = 0; index < count; index++) {
    covariance += ((indexes[index] as number) - meanIndex) * ((times[index] as number) - meanTime);
    variance += ((indexes[index] as number) - meanIndex) ** 2;
  }
  return variance === 0 ? fallback : covariance / variance;
}

/** The loudness (dB) just after a time: the loudest frame of the next 30 ms. */
function getLoudnessAt(energies: Float64Array, sampleRate: number, time: number): number {
  const first = Math.max(0, Math.floor((time * sampleRate - FRAME_LENGTH / 2) / HOP));
  const last = Math.min(energies.length - 1, first + Math.ceil((0.03 * sampleRate) / HOP));
  let loudest = FLOOR_DB;
  for (let index = first; index <= last; index++) loudest = Math.max(loudest, energies[index] as number);
  return loudest;
}

/** Each fourth beat is a downbeat, from the phase whose beats are loudest. */
function markDownbeats(times: readonly number[], loudnessAt: (time: number) => number): SoundBeat[] {
  let phase = 0;
  let loudest = Number.NEGATIVE_INFINITY;
  for (let candidate = 0; candidate < Math.min(4, times.length); candidate++) {
    let sum = 0;
    let count = 0;
    for (let index = candidate; index < times.length; index += 4) {
      sum += loudnessAt(times[index] as number);
      count += 1;
    }
    const mean = sum / count;
    if (mean > loudest + 1e-9) {
      phase = candidate;
      loudest = mean;
    }
  }
  return times.map((time, index) => ({ time: r3(time), isDownbeat: (index - phase) % 4 === 0 }));
}

function findTempo(input: { onsets: readonly Onset[]; strength: Float64Array; sampleRate: number; seconds: number; energies: Float64Array }): { tempo: SoundTempo | null; beats: SoundBeat[] } {
  const { onsets, sampleRate, seconds } = input;
  const guess = onsets.length < 4 ? null : findBeatSeconds(input.strength, sampleRate);
  if (guess === null) return { tempo: null, beats: [] };
  const anchor = findAnchor(onsets, guess, seconds);
  const first = trackBeats(onsets, { anchor, beat: guess, seconds });
  const beat = fitBeatSeconds(first.times, guess);
  const tracked = trackBeats(onsets, { anchor, beat, seconds });
  const confidence = tracked.matched / tracked.times.length;
  if (tracked.matched < 4) return { tempo: null, beats: [] };
  const beats = markDownbeats(tracked.times, (time) => getLoudnessAt(input.energies, sampleRate, time));
  return { tempo: { bpm: r1(60 / beat), beatSeconds: r3(beat), confidence: Math.round(confidence * 100) / 100 }, beats };
}

/** The loudness per `LOUDNESS_STEP_SECONDS` window in dBFS (floored). */
function getWindowLoudness(mono: Float32Array, sampleRate: number): number[] {
  const size = Math.round(LOUDNESS_STEP_SECONDS * sampleRate);
  const values: number[] = [];
  for (let start = 0; start < mono.length; start += size) {
    let sum = 0;
    const end = Math.min(mono.length, start + size);
    for (let index = start; index < end; index++) sum += (mono[index] as number) ** 2;
    values.push(Math.max(FLOOR_DB, toPowerDb(sum / Math.max(1, end - start))));
  }
  return values;
}

/** The mean power of windows `[from, to)` in dB. */
function getMeanLoudness(windows: readonly number[], from: number, to: number): number {
  let sum = 0;
  let count = 0;
  for (let index = Math.max(0, from); index < Math.min(windows.length, to); index++) {
    sum += 10 ** ((windows[index] as number) / 10);
    count += 1;
  }
  return Math.max(FLOOR_DB, toPowerDb(sum / Math.max(1, count)));
}

/** Each window edge's change of loudness: the two seconds after against the two before (one second at least on each side). */
function getLoudnessChanges(windows: readonly number[]): { index: number; change: number }[] {
  const reach = Math.round(DROP_REACH_SECONDS / LOUDNESS_STEP_SECONDS);
  const least = Math.round(1 / LOUDNESS_STEP_SECONDS);
  const changes: { index: number; change: number }[] = [];
  for (let index = least; index <= windows.length - least; index++) {
    changes.push({ index, change: getMeanLoudness(windows, index, index + reach) - getMeanLoudness(windows, index - reach, index) });
  }
  return changes;
}

/** The strongest onset within 0.3 s of `time`, or `time` itself. */
function placeOnOnset(onsets: readonly Onset[], time: number): number {
  let best: Onset | null = null;
  for (const onset of onsets) {
    if (Math.abs(onset.time - time) > 0.3) continue;
    if (best === null || onset.strength > best.strength) best = onset;
  }
  return best?.time ?? time;
}

function findSections(input: { windows: readonly number[]; onsets: readonly Onset[]; seconds: number }): { sections: SoundSection[]; drop: number | null } {
  const { windows, onsets, seconds } = input;
  const changes = getLoudnessChanges(windows);
  const rise = changes.reduce<{ index: number; change: number } | null>((best, entry) => (best === null || entry.change > best.change ? entry : best), null);
  const drop = rise === null || rise.change < DROP_MIN_RISE_DB ? null : r3(placeOnOnset(onsets, rise.index * LOUDNESS_STEP_SECONDS));
  const cuts: number[] = drop === null ? [] : [drop];
  const ranked = changes.filter((entry) => Math.abs(entry.change) >= SECTION_CHANGE_DB).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  for (const entry of ranked) {
    const time = r3(placeOnOnset(onsets, entry.index * LOUDNESS_STEP_SECONDS));
    if (time < MIN_SECTION_SECONDS || seconds - time < MIN_SECTION_SECONDS) continue;
    if (cuts.some((cut) => Math.abs(cut - time) < MIN_SECTION_SECONDS)) continue;
    cuts.push(time);
  }
  const edges = [0, ...cuts.filter((cut) => cut > 0 && cut < seconds).sort((a, b) => a - b), r3(seconds)];
  const spans = edges.slice(1).map((end, index) => ({ start: edges[index] as number, end }));
  // A section reads the windows wholly inside it (one at least), so a cut between windows takes none of its neighbour.
  const toWindows = (span: { start: number; end: number }): { from: number; to: number } => {
    const from = Math.min(windows.length - 1, Math.ceil(span.start / LOUDNESS_STEP_SECONDS - 1e-9));
    return { from, to: Math.max(from + 1, Math.floor(span.end / LOUDNESS_STEP_SECONDS + 1e-9)) };
  };
  const loudness = spans.map((span) => getMeanLoudness(windows, toWindows(span).from, toWindows(span).to));
  const loudest = Math.max(...loudness);
  const sections = spans.map((span, index): SoundSection => {
    const level = loudness[index] as number;
    const { from, to } = toWindows(span);
    const third = Math.max(1, Math.floor((to - from) / 3));
    const growth = getMeanLoudness(windows, to - third, to) - getMeanLoudness(windows, from, from + third);
    let kind: SoundSectionKind = "steady";
    if (level < SOUND_MAP_SILENCE_DB) kind = "silence";
    else if (drop !== null && span.start === drop) kind = "drop";
    else if (growth >= BUILD_RISE_DB) kind = "build";
    else if (level < loudest - QUIET_UNDER_DB) kind = "quiet";
    return { start: span.start, end: span.end, kind, loudnessDb: r1(level) };
  });
  return { sections, drop };
}

/** The stretches of at least `SOUND_MAP_MIN_SILENCE_SECONDS` under `SOUND_MAP_SILENCE_DB`. */
function findSilences(energies: Float64Array, sampleRate: number, seconds: number): { start: number; end: number }[] {
  const silences: { start: number; end: number }[] = [];
  let from: number | null = null;
  const close = (index: number): void => {
    if (from === null) return;
    const start = from === 0 ? 0 : (from * HOP + FRAME_LENGTH / 2) / sampleRate;
    const end = index >= energies.length ? seconds : Math.min(seconds, (index * HOP + FRAME_LENGTH / 2) / sampleRate);
    if (end - start >= SOUND_MAP_MIN_SILENCE_SECONDS) silences.push({ start: r3(start), end: r3(end) });
    from = null;
  };
  for (let index = 0; index < energies.length; index++) {
    if ((energies[index] as number) < SOUND_MAP_SILENCE_DB) from ??= index;
    else close(index);
  }
  close(energies.length);
  return silences;
}

/** The strongest onsets: over the median onset by `HIT_OVER_MEDIAN_DB` and at least `MIN_HIT_RISE_DB`, plus the drop. */
function findHits(onsets: readonly Onset[], drop: number | null): number[] {
  const sorted = onsets.map((onset) => onset.strength).sort((a, b) => a - b);
  const median = sorted.length === 0 ? 0 : (sorted[sorted.length >> 1] as number);
  const strong = onsets.filter((onset) => onset.strength >= Math.max(MIN_HIT_RISE_DB, median + HIT_OVER_MEDIAN_DB));
  const kept = [...strong].sort((a, b) => b.strength - a.strength).slice(0, MAX_SOUND_HITS).map((onset) => r3(onset.time));
  if (drop !== null && !kept.includes(drop)) kept.push(drop);
  return kept.sort((a, b) => a - b);
}

/** The map of mono samples (any rate; `SOUND_MAP_SAMPLE_RATE` as the decode writes them). */
export function mapSoundSamples(mono: Float32Array, sampleRate: number = SOUND_MAP_SAMPLE_RATE): SoundMap {
  if (mono.length === 0) return { seconds: 0, tempo: null, beats: [], sections: [], drop: null, hits: [], silences: [] };
  const seconds = r3(mono.length / sampleRate);
  const samples = Float64Array.from(mono);
  const energies = getFlooredEnergies(samples);
  const lowEnergies = getFlooredEnergies(getBand({ mono, sampleRate, lowHz: 30, highHz: 150 }));
  const strength = getOnsetStrength(energies, lowEnergies);
  const onsets = findOnsets(mono, sampleRate, strength);
  const { tempo, beats } = findTempo({ onsets, strength, sampleRate, seconds, energies });
  const { sections, drop } = findSections({ windows: getWindowLoudness(mono, sampleRate), onsets, seconds });
  return { seconds, tempo, beats, sections, drop, hits: findHits(onsets, drop), silences: findSilences(energies, sampleRate, seconds) };
}

/** The span of a file the map reads: `start` and `end` in the file's seconds. */
export interface SoundMapSpan {
  start: number;
  end: number;
}

/** The ffmpeg arguments that decode the span of `file` to mono float PCM at `SOUND_MAP_SAMPLE_RATE` in `output`. */
export function buildSoundMapArgs(file: string, span: SoundMapSpan, output: string): string[] {
  return ["-v", "error", "-y", "-ss", String(span.start), "-t", String(r3(span.end - span.start)), "-i", file, "-vn", "-ac", "1", "-ar", String(SOUND_MAP_SAMPLE_RATE), "-f", "f32le", "-c:a", "pcm_f32le", output];
}

/** Raw little-endian float32 bytes as samples. */
export function readMonoFloats(bytes: Buffer): Float32Array {
  const samples = new Float32Array(Math.floor(bytes.length / 4));
  for (let index = 0; index < samples.length; index++) samples[index] = bytes.readFloatLE(index * 4);
  return samples;
}

export interface MapSoundOptions {
  /** The part of the file the map reads; times in the map count from its start. */
  span: SoundMapSpan;
  /** A folder the decode may write in; its file is removed after. */
  workDir: string;
  signal?: AbortSignal;
  /** Runs ffmpeg; `runFfmpeg` by default (tests pass a fake). */
  run?: typeof runFfmpeg;
}

let mapCount = 0;

/** The map of a span of an audio or video file's sound. Throws naming the step when ffmpeg fails. */
export async function mapSoundFile(file: string, options: MapSoundOptions): Promise<SoundMap> {
  mapCount += 1;
  const output = join(options.workDir, `sound-map-${String(process.pid)}-${String(mapCount)}.f32`);
  const run = options.run ?? runFfmpeg;
  try {
    await run("decode the sound for its map", buildSoundMapArgs(file, options.span, output), { output, ...(options.signal === undefined ? {} : { signal: options.signal }) });
    return mapSoundSamples(readMonoFloats(await readFile(output)));
  } finally {
    await rm(output, { force: true });
  }
}

/** Words from a transcription of the whole file, in the span's time: the words inside it (a word cut by an edge keeps its part). */
export function toSoundWords(words: readonly SoundWord[], span: SoundMapSpan): SoundWord[] {
  return words
    .filter((word) => word.end > span.start && word.start < span.end && word.text.trim() !== "")
    .map((word) => ({ text: word.text.trim(), start: r3(Math.max(0, word.start - span.start)), end: r3(Math.min(span.end, word.end) - span.start) }));
}

function formatSeconds(value: number): string {
  return `${String(r1(value))} s`;
}

/** A word as a marker's name: trimmed of the punctuation around it. */
function getWordLabel(text: string): string {
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") || text;
}

/**
 * The map (and its words) in a short paragraph to read in a chat, e.g. "9.1 s. Sections: 0.0-3.8 s quiet, 3.8-9.1 s
 * drop. Drop at 3.8 s. 120 BPM, a beat every 0.5 s from 3.8 s (downbeats every 2 s). Words: "no" at 1.2 s, "yes" at
 * 3.8 s."
 */
export function describeSoundMap(map: SoundMap, words: readonly SoundWord[] = []): string {
  const parts = [`${formatSeconds(map.seconds)}.`];
  parts.push(`Sections: ${map.sections.map((section) => `${String(r1(section.start).toFixed(1))}-${String(r1(section.end).toFixed(1))} s ${section.kind}`).join(", ")}.`);
  if (map.drop !== null) parts.push(`Drop at ${formatSeconds(map.drop)}.`);
  if (map.tempo === null) parts.push("No steady beat.");
  else {
    const first = map.beats[0] as SoundBeat;
    const loose = map.tempo.confidence < 0.5 ? " (loose: cut on the hits and words rather than every beat)" : "";
    parts.push(`${String(Math.round(map.tempo.bpm))} BPM, a beat every ${String(map.tempo.beatSeconds)} s from ${formatSeconds(first.time)} (downbeats every ${String(r3(map.tempo.beatSeconds * 4))} s)${loose}.`);
  }
  if (map.hits.length > 0) parts.push(`Hits at ${map.hits.slice(0, 8).map((hit) => String(r1(hit))).join(", ")} s${map.hits.length > 8 ? ` and ${String(map.hits.length - 8)} more` : ""}.`);
  if (map.silences.length > 0) parts.push(`Silent ${map.silences.map((silence) => `${String(r1(silence.start))}-${String(r1(silence.end))} s`).join(", ")}.`);
  if (words.length > 0) parts.push(`Words: ${words.map((word) => `"${getWordLabel(word.text)}" at ${formatSeconds(word.start)}`).join(", ")}.`);
  return parts.join(" ");
}
