import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFakeIsolationProvider, createFakeMusicProvider, createFakeSttProvider } from "./fake.js";
import { DEFAULT_TRANSITIONS, MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, type FootageClip, type FootageFilm } from "./film.js";
import { getNormalizedCacheKey } from "./normalize-cache.js";
import { buildNormalizeArgs, buildVideoFilter, normalizeFootage } from "./normalize.js";
import type { FootageCharge } from "./providers.js";
import { applyClipTempos, getSourceSeconds, getStretchedSoundPath, prepareFootage, transcribeFootage, type FootageRunOptions, type PreparedClip } from "./pipeline.js";
import { findFootageProblems, probeFile, type FootageProbe } from "./probe.js";
import * as processModule from "./process.js";
import {
  buildStretchAudioArgs,
  CLIP_TEMPO_STRETCH,
  findTempoProblem,
  findTempoStretch,
  getClipTempo,
  getTempoAudioFilter,
  getTempoVideoStages,
  isTempoChanged,
  resetTempoStretch,
  scaleTimedWords,
  scaleTimeRange,
  stretchAudio,
  toPlayedSeconds,
} from "./tempo.js";

const FRAME = { width: 1080, height: 1920 };

const probe = (changes: Partial<FootageProbe> = {}): FootageProbe => ({
  duration: 10,
  width: 1080,
  height: 1920,
  rotation: 0,
  displayWidth: 1080,
  displayHeight: 1920,
  codec: "h264",
  pixelFormat: "yuv420p",
  colorTransfer: null,
  hdr: null,
  hasAudio: true,
  ...changes,
});

const clip = (changes: Partial<FootageClip> = {}): FootageClip => ({ id: "talk", source: "/in.mov", role: "talk", fit: "crop", trim: { start: 0, end: null }, script: null, ...changes });

describe("a clip's tempo", () => {
  it("is 1 when the clip sets none, and its own value otherwise", () => {
    expect(getClipTempo(clip())).toBe(1);
    expect(getClipTempo(clip({ tempo: 1.25 }))).toBe(1.25);
  });

  it("changes the speed only away from 1", () => {
    expect(isTempoChanged(1)).toBe(false);
    expect(isTempoChanged(1.05)).toBe(true);
    expect(isTempoChanged(0.9)).toBe(true);
  });

  it("is accepted from half to double speed and refused outside, as a number or not", () => {
    expect([MIN_CLIP_TEMPO, MAX_CLIP_TEMPO]).toEqual([0.5, 2]);
    expect(findTempoProblem(0.5)).toBeNull();
    expect(findTempoProblem(1.3)).toBeNull();
    expect(findTempoProblem(2)).toBeNull();
    expect(findTempoProblem(0.49)).toBe("tempo must be from 0.5 to 2, got 0.49");
    expect(findTempoProblem(2.01)).toBe("tempo must be from 0.5 to 2, got 2.01");
    expect(findTempoProblem(Number.NaN)).toBe("tempo must be from 0.5 to 2, got NaN");
    expect(findTempoProblem(Number.POSITIVE_INFINITY)).toBe("tempo must be from 0.5 to 2, got Infinity");
  });
});

describe("played seconds", () => {
  it("divide the source's seconds by the tempo, to the millisecond", () => {
    expect(toPlayedSeconds(10, 1.25)).toBe(8);
    expect(toPlayedSeconds(1.234, 1.3)).toBe(0.949);
    expect(toPlayedSeconds(3, 0.5)).toBe(6);
  });

  it("keep the source's seconds untouched at tempo 1", () => {
    expect(toPlayedSeconds(1.23456, 1)).toBe(1.23456);
  });

  it("scale every word's start and end, keeping its other fields", () => {
    const words = [
      { text: "Raz", start: 0.5, end: 1, confidence: 0.9 },
      { text: "dwa", start: 1.25, end: 2.5 },
    ];
    expect(scaleTimedWords(words, 1.25)).toEqual([
      { text: "Raz", start: 0.4, end: 0.8, confidence: 0.9 },
      { text: "dwa", start: 1, end: 2 },
    ]);
    expect(scaleTimedWords([], 1.25)).toEqual([]);
  });

  it("answer a copy of the words at tempo 1", () => {
    const words = [{ text: "Raz", start: 0.5, end: 1 }];
    const scaled = scaleTimedWords(words, 1);
    expect(scaled).toEqual(words);
    expect(scaled).not.toBe(words);
  });

  it("scale a range, and keep the same range at tempo 1", () => {
    const range = { clip: "talk", start: 2.5, end: 5 };
    expect(scaleTimeRange(range, 1.25)).toEqual({ clip: "talk", start: 2, end: 4 });
    expect(scaleTimeRange(range, 1)).toBe(range);
  });
});

describe("the tempo's filters", () => {
  it("stretch the picture's timestamps from zero, and nothing at tempo 1", () => {
    expect(getTempoVideoStages(1.25)).toEqual(["setpts=(PTS-STARTPTS)/1.25"]);
    expect(getTempoVideoStages(1)).toEqual([]);
  });

  it("stretch the sound with rubberband keeping the channels together, or with atempo", () => {
    expect(getTempoAudioFilter(1.25, "rubberband")).toBe("rubberband=tempo=1.25:channels=together");
    expect(getTempoAudioFilter(0.8, "atempo")).toBe("atempo=0.8");
  });
});

describe("buildNormalizeArgs with a tempo", () => {
  it("answers the same arguments for tempo 1 as for a clip without a tempo", () => {
    const input = { file: "/in.mov", probe: probe(), frame: FRAME, output: "/out.mp4" };
    expect(buildNormalizeArgs({ ...input, clip: clip({ tempo: 1 }) })).toEqual(buildNormalizeArgs({ ...input, clip: clip() }));
  });

  it("stretches the picture before the frame rate, stretches the sound with atempo and cuts the output to the played length", () => {
    const args = buildNormalizeArgs({ clip: clip({ tempo: 1.25, trim: { start: 1, end: 6 } }), file: "/in.mov", probe: probe(), frame: FRAME, output: "/out.mp4" });
    expect(CLIP_TEMPO_STRETCH).toBe("atempo");
    expect(args[args.indexOf("-t") + 1]).toBe("4.000");
    expect(args[args.indexOf("-filter_complex") + 1]).toBe("[0:v]setpts=(PTS-STARTPTS)/1.25,fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,format=yuv420p[v]");
    expect(args.slice(args.indexOf("-af"), args.indexOf("-af") + 2)).toEqual(["-af", "atempo=1.25,apad"]);
    expect(args.indexOf("-af")).toBeGreaterThan(args.lastIndexOf("-map"));
  });

  it("stretches a blurred fit's picture and a silent clip's sound with atempo when asked", () => {
    const args = buildNormalizeArgs({ clip: clip({ tempo: 0.8, fit: "blur" }), file: "/in.mov", probe: probe({ hasAudio: false }), frame: FRAME, output: "/out.mp4", stretch: "atempo" });
    expect(args[args.indexOf("-t") + 1]).toBe("12.500");
    expect(args[args.indexOf("-filter_complex") + 1]?.startsWith("[0:v]setpts=(PTS-STARTPTS)/0.8,fps=30,scale=")).toBe(true);
    expect(args.slice(args.indexOf("-af"), args.indexOf("-af") + 2)).toEqual(["-af", "atempo=0.8,apad"]);
  });

  it("refuses a tempo out of range, naming the clip", () => {
    expect(() => buildNormalizeArgs({ clip: clip({ tempo: 3 }), file: "/in.mov", probe: probe(), frame: FRAME, output: "/out.mp4" })).toThrow("Normalizing clip talk: tempo must be from 0.5 to 2, got 3.");
  });

  it("leaves the video filter of a clip without a tempo as it was", () => {
    expect(buildVideoFilter({ fit: "crop", frame: FRAME, hdr: null, transfer: null })).toBe(buildVideoFilter({ fit: "crop", frame: FRAME, hdr: null, transfer: null, tempo: 1 }));
  });
});

describe("the shared normalized clip's key with a tempo", () => {
  const parts = { version: 3, sha256: "a".repeat(64), trim: { start: 0, end: null }, fit: "crop" as const, frame: FRAME };

  it("is the key of a clip without a tempo at tempo 1", () => {
    expect(getNormalizedCacheKey({ ...parts, tempo: 1 })).toBe(getNormalizedCacheKey(parts));
  });

  it("differs for every other tempo", () => {
    const keys = new Set([getNormalizedCacheKey(parts), getNormalizedCacheKey({ ...parts, tempo: 1.25 }), getNormalizedCacheKey({ ...parts, tempo: 1.3 })]);
    expect(keys.size).toBe(3);
  });

  it("differs by the stretch at a tempo, so a clip stretched another way is made again, and ignores it at tempo 1", () => {
    expect(getNormalizedCacheKey({ ...parts, tempo: 1.25, stretch: "atempo" })).not.toBe(getNormalizedCacheKey({ ...parts, tempo: 1.25 }));
    expect(getNormalizedCacheKey({ ...parts, tempo: 1.25, stretch: "atempo" })).not.toBe(getNormalizedCacheKey({ ...parts, tempo: 1.25, stretch: "rubberband" }));
    expect(getNormalizedCacheKey({ ...parts, tempo: 1, stretch: "atempo" })).toBe(getNormalizedCacheKey(parts));
  });
});

describe("findFootageProblems with a tempo", () => {
  it("names a tempo out of range, and nothing for one in range", () => {
    expect(findFootageProblems(clip({ tempo: 2.5 }), probe())).toEqual(["tempo must be from 0.5 to 2, got 2.5"]);
    expect(findFootageProblems(clip({ tempo: 1.25 }), probe())).toEqual([]);
  });
});

describe("buildStretchAudioArgs", () => {
  it("stretches any sound into a lossless WAV, FLAC or MP3 by the output's extension", () => {
    expect(buildStretchAudioArgs({ input: "/sfx.mp3", output: "/out/sfx.wav", tempo: 1.2, stretch: "rubberband" })).toEqual(["-v", "error", "-y", "-i", "/sfx.mp3", "-vn", "-af", "rubberband=tempo=1.2:channels=together", "-c:a", "pcm_f32le", "/out/sfx.wav"]);
    expect(buildStretchAudioArgs({ input: "/a.wav", output: "/out/a.FLAC", tempo: 1.2, stretch: "atempo" }).slice(-3)).toEqual(["-c:a", "flac", "/out/a.FLAC"]);
    expect(buildStretchAudioArgs({ input: "/a.wav", output: "/out/a.mp3", tempo: 1.2, stretch: "atempo" }).slice(-5)).toEqual(["-c:a", "libmp3lame", "-q:a", "2", "/out/a.mp3"]);
  });

  it("refuses a tempo out of range, naming the input", () => {
    expect(() => buildStretchAudioArgs({ input: "/a.wav", output: "/b.wav", tempo: 0.4, stretch: "atempo" })).toThrow("Stretching /a.wav: tempo must be from 0.5 to 2, got 0.4.");
  });
});

describe("findTempoStretch", () => {
  afterEach(() => {
    resetTempoStretch();
    vi.restoreAllMocks();
  });

  it("answers rubberband when ffmpeg lists it, asking ffmpeg once", async () => {
    const run = vi.spyOn(processModule, "runProcess").mockResolvedValue({ kind: "exited", code: 0, stdout: " ..C atempo            A->A       Adjust audio tempo.\n ..C rubberband        A->A       Apply time-stretching.\n", stderr: "", signal: null });
    expect(await findTempoStretch()).toBe("rubberband");
    expect(await findTempoStretch()).toBe("rubberband");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("falls back to atempo without rubberband, and when ffmpeg fails", async () => {
    vi.spyOn(processModule, "runProcess").mockResolvedValueOnce({ kind: "exited", code: 0, stdout: " ..C atempo            A->A       Adjust audio tempo.\n", stderr: "", signal: null });
    expect(await findTempoStretch()).toBe("atempo");
    resetTempoStretch();
    vi.spyOn(processModule, "runProcess").mockResolvedValueOnce({ kind: "exited", code: 1, stdout: "", stderr: "boom", signal: null });
    expect(await findTempoStretch()).toBe("atempo");
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;
/** One frame at 30 fps: how close two streams' lengths must be. */
const FRAME_SECONDS = 1 / 30;

/** A stream's length in seconds as ffprobe reads it (`v:0` or `a:0`). */
function readStreamSeconds(file: string, stream: "v:0" | "a:0"): number {
  const probed = spawnSync("ffprobe", ["-v", "error", "-select_streams", stream, "-show_entries", "stream=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(probed.stdout.trim());
}

/** The main frequency of a file's sound: zero crossings of its mono samples over its middle second, halved. */
function readToneHz(file: string): number {
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-ss", "1", "-t", "1", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 16 * 1024 * 1024 });
  const buffer = raw.stdout;
  const samples = new Float32Array(buffer.buffer, buffer.byteOffset, Math.floor(buffer.byteLength / 4));
  let crossings = 0;
  for (let index = 1; index < samples.length; index += 1) {
    const before = samples[index - 1] ?? 0;
    const now = samples[index] ?? 0;
    if ((before < 0 && now >= 0) || (before >= 0 && now < 0)) crossings += 1;
  }
  return crossings / 2 / (samples.length / 48_000);
}

describe.runIf(hasFfmpeg)("a clip at a tempo with ffmpeg", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-tempo-"));
    resetTempoStretch();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    resetTempoStretch();
  });

  function make(file: string, args: string[]): string {
    mkdirSync(dirname(file), { recursive: true });
    const result = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ffmpeg could not make ${file}: ${result.stderr}`);
    return file;
  }

  /** A synthetic 10 s clip: a moving test picture and a 440 Hz tone. */
  function makeSource(name = "talk.mov", seconds = 10): string {
    return make(join(dir, name), ["-f", "lavfi", "-i", `testsrc2=s=108x192:r=30:d=${String(seconds)}`, "-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${String(seconds)}`, "-shortest", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "pcm_s16le"]);
  }

  for (const stretch of ["rubberband", "atempo"] as const) {
    it(`plays a 10 s clip at 1.25 in 8 s on both streams, 30 fps and the pitch kept (${stretch})`, async () => {
      const source = makeSource();
      const probed = await probeFile(source);
      if (!probed.ok) throw new Error(probed.error);
      const output = join(dir, "out", "talk.mp4");
      mkdirSync(dirname(output), { recursive: true });
      await normalizeFootage({ clip: clip({ source, tempo: 1.25 }), file: source, probe: probed.probe, frame: { width: 108, height: 192 }, output, stretch });
      expect(Math.abs(readStreamSeconds(output, "v:0") - 8)).toBeLessThanOrEqual(FRAME_SECONDS);
      expect(Math.abs(readStreamSeconds(output, "a:0") - 8)).toBeLessThanOrEqual(FRAME_SECONDS);
      const rate = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "csv=p=0", output], { encoding: "utf8" });
      expect(rate.stdout.trim()).toBe("30/1");
      expect(Math.abs(readToneHz(output) - 440)).toBeLessThan(440 * 0.02);
    });
  }

  it("ends an AAC clip's stretched sound with its picture: rubberband's dropped tail is padded to the played length", async () => {
    // A phone clip's sound is AAC: rubberband loses ~50 ms of its tail on a 6 s source at 1.2 without the pad.
    const source = make(join(dir, "phone.mov"), ["-f", "lavfi", "-i", "testsrc2=s=108x192:r=30:d=6", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=6", "-shortest", "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac"]);
    const probed = await probeFile(source);
    if (!probed.ok) throw new Error(probed.error);
    for (const tempo of [1.2, 1.25]) {
      const output = join(dir, "out", `phone-${String(tempo)}.mp4`);
      mkdirSync(dirname(output), { recursive: true });
      await normalizeFootage({ clip: clip({ source, tempo }), file: source, probe: probed.probe, frame: { width: 108, height: 192 }, output, stretch: "rubberband" });
      expect(Math.abs(readStreamSeconds(output, "a:0") - 6 / tempo)).toBeLessThanOrEqual(FRAME_SECONDS);
      expect(Math.abs(readStreamSeconds(output, "v:0") - 6 / tempo)).toBeLessThanOrEqual(FRAME_SECONDS);
    }
  });

  it("stretches a sound with this machine's stretch, the pitch kept", async () => {
    const tone = make(join(dir, "sfx.wav"), ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=4"]);
    const output = join(dir, "stretched", "sfx.wav");
    await stretchAudio({ input: tone, output, tempo: 0.8 });
    expect(Math.abs(readStreamSeconds(output, "a:0") - 5)).toBeLessThanOrEqual(FRAME_SECONDS);
    expect(Math.abs(readToneHz(output) - 440)).toBeLessThan(440 * 0.02);
  });

  function film(clips: FootageClip[]): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "pl",
      clips,
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: null,
    };
  }

  it("prepares a clip at a tempo in played seconds, beside a b-roll at its own speed, and caches each by its tempo", async () => {
    const talk = makeSource("talk.mov");
    const street = makeSource("street.mov", 4);
    const cacheDir = join(dir, "normalized");
    const clips = [clip({ id: "talk", source: talk, tempo: 1.25 }), clip({ id: "street", source: street, role: "broll" })];
    const prepared = await prepareFootage(film(clips), { buildDir: join(dir, "build"), log: () => undefined, frame: { width: 108, height: 192 }, normalizeCacheDir: cacheDir });
    if (!prepared.ok) throw new Error(prepared.error);
    const [first, second] = prepared.value;
    expect(first?.duration).toBe(8);
    expect(first && getSourceSeconds(first)).toBe(10);
    expect(second?.duration).toBe(4);
    expect(Math.abs(readStreamSeconds(join(dir, "build", "clips", "talk.mp4"), "v:0") - 8)).toBeLessThanOrEqual(FRAME_SECONDS);
    expect(JSON.parse(readFileSync(join(dir, "build", "clips", "talk.json"), "utf8"))).toMatchObject({ tempo: 1.25 });
    expect("tempo" in JSON.parse(readFileSync(join(dir, "build", "clips", "street.json"), "utf8"))).toBe(false);
    // The same clip at 1.0 is another entry: it normalizes again instead of taking the stretched copy.
    const plain = await prepareFootage(film([clip({ id: "talk", source: talk })]), { buildDir: join(dir, "build2"), log: () => undefined, frame: { width: 108, height: 192 }, normalizeCacheDir: cacheDir });
    if (!plain.ok) throw new Error(plain.error);
    expect(plain.value[0]?.normalizeCache?.outcome).toBe("stored");
    expect(plain.value[0]?.duration).toBe(10);
  });

  function options(changes: Partial<FootageRunOptions> = {}) {
    const providers = {
      stt: createFakeSttProvider({ transcripts: { talk: [{ text: "Raz", start: 1, end: 1.5 }, { text: "dwa", start: 5, end: 6.25 }] } }),
      isolation: createFakeIsolationProvider(),
      music: createFakeMusicProvider(),
    };
    const run: FootageRunOptions = { buildDir: join(dir, "build"), cacheDir: join(dir, "cache"), providers, isCommit: true, isPlaceholder: false, log: () => undefined, ...changes };
    return { run, providers };
  }

  function preparedTalk(tempo: number | undefined): PreparedClip {
    const source = makeSource("talk.mov", 6);
    const probed = probe({ duration: 6, audioStream: 0 });
    return { clip: clip({ source, ...(tempo === undefined ? {} : { tempo }) }), source, probe: probed, file: join(dir, "build", "clips", "talk.mp4"), duration: 6 / (tempo ?? 1) };
  }

  it("transcribes the source once, pays its seconds, and answers the words and the sound in played seconds", async () => {
    const charges: FootageCharge[] = [];
    const { run, providers } = options({ onCharge: (charge) => charges.push(charge) });
    const result = await transcribeFootage(film([]), [preparedTalk(1.25)], run);
    if (!result.ok || result.value.kind !== "ready") throw new Error("expected transcripts");
    expect(providers.stt.calls.map((call) => call.audio)).toEqual([join(dir, "build", "audio", "talk.wav")]);
    expect(Math.abs(readStreamSeconds(join(dir, "build", "audio", "talk.wav"), "a:0") - 6)).toBeLessThanOrEqual(FRAME_SECONDS);
    expect(charges.map((charge) => charge.units)).toEqual([6]);
    expect(result.value.words.talk).toEqual([
      { text: "Raz", start: 0.8, end: 1.2 },
      { text: "dwa", start: 4, end: 5 },
    ]);
    expect(result.value.speech.talk).toBe(getStretchedSoundPath(join(dir, "build"), "talk"));
    expect(Math.abs(readStreamSeconds(result.value.speech.talk ?? "", "a:0") - 4.8)).toBeLessThanOrEqual(FRAME_SECONDS);
    // A second build at another tempo reads the same cached transcript: nothing is bought again.
    const again = options();
    const second = await transcribeFootage(film([]), [preparedTalk(1)], again.run);
    if (!second.ok || second.value.kind !== "ready") throw new Error("expected transcripts");
    expect(again.providers.stt.calls).toEqual([]);
    expect(second.value.words.talk).toEqual([
      { text: "Raz", start: 1, end: 1.5 },
      { text: "dwa", start: 5, end: 6.25 },
    ]);
    expect(second.value.speech.talk).toBe(join(dir, "build", "audio", "talk.wav"));
  });

  it("asks for the source's seconds in a dry run", async () => {
    const { run } = options({ isCommit: false });
    const result = await transcribeFootage(film([]), [preparedTalk(1.25)], run);
    if (!result.ok || result.value.kind !== "dry-run") throw new Error("expected a dry run");
    expect(result.value.steps).toEqual([{ kind: "transcribe", item: "clip talk", provider: "fake", seconds: 6 }]);
  });

  it("spreads a placeholder script over the source, then scales it", async () => {
    const { run } = options({ isPlaceholder: true, isCommit: false });
    const talk = preparedTalk(1.5);
    const result = await transcribeFootage(film([]), [{ ...talk, clip: { ...talk.clip, script: "Raz dwa" } }], run);
    if (!result.ok || result.value.kind !== "ready") throw new Error("expected transcripts");
    const words = result.value.words.talk ?? [];
    expect(words.map((word) => word.text)).toEqual(["Raz", "dwa"]);
    expect(Math.max(...words.map((word) => word.end))).toBeLessThanOrEqual(4);
    expect(existsSync(getStretchedSoundPath(join(dir, "build"), "talk"))).toBe(true);
  });

  /**
   * A synthetic stereo voice: a glottal pulse train at a speech-like gliding pitch through four formant resonators,
   * in syllables, the right channel 0.4 ms behind the left (two microphones a few centimetres apart, as a phone records).
   */
  function makeVoice(file: string, seconds = 4): string {
    const rate = 48_000;
    const left = new Float64Array(rate * seconds);
    let phase = 0;
    for (let index = 0; index < left.length; index += 1) {
      const time = index / rate;
      const before = phase;
      phase += (110 + 25 * Math.sin(2 * Math.PI * 0.7 * time)) / rate;
      left[index] = Math.floor(phase) > Math.floor(before) ? 1 : 0;
    }
    for (const [hz, bandwidth] of [[700, 110], [1220, 120], [2600, 160], [3500, 250]] as const) {
      const radius = Math.exp((-Math.PI * bandwidth) / rate);
      const cosine = 2 * radius * Math.cos((2 * Math.PI * hz) / rate);
      let previous = 0;
      let earlier = 0;
      for (let index = 0; index < left.length; index += 1) {
        const value = (1 - radius) * (left[index] ?? 0) + cosine * previous - radius * radius * earlier;
        earlier = previous;
        previous = value;
        left[index] = value;
      }
    }
    const peak = left.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    const delay = Math.round(0.0004 * rate);
    const samples = new Float32Array(left.length * 2);
    for (let index = 0; index < left.length; index += 1) {
      const syllable = 0.5 + 0.5 * Math.max(0, Math.sin((2 * Math.PI * 4 * index) / rate));
      samples[index * 2] = ((left[index] ?? 0) / peak) * 0.5 * syllable;
      const behind = index - delay;
      samples[index * 2 + 1] = behind < 0 ? 0 : ((left[behind] ?? 0) / peak) * 0.5 * (0.5 + 0.5 * Math.max(0, Math.sin((2 * Math.PI * 4 * behind) / rate)));
    }
    mkdirSync(dirname(file), { recursive: true });
    const result = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(rate), "-ac", "2", "-i", "-", "-c:a", "pcm_f32le", file], { input: Buffer.from(samples.buffer) });
    if (result.status !== 0) throw new Error(`ffmpeg could not write the voice ${file}: ${result.stderr.toString()}`);
    return file;
  }

  /** The level (dB RMS) of a file's downmixed sound in a half-octave band around `hz`: how a phone speaker hears it. */
  function readBandDb(file: string, hz: number): number {
    const filter = `pan=mono|c0=0.5*c0+0.5*c1,bandpass=f=${String(hz)}:width_type=o:w=0.5,astats=measure_perchannel=RMS_level:measure_overall=none`;
    const result = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", filter, "-f", "null", "-"], { encoding: "utf8" });
    const level = /RMS level dB: (-?[\d.]+)/.exec(result.stderr)?.[1];
    if (level === undefined) throw new Error(`No RMS level for ${file} at ${String(hz)} Hz: ${result.stderr}`);
    return Number(level);
  }

  it("keeps a stereo voice's timbre when a clip's sound plays at 1.1 and 1.25: every band within 0.3 dB of the source", async () => {
    const voice = makeVoice(join(dir, "voice.wav"));
    const bands = [250, 500, 700, 1000, 1400, 2000, 2600, 3500, 5000];
    const source = bands.map((hz) => readBandDb(voice, hz));
    for (const tempo of [1.1, 1.25]) {
      const buildDir = join(dir, `build-${String(tempo)}`);
      const scaled = await applyClipTempos([preparedTalk(tempo)], { words: {}, speech: { talk: voice } }, { buildDir });
      const played = scaled.speech.talk ?? "";
      expect(Math.abs(readStreamSeconds(played, "a:0") - 4 / tempo)).toBeLessThanOrEqual(FRAME_SECONDS);
      const moved = bands.map((hz, index) => Math.abs(readBandDb(played, hz) - (source[index] ?? 0)));
      expect(Math.max(...moved)).toBeLessThanOrEqual(0.3);
    }
  });

  it("stretches a clip's sound once per sound, tempo and build folder, and again when either changes", async () => {
    const voice = makeVoice(join(dir, "voice.wav"));
    const buildDir = join(dir, "build");
    const stretch = async (tempo: number): Promise<{ runs: string[]; file: string }> => {
      const runs: string[] = [];
      const scaled = await applyClipTempos([preparedTalk(tempo)], { words: {}, speech: { talk: voice } }, { buildDir, onRun: (id) => runs.push(id) });
      return { runs, file: scaled.speech.talk ?? "" };
    };
    const first = await stretch(1.1);
    expect(first.runs).toEqual(["talk"]);
    const bytes = readFileSync(first.file);
    const second = await stretch(1.1);
    expect(second).toEqual({ runs: [], file: first.file });
    expect(readFileSync(second.file).equals(bytes)).toBe(true);
    expect((await stretch(1.25)).runs).toEqual(["talk"]);
    expect((await stretch(1.25)).runs).toEqual([]);
    rmSync(first.file);
    expect((await stretch(1.25)).runs).toEqual(["talk"]);
    makeVoice(join(dir, "other", "voice.wav"));
    writeFileSync(voice, readFileSync(join(dir, "other", "voice.wav")).subarray(0, 200_000));
    expect((await stretch(1.25)).runs).toEqual(["talk"]);
  });

  it("leaves a clip without a sound file as it is, scaling only its words", async () => {
    const talk = preparedTalk(1.25);
    const scaled = await applyClipTempos([talk], { words: { talk: [{ text: "Raz", start: 2.5, end: 5 }] }, speech: {} }, { buildDir: join(dir, "build") });
    expect(scaled).toEqual({ words: { talk: [{ text: "Raz", start: 2, end: 4 }] }, speech: {} });
  });
});
