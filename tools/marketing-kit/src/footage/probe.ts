import { z } from "zod";

import { DOWNLOAD_DEMUXERS } from "./checked-download.js";
import type { FootageClip } from "./film.js";
import { runProcess } from "./process.js";
import { readFootageRecording, type FootageRecording } from "./recording.js";
import { findTempoProblem, getClipTempo } from "./tempo.js";

/**
 * What ffprobe says about a clip, reduced to what the footage pipeline needs: its length, its picture as it is
 * stored and as it is shown (a phone stores portrait video as landscape plus a rotation), whether it is HDR and
 * whether it has sound.
 */

/** `pq` and `hlg` by transfer; `dolby-vision` when the stream carries a Dolby Vision configuration (iPhone: HLG base). */
export type HdrKind = "pq" | "hlg" | "dolby-vision";

export interface FootageProbe {
  /** Seconds. */
  duration: number;
  /** The stored picture. */
  width: number;
  height: number;
  /** Counter-clockwise degrees the player turns the picture: 0, 90, 180 or 270. */
  rotation: number;
  /** The picture as shown, the rotation applied. */
  displayWidth: number;
  displayHeight: number;
  codec: string;
  pixelFormat: string | null;
  colorTransfer: string | null;
  hdr: HdrKind | null;
  /** Whether the clip has an audio stream ffmpeg can decode. */
  hasAudio: boolean;
  /**
   * The position among the clip's audio streams (`0:a:N`) of the one the pipeline reads: the first one ffmpeg can
   * decode, so a newer phone's spatial audio track ahead of its stereo track is skipped. Set by `readFootageProbe`
   * when `hasAudio`; absent means the first audio stream (a probe an app builds by hand).
   */
  audioStream?: number;
  /** When and where the clip was shot, from the container's tags (`readFootageRecording`); set by `readFootageProbe`. */
  recording?: FootageRecording;
}

export type ProbeResult = { ok: true; probe: FootageProbe } | { ok: false; error: string };

const sideDataSchema = z.looseObject({ side_data_type: z.string().optional(), rotation: z.number().optional() });

const streamSchema = z.looseObject({
  codec_type: z.string().optional(),
  codec_name: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  pix_fmt: z.string().optional(),
  color_transfer: z.string().optional(),
  duration: z.string().optional(),
  side_data_list: z.array(sideDataSchema).optional(),
  tags: z.record(z.string(), z.string()).optional(),
});

const probeSchema = z.looseObject({
  streams: z.array(streamSchema).default([]),
  format: z.looseObject({ duration: z.string().optional() }).optional(),
});

/** Turns any rotation (`-90`, `270`, `450`) into 0, 90, 180 or 270. */
export function normalizeRotation(degrees: number): number {
  return (((Math.round(degrees / 90) * 90) % 360) + 360) % 360;
}

function readRotation(stream: z.infer<typeof streamSchema>): number {
  const matrix = stream.side_data_list?.find((entry) => entry.rotation !== undefined);
  if (matrix?.rotation !== undefined) return normalizeRotation(matrix.rotation);
  const tag = Number(stream.tags?.rotate);
  // The `rotate` tag of older muxers is clockwise; the display matrix is counter-clockwise.
  return Number.isFinite(tag) ? normalizeRotation(-tag) : 0;
}

/** Codec names ffprobe uses for a track the demuxer maps to no codec. */
const NO_CODEC_NAMES = new Set(["none", "unknown"]);

/** Whether ffmpeg can decode a stream: ffprobe names its codec (it leaves the name out for a track it maps to no codec). */
function isDecodable(stream: z.infer<typeof streamSchema>): boolean {
  return stream.codec_name !== undefined && !NO_CODEC_NAMES.has(stream.codec_name);
}

/** The position among the audio streams of the first one ffmpeg can decode; null when none can be. */
function findAudioStream(streams: readonly z.infer<typeof streamSchema>[]): number | null {
  const position = streams.filter((stream) => stream.codec_type === "audio").findIndex(isDecodable);
  return position < 0 ? null : position;
}

/** ffmpeg's `-map` for the clip's audio stream in input `input` (default 0): `0:a:<audioStream>`, the first without one. */
export function getAudioMap(probe: Pick<FootageProbe, "audioStream">, input = 0): string {
  return `${String(input)}:a:${String(probe.audioStream ?? 0)}`;
}

function readHdr(stream: z.infer<typeof streamSchema>): HdrKind | null {
  const isDolbyVision = stream.side_data_list?.some((entry) => /dovi|dolby vision/i.test(entry.side_data_type ?? "")) ?? false;
  if (isDolbyVision) return "dolby-vision";
  if (stream.color_transfer === "smpte2084") return "pq";
  if (stream.color_transfer === "arib-std-b67") return "hlg";
  return null;
}

/** ffprobe's JSON (`-show_streams -show_format -of json`) read as a footage probe; an error names what is missing. */
export function readFootageProbe(json: unknown): ProbeResult {
  const parsed = probeSchema.safeParse(json);
  if (!parsed.success) return { ok: false, error: "ffprobe printed an unexpected shape" };
  const { streams, format } = parsed.data;
  const video = streams.find((stream) => stream.codec_type === "video");
  if (video === undefined || video.width === undefined || video.height === undefined) return { ok: false, error: "no video stream" };
  const duration = Number(format?.duration ?? video.duration);
  if (!Number.isFinite(duration) || duration <= 0) return { ok: false, error: "no duration" };
  const rotation = readRotation(video);
  const isTurned = rotation === 90 || rotation === 270;
  const audioStream = findAudioStream(streams);
  return {
    ok: true,
    probe: {
      duration,
      width: video.width,
      height: video.height,
      rotation,
      displayWidth: isTurned ? video.height : video.width,
      displayHeight: isTurned ? video.width : video.height,
      codec: video.codec_name ?? "unknown",
      pixelFormat: video.pix_fmt ?? null,
      colorTransfer: video.color_transfer ?? null,
      hdr: readHdr(video),
      hasAudio: audioStream !== null,
      ...(audioStream === null ? {} : { audioStream }),
      recording: readFootageRecording(json),
    },
  };
}

/**
 * The containers a local media file may be read as, and the sentence that refuses any other. ffmpeg picks a demuxer by
 * a file's content, and some demuxers (manifests, playlists, concat lists) read other files or URLs the content names;
 * a file outside the list is refused before anything it names is opened. ffmpeg checks the list against the demuxer
 * it detects, so a file that passes is detected the same way by every later ffmpeg step.
 */
export interface MediaFormats {
  /** ffmpeg demuxer names, for `-format_whitelist`. */
  demuxers: readonly string[];
  /** What the file is not, when its container is outside the list. */
  refusal: string;
}

/** A clip: `mov` covers MP4, MOV and M4V, `matroska` covers MKV and WebM. */
export const VIDEO_CONTAINERS: MediaFormats = { demuxers: DOWNLOAD_DEMUXERS, refusal: "not an MP4, MOV, Matroska or WebM video" };

/** A music bed or a voice recording: the accepted music types (`MUSIC_FILE_TYPES`), and CAF. */
export const AUDIO_CONTAINERS: MediaFormats = {
  demuxers: ["mp3", "aac", "wav", "ogg", "flac", "caf", "mov", "matroska"],
  refusal: "not an MP3, AAC, WAV, Ogg, FLAC, CAF, MP4, MOV, Matroska or WebM audio file",
};

/**
 * The ffmpeg and ffprobe input options that open a file only through the `file` protocol and, with `formats`, only
 * as one of its containers. They go right before the input they guard.
 */
export function getInputGuardArgs(formats?: MediaFormats): string[] {
  return ["-protocol_whitelist", "file", ...(formats === undefined ? [] : ["-format_whitelist", formats.demuxers.join(",")])];
}

/**
 * Runs ffprobe (`-show_streams -show_format -of json`) on one local file and parses its JSON; an error names the file.
 * The file is opened only through the `file` protocol and, with `formats`, only as one of its containers (else the
 * error is the refusal). Rejects only on abort.
 */
export async function runFfprobe(path: string, options: { signal?: AbortSignal; formats?: MediaFormats } = {}): Promise<{ ok: true; json: unknown } | { ok: false; error: string }> {
  const { formats, ...run } = options;
  const result = await runProcess({ command: "ffprobe", args: ["-v", "error", ...getInputGuardArgs(formats), "-show_streams", "-show_format", "-of", "json", path], ...run });
  if (result.kind === "not-started") return { ok: false, error: `ffprobe did not start for ${path}: ${result.error}` };
  if (result.code !== 0 && formats !== undefined && result.stderr.includes("not on whitelist")) return { ok: false, error: `${path}: ${formats.refusal}` };
  if (result.code !== 0) return { ok: false, error: `ffprobe cannot read ${path}: ${result.stderr.trim() || `code ${String(result.code)}`}` };
  try {
    return { ok: true, json: JSON.parse(result.stdout) as unknown };
  } catch (error) {
    return { ok: false, error: `ffprobe printed no JSON for ${path}: ${String(error)}` };
  }
}

/**
 * Runs ffprobe on one local video file without blocking, read only as one of {@link VIDEO_CONTAINERS}; an error names the
 * file and the reason. Rejects only on abort.
 */
export async function probeFile(path: string, options: { signal?: AbortSignal } = {}): Promise<ProbeResult> {
  const output = await runFfprobe(path, { ...options, formats: VIDEO_CONTAINERS });
  if (!output.ok) return output;
  const read = readFootageProbe(output.json);
  return read.ok ? read : { ok: false, error: `${path}: ${read.error}` };
}

/** Shortest clip part the cut can use, in seconds. */
export const MIN_CLIP_SECONDS = 0.3;

/** The clip's length after its trim. */
export function getTrimmedDuration(clip: Pick<FootageClip, "trim">, probe: Pick<FootageProbe, "duration">): number {
  const end = clip.trim.end === null ? probe.duration : Math.min(clip.trim.end, probe.duration);
  return Math.max(0, end - clip.trim.start);
}

/** What makes a probed clip unusable before anything is paid for: a trim outside it, or too little left. */
export function findFootageProblems(clip: FootageClip, probe: Pick<FootageProbe, "duration">): string[] {
  const problems: string[] = [];
  if (clip.trim.start >= probe.duration) problems.push(`trim.start ${clip.trim.start} s is past the clip's end (${probe.duration.toFixed(2)} s)`);
  if (clip.trim.end !== null && clip.trim.end <= clip.trim.start) problems.push(`trim.end ${clip.trim.end} s is not after trim.start ${clip.trim.start} s`);
  if (problems.length === 0 && getTrimmedDuration(clip, probe) < MIN_CLIP_SECONDS) problems.push(`shorter than ${MIN_CLIP_SECONDS} s after the trim`);
  const tempo = findTempoProblem(getClipTempo(clip));
  if (tempo !== null) problems.push(tempo);
  return problems;
}

export interface ProbedClip {
  clip: FootageClip;
  /** The local file the probe read (the downloaded copy for a URL). */
  file: string;
  probe: FootageProbe;
}

/**
 * Probes every clip and reports every problem at once, before anything is paid for. `files` maps a clip id to its
 * local file (a URL's downloaded copy).
 */
export async function probeFootage(
  clips: FootageClip[],
  files: Record<string, string>,
  options: { signal?: AbortSignal } = {},
): Promise<{ ok: true; clips: ProbedClip[] } | { ok: false; errors: string[] }> {
  const probed: ProbedClip[] = [];
  const errors: string[] = [];
  for (const clip of clips) {
    const file = files[clip.id] ?? clip.source;
    const result = await probeFile(file, options);
    if (!result.ok) {
      errors.push(`clip "${clip.id}": ${result.error}`);
      continue;
    }
    for (const problem of findFootageProblems(clip, result.probe)) errors.push(`clip "${clip.id}": ${problem}`);
    probed.push({ clip, file, probe: result.probe });
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, clips: probed };
}

/** One line about a probed clip, for the log. */
export function describeProbe(clip: FootageClip, probe: FootageProbe): string {
  const parts = [`${probe.displayWidth}×${probe.displayHeight}`, probe.codec, `${probe.duration.toFixed(1)} s`];
  if (probe.rotation !== 0) parts.push(`rotated ${probe.rotation}°`);
  if (probe.hdr !== null) parts.push(`HDR (${probe.hdr}), tone-mapped to SDR`);
  if (!probe.hasAudio) parts.push("no sound");
  return `clip ${clip.id} (${clip.role}): ${parts.join(", ")}`;
}
