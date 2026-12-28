import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, SOUND_PITCHES, type FootageClip, type SoundPitch } from "./film.js";
import { runFfmpeg, runProcess } from "./process.js";
import { readFfmpegListing } from "./ffmpeg-listing.js";
import type { TimedWord } from "../voice/voiceover.js";

/**
 * A clip's tempo: how much faster (above 1) or slower (below 1) its picture and sound play, the pitch kept. Any clip
 * may take one (someone talking slowly, b-roll, a recording, a sound): the normalize step stretches the clip's picture
 * (`setpts`, the frame rate kept) and its sound (`CLIP_TEMPO_STRETCH`, the voice kept as it was), and from there the
 * clip's own seconds are played seconds. A word at source second `s` plays at
 * `s / tempo` (the stretch is linear), so words and ranges are scaled, never transcribed again. Tempo 1 (or none)
 * changes nothing: the same arguments, stamps and cache keys as before tempo existed.
 */

export { MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, SOUND_PITCHES, type SoundPitch };

/** How the sound is stretched with its pitch kept: `rubberband` (a phase vocoder) or `atempo` (WSOLA, always in ffmpeg). */
export type TempoStretch = "rubberband" | "atempo";

/**
 * How a clip's sound is stretched (`FootageClip.tempo`): always `atempo`. A clip's sound is mostly speech, and WSOLA
 * keeps a voice as it was. Measured on three recorded voices (stereo, as a phone records) at 1.1 and 1.25: with
 * `atempo` the downmixed long-term spectrum stays within 0.2 to 0.4 dB (RMS over third-octave bands) of the source,
 * the second formant within 1 % and the channels as correlated as recorded; with `rubberband` (each channel stretched
 * apart, the ffmpeg filter's default) it moved 1.5 to 2.3 dB (peaks 5 to 7.6 dB), the second formant 4 to 9 % lower
 * and the harmonics-to-noise ratio 1 to 3 dB lower: a duller, hollow, different voice. Sounds (music, sound effects)
 * keep `findTempoStretch`.
 */
export const CLIP_TEMPO_STRETCH: TempoStretch = "atempo";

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

/**
 * The sound's filter at `tempo`, the pitch kept. `rubberband` stretches the channels together, so a stereo sound keeps
 * its channels in phase (stretched apart, their downmix moved by up to 2.3 dB RMS, `CLIP_TEMPO_STRETCH`); its pitch
 * stays 1, so no formant option is needed (`formant=preserved` only acts on a pitch shift).
 */
export function getTempoAudioFilter(tempo: number, stretch: TempoStretch): string {
  return stretch === "rubberband" ? `rubberband=tempo=${String(tempo)}:channels=together` : `atempo=${String(tempo)}`;
}

/** The sample rate a `follow` speed change resamples to: the footage films' (`FOOTAGE_SAMPLE_RATE`). */
export const FOLLOW_SAMPLE_RATE = 48_000;

/** A sound's tempo and how it treats the pitch: what a sound effect or the music takes. */
export interface SoundSpeed {
  tempo: number;
  /** Absent: `keep`. */
  pitch?: SoundPitch;
}

/**
 * The filter that plays a sound at `tempo`: with `keep` the stretch (`getTempoAudioFilter`), with `follow` a resample
 * at `tempo` times the rate, read back at the rate (`asetrate`), so the speed and the pitch move together. Null at tempo
 * 1, so a sound without a tempo keeps its filters exactly as before.
 */
export function getSoundTempoFilter(sound: SoundSpeed, stretch: TempoStretch): string | null {
  if (!isTempoChanged(sound.tempo)) return null;
  if (sound.pitch !== "follow") return getTempoAudioFilter(sound.tempo, stretch);
  return `aresample=${String(FOLLOW_SAMPLE_RATE)},asetrate=${String(Math.round(FOLLOW_SAMPLE_RATE * sound.tempo))},aresample=${String(FOLLOW_SAMPLE_RATE)}`;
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

/** A music's or a cue's tempo and pitch as a `SoundSpeed`; undefined when it plays as it is (no tempo, or 1). */
export function getSoundTempo(sound: { tempo?: number; pitch?: SoundPitch }): SoundSpeed | undefined {
  if (sound.tempo === undefined || !isTempoChanged(sound.tempo)) return undefined;
  return { tempo: sound.tempo, ...(sound.pitch === undefined ? {} : { pitch: sound.pitch }) };
}

/** The stretch for these sounds: ffmpeg is asked (`findTempoStretch`) only when one of them has a tempo, else `atempo`. */
export function findSoundStretch(sounds: readonly { tempo?: number }[]): Promise<TempoStretch> {
  return sounds.some((sound) => sound.tempo !== undefined && isTempoChanged(sound.tempo)) ? findTempoStretch() : Promise.resolve("atempo");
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
  /** Absent: `keep`, the pitch kept; `follow` moves it with the speed (the sound at `FOLLOW_SAMPLE_RATE`). */
  pitch?: SoundPitch;
}

/**
 * ffmpeg's arguments to stretch a sound to `tempo`, sample rate and channels kept (`follow`: at `FOLLOW_SAMPLE_RATE`);
 * pure, so they are tested without ffmpeg.
 */
export function buildStretchAudioArgs(input: StretchAudioInput): string[] {
  const problem = findTempoProblem(input.tempo);
  if (problem !== null) throw new Error(`Stretching ${input.input}: ${problem}.`);
  const extension = input.output.toLowerCase().split(".").pop();
  const codec = extension === "wav" ? ["-c:a", "pcm_f32le"] : extension === "flac" ? ["-c:a", "flac"] : ["-c:a", "libmp3lame", "-q:a", "2"];
  return ["-v", "error", "-y", "-i", input.input, "-vn", "-af", input.pitch === "follow" ? (getSoundTempoFilter({ tempo: input.tempo, pitch: "follow" }, input.stretch) ?? "anull") : getTempoAudioFilter(input.tempo, input.stretch), ...codec, input.output];
}

/**
 * Writes `input` stretched to `tempo` at `output` (any sound: speech, a voice track, a sound effect), the pitch kept
 * unless `pitch` is `follow`; `stretch` defaults to what this machine's ffmpeg can do (`findTempoStretch`). Throws naming the input when ffmpeg fails.
 */
export async function stretchAudio(input: Omit<StretchAudioInput, "stretch"> & { stretch?: TempoStretch; signal?: AbortSignal }): Promise<void> {
  const stretch = input.stretch ?? (await findTempoStretch());
  mkdirSync(dirname(input.output), { recursive: true });
  const args = buildStretchAudioArgs({ input: input.input, output: input.output, tempo: input.tempo, stretch, ...(input.pitch === undefined ? {} : { pitch: input.pitch }) });
  await runFfmpeg(`Stretching ${input.input} to tempo ${String(input.tempo)}`, args, { output: input.output, ...(input.signal === undefined ? {} : { signal: input.signal }) });
}
