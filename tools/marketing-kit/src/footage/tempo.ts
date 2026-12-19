import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, type FootageClip } from "./film.js";
import { runFfmpeg, runProcess } from "./process.js";
import { readFfmpegListing } from "./ffmpeg-listing.js";
import type { TimedWord } from "../voice/voiceover.js";

/**
 * A clip's tempo: how much faster (above 1) or slower (below 1) its picture and sound play, the pitch kept. Any clip
 * may take one (someone talking slowly, b-roll, a recording, a sound): the normalize step stretches the clip's picture
 * (`setpts`, the frame rate kept) and its sound (`rubberband` with the pitch and formants kept, `atempo` where ffmpeg
 * has no `rubberband`), and from there the clip's own seconds are played seconds. A word at source second `s` plays at
 * `s / tempo` (the stretch is linear), so words and ranges are scaled, never transcribed again. Tempo 1 (or none)
 * changes nothing: the same arguments, stamps and cache keys as before tempo existed.
 */

export { MAX_CLIP_TEMPO, MIN_CLIP_TEMPO };

/** How the sound is stretched: `rubberband` (pitch and formants kept, the better sound) or `atempo` (always in ffmpeg). */
export type TempoStretch = "rubberband" | "atempo";

/** The clip's tempo; 1 when it sets none. */
export function getClipTempo(clip: Pick<FootageClip, "tempo">): number {
  return clip.tempo ?? 1;
}

/** Whether a tempo changes the clip's speed at all. */
export function isTempoChanged(tempo: number): boolean {
  return tempo !== 1;
}

/** A tempo's problem, or null when it is a finite number from `MIN_CLIP_TEMPO` to `MAX_CLIP_TEMPO`. */
export function findTempoProblem(tempo: number): string | null {
  if (!Number.isFinite(tempo) || tempo < MIN_CLIP_TEMPO || tempo > MAX_CLIP_TEMPO) return `tempo must be from ${String(MIN_CLIP_TEMPO)} to ${String(MAX_CLIP_TEMPO)}, got ${String(tempo)}`;
  return null;
}

/** Seconds of the source as seconds played at `tempo`, to the millisecond. */
export function toPlayedSeconds(seconds: number, tempo: number): number {
  if (!isTempoChanged(tempo)) return seconds;
  return Math.round((seconds / tempo) * 1000) / 1000;
}

/** Timed words of the source in played seconds at `tempo`; the same array at tempo 1. */
export function scaleTimedWords<T extends Pick<TimedWord, "start" | "end">>(words: readonly T[], tempo: number): T[] {
  if (!isTempoChanged(tempo)) return [...words];
  return words.map((word) => ({ ...word, start: toPlayedSeconds(word.start, tempo), end: toPlayedSeconds(word.end, tempo) }));
}

/** A range of the source (`start` to `end` seconds) in played seconds at `tempo`. */
export function scaleTimeRange<T extends { start: number; end: number }>(range: T, tempo: number): T {
  if (!isTempoChanged(tempo)) return range;
  return { ...range, start: toPlayedSeconds(range.start, tempo), end: toPlayedSeconds(range.end, tempo) };
}

/** The picture's filter stage at `tempo` (before the frame rate is set, so the stretched picture keeps 30 fps); none at 1. */
export function getTempoVideoStages(tempo: number): string[] {
  return isTempoChanged(tempo) ? [`setpts=(PTS-STARTPTS)/${String(tempo)}`] : [];
}

/** The sound's filter at `tempo`: `rubberband` keeps the pitch and the formants, `atempo` keeps the pitch. */
export function getTempoAudioFilter(tempo: number, stretch: TempoStretch): string {
  return stretch === "rubberband" ? `rubberband=tempo=${String(tempo)}:formant=preserved` : `atempo=${String(tempo)}`;
}

let cachedStretch: Promise<TempoStretch> | null = null;

/**
 * The stretch this machine's ffmpeg can do: `rubberband` when its filters list it (Debian's and Homebrew's ffmpeg are
 * built with librubberband), else `atempo`. Asked once per process.
 */
export function findTempoStretch(): Promise<TempoStretch> {
  cachedStretch ??= runProcess({ command: "ffmpeg", args: ["-hide_banner", "-filters"] }).then((result) =>
    result.kind === "exited" && result.code === 0 && readFfmpegListing(result.stdout).has("rubberband") ? "rubberband" : "atempo",
  );
  return cachedStretch;
}

/** Forgets the stretch `findTempoStretch` found; for tests. */
export function resetTempoStretch(): void {
  cachedStretch = null;
}

export interface StretchAudioInput {
  /** Any sound ffmpeg reads: a clip's speech, a voice track, a sound effect. */
  input: string;
  /** A WAV (32-bit float, nothing lost between stages), FLAC or MP3 by its extension. */
  output: string;
  tempo: number;
  stretch: TempoStretch;
}

/** ffmpeg's arguments to stretch a sound to `tempo`, sample rate and channels kept; pure, so they are tested without ffmpeg. */
export function buildStretchAudioArgs(input: StretchAudioInput): string[] {
  const problem = findTempoProblem(input.tempo);
  if (problem !== null) throw new Error(`Stretching ${input.input}: ${problem}.`);
  const extension = input.output.toLowerCase().split(".").pop();
  const codec = extension === "wav" ? ["-c:a", "pcm_f32le"] : extension === "flac" ? ["-c:a", "flac"] : ["-c:a", "libmp3lame", "-q:a", "2"];
  return ["-v", "error", "-y", "-i", input.input, "-vn", "-af", getTempoAudioFilter(input.tempo, input.stretch), ...codec, input.output];
}

/**
 * Writes `input` stretched to `tempo` at `output` (any sound: speech, a voice track, a sound effect), the pitch kept;
 * `stretch` defaults to what this machine's ffmpeg can do (`findTempoStretch`). Throws naming the input when ffmpeg fails.
 */
export async function stretchAudio(input: Omit<StretchAudioInput, "stretch"> & { stretch?: TempoStretch; signal?: AbortSignal }): Promise<void> {
  const stretch = input.stretch ?? (await findTempoStretch());
  mkdirSync(dirname(input.output), { recursive: true });
  const args = buildStretchAudioArgs({ input: input.input, output: input.output, tempo: input.tempo, stretch });
  await runFfmpeg(`Stretching ${input.input} to tempo ${String(input.tempo)}`, args, { output: input.output, ...(input.signal === undefined ? {} : { signal: input.signal }) });
}
