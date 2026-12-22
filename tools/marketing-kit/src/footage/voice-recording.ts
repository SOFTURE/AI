import { z } from "zod";

import { DEFAULT_LOUDNESS, readLoudnessMeasurement } from "./loudness.js";
import { AUDIO_CONTAINERS, getInputGuardArgs, runFfprobe } from "./probe.js";
import { runProcess } from "./process.js";

/**
 * An audio recording read on its own: a voiceover an owner records on a phone or a laptop (Voice Memos `.m4a`, a
 * browser's `MediaRecorder` `.webm` or `.mp4`, `.wav`, `.mp3`, `.caf`), before anything is cut to it. `readRecordingProbe`
 * reads ffprobe's JSON (the stream facts); `measureAudioQuality` decodes the sound once and measures its loudness (EBU
 * R128), its peaks, the windows that touch full scale and a noise floor estimate; `findAudioWarnings` turns that into
 * what a person should hear about before the recording is used. `inspectRecordingFile` runs all three. A file with a
 * picture (a video) is refused: it is not a recording.
 */

export interface RecordingProbe {
  /** Seconds; null when the container does not say (a browser's live WebM): `inspectRecordingFile` then takes the decoded length. */
  duration: number | null;
  sampleRate: number;
  channels: number;
  /** `mono`, `stereo`, … when ffprobe names it. */
  channelLayout: string | null;
  codec: string;
  /** ffprobe's `format_name` (`mov,mp4,m4a,3gp,3g2,mj2`, `matroska,webm`, `wav`, `mp3`, `caf`). */
  container: string | null;
  /** Bits a second of the audio stream (or the file), when known. */
  bitRate: number | null;
  /** A real video stream (not an album cover): the file is a video, not a recording. */
  hasPicture: boolean;
}

export type RecordingProbeError = "unreadable" | "no_audio" | "has_picture" | "no_duration";

export type RecordingProbeResult = { ok: true; probe: RecordingProbe } | { ok: false; reason: RecordingProbeError; error: string };

const streamSchema = z.looseObject({
  codec_type: z.string().optional(),
  codec_name: z.string().optional(),
  sample_rate: z.string().optional(),
  channels: z.number().optional(),
  channel_layout: z.string().optional(),
  duration: z.string().optional(),
  bit_rate: z.string().optional(),
  disposition: z.looseObject({ attached_pic: z.number().optional() }).optional(),
});

const probeSchema = z.looseObject({
  streams: z.array(streamSchema).default([]),
  format: z.looseObject({ duration: z.string().optional(), format_name: z.string().optional(), bit_rate: z.string().optional() }).optional(),
});

/** A positive finite number from ffprobe's text, else null (`N/A`, missing, zero). */
function readPositive(text: string | undefined): number | null {
  const value = Number(text);
  return text !== undefined && Number.isFinite(value) && value > 0 ? value : null;
}

/** ffprobe's JSON (`-show_streams -show_format -of json`) read as an audio recording; an error names what is wrong. */
export function readRecordingProbe(json: unknown): RecordingProbeResult {
  const parsed = probeSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "unreadable", error: "ffprobe printed an unexpected shape" };
  const { streams, format } = parsed.data;
  const hasPicture = streams.some((stream) => stream.codec_type === "video" && stream.disposition?.attached_pic !== 1);
  if (hasPicture) return { ok: false, reason: "has_picture", error: "the file has a video stream: it is a video, not an audio recording" };
  const audio = streams.find((stream) => stream.codec_type === "audio");
  const sampleRate = readPositive(audio?.sample_rate);
  if (audio === undefined || sampleRate === null) return { ok: false, reason: "no_audio", error: "no audio stream" };
  return {
    ok: true,
    probe: {
      duration: readPositive(format?.duration) ?? readPositive(audio.duration),
      sampleRate,
      channels: audio.channels ?? 1,
      channelLayout: audio.channel_layout ?? null,
      codec: audio.codec_name ?? "unknown",
      container: format?.format_name ?? null,
      bitRate: readPositive(audio.bit_rate) ?? readPositive(format?.bit_rate),
      hasPicture: false,
    },
  };
}

/** Each measured window of the sound, in seconds: short enough to find the pauses between words. */
export const AUDIO_WINDOW_SECONDS = 0.05;

/** The rate the measurement runs at, so a window is a whole number of samples whatever the file's rate. */
const MEASURE_SAMPLE_RATE = 48_000;

/** A window's peak at or above this (dBFS) touches full scale: clipped, or as near as a person hears. */
export const CLIPPED_PEAK_DBFS = -0.1;

/** Windows quieter than this are digital silence; they count at this level in the noise floor. */
const SILENCE_FLOOR_DBFS = -120;

export interface AudioQuality {
  /** Integrated loudness (EBU R128, LUFS); null for silence. */
  loudnessLufs: number | null;
  /** True peak (dBTP); null for silence. */
  truePeakDbtp: number | null;
  /** The loudest sample (dBFS); null for silence. */
  peakDbfs: number | null;
  /** The noise floor estimate: the 10th percentile of the windows' RMS level (dBFS), the room between the words. */
  noiseFloorDbfs: number | null;
  /** The speech level estimate: the 95th percentile of the windows' RMS level (dBFS). */
  speechLevelDbfs: number | null;
  /** Seconds of windows that touch full scale (`CLIPPED_PEAK_DBFS`). */
  clippedSeconds: number;
  /** Seconds decoded. */
  measuredSeconds: number;
}

/** The measurement pass: the input read only as one of `AUDIO_CONTAINERS`, 50 ms windows with their peak and RMS printed, then the loudness of the whole. */
export function buildAudioQualityArgs(input: string): string[] {
  const windows = [
    `aresample=${String(MEASURE_SAMPLE_RATE)}`,
    `asetnsamples=n=${String(Math.round(MEASURE_SAMPLE_RATE * AUDIO_WINDOW_SECONDS))}:p=0`,
    "astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=Peak_level+RMS_level",
    "ametadata=mode=print",
    `loudnorm=I=${String(DEFAULT_LOUDNESS.target)}:TP=${String(DEFAULT_LOUDNESS.truePeak)}:print_format=json`,
  ];
  return ["-hide_banner", "-nostats", ...getInputGuardArgs(AUDIO_CONTAINERS), "-i", input, "-vn", "-sn", "-dn", "-af", windows.join(","), "-f", "null", "-"];
}

/** A level as ffmpeg prints it: `-inf` (silence) reads as -Infinity; anything else that is not a number as null. */
function readLevel(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "-inf") return -Infinity;
  const value = Number(trimmed);
  return trimmed !== "" && Number.isFinite(value) ? value : null;
}

/** The value at `share` (0 to 1) of sorted levels. */
function getPercentile(sorted: readonly number[], share: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round(share * (sorted.length - 1))));
  // The index is inside a non-empty list.
  return sorted[index] as number;
}

/** Rounds to a tenth, the precision a level is worth saying at. */
function roundTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/** How many of ffmpeg's last lines can hold the loudness block (it prints about a dozen). */
const LOUDNESS_TAIL_LINES = 40;

export interface AudioQualityReader {
  /** One line of the measurement pass's stderr. */
  push: (line: string) => void;
  /** The quality once the pass ended; null when ffmpeg printed no loudness measurement. */
  finish: () => AudioQuality | null;
}

const ASTATS_PREFIX = "lavfi.astats.Overall.";

/**
 * The overall level a metadata line prints (`lavfi.astats.Overall.RMS_level=-21.3`), or null for any other line. Read
 * with string search, not a regular expression, so a long line of ffmpeg output costs linear time.
 */
function readAstatsLevel(line: string): { readonly name: "Peak_level" | "RMS_level"; readonly value: string } | null {
  const start = line.indexOf(ASTATS_PREFIX);
  if (start === -1) return null;
  const rest = line.slice(start + ASTATS_PREFIX.length);
  const equals = rest.indexOf("=");
  if (equals === -1) return null;
  const name = rest.slice(0, equals);
  if (name !== "Peak_level" && name !== "RMS_level") return null;
  return { name, value: rest.slice(equals + 1) };
}

/**
 * Reads the measurement pass's stderr line by line, so a long recording's thousands of windows are never held as
 * text: each window adds its levels, the last lines are kept for the loudness block.
 */
export function createAudioQualityReader(): AudioQualityReader {
  const rmsLevels: number[] = [];
  let peak = -Infinity;
  let clippedWindows = 0;
  let lastTime = 0;
  let tail: string[] = [];
  return {
    push(line) {
      const time = /pts_time:(\S+)/.exec(line);
      if (time !== null) {
        lastTime = Math.max(lastTime, readLevel(time[1] as string) ?? 0);
        return;
      }
      const level = readAstatsLevel(line);
      if (level === null) {
        tail = [...tail.slice(1 - LOUDNESS_TAIL_LINES), line];
        return;
      }
      const value = readLevel(level.value);
      if (value === null) return;
      if (level.name === "RMS_level") {
        rmsLevels.push(Math.max(value, SILENCE_FLOOR_DBFS));
        return;
      }
      peak = Math.max(peak, value);
      if (value >= CLIPPED_PEAK_DBFS) clippedWindows += 1;
    },
    finish() {
      const measurement = readLoudnessMeasurement(tail.join("\n"));
      if (measurement === null) return null;
      const isSilent = !Number.isFinite(measurement.inputI);
      const sorted = [...rmsLevels].sort((a, b) => a - b);
      const hasWindows = sorted.length > 0;
      return {
        loudnessLufs: isSilent ? null : roundTenth(measurement.inputI),
        truePeakDbtp: isSilent || !Number.isFinite(measurement.inputTp) ? null : roundTenth(measurement.inputTp),
        peakDbfs: Number.isFinite(peak) ? roundTenth(peak) : null,
        noiseFloorDbfs: hasWindows ? roundTenth(getPercentile(sorted, 0.1)) : null,
        speechLevelDbfs: hasWindows ? roundTenth(getPercentile(sorted, 0.95)) : null,
        clippedSeconds: roundTenth(clippedWindows * AUDIO_WINDOW_SECONDS),
        measuredSeconds: hasWindows ? roundTenth(lastTime + AUDIO_WINDOW_SECONDS) : 0,
      };
    },
  };
}

/** The quality of a whole stderr at once (tests, a caller that already has it). */
export function readAudioQuality(stderr: string): AudioQuality | null {
  const reader = createAudioQualityReader();
  for (const line of stderr.split(/\r?\n|\r/)) reader.push(line);
  return reader.finish();
}

export type AudioQualityResult = { ok: true; quality: AudioQuality } | { ok: false; error: string };

/** Decodes the file once and measures it; an error names the file. Rejects only on abort. */
export async function measureAudioQuality(path: string, options: { signal?: AbortSignal } = {}): Promise<AudioQualityResult> {
  const reader = createAudioQualityReader();
  const run = await runProcess({ command: "ffmpeg", args: buildAudioQualityArgs(path), onStderrLine: reader.push, ...(options.signal === undefined ? {} : { signal: options.signal }) });
  if (run.kind === "not-started") return { ok: false, error: `ffmpeg did not start for ${path}: ${run.error}` };
  if (run.code !== 0) return { ok: false, error: `ffmpeg cannot decode ${path} (code ${String(run.code)})` };
  const quality = reader.finish();
  return quality === null ? { ok: false, error: `ffmpeg printed no loudness measurement for ${path}` } : { ok: true, quality };
}

/** Integrated loudness under this (LUFS) is too quiet: the gain that brings it up raises the room's noise with it. */
export const TOO_QUIET_LUFS = -32;

/** A noise floor over this (dBFS) is heard under the voice. */
export const NOISY_FLOOR_DBFS = -50;

/** Speech less than this many dB over the noise floor is hard to listen to. */
export const MIN_SPEECH_TO_NOISE_DB = 20;

/** At least this many seconds touching full scale is heard as clipping (one short peak is not). */
export const CLIPPED_MIN_SECONDS = 0.1;

/**
 * What a person should hear about a recording, in a fixed order. Mono is no warning: a voice is mono. A silent
 * recording gets only `silent`.
 */
export type AudioWarning = "silent" | "too_quiet" | "clipped" | "noisy";

export function findAudioWarnings(quality: AudioQuality): AudioWarning[] {
  if (quality.loudnessLufs === null) return ["silent"];
  const warnings: AudioWarning[] = [];
  if (quality.loudnessLufs < TOO_QUIET_LUFS) warnings.push("too_quiet");
  if (quality.clippedSeconds >= CLIPPED_MIN_SECONDS) warnings.push("clipped");
  const floor = quality.noiseFloorDbfs;
  const speech = quality.speechLevelDbfs;
  if (floor !== null && speech !== null && (floor > NOISY_FLOOR_DBFS || speech - floor < MIN_SPEECH_TO_NOISE_DB)) warnings.push("noisy");
  return warnings;
}

export interface RecordingInspection {
  /** The probe, its `duration` set (the decoded length when the container gave none). */
  probe: RecordingProbe & { duration: number };
  quality: AudioQuality;
  warnings: AudioWarning[];
}

export type RecordingInspectionResult = { ok: true; audio: RecordingInspection } | { ok: false; reason: RecordingProbeError; error: string };

/**
 * Probes, measures and judges one audio file: the stream facts, the quality and the warnings. A video, a file with no
 * sound or one nothing can be decoded from is an error with its reason, and the file's path in the sentence. The file
 * is read only as one of `AUDIO_CONTAINERS` (another container is `unreadable`), so an app's upload is safe to inspect.
 * Rejects only on abort.
 */
export async function inspectRecordingFile(path: string, options: { signal?: AbortSignal } = {}): Promise<RecordingInspectionResult> {
  const output = await runFfprobe(path, { ...options, formats: AUDIO_CONTAINERS });
  if (!output.ok) return { ok: false, reason: "unreadable", error: output.error };
  const read = readRecordingProbe(output.json);
  if (!read.ok) return { ok: false, reason: read.reason, error: `${path}: ${read.error}` };
  const measured = await measureAudioQuality(path, options);
  if (!measured.ok) return { ok: false, reason: "unreadable", error: measured.error };
  const duration = read.probe.duration ?? (measured.quality.measuredSeconds > 0 ? measured.quality.measuredSeconds : null);
  if (duration === null) return { ok: false, reason: "no_duration", error: `${path}: no duration and nothing decoded` };
  return { ok: true, audio: { probe: { ...read.probe, duration }, quality: measured.quality, warnings: findAudioWarnings(measured.quality) } };
}
