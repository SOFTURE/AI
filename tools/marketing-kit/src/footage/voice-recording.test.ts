import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  buildAudioQualityArgs,
  findAudioWarnings,
  inspectRecordingFile,
  measureAudioQuality,
  readRecordingProbe,
  readAudioQuality,
  type AudioQuality,
} from "./voice-recording.js";

const LOUDNESS_BLOCK = ["[Parsed_loudnorm_4 @ 0x1] ", "{", '\t"input_i" : "-21.40",', '\t"input_tp" : "-3.05",', '\t"input_lra" : "4.00",', '\t"input_thresh" : "-31.60",', '\t"target_offset" : "0.10"', "}"];

function windowLines(time: number, peak: string, rms: string): string[] {
  return [`[Parsed_ametadata_3 @ 0x1] frame:0 pts:0 pts_time:${String(time)}`, `[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.Peak_level=${peak}`, `[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.RMS_level=${rms}`];
}

const CLEAN: AudioQuality = { loudnessLufs: -20, truePeakDbtp: -3, peakDbfs: -3.2, noiseFloorDbfs: -70, speechLevelDbfs: -18, clippedSeconds: 0, measuredSeconds: 12 };

describe("readRecordingProbe", () => {
  it("reads a Voice Memos recording: AAC, mono, its rate, length and bit rate", () => {
    const json = {
      streams: [{ codec_type: "audio", codec_name: "aac", sample_rate: "48000", channels: 1, channel_layout: "mono", bit_rate: "64000", duration: "12.5" }],
      format: { duration: "12.512", format_name: "mov,mp4,m4a,3gp,3g2,mj2", bit_rate: "65000" },
    };
    expect(readRecordingProbe(json)).toEqual({
      ok: true,
      probe: { duration: 12.512, sampleRate: 48000, channels: 1, channelLayout: "mono", codec: "aac", container: "mov,mp4,m4a,3gp,3g2,mj2", bitRate: 64000, hasPicture: false },
    });
  });

  it("leaves the length unknown when a live WebM says none, and takes the file's bit rate and defaults", () => {
    const json = { streams: [{ codec_type: "audio", codec_name: "opus", sample_rate: "48000" }], format: { duration: "N/A", bit_rate: "96000" } };
    expect(readRecordingProbe(json)).toEqual({
      ok: true,
      probe: { duration: null, sampleRate: 48000, channels: 1, channelLayout: null, codec: "opus", container: null, bitRate: 96000, hasPicture: false },
    });
  });

  it("takes the stream's length when the container has none, and names an unknown codec", () => {
    const json = { streams: [{ codec_type: "audio", sample_rate: "44100", channels: 2, duration: "3.0" }] };
    const read = readRecordingProbe(json);
    expect(read.ok && read.probe).toMatchObject({ duration: 3, codec: "unknown", bitRate: null, container: null, channels: 2 });
  });

  it("keeps an album cover out: an MP3 with its picture is still a recording", () => {
    const json = { streams: [{ codec_type: "audio", codec_name: "mp3", sample_rate: "44100", channels: 2 }, { codec_type: "video", codec_name: "mjpeg", disposition: { attached_pic: 1 } }], format: { duration: "4" } };
    expect(readRecordingProbe(json)).toMatchObject({ ok: true, probe: { hasPicture: false, codec: "mp3" } });
  });

  it("refuses a video, a file with no sound, an odd shape", () => {
    expect(readRecordingProbe({ streams: [{ codec_type: "video", codec_name: "h264", disposition: { attached_pic: 0 } }, { codec_type: "audio", sample_rate: "48000" }] })).toEqual({
      ok: false,
      reason: "has_picture",
      error: "the file has a video stream: it is a video, not an audio recording",
    });
    expect(readRecordingProbe({ streams: [{ codec_type: "video", codec_name: "h264" }] })).toMatchObject({ ok: false, reason: "has_picture" });
    expect(readRecordingProbe({ streams: [] })).toEqual({ ok: false, reason: "no_audio", error: "no audio stream" });
    expect(readRecordingProbe({ streams: [{ codec_type: "audio", sample_rate: "0" }] })).toMatchObject({ ok: false, reason: "no_audio" });
    expect(readRecordingProbe({ streams: "none" })).toEqual({ ok: false, reason: "unreadable", error: "ffprobe printed an unexpected shape" });
  });
});

describe("buildAudioQualityArgs", () => {
  it("decodes the sound, read only as a listed audio container, into 50 ms windows at 48 kHz, then measures the loudness", () => {
    expect(buildAudioQualityArgs("take.m4a")).toEqual([
      "-hide_banner",
      "-nostats",
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "mp3,aac,wav,ogg,flac,caf,mov,matroska",
      "-i",
      "take.m4a",
      "-vn",
      "-sn",
      "-dn",
      "-af",
      "aresample=48000,asetnsamples=n=2400:p=0,astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=Peak_level+RMS_level,ametadata=mode=print,loudnorm=I=-14:TP=-1:print_format=json",
      "-f",
      "null",
      "-",
    ]);
  });
});

describe("readAudioQuality", () => {
  it("reads loudness, peaks, the noise floor between words, the speech level and clipped windows", () => {
    const lines = [
      "Input #0, wav, from 'take.wav':",
      ...windowLines(0, "-6.0", "-20.0"),
      ...windowLines(0.05, "-inf", "-inf"),
      ...windowLines(0.1, "-0.05", "-12.0"),
      ...windowLines(0.15, "0.0", "-11.0"),
      ...windowLines(0.2, "nan", "garbage"),
      ...LOUDNESS_BLOCK,
    ];
    expect(readAudioQuality(lines.join("\n"))).toEqual({
      loudnessLufs: -21.4,
      truePeakDbtp: -3,
      peakDbfs: 0,
      noiseFloorDbfs: -120,
      speechLevelDbfs: -11,
      clippedSeconds: 0.1,
      measuredSeconds: 0.3,
    });
  });

  it("reads silence as no loudness, no peak and no true peak", () => {
    const silent = LOUDNESS_BLOCK.map((line) => line.replace('"-21.40"', '"-inf"').replace('"-3.05"', '"-inf"').replace('"0.10"', '"inf"'));
    expect(readAudioQuality([...windowLines(0, "-inf", "-inf"), ...silent].join("\r\n"))).toEqual({
      loudnessLufs: null,
      truePeakDbtp: null,
      peakDbfs: null,
      noiseFloorDbfs: -120,
      speechLevelDbfs: -120,
      clippedSeconds: 0,
      measuredSeconds: 0.1,
    });
  });

  it("answers no windows as unknown levels, and a stderr without the loudness block as null", () => {
    expect(readAudioQuality(LOUDNESS_BLOCK.join("\n"))).toMatchObject({ noiseFloorDbfs: null, speechLevelDbfs: null, peakDbfs: null, measuredSeconds: 0 });
    expect(readAudioQuality(windowLines(0, "-6", "-20").join("\n"))).toBeNull();
  });

  it("skips other astats keys and a key without a value, and reads a hostile long line in linear time", () => {
    const odd = ["[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.DC_offset=0.000", "[Parsed_ametadata_3 @ 0x1] lavfi.astats.Overall.RMS_level"];
    expect(readAudioQuality([...windowLines(0, "-6", "-20"), ...odd, ...LOUDNESS_BLOCK].join("\n"))).toMatchObject({ peakDbfs: -6, speechLevelDbfs: -20, noiseFloorDbfs: -20 });
    const hostile = `lavfi.astats.Overall.RMS_level=${"lavfi.astats.Overall.RMS_level=a".repeat(50_000)}`;
    const started = performance.now();
    expect(readAudioQuality([hostile, ...LOUDNESS_BLOCK].join("\n"))).toMatchObject({ speechLevelDbfs: null });
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("finds the loudness block after thousands of windows", () => {
    const lines = Array.from({ length: 3000 }, (_, index) => windowLines(index * 0.05, "-6", "-20")).flat();
    expect(readAudioQuality([...lines, ...LOUDNESS_BLOCK].join("\n"))).toMatchObject({ loudnessLufs: -21.4, measuredSeconds: 150 });
  });
});

describe("findAudioWarnings", () => {
  it("has nothing to say about a clean recording", () => {
    expect(findAudioWarnings(CLEAN)).toEqual([]);
  });

  it("says silent and nothing else for silence", () => {
    expect(findAudioWarnings({ ...CLEAN, loudnessLufs: null, noiseFloorDbfs: -120, speechLevelDbfs: -120 })).toEqual(["silent"]);
  });

  it("warns at the boundaries: under -32 LUFS, 0.1 s clipped, a floor over -50 dBFS, speech under 20 dB over it", () => {
    expect(findAudioWarnings({ ...CLEAN, loudnessLufs: -32 })).toEqual([]);
    expect(findAudioWarnings({ ...CLEAN, loudnessLufs: -32.1 })).toEqual(["too_quiet"]);
    expect(findAudioWarnings({ ...CLEAN, clippedSeconds: 0.05 })).toEqual([]);
    expect(findAudioWarnings({ ...CLEAN, clippedSeconds: 0.1 })).toEqual(["clipped"]);
    expect(findAudioWarnings({ ...CLEAN, noiseFloorDbfs: -50, speechLevelDbfs: -10 })).toEqual([]);
    expect(findAudioWarnings({ ...CLEAN, noiseFloorDbfs: -49.9, speechLevelDbfs: -10 })).toEqual(["noisy"]);
    expect(findAudioWarnings({ ...CLEAN, noiseFloorDbfs: -60, speechLevelDbfs: -40 })).toEqual([]);
    expect(findAudioWarnings({ ...CLEAN, noiseFloorDbfs: -60, speechLevelDbfs: -40.1 })).toEqual(["noisy"]);
    expect(findAudioWarnings({ ...CLEAN, loudnessLufs: -40, clippedSeconds: 1, noiseFloorDbfs: -30 })).toEqual(["too_quiet", "clipped", "noisy"]);
  });

  it("cannot judge noise without windows", () => {
    expect(findAudioWarnings({ ...CLEAN, noiseFloorDbfs: null, speechLevelDbfs: null })).toEqual([]);
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("inspectRecordingFile on recordings made by ffmpeg", () => {
  let dir = "";
  /** Words and pauses: a tone 0.4 s on, 0.2 s off, like speech with breaths between phrases. */
  const SPEECH = "aevalsrc=exprs='0.25*sin(2*PI*220*t)*lt(mod(t\\,0.6)\\,0.4)':s=48000:d=4";

  function make(name: string, args: string[]): string {
    const file = join(dir, name);
    const run = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file]);
    if (run.status !== 0) throw new Error(`ffmpeg could not make ${name}: ${run.stderr.toString()}`);
    return file;
  }

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "voice-recording-"));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.each([
    ["voice-memo.m4a", ["-c:a", "aac", "-f", "ipod"], "aac"],
    ["browser.mp4", ["-c:a", "aac", "-f", "mp4"], "aac"],
    ["take.wav", ["-c:a", "pcm_s16le"], "pcm_s16le"],
    ["take.mp3", ["-c:a", "libmp3lame"], "mp3"],
    ["take.caf", ["-c:a", "alac"], "alac"],
  ])("reads %s with its facts, quality and no warning", async (name, codecArgs, codec) => {
    const file = make(name, ["-f", "lavfi", "-i", SPEECH, "-ac", "1", ...codecArgs]);
    const inspected = await inspectRecordingFile(file);
    expect(inspected.ok).toBe(true);
    if (!inspected.ok) return;
    expect(inspected.audio.probe).toMatchObject({ sampleRate: 48000, channels: 1, codec, hasPicture: false });
    expect(inspected.audio.probe.duration).toBeGreaterThan(3.9);
    expect(inspected.audio.probe.duration).toBeLessThan(4.2);
    expect(inspected.audio.quality.loudnessLufs).toBeGreaterThan(-20);
    expect(inspected.audio.quality.loudnessLufs).toBeLessThan(-10);
    expect(inspected.audio.quality.clippedSeconds).toBe(0);
    expect(inspected.audio.warnings).toEqual([]);
  });

  it("takes a live WebM's length from the decoded sound, as a browser's MediaRecorder writes it", async () => {
    const file = make("recorder.webm", ["-f", "lavfi", "-i", SPEECH, "-c:a", "libopus", "-live", "1", "-f", "webm"]);
    const inspected = await inspectRecordingFile(file);
    expect(inspected.ok && inspected.audio.probe.codec).toBe("opus");
    expect(inspected.ok && inspected.audio.probe.duration).toBeGreaterThan(3.9);
    expect(inspected.ok && inspected.audio.warnings).toEqual([]);
  });

  it("keeps an MP3's album cover out of the way", async () => {
    const cover = make("cover.png", ["-f", "lavfi", "-i", "color=c=blue:s=64x64", "-frames:v", "1"]);
    const file = make("covered.mp3", ["-f", "lavfi", "-i", SPEECH, "-i", cover, "-map", "0:a", "-map", "1:v", "-c:a", "libmp3lame", "-c:v", "png", "-disposition:v", "attached_pic"]);
    expect(await inspectRecordingFile(file)).toMatchObject({ ok: true, audio: { probe: { hasPicture: false, codec: "mp3" } } });
  });

  it("warns about a quiet, a clipped, a noisy and a silent recording; stereo is no warning", async () => {
    const quiet = make("quiet.wav", ["-f", "lavfi", "-i", SPEECH, "-af", "volume=0.02"]);
    const clipped = make("clipped.wav", ["-f", "lavfi", "-i", SPEECH, "-af", "volume=8"]);
    const noisy = make("noisy.wav", ["-f", "lavfi", "-i", SPEECH, "-f", "lavfi", "-i", "anoisesrc=a=0.05:d=4:r=48000", "-filter_complex", "amix=inputs=2:normalize=0"]);
    const silent = make("silent.wav", ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=mono", "-t", "2"]);
    const stereo = make("stereo.wav", ["-f", "lavfi", "-i", SPEECH, "-ac", "2"]);
    expect(await inspectRecordingFile(quiet)).toMatchObject({ ok: true, audio: { warnings: ["too_quiet"] } });
    expect(await inspectRecordingFile(clipped)).toMatchObject({ ok: true, audio: { warnings: ["clipped"] } });
    expect(await inspectRecordingFile(noisy)).toMatchObject({ ok: true, audio: { warnings: ["noisy"] } });
    expect(await inspectRecordingFile(silent)).toMatchObject({ ok: true, audio: { warnings: ["silent"], quality: { loudnessLufs: null } } });
    expect(await inspectRecordingFile(stereo)).toMatchObject({ ok: true, audio: { warnings: [], probe: { channels: 2 } } });
  });

  it("refuses a video, a picture (not an audio container) and a file that is not media, naming the file", async () => {
    const video = make("clip.mp4", ["-f", "lavfi", "-i", "testsrc=s=160x90:d=1", "-f", "lavfi", "-i", SPEECH, "-t", "1", "-c:v", "libx264", "-c:a", "aac"]);
    const picture = make("photo.png", ["-f", "lavfi", "-i", "color=c=red:s=32x32", "-frames:v", "1"]);
    const text = join(dir, "notes.m4a");
    spawnSync("sh", ["-c", `printf 'not audio' > '${text}'`]);
    expect(await inspectRecordingFile(video)).toEqual({ ok: false, reason: "has_picture", error: `${video}: the file has a video stream: it is a video, not an audio recording` });
    expect(await inspectRecordingFile(picture)).toEqual({ ok: false, reason: "unreadable", error: `${picture}: not an MP3, AAC, WAV, Ogg, FLAC, CAF, MP4, MOV, Matroska or WebM audio file` });
    const unreadable = await inspectRecordingFile(text);
    expect(unreadable).toMatchObject({ ok: false, reason: "unreadable" });
    expect(!unreadable.ok && unreadable.error).toContain(text);
  });

  it("answers a decode failure as a value, and rejects on abort", async () => {
    expect(await measureAudioQuality(join(dir, "missing.wav"))).toEqual({ ok: false, error: `ffmpeg cannot decode ${join(dir, "missing.wav")} (code 254)` });
    const file = make("long.wav", ["-f", "lavfi", "-i", SPEECH]);
    await expect(inspectRecordingFile(file, { signal: AbortSignal.abort(new Error("stopped")) })).rejects.toThrow("stopped");
  });
});
