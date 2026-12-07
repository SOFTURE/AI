/**
 * The plain parts of `VoiceRecorder`: which format the browser records a voice in, the microphone constraints that keep
 * the voice as it is, what a refused microphone means, the input level and the remembered microphone. No React and no
 * browser globals here, so each part is tested on its own.
 */

/**
 * The formats a voice is recorded in, best first: lossless where the browser offers it (Safari's ALAC in MP4, Chrome's
 * PCM in WebM), then Opus, then AAC, then whatever the container gives. Safari's PCM in MP4 is left out: its `ipcm`
 * track is not read by every ffmpeg a server runs.
 */
export const VOICE_RECORDING_TYPES = [
  "audio/mp4;codecs=alac",
  "audio/webm;codecs=pcm",
  "audio/webm;codecs=opus",
  "audio/mp4;codecs=opus",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/webm",
] as const;

/** The sample rate a voice is asked for; the browser may give its device's own. */
export const VOICE_SAMPLE_RATE = 48_000;

/** The lowest level the meter draws, in dBFS: quieter reads as 0. */
export const VOICE_LEVEL_FLOOR_DB = -60;

/** Where the chosen microphone is remembered by default (`localStorage`). */
export const VOICE_MICROPHONE_STORAGE_KEY = "softure.voice-recorder.microphone";

/** A format the browser records in: its MIME type (with codecs) and the file extension a take is saved with. */
export interface VoiceRecordingFormat {
  readonly mimeType: string;
  /** `m4a` for MP4 audio, `webm` for WebM. */
  readonly extension: "m4a" | "webm";
}

/** The first format of `VOICE_RECORDING_TYPES` the browser records, or null when it records none of them. */
export function pickVoiceRecordingFormat(isTypeSupported: (mimeType: string) => boolean): VoiceRecordingFormat | null {
  const mimeType = VOICE_RECORDING_TYPES.find((type) => isTypeSupported(type));
  if (mimeType === undefined) return null;
  return { mimeType, extension: mimeType.startsWith("audio/mp4") ? "m4a" : "webm" };
}

/** The container's own type, without codecs (`audio/mp4;codecs=alac` → `audio/mp4`), as a file's type. */
export function getVoiceFileType(mimeType: string): string {
  return (mimeType.split(";")[0] ?? "").trim();
}

/**
 * The microphone constraints for a voice: the browser's echo cancellation, noise suppression and automatic gain off
 * (they colour and pump a voice recorded in a quiet room), 48 kHz mono asked for, and the chosen microphone when there
 * is one.
 */
export function buildVoiceConstraints(deviceId: string | null): MediaTrackConstraints {
  return {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    sampleRate: { ideal: VOICE_SAMPLE_RATE },
    channelCount: { ideal: 1 },
    ...(deviceId === null ? {} : { deviceId: { exact: deviceId } }),
  };
}

/** Why the microphone could not be opened. */
export type MicrophoneProblem = "denied" | "no_microphone" | "busy" | "failed";

/** What a `getUserMedia` refusal means for the person, by the error's name. */
export function classifyMicrophoneError(error: unknown): MicrophoneProblem {
  const name = typeof error === "object" && error !== null && "name" in error ? String(error.name) : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_microphone";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "failed";
}

/** The input level from samples in -1…1, as 0…1 on a decibel scale from `VOICE_LEVEL_FLOOR_DB` to full scale. */
export function measureVoiceLevel(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index] ?? 0;
    sum += sample * sample;
  }
  const rms = Math.sqrt(sum / samples.length);
  if (!(rms > 0)) return 0;
  const decibels = 20 * Math.log10(rms);
  return Math.min(1, Math.max(0, (decibels - VOICE_LEVEL_FLOOR_DB) / -VOICE_LEVEL_FLOOR_DB));
}

/** A take's length as `m:ss`; a negative or non-finite length reads as `0:00`. */
export function formatVoiceTime(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, "0")}`;
}

/** A microphone the browser lists. */
export interface VoiceMicrophone {
  readonly id: string;
  readonly label: string;
}

/** The audio inputs of `enumerateDevices`, each once, with a label (`fallback` with its number when the browser hides it). */
export function listVoiceMicrophones(devices: readonly Pick<MediaDeviceInfo, "deviceId" | "kind" | "label">[], fallback: string): VoiceMicrophone[] {
  const seen = new Set<string>();
  const microphones: VoiceMicrophone[] = [];
  for (const device of devices) {
    if (device.kind !== "audioinput" || device.deviceId === "" || seen.has(device.deviceId)) continue;
    seen.add(device.deviceId);
    microphones.push({ id: device.deviceId, label: device.label.trim() === "" ? fallback.replace("{number}", String(microphones.length + 1)) : device.label });
  }
  return microphones;
}

/** The remembered microphone when it is still connected, else null (the browser's default). */
export function chooseVoiceMicrophone(microphones: readonly VoiceMicrophone[], rememberedId: string | null): string | null {
  return rememberedId !== null && microphones.some((microphone) => microphone.id === rememberedId) ? rememberedId : null;
}

/** The storage a microphone choice is kept in (`localStorage`), or null where none is reachable. */
export type VoiceChoiceStorage = Pick<Storage, "getItem" | "setItem">;

/** The remembered microphone; a storage that throws (private mode) remembers nothing. */
export function readRememberedMicrophone(storage: VoiceChoiceStorage | null, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Remembers the chosen microphone; a storage that throws keeps the choice for this page only. */
export function rememberMicrophone(storage: VoiceChoiceStorage | null, key: string, deviceId: string): void {
  try {
    storage?.setItem(key, deviceId);
  } catch {
    // Private mode or a full storage: the choice lasts until the page closes.
  }
}
