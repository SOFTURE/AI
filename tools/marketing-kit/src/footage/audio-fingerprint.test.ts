import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { AUDIO_FINGERPRINT_RECIPE, buildAudioFingerprintArgs, fingerprintAudio } from "./audio-fingerprint.js";

describe("buildAudioFingerprintArgs", () => {
  it("decodes the first audio stream to 16-bit mono PCM at 16 kHz on stdout", () => {
    expect(buildAudioFingerprintArgs("in.mp4")).toEqual(["-nostdin", "-v", "error", "-i", "in.mp4", "-map", "0:a:0", "-vn", "-sn", "-dn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", "-f", "s16le", "-"]);
  });

  it("maps the audio stream asked for", () => {
    expect(buildAudioFingerprintArgs("in.mov", { audioStream: 2 })).toContain("0:a:2");
  });

  it.each([-1, 1.5, Number.NaN])("refuses audio stream %s, naming the file", (audioStream) => {
    expect(() => buildAudioFingerprintArgs("in.mov", { audioStream })).toThrow(/Audio fingerprint of in\.mov: audioStream must be a whole number/);
  });
});

describe("fingerprintAudio without ffmpeg", () => {
  it("answers unreadable when ffmpeg cannot start", async () => {
    const result = await fingerprintAudio("in.wav", { ffmpeg: "/nonexistent/ffmpeg-binary" });
    expect(result).toEqual({ ok: false, reason: "unreadable", error: expect.stringMatching(/^Audio fingerprint of in\.wav: ffmpeg could not start/) as unknown });
  });

  it("rejects at once when the signal already aborted", async () => {
    const controller = new AbortController();
    controller.abort(new Error("stopped"));
    await expect(fingerprintAudio("in.wav", { signal: controller.signal })).rejects.toThrow("stopped");
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("fingerprintAudio with ffmpeg", () => {
  let dir = "";
  const run = (args: string[]): void => {
    const done = spawnSync("ffmpeg", ["-y", "-v", "error", ...args]);
    if (done.status !== 0) throw new Error(`ffmpeg failed: ${done.stderr.toString()}`);
  };
  const path = (name: string): string => join(dir, name);

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "marketing-kit-fingerprint-"));
    // A synthetic voice-like tone (two partials, a slow tremolo), 3 s.
    const voice = "aevalsrc=0.4*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*3*t))+0.2*sin(2*PI*660*t):s=48000:d=3";
    run(["-f", "lavfi", "-i", voice, "-c:a", "aac", "-b:a", "128k", path("voice.m4a")]);
    // The same AAC stream wrapped in a black video, the sound copied as it is.
    run(["-f", "lavfi", "-i", "color=c=black:s=320x240:r=25:d=3", "-i", path("voice.m4a"), "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", path("wrapped.mp4")]);
    // The same AAC stream remuxed into another container.
    run(["-i", path("voice.m4a"), "-c:a", "copy", path("remuxed.mov")]);
    // Another sound.
    run(["-f", "lavfi", "-i", "sine=f=330:d=3:sample_rate=48000", "-c:a", "aac", "-b:a", "128k", path("other.m4a")]);
    // A video without sound.
    run(["-f", "lavfi", "-i", "color=c=black:s=320x240:r=25:d=1", "-c:v", "libx264", "-pix_fmt", "yuv420p", path("silent.mp4")]);
    // Two audio streams: the second is the voice.
    run(["-f", "lavfi", "-i", "sine=f=330:d=3:sample_rate=48000", "-i", path("voice.m4a"), "-map", "0:a", "-map", "1:a", "-c:a", "aac", "-c:a:1", "copy", path("two-streams.mp4")]);
    writeFileSync(path("not-media.txt"), "not a media file\n");
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("answers the recipe-prefixed SHA-256 of the decoded sound and its length", async () => {
    const result = await fingerprintAudio(path("voice.m4a"));
    if (!result.ok) throw new Error(result.error);
    expect(result.value.fingerprint).toMatch(new RegExp(`^${AUDIO_FINGERPRINT_RECIPE}:[0-9a-f]{64}$`));
    expect(result.value.seconds).toBeGreaterThan(2.9);
    expect(result.value.seconds).toBeLessThan(3.1);
  });

  it("gives the same audio wrapped in a video, or remuxed, the same fingerprint", async () => {
    const [voice, wrapped, remuxed] = await Promise.all([fingerprintAudio(path("voice.m4a")), fingerprintAudio(path("wrapped.mp4")), fingerprintAudio(path("remuxed.mov"))]);
    if (!voice.ok || !wrapped.ok || !remuxed.ok) throw new Error("a fingerprint failed");
    expect(wrapped.value.fingerprint).toBe(voice.value.fingerprint);
    expect(remuxed.value.fingerprint).toBe(voice.value.fingerprint);
  });

  it("gives another sound another fingerprint", async () => {
    const [voice, other] = await Promise.all([fingerprintAudio(path("voice.m4a")), fingerprintAudio(path("other.m4a"))]);
    if (!voice.ok || !other.ok) throw new Error("a fingerprint failed");
    expect(other.value.fingerprint).not.toBe(voice.value.fingerprint);
  });

  it("reads the audio stream asked for", async () => {
    const [voice, second, first] = await Promise.all([fingerprintAudio(path("voice.m4a")), fingerprintAudio(path("two-streams.mp4"), { audioStream: 1 }), fingerprintAudio(path("two-streams.mp4"))]);
    if (!voice.ok || !second.ok || !first.ok) throw new Error("a fingerprint failed");
    expect(second.value.fingerprint).toBe(voice.value.fingerprint);
    expect(first.value.fingerprint).not.toBe(voice.value.fingerprint);
  });

  it("answers no-audio-stream for a video without sound", async () => {
    const result = await fingerprintAudio(path("silent.mp4"));
    expect(result).toEqual({ ok: false, reason: "no-audio-stream", error: expect.stringContaining("silent.mp4") as unknown });
  });

  it("answers no-audio-stream for an audio stream index the file does not have", async () => {
    const result = await fingerprintAudio(path("voice.m4a"), { audioStream: 3 });
    expect(result.ok ? null : result.reason).toBe("no-audio-stream");
  });

  it("answers unreadable for a file that is not media", async () => {
    const result = await fingerprintAudio(path("not-media.txt"));
    expect(result.ok ? null : result.reason).toBe("unreadable");
  });

  it("answers unreadable for a missing file", async () => {
    const result = await fingerprintAudio(path("missing.m4a"));
    expect(result.ok ? null : result.reason).toBe("unreadable");
  });

  it("rejects when the signal aborts during the decode", async () => {
    const controller = new AbortController();
    const running = fingerprintAudio(path("voice.m4a"), { signal: controller.signal });
    controller.abort(new Error("cancelled"));
    await expect(running).rejects.toThrow("cancelled");
  });
});
