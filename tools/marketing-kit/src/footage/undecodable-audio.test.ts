import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { buildChannelMeasureArgs, buildClipSoundArgs, buildClipSoundMeasureArgs, prepareClipSounds, type ClipSoundInput } from "./clip-sound.js";
import type { FootageClip } from "./film.js";
import { buildLoudnessMeasureArgs, DEFAULT_LOUDNESS, readLoudnessMeasurement } from "./loudness.js";
import { buildNormalizeArgs, normalizeFootage } from "./normalize.js";
import { getAudioMap, probeFile, readFootageProbe, type FootageProbe } from "./probe.js";

/**
 * A clip whose first audio stream has no decoder in ffmpeg (a newer phone's spatial audio track, which ffprobe lists
 * without a codec name): the pipeline reads the first decodable audio stream, or treats the clip as silent.
 */

const video = { codec_type: "video", codec_name: "hevc", width: 1920, height: 1080 };
const spatial = { codec_type: "audio", codec_tag_string: "apac" };
const aac = { codec_type: "audio", codec_name: "aac" };
const probeJson = (streams: object[]): unknown => ({ streams: [video, ...streams], format: { duration: "4.5" } });

function readProbe(json: unknown): FootageProbe {
  const read = readFootageProbe(json);
  if (!read.ok) throw new Error(read.error);
  return read.probe;
}

describe("readFootageProbe picks the first decodable audio stream", () => {
  it("skips an audio stream without a codec name and answers the next one's position", () => {
    const probe = readProbe(probeJson([spatial, aac]));
    expect(probe.hasAudio).toBe(true);
    expect(probe.audioStream).toBe(1);
  });

  it("skips streams named none or unknown", () => {
    const probe = readProbe(probeJson([{ codec_type: "audio", codec_name: "none" }, { codec_type: "audio", codec_name: "unknown" }, aac]));
    expect(probe.audioStream).toBe(2);
  });

  it("answers the first audio stream of an ordinary clip, counting audio streams only", () => {
    const probe = readProbe(probeJson([{ codec_type: "data", codec_name: "bin_data" }, aac, aac]));
    expect(probe.hasAudio).toBe(true);
    expect(probe.audioStream).toBe(0);
  });

  it("calls a clip without sound when no audio stream decodes, and when it has none", () => {
    const undecodable = readProbe(probeJson([spatial]));
    expect(undecodable.hasAudio).toBe(false);
    expect(undecodable.audioStream).toBeUndefined();
    const silent = readProbe(probeJson([]));
    expect(silent.hasAudio).toBe(false);
    expect(silent.audioStream).toBeUndefined();
  });
});

describe("getAudioMap", () => {
  it("maps the chosen stream of the input, the first one for a probe without a position", () => {
    expect(getAudioMap({ audioStream: 1 })).toBe("0:a:1");
    expect(getAudioMap({ audioStream: 2 }, 3)).toBe("3:a:2");
    expect(getAudioMap({})).toBe("0:a:0");
  });
});

const footageProbe = (changes: Partial<FootageProbe> = {}): FootageProbe => ({
  duration: 4,
  width: 1080,
  height: 1920,
  rotation: 0,
  displayWidth: 1080,
  displayHeight: 1920,
  codec: "hevc",
  pixelFormat: "yuv420p",
  colorTransfer: null,
  hdr: null,
  hasAudio: true,
  ...changes,
});

const footageClip = (id: string): FootageClip => ({ id, source: "/in.mov", role: "talk", fit: "crop", trim: { start: 0, end: null }, script: null });

const mapOf = (args: string[]): string[] => args.flatMap((arg, index) => (args[index - 1] === "-map" ? [arg] : []));

describe("the builders map the probe's audio stream", () => {
  const FRAME = { width: 270, height: 480 };

  it("normalizes the second audio stream when the probe says so, the first without a position", () => {
    expect(mapOf(buildNormalizeArgs({ clip: footageClip("c2"), file: "/in.mov", probe: footageProbe({ audioStream: 1 }), frame: FRAME, output: "/out.mp4" }))).toEqual(["[v]", "0:a:1"]);
    expect(mapOf(buildNormalizeArgs({ clip: footageClip("c2"), file: "/in.mov", probe: footageProbe(), frame: FRAME, output: "/out.mp4" }))).toEqual(["[v]", "0:a:0"]);
    expect(mapOf(buildNormalizeArgs({ clip: footageClip("c2"), file: "/in.mov", probe: footageProbe({ hasAudio: false }), frame: FRAME, output: "/out.mp4" }))).toEqual(["[v]", "1:a"]);
  });

  it("measures and extracts the clip's sound from the same stream", () => {
    const input = (probe: ClipSoundInput["probe"]): ClipSoundInput => ({ clip: { id: "c2", role: "talk", trim: { start: 0, end: null } }, source: "/in.mov", probe, duration: 4 });
    expect(mapOf(buildChannelMeasureArgs(input({ hasAudio: true, audioStream: 1 })))).toEqual(["0:a:1"]);
    expect(mapOf(buildClipSoundMeasureArgs(input({ hasAudio: true, audioStream: 1 })))).toEqual(["0:a:1"]);
    expect(mapOf(buildClipSoundArgs({ ...input({ hasAudio: true, audioStream: 1 }), gainDb: 0, output: "/out.wav" }))).toEqual(["0:a:1"]);
    expect(mapOf(buildClipSoundArgs({ ...input({ hasAudio: true }), gainDb: 0, output: "/out.wav" }))).toEqual(["0:a:0"]);
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("a clip whose first audio stream has no decoder, with ffmpeg", () => {
  const FRAME = { width: 270, height: 480 };
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-undecodable-audio-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function ffmpeg(args: string[]): void {
    const result = spawnSync("ffmpeg", args, { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ffmpeg ${args.join(" ")}: ${result.stderr}`);
  }

  /**
   * A 2 s portrait `.mov` with `tracks` AAC tracks whose first one is turned into a track ffmpeg cannot decode: its
   * sample entry renamed `apac` and its `esds` hidden, so the demuxer maps it to no codec, as it does a spatial audio
   * track. The first track is a 440 Hz tone, any second one a quiet 880 Hz tone.
   */
  function makeClip(name: string, tracks: 1 | 2): string {
    const built = join(dir, `built-${name}`);
    const sounds = tracks === 2 ? ["-f", "lavfi", "-i", "sine=f=440:d=2", "-f", "lavfi", "-i", "sine=f=880:d=2,volume=0.1"] : ["-f", "lavfi", "-i", "sine=f=440:d=2"];
    const maps = tracks === 2 ? ["-map", "0", "-map", "1", "-map", "2"] : ["-map", "0", "-map", "1"];
    ffmpeg(["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=270x480:r=30:d=2", ...sounds, ...maps, "-pix_fmt", "yuv420p", "-c:v", "libx264", "-c:a", "aac", "-shortest", built]);
    const bytes = readFileSync(built);
    const entry = bytes.indexOf("mp4a", bytes.indexOf("stsd"));
    const esds = bytes.indexOf("esds", entry);
    if (entry < 0 || esds < 0) throw new Error(`no AAC sample entry in ${built}`);
    bytes.write("apac", entry, "latin1");
    bytes.write("free", esds, "latin1");
    const file = join(dir, name);
    writeFileSync(file, bytes);
    return file;
  }

  function probeOk(file: string): Promise<FootageProbe> {
    return probeFile(file).then((probed) => {
      if (!probed.ok) throw new Error(probed.error);
      return probed.probe;
    });
  }

  function countAudioStreams(file: string): number {
    return spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout.trim().split("\n").filter(Boolean).length;
  }

  it("reproduces the failure with the first audio stream mapped", () => {
    const file = makeClip("spatial-first.mov", 2);
    const result = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-f", "null", "-"], { encoding: "utf8" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("no decoder found");
  });

  it("normalizes the clip and extracts its sound from the decodable second track", async () => {
    const file = makeClip("spatial-first.mov", 2);
    const probe = await probeOk(file);
    expect(probe.hasAudio).toBe(true);
    expect(probe.audioStream).toBe(1);

    const output = join(dir, "c2.mp4");
    await normalizeFootage({ clip: footageClip("c2"), file, probe, frame: FRAME, output });
    expect(countAudioStreams(output)).toBe(1);

    const sounds = await prepareClipSounds([{ clip: { id: "c2", role: "talk", trim: { start: 0, end: null } }, source: file, probe, duration: probe.duration }], { buildDir: join(dir, "build") });
    const sound = sounds.c2;
    if (sound === undefined) throw new Error("no sound for c2");
    const measured = readLoudnessMeasurement(spawnSync("ffmpeg", buildLoudnessMeasureArgs(sound.file, DEFAULT_LOUDNESS), { encoding: "utf8" }).stderr);
    expect(measured).not.toBeNull();
    expect(Number.isFinite(measured?.inputI)).toBe(true);
    expect(sound.preGain.kind).not.toBe("silent");
  });

  it("treats a clip whose only audio stream has no decoder as silent", async () => {
    const file = makeClip("spatial-only.mov", 1);
    const probe = await probeOk(file);
    expect(probe.hasAudio).toBe(false);

    const output = join(dir, "c3.mp4");
    await normalizeFootage({ clip: footageClip("c3"), file, probe, frame: FRAME, output });
    expect(countAudioStreams(output)).toBe(1);

    const sounds = await prepareClipSounds([{ clip: { id: "c3", role: "talk", trim: { start: 0, end: null } }, source: file, probe, duration: probe.duration }], { buildDir: join(dir, "build") });
    expect(sounds.c3?.preGain.kind).toBe("silent");
  });
});
