/**
 * The fingerprint of a file's sound: the SHA-256 of its audio stream decoded to one fixed format (16-bit mono PCM at
 * 16 kHz), whatever the container around it. The same audio copied into another container (an m4a wrapped in a video
 * with `-c:a copy`, a remux, a renamed file) gets the same fingerprint, so an app can reuse what it already bought for
 * that sound (a transcript) instead of paying for it again. A re-encoded copy decodes to other samples and gets another
 * fingerprint: this is an identity of the sound, not a similarity measure.
 *
 * The recipe is part of the value (`pcm16k1-sha256:<hex>`), so a later recipe never collides with this one.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";

/** The recipe of the fingerprints this module makes: the prefix of every value. */
export const AUDIO_FINGERPRINT_RECIPE = "pcm16k1-sha256";

/** The decoded format the fingerprint is taken over. */
const SAMPLE_RATE = 16_000;
const BYTES_PER_SECOND = SAMPLE_RATE * 2;

export interface AudioFingerprint {
  /** `pcm16k1-sha256:<64 hex digits>`. */
  readonly fingerprint: string;
  /** The decoded sound's length in seconds (its samples at 16 kHz). */
  readonly seconds: number;
}

export type AudioFingerprintFailure = "no-audio-stream" | "unreadable";

export type AudioFingerprintResult = { readonly ok: true; readonly value: AudioFingerprint } | { readonly ok: false; readonly reason: AudioFingerprintFailure; readonly error: string };

export interface AudioFingerprintOptions {
  /** The index among the file's audio streams (`FootageProbe.audioStream`); 0 by default. */
  readonly audioStream?: number;
  readonly signal?: AbortSignal;
  /** The ffmpeg binary; `ffmpeg` on the PATH by default. */
  readonly ffmpeg?: string;
}

/** ffmpeg's arguments: the chosen audio stream decoded to 16-bit mono PCM at 16 kHz on stdout, nothing else. */
export function buildAudioFingerprintArgs(file: string, options: Pick<AudioFingerprintOptions, "audioStream"> = {}): string[] {
  const stream = options.audioStream ?? 0;
  if (!Number.isInteger(stream) || stream < 0) throw new Error(`Audio fingerprint of ${file}: audioStream must be a whole number from 0, got ${String(stream)}.`);
  return ["-nostdin", "-v", "error", "-i", file, "-map", `0:a:${String(stream)}`, "-vn", "-sn", "-dn", "-ac", "1", "-ar", String(SAMPLE_RATE), "-c:a", "pcm_s16le", "-f", "s16le", "-"];
}

/** Whether ffmpeg's error says the file has no such audio stream (rather than that it cannot be read). */
function isMissingStream(stderr: string): boolean {
  return /matches no streams|Stream map .* matches no streams|does not contain any stream|Output file .* does not contain any stream/i.test(stderr);
}

/**
 * Decodes the file's audio stream and answers its fingerprint, streaming the samples through SHA-256 without keeping
 * them. A file without that audio stream answers `no-audio-stream`; one ffmpeg cannot read (or no sound at all decoded)
 * answers `unreadable` with ffmpeg's last lines. Rejects only when `signal` aborts.
 */
export function fingerprintAudio(file: string, options: AudioFingerprintOptions = {}): Promise<AudioFingerprintResult> {
  const args = buildAudioFingerprintArgs(file, options);
  const { signal } = options;
  if (signal?.aborted === true) return Promise.reject(signal.reason as Error);
  return new Promise((resolve, reject) => {
    const child = spawn(options.ffmpeg ?? "ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    const hash = createHash("sha256");
    let bytes = 0;
    let stderr = "";
    let startError: string | null = null;
    let isAborted = false;
    const onAbort = (): void => {
      isAborted = true;
      child.kill("SIGKILL");
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => {
      hash.update(chunk);
      bytes += chunk.length;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      // Only the end tells why it failed: keep a bounded tail.
      stderr = (stderr + chunk).slice(-4000);
    });
    child.on("error", (error) => {
      startError = error.message;
    });
    child.on("close", (code) => {
      signal?.removeEventListener("abort", onAbort);
      if (isAborted && signal !== undefined) {
        reject(signal.reason as Error);
        return;
      }
      const tail = stderr.trim().split("\n").slice(-3).join(" ");
      if (startError !== null) {
        resolve({ ok: false, reason: "unreadable", error: `Audio fingerprint of ${file}: ffmpeg could not start (${startError}).` });
        return;
      }
      if (code !== 0) {
        resolve({ ok: false, reason: isMissingStream(stderr) ? "no-audio-stream" : "unreadable", error: `Audio fingerprint of ${file}: ffmpeg failed (${tail || `exit ${String(code)}`}).` });
        return;
      }
      if (bytes === 0) {
        resolve({ ok: false, reason: "unreadable", error: `Audio fingerprint of ${file}: no sound was decoded.` });
        return;
      }
      resolve({ ok: true, value: { fingerprint: `${AUDIO_FINGERPRINT_RECIPE}:${hash.digest("hex")}`, seconds: Math.round((bytes / BYTES_PER_SECOND) * 1000) / 1000 } });
    });
  });
}
