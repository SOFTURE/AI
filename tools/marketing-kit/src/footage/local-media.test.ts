import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { probeAudio } from "./audio.js";
import { probeFile, runFfprobe } from "./probe.js";
import { buildMusicArgs } from "./render.js";
import { inspectRecordingFile, measureAudioQuality } from "./voice-recording.js";

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

const NOT_A_VIDEO = "not an MP4, MOV, Matroska or WebM video";
const NOT_AN_AUDIO_FILE = "not an MP3, AAC, WAV, Ogg, FLAC, CAF, MP4, MOV, Matroska or WebM audio file";

describe.runIf(hasFfmpeg)("local media files are read only as listed containers (issue #1876)", () => {
  let dir: string;
  let video: string;
  let sound: string;

  const make = (name: string, args: string[]): string => {
    const file = join(dir, name);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`ffmpeg could not make ${name}: ${made.stderr}`);
    return file;
  };

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "local-media-"));
    video = make("segment.mp4", ["-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-f", "lavfi", "-i", "sine=d=1", "-shortest", "-pix_fmt", "yuv420p"]);
    sound = make("segment.wav", ["-f", "lavfi", "-i", "sine=d=1"]);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const manifests: Record<string, (target: string, mimeType: string) => string> = {
    "a DASH manifest": (target, mimeType) =>
      `<?xml version="1.0"?>\n<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="PT1S"><Period><AdaptationSet mimeType="${mimeType}"><Representation id="1" bandwidth="1000"><BaseURL>file://${target}</BaseURL></Representation></AdaptationSet></Period></MPD>\n`,
    "an ffconcat list": (target) => `ffconcat version 1.0\nfile ${target}\n`,
    "an HLS playlist": (target) => `#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nfile://${target}\n#EXT-X-ENDLIST\n`,
  };

  for (const [name, write] of Object.entries(manifests)) {
    // ffmpeg itself leaves a playlist with a media extension to the media demuxers; the list refuses the others.
    const isRefusedByName = name === "an HLS playlist";
    it(`refuses ${name} saved as a clip, a music file and a recording`, async () => {
      const clip = join(dir, "clip.mp4");
      writeFileSync(clip, write(video, "video/mp4"));
      expect(await probeFile(clip)).toMatchObject(isRefusedByName ? { ok: false } : { ok: false, error: `${clip}: ${NOT_A_VIDEO}` });

      const music = join(dir, "song.mp3");
      writeFileSync(music, write(sound, "audio/mp4"));
      expect(await probeAudio(music)).toMatchObject(isRefusedByName ? { ok: false, reason: "unreadable" } : { ok: false, reason: "unreadable", error: `${music}: ${NOT_AN_AUDIO_FILE}` });

      const recording = join(dir, "take.m4a");
      writeFileSync(recording, write(sound, "audio/mp4"));
      expect(await inspectRecordingFile(recording)).toMatchObject(isRefusedByName ? { ok: false, reason: "unreadable" } : { ok: false, reason: "unreadable", error: `${recording}: ${NOT_AN_AUDIO_FILE}` });
      expect(await measureAudioQuality(recording)).toMatchObject({ ok: false });
    });
  }

  it("still reads a listed container, and only through the file protocol", async () => {
    expect((await probeFile(video)).ok).toBe(true);
    expect((await probeAudio(sound)).ok).toBe(true);
    expect((await measureAudioQuality(sound)).ok).toBe(true);
    const url = await runFfprobe("http://127.0.0.1:9/talk.mp4");
    expect(url.ok).toBe(false);
  });
});

describe.runIf(hasFfmpeg)("the music track reads its file only as a listed audio container (issue #1876)", () => {
  it("fails on a concat list handed in as the music file instead of reading what it names", () => {
    const dir = mkdtempSync(join(tmpdir(), "local-music-"));
    try {
      const sound = join(dir, "segment.wav");
      const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=1", sound], { encoding: "utf8" });
      if (made.status !== 0) throw new Error(`ffmpeg could not make the segment: ${made.stderr}`);
      const music = join(dir, "song.mp3");
      writeFileSync(music, `ffconcat version 1.0\nfile ${sound}\n`);
      const run = spawnSync("ffmpeg", buildMusicArgs({ input: music, seconds: 1, keyframes: [], output: join(dir, "track.mp3") }), { encoding: "utf8" });
      expect(run.status).not.toBe(0);
      expect(run.stderr).toContain("not on whitelist");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
