import { z } from "zod";

/**
 * When and where a clip was shot, read from its container's tags (ffprobe's `format.tags`, then the video stream's
 * `tags`). An iPhone writes the local time with its offset (`com.apple.quicktime.creationdate`) and the position
 * (`com.apple.quicktime.location.ISO6709`); Android writes `creation_time` (UTC) and `location`; most cameras write only
 * `creation_time`. Read the original upload: ffmpeg drops the Apple tags when it remuxes or re-encodes a file unless
 * asked to keep them, and an iPhone upload through Safari's photo picker may already have lost the position.
 */

export interface FootagePosition {
  /** Degrees, -90 to 90. */
  latitude: number;
  /** Degrees, -180 to 180. */
  longitude: number;
  /** Metres above sea level, when the file gives it. */
  altitude: number | null;
}

/** Which tag gave the recording time. */
export type RecordingTimeSource = "apple-creationdate" | "creation-time";

export interface FootageRecording {
  /**
   * ISO 8601 with the offset the file wrote (`2026-12-10T04:12:33+07:00`), or in UTC (`2026-12-09T21:12:33Z`) when the
   * file gives no local offset; null when the file has no usable time.
   */
  shotAt: string | null;
  /** Minutes east of UTC of the local time the file wrote; null when it only gives UTC. */
  utcOffsetMinutes: number | null;
  timeSource: RecordingTimeSource | null;
  position: FootagePosition | null;
  /** The recording device ("Apple iPhone 15 Pro"), when the file names it. */
  device: string | null;
}

const tagsSchema = z.record(z.string(), z.unknown());

const recordingJsonSchema = z.looseObject({
  streams: z.array(z.looseObject({ codec_type: z.unknown().optional(), tags: z.unknown().optional() })).catch([]).default([]),
  format: z.looseObject({ tags: z.unknown().optional() }).catch({}).optional(),
});

/** Times before this are a camera whose clock was never set (QuickTime's 1904 epoch, the Unix 1970 one). */
const EARLIEST_SHOT_MS = Date.UTC(1990, 0, 1);

const TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,]\d+)?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/i;

const MAX_OFFSET_MINUTES = 14 * 60;

const EMPTY_RECORDING: FootageRecording = { shotAt: null, utcOffsetMinutes: null, timeSource: null, position: null, device: null };

function readTags(value: unknown): Record<string, string> {
  const parsed = tagsSchema.safeParse(value);
  if (!parsed.success) return {};
  const tags: Record<string, string> = {};
  // Tag names differ in case between muxers (`creation_time`, `CREATION_TIME`); values that are not text are dropped.
  for (const [key, entry] of Object.entries(parsed.data)) if (typeof entry === "string" && entry.trim() !== "") tags[key.toLowerCase()] = entry.trim();
  return tags;
}

function pad(value: number, length = 2): string {
  return String(Math.abs(value)).padStart(length, "0");
}

/** `+07:00` for 420 minutes, `-03:30` for -210, `Z` for null. */
function formatOffset(minutes: number | null): string {
  if (minutes === null) return "Z";
  return `${minutes < 0 ? "-" : "+"}${pad(Math.trunc(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
}

function readOffset(zone: string | undefined): number | null | "invalid" {
  if (zone === undefined || zone.toUpperCase() === "Z") return null;
  const digits = zone.slice(1).replace(":", "");
  const hours = Number(digits.slice(0, 2));
  const minutes = digits.length > 2 ? Number(digits.slice(2, 4)) : 0;
  if (minutes >= 60) return "invalid";
  const total = (hours * 60 + minutes) * (zone.startsWith("-") ? -1 : 1);
  return Math.abs(total) > MAX_OFFSET_MINUTES ? "invalid" : total;
}

export interface RecordingTime {
  /** The instant, in milliseconds since the Unix epoch. */
  instantMs: number;
  /** Minutes east of UTC of the written local time; null when the value is UTC or names no zone. */
  utcOffsetMinutes: number | null;
  /** ISO 8601 in the written local time with its offset, or UTC with `Z`. */
  text: string;
}

/**
 * A container's time value (`2026-12-10T04:12:33+0700`, `2026-12-09T21:12:33.000000Z`, `2026-12-09 21:12:33`) read as
 * an instant with its offset; a value with no zone is UTC. Null for anything else, an impossible date or a time before
 * 1990.
 */
export function parseRecordingTime(value: string): RecordingTime | null {
  const match = TIME_PATTERN.exec(value.trim());
  if (match === null) return null;
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [number, number, number, number, number, number];
  const offset = readOffset(match[7]);
  if (offset === "invalid") return null;
  const localMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const local = new Date(localMs);
  // Date.UTC rolls 31 February into March: a value that does not read back as itself is not a date.
  if (local.getUTCFullYear() !== year || local.getUTCMonth() !== month - 1 || local.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return null;
  const instantMs = localMs - (offset ?? 0) * 60_000;
  if (instantMs < EARLIEST_SHOT_MS) return null;
  const text = `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}${formatOffset(offset)}`;
  return { instantMs, utcOffsetMinutes: offset, text };
}

const ISO6709_PATTERN = /^([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)([+-]\d+(?:\.\d+)?)?(?:CRS[^/]*)?\/?$/i;

/** One ISO 6709 coordinate in degrees, from its `±DD.D`, `±DDMM.M` or `±DDMMSS.S` form (`degreeDigits` 2 or 3). */
function readCoordinate(text: string, degreeDigits: number): number | null {
  const sign = text.startsWith("-") ? -1 : 1;
  const body = text.slice(1);
  const [whole = "", fraction] = body.split(".");
  const rest = fraction === undefined ? "" : `.${fraction}`;
  let degrees: number;
  if (whole.length === degreeDigits) degrees = Number(body);
  else if (whole.length === degreeDigits + 2) degrees = Number(whole.slice(0, degreeDigits)) + Number(`${whole.slice(degreeDigits)}${rest}`) / 60;
  else if (whole.length === degreeDigits + 4) degrees = Number(whole.slice(0, degreeDigits)) + Number(whole.slice(degreeDigits, degreeDigits + 2)) / 60 + Number(`${whole.slice(degreeDigits + 2)}${rest}`) / 3600;
  else return null;
  return Number.isFinite(degrees) ? sign * degrees : null;
}

/**
 * An ISO 6709 position (`+13.6900+100.7501+002.000/`, `+1341.4+10045.0/`, with or without altitude and CRS) as
 * degrees and metres; null when it does not parse, falls outside the globe, or is exactly 0,0 (no GPS fix).
 */
export function parseIso6709(value: string): FootagePosition | null {
  const match = ISO6709_PATTERN.exec(value.trim());
  if (match === null) return null;
  const latitude = readCoordinate(match[1] ?? "", 2);
  const longitude = readCoordinate(match[2] ?? "", 3);
  if (latitude === null || longitude === null) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  const altitude = match[3] === undefined ? null : Number(match[3]);
  return { latitude, longitude, altitude: altitude !== null && Number.isFinite(altitude) ? altitude : null };
}

function readDevice(tags: Record<string, string>): string | null {
  const make = tags["com.apple.quicktime.make"] ?? tags["com.android.manufacturer"] ?? tags.make ?? null;
  const model = tags["com.apple.quicktime.model"] ?? tags["com.android.model"] ?? tags.model ?? null;
  if (make === null && model === null) return null;
  if (make === null || model === null) return make ?? model;
  // "Apple iPhone 15 Pro", but not "samsung samsung SM-S918B".
  return model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`;
}

/**
 * The recording facts of ffprobe's JSON (`-show_streams -show_format -of json`): the format's tags win over the video
 * stream's. Anything missing or unreadable is null; this never fails.
 */
export function readFootageRecording(json: unknown): FootageRecording {
  const parsed = recordingJsonSchema.safeParse(json);
  if (!parsed.success) return EMPTY_RECORDING;
  const video = parsed.data.streams.find((stream) => stream.codec_type === "video");
  const tags = { ...readTags(video?.tags), ...readTags(parsed.data.format?.tags) };
  const apple = tags["com.apple.quicktime.creationdate"] === undefined ? null : parseRecordingTime(tags["com.apple.quicktime.creationdate"]);
  const utc = apple !== null || tags.creation_time === undefined ? null : parseRecordingTime(tags.creation_time);
  const time = apple ?? utc;
  const positionTag = tags["com.apple.quicktime.location.iso6709"] ?? tags.location ?? tags["location-eng"];
  return {
    shotAt: time?.text ?? null,
    utcOffsetMinutes: time?.utcOffsetMinutes ?? null,
    timeSource: apple !== null ? "apple-creationdate" : utc !== null ? "creation-time" : null,
    position: positionTag === undefined ? null : parseIso6709(positionTag),
    device: readDevice(tags),
  };
}
