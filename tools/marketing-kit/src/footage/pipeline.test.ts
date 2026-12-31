import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BrandColors } from "../config/colors.js";
import { createFakeIsolationProvider, createFakeMusicProvider, createFakeSttProvider } from "./fake.js";
import { DEFAULT_TRANSITIONS, type FootageClip, type FootageFilm } from "./film.js";
import { getClipCacheKey, getIsolatedCache } from "./paid.js";
import type { FootageCharge } from "./providers.js";
import { createPreparedClipHasher, cutFootage, getEdlPath, getHyperframesRenderArgs, getMusicPaidStep, getSpeechChainFiles, getStudyFrame, prepareFootage, readEdlFile, readRenderPercent, renderFootage, transcribeFootage, type FootageRunOptions, type PreparedClip, type PrepareFootageOptions } from "./pipeline.js";
import type { FootageProbe } from "./probe.js";
import { buildMusicArgs } from "./render.js";

const PROBE: FootageProbe = { duration: 6, width: 1080, height: 1920, rotation: 0, displayWidth: 1080, displayHeight: 1920, codec: "h264", pixelFormat: "yuv420p", colorTransfer: null, hdr: null, hasAudio: true };

describe("the footage pipeline without ffmpeg", () => {
  let dir: string;
  let lines: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-pipeline-"));
    lines = [];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function clip(id: string, role: FootageClip["role"], script: string | null): PreparedClip {
    const source = join(dir, `${id}.mov`);
    writeFileSync(source, `bytes of ${id}`);
    return { clip: { id, source, role, fit: "auto", trim: { start: 0, end: null }, script }, source, probe: PROBE, file: join(dir, "build", "clips", `${id}.mp4`), duration: 6 };
  }

  function film(changes: Partial<FootageFilm> = {}): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "pl",
      clips: [],
      isolateVoice: true,
      cut: { fillers: ["y"], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "prompt", prompt: "calm" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: { headline: "Try", url: "example.com", note: "" },
      ...changes,
    };
  }

  function options(changes: Partial<FootageRunOptions> = {}) {
    const providers = { stt: createFakeSttProvider(), isolation: createFakeIsolationProvider(), music: createFakeMusicProvider() };
    const run: FootageRunOptions = { buildDir: join(dir, "build"), cacheDir: join(dir, "cache"), providers, isCommit: false, isPlaceholder: false, log: (line) => lines.push(line), ...changes };
    return { run, providers };
  }

  it("refuses a clip id that is not a plain id, before any file is touched (issue #1876)", async () => {
    const { run } = options();
    const source = join(dir, "talk.mov");
    writeFileSync(source, "bytes");
    const result = await prepareFootage(film({ clips: [{ id: "../talk", source, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }] }), run);
    expect(result).toEqual({ ok: false, error: 'clip "../talk": the id must be lowercase letters, digits and hyphens, e.g. calculator-tour', failure: { kind: "input" } });
    expect(existsSync(join(dir, "build"))).toBe(false);
  });

  it("refuses a film id that is not a plain id (issue #1876)", async () => {
    const { run } = options();
    const source = join(dir, "talk.mov");
    writeFileSync(source, "bytes");
    const result = await prepareFootage(film({ id: "street/../../x", clips: [{ id: "talk", source, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }] }), run);
    expect(result).toEqual({ ok: false, error: 'footage film "street/../../x": the id must be lowercase letters, digits and hyphens, e.g. calculator-tour', failure: { kind: "input" } });
  });

  it("lists every paid call with its length and calls no provider without --commit", async () => {
    const { run, providers } = options();
    const result = await transcribeFootage(film(), [clip("talk", "talk", null), clip("street", "broll", null)], run);
    expect(result).toEqual({
      ok: true,
      value: {
        kind: "dry-run",
        steps: [
          { kind: "isolate", item: "clip talk", provider: "fake", seconds: 6 },
          { kind: "transcribe", item: "clip talk", provider: "fake", seconds: 6 },
          { kind: "music", item: "film", provider: "fake", seconds: 15 },
        ],
      },
    });
    expect(providers.stt.calls).toHaveLength(0);
    expect(providers.isolation.calls).toHaveLength(0);
    expect(providers.music.calls).toHaveLength(0);
    expect(lines.at(-2)).toBe("footage estimate: 3 paid calls, 27.0 s of audio or music billed by the providers' per-minute rates.");
    expect(existsSync(join(dir, "cache"))).toBe(false);
  });

  it("refuses key terms over Scribe's limits before any paid call", async () => {
    const { run, providers } = options({ isCommit: true });
    const result = await transcribeFootage(film({ keyTerms: ["x".repeat(51)] }), [clip("talk", "talk", null)], run);
    expect(result).toEqual({ ok: false, error: `footage film street: key term "${"x".repeat(51)}": 51 characters, at most 50.`, failure: { kind: "input" } });
    expect(providers.stt.calls).toHaveLength(0);
    expect(providers.isolation.calls).toHaveLength(0);
  });

  it("needs no paid music for a local file or none", () => {
    const { run } = options();
    expect(getMusicPaidStep(film({ music: { source: { kind: "none" }, volume: 0.3, duckedVolume: 0.1 } }), run, 10)).toBeNull();
    expect(getMusicPaidStep(film({ music: { source: { kind: "file", path: "/m.mp3" }, volume: 0.3, duckedVolume: 0.1 } }), run, 10)).toBeNull();
    expect(getMusicPaidStep(film({ music: { source: { kind: "video", description: "", tags: [] }, volume: 0.3, duckedVolume: 0.1 } }), run, 10)).toEqual({ kind: "music", item: "film", provider: "fake", seconds: 10 });
  });

  it("writes the cut as an EDL a person can edit, and reads the edited file back", () => {
    const clips = [clip("talk", "talk", null), clip("street", "broll", null)];
    const path = getEdlPath(join(dir, "build"), false);
    const edl = cutFootage(film(), clips, { talk: [{ text: "Hej", start: 1, end: 1.5 }] }, path);
    expect(edl.segments.map((segment) => segment.clip)).toEqual(["talk", "street"]);
    const edited = JSON.parse(readFileSync(path, "utf8")) as { segments: { transition: string }[] };
    (edited.segments[1] as { transition: string }).transition = "whoosh";
    writeFileSync(path, JSON.stringify(edited));
    const read = readEdlFile(film(), clips, path);
    expect(read.ok && read.value.segments[1]?.transition).toBe("whoosh");
    writeFileSync(path, JSON.stringify({ ...edited, segments: [{ id: "s1", clip: "gone", start: 0, end: 1, transition: "cut", motion: "none" }] }));
    expect(readEdlFile(film(), clips, path)).toEqual({ ok: false, error: `${path}: segments[0].clip: no clip "gone" in the film`, failure: { kind: "input" } });
    expect(getEdlPath("/b", true)).toBe("/b/edl.placeholder.json");
    writeFileSync(path, JSON.stringify({ ...edited, segments: [{ id: "s1", clip: "talk", start: 0, end: 1, transition: "cut", motion: "none", caption: { bottom: 1900 } }] }));
    const outside = readEdlFile(film(), clips, path);
    expect(outside.ok ? "" : outside.error).toContain("segments[0].caption.bottom: 1900 px leaves no room for a caption card");
  });

  it("ends a render on a full temp folder with a sentence, before the music is bought or any step runs", async () => {
    const { run, providers } = options({ isCommit: true });
    const clips = [clip("talk", "talk", null)];
    const edl = cutFootage(film(), clips, { talk: [{ text: "Hej", start: 1, end: 1.5 }] }, getEdlPath(run.buildDir, false));
    lines.length = 0;
    const tempDir = join(dir, "small-tmp");
    const result = await renderFootage(film(), clips, { kind: "ready", words: { talk: [{ text: "Hej", start: 1, end: 1.5 }] }, speech: { talk: join(dir, "talk.mp3") } }, edl, {
      ...run,
      brand: { name: "Brand", locale: "pl-PL", colors: {} as BrandColors, fonts: { heading: null, body: null }, logo: null },
      sfx: {},
      quality: "draft",
      output: join(dir, "out", "film.mp4"),
      tempDir,
      readFreeBytes: (folder) => (folder === tempDir ? 300 * 1024 ** 2 : 50 * 1024 ** 3),
    });
    expect(result).toEqual({
      ok: false,
      error: `not enough disk space to render: the temp folder ${tempDir} has 0.3 GiB free and a hyperframes render needs 1.0 GiB; hyperframes extracts the clips' frames there (hundreds of MB per minute of film): point TMPDIR (or renderFootage's tempDir) at a data volume, not a small tmpfs.`,
      failure: { kind: "process" },
    });
    expect(providers.music.calls).toEqual([]);
    expect(lines).toEqual([]);
    expect(existsSync(join(run.buildDir, "assets"))).toBe(false);
  });

  it("ends a render with an invalid finishVideo with a sentence, before the music is bought or any step runs (issue #1068)", async () => {
    const { run, providers } = options({ isCommit: true });
    const clips = [clip("talk", "talk", null)];
    const edl = cutFootage(film(), clips, { talk: [{ text: "Hej", start: 1, end: 1.5 }] }, getEdlPath(run.buildDir, false));
    lines.length = 0;
    const result = await renderFootage(film(), clips, { kind: "ready", words: { talk: [{ text: "Hej", start: 1, end: 1.5 }] }, speech: { talk: join(dir, "talk.mp3") } }, edl, {
      ...run,
      brand: { name: "Brand", locale: "pl-PL", colors: {} as BrandColors, fonts: { heading: null, body: null }, logo: null },
      sfx: {},
      quality: "draft",
      output: join(dir, "out", "film.mp4"),
      finishVideo: { preset: "veryfast", crf: 60, maxBitrate: "12G" },
    });
    expect(result).toEqual({
      ok: false,
      error: 'finishVideo.crf must be a whole number from 0 to 51, got 60. finishVideo.maxBitrate must be a positive rate such as "12M" or "12000k", got "12G".',
      failure: { kind: "input" },
    });
    expect(providers.music.calls).toEqual([]);
    expect(lines).toEqual([]);
    expect(existsSync(join(run.buildDir, "assets"))).toBe(false);
  });
});

describe("getStudyFrame", () => {
  it("scales the format's frame to the width, both sides even", () => {
    expect(getStudyFrame({ format: "9:16" })).toEqual({ width: 540, height: 960 });
    expect(getStudyFrame({ format: "9:16" }, 32)).toEqual({ width: 32, height: 56 });
    expect(getStudyFrame({ format: "9:16" }, 33)).toEqual({ width: 34, height: 60 });
    expect(getStudyFrame({ format: "1:1" }, 300)).toEqual({ width: 300, height: 300 });
  });

  it("never goes past the format's own frame nor under two pixels", () => {
    expect(getStudyFrame({ format: "9:16" }, 4000)).toEqual({ width: 1080, height: 1920 });
    expect(getStudyFrame({ format: "9:16" }, 0)).toEqual({ width: 2, height: 4 });
  });
});

describe("readRenderPercent", () => {
  it("reads the last percentage of a hyperframes line, and nothing from other lines", () => {
    expect(readRenderPercent("Capturing frames  42%")).toBe(42);
    expect(readRenderPercent("[3/4] encoding 12.5 % done, 87.5%")).toBe(87.5);
    expect(readRenderPercent("Rendered 90 frames")).toBeNull();
    expect(readRenderPercent("150%")).toBeNull();
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

describe.runIf(hasFfmpeg)("transcribeFootage's speech (issue #1139)", () => {
  let dir: string;
  let lines: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-transcribe-"));
    lines = [];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function make(file: string, args: string[]): string {
    mkdirSync(dirname(file), { recursive: true });
    const result = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ffmpeg could not make ${file}: ${result.stderr}`);
    return file;
  }

  /** A 6 s clip whose sound is a quiet 440 Hz tone (about -40 LUFS), stored lossless. */
  function clip(id: string, role: FootageClip["role"], script: string | null): PreparedClip {
    const tone = "sine=frequency=440:sample_rate=48000:duration=6,volume=0.08";
    const source = make(join(dir, `${id}.mov`), ["-f", "lavfi", "-i", "color=c=black:s=64x64:d=6", "-f", "lavfi", "-i", tone, "-shortest", "-pix_fmt", "yuv420p", "-c:a", "pcm_s16le"]);
    return { clip: { id, source, role, fit: "auto", trim: { start: 0, end: null }, script }, source, probe: PROBE, file: join(dir, "build", "clips", `${id}.mp4`), duration: 6 };
  }

  function film(changes: Partial<FootageFilm> = {}): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "pl",
      clips: [],
      isolateVoice: true,
      cut: { fillers: ["y"], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
      captions: true,
      endCard: null,
      ...changes,
    };
  }

  function options(changes: Partial<FootageRunOptions> = {}) {
    const providers = { stt: createFakeSttProvider(), isolation: createFakeIsolationProvider(), music: createFakeMusicProvider() };
    const run: FootageRunOptions = { buildDir: join(dir, "build"), cacheDir: join(dir, "cache"), providers, isCommit: false, isPlaceholder: false, log: (line) => lines.push(line), ...changes };
    return { run, providers };
  }

  async function seedIsolatedVoice(entry: FootageFilm, prepared: PreparedClip, run: FootageRunOptions): Promise<void> {
    const isolated = getIsolatedCache(entry, await getClipCacheKey(prepared.source, prepared.clip), run);
    if (isolated === null) throw new Error("the film isolates the voice");
    mkdirSync(join(isolated.path, ".."), { recursive: true });
    // A real (MP3) answer, as the provider's file is cached.
    make(isolated.path, ["-f", "lavfi", "-i", "sine=frequency=330:sample_rate=44100:duration=6", "-c:a", "libmp3lame", "-q:a", "2"]);
  }

  it("sends the film's key terms to speech to text and counts them on the charge", async () => {
    const charges: FootageCharge[] = [];
    const { run, providers } = options({ isCommit: true, onCharge: (charge) => charges.push(charge) });
    const named = film({ keyTerms: ["Zakopane", " Acme ", "Acme"] });
    const talk = clip("talk", "talk", null);
    await seedIsolatedVoice(named, talk, run);
    const result = await transcribeFootage(named, [talk], run);
    expect(result.ok && result.value.kind).toBe("ready");
    expect(providers.stt.calls.map((call) => call.keyTerms)).toEqual([["Acme", "Zakopane"]]);
    expect(charges).toEqual([expect.objectContaining({ step: "transcribe", item: "talk", keyTerms: 2 })]);
  });

  it("answers a refused speech to text call as a provider failure that is not retried (issue #1141)", async () => {
    const { run, providers } = options({ isCommit: true });
    const refusal = { kind: "refused", status: 400, code: "audio_too_short", message: null, requestId: "req_9", isRetryable: false } as const;
    const talk = clip("talk", "talk", null);
    await seedIsolatedVoice(film(), talk, run);
    providers.stt.transcribe = () => Promise.resolve({ ok: false, error: "ElevenLabs speech to text answered 400: audio_too_short", providerFailure: refusal });
    const result = await transcribeFootage(film(), [talk], run);
    expect(result).toEqual({ ok: false, error: 'clip "talk": ElevenLabs speech to text answered 400: audio_too_short', failure: { kind: "provider", provider: refusal } });
  });

  it("sends no key terms and counts none for a film without them", async () => {
    const charges: FootageCharge[] = [];
    const { run, providers } = options({ isCommit: true, onCharge: (charge) => charges.push(charge) });
    const talk = clip("talk", "talk", null);
    await seedIsolatedVoice(film(), talk, run);
    await transcribeFootage(film({ keyTerms: [] }), [talk], run);
    expect(providers.stt.calls).toHaveLength(1);
    expect("keyTerms" in (providers.stt.calls[0] ?? {})).toBe(false);
    expect("keyTerms" in (charges[0] ?? {})).toBe(false);
  });

  it("rehearses on each clip's script, writing nothing into the paid cache", async () => {
    const { run, providers } = options({ isPlaceholder: true });
    const result = await transcribeFootage(film(), [clip("talk", "talk", "Raz dwa"), clip("street", "broll", "never read")], run);
    if (!result.ok || result.value.kind !== "ready") throw new Error("expected transcripts");
    expect(result.value.words.talk?.map((word) => word.text)).toEqual(["Raz", "dwa"]);
    expect(result.value.words.street).toEqual([]);
    expect(result.value.speech).toEqual({ talk: join(dir, "build", "audio", "talk.wav"), street: join(dir, "build", "audio", "street.wav") });
    expect(Object.keys(result.value.speechGainDb ?? {})).toEqual(["talk", "street"]);
    expect(result.value.speechGainDb?.street).toBe(result.value.speechGainDb?.talk);
    expect(result.value.speechPreGain?.street).toEqual({ kind: "shared" });
    expect(existsSync(join(dir, "build", "placeholder", "talk.transcript.json"))).toBe(true);
    expect(existsSync(join(dir, "cache"))).toBe(false);
    expect(providers.stt.calls).toHaveLength(0);
  });

  it("writes the clip sound as 32-bit float with speechPeaks float (issue #1181)", async () => {
    const { run } = options({ isPlaceholder: true, speechPeaks: "float" });
    const result = await transcribeFootage(film(), [clip("talk", "talk", "Raz dwa")], run);
    if (!result.ok || result.value.kind !== "ready") throw new Error("expected transcripts");
    const codec = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", join(dir, "build", "audio", "talk.wav")], { encoding: "utf8" });
    expect(codec.stdout.trim()).toBe("pcm_f32le");
  });

  it("hands the isolator and the speech to text the clip's lossless, pre-gained sound, and writes no MP3", async () => {
    const { run, providers } = options({ isCommit: true });
    const result = await transcribeFootage(film(), [clip("talk", "talk", null), clip("street", "broll", null)], run);
    if (!result.ok || result.value.kind !== "ready") throw new Error("expected transcripts");
    expect(providers.isolation.calls).toEqual([join(dir, "build", "audio", "talk.wav")]);
    expect(providers.stt.calls.map((call) => call.audio)).toEqual([join(dir, "build", "audio", "talk.isolated.wav")]);
    expect(result.value.speech).toEqual({ talk: join(dir, "build", "audio", "talk.isolated.wav"), street: join(dir, "build", "audio", "street.wav") });
    expect(typeof result.value.speechGainDb?.talk).toBe("number");
    expect(result.value.speechGainDb?.street).toBe(result.value.speechGainDb?.talk);
    expect(result.value.speechPreGain?.talk?.kind).toMatch(/^(on_target|held_by_peak_ceiling)$/);
    expect(result.value.speechPreGain?.street).toEqual({ kind: "shared" });
    expect(readdirSync(join(dir, "build", "audio")).filter((name) => name.endsWith(".mp3"))).toEqual([]);
    const stream = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels", "-of", "csv=p=0", join(dir, "build", "audio", "talk.wav")], { encoding: "utf8" });
    expect(stream.stdout.trim()).toBe("pcm_s24le,48000,2");
  });
});

describe.runIf(hasFfmpeg)("prepareFootage with a local music file (issue #996)", () => {
  let dir: string;
  let lines: string[];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-music-"));
    lines = [];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function make(name: string, args: string[]): string {
    const file = join(dir, name);
    const result = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ffmpeg could not make ${name}: ${result.stderr}`);
    return file;
  }

  function filmWithMusic(path: string, declared: { fileName?: string; contentType?: string } = {}): FootageFilm {
    const source = make("talk.mp4", ["-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-pix_fmt", "yuv420p"]);
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "en",
      clips: [{ id: "talk", source, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }],
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "file", path, ...declared }, volume: 0.35, duckedVolume: 0.1 },
      captions: false,
      endCard: { headline: "Try", url: "example.com", note: "" },
    };
  }

  const run = () => ({ buildDir: join(dir, "build"), log: (line: string) => lines.push(line) });

  it("stops before normalizing when the music file has no audio", async () => {
    const music = make("bed.mp3", ["-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-f", "mp4", "-pix_fmt", "yuv420p"]);
    expect(await prepareFootage(filmWithMusic(music), run())).toEqual({ ok: false, error: `music: ${music}: no audio stream`, failure: { kind: "input" } });
    expect(existsSync(join(dir, "build", "clips", "talk.mp4"))).toBe(false);
  });

  it("stops on a music file of a type the render does not take", async () => {
    const music = make("bed.mkv", ["-f", "lavfi", "-i", "sine=duration=1"]);
    const result = await prepareFootage(filmWithMusic(music), run());
    expect(result).toEqual({ ok: false, error: `music: ${music}: not a music file (accepted: .mp3, .m4a, .aac, .wav, .ogg, .oga, .opus, .flac, .mp4, .m4v, .mov, .webm)`, failure: { kind: "input" } });
  });

  /** A copy of a file under an extensionless name, the way `@softure-ai/files` stores an upload. */
  function storeWithoutExtension(file: string): string {
    const key = join(dir, "ab", "cd", "0f5e3a1c-2b9d-4c1e-9a7f-1d2e3f4a5b6c");
    mkdirSync(dirname(key), { recursive: true });
    copyFileSync(file, key);
    return key;
  }

  it("goes on with a music file stored without an extension, probing it (issue #1020)", async () => {
    const music = storeWithoutExtension(make("bed.m4a", ["-f", "lavfi", "-i", "sine=duration=2", "-c:a", "aac"]));
    const result = await prepareFootage(filmWithMusic(music), run());
    expect(result.ok).toBe(true);
    expect(lines).toContain(`music: ${music} has no extension and no declared name or content type; the probe checks it.`);
    expect(lines.some((line) => line.startsWith(`music: ${music} (aac, 2.0 s`))).toBe(true);
  });

  it("goes on with a stored video whose sound is the bed (issue #1020)", async () => {
    const clip = make("clip.mp4", ["-f", "lavfi", "-i", "color=c=black:s=64x64:d=2", "-f", "lavfi", "-i", "sine=duration=2", "-shortest", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
    const music = storeWithoutExtension(clip);
    const result = await prepareFootage(filmWithMusic(music, { fileName: "street.mp4", contentType: "video/mp4" }), run());
    expect(result.ok).toBe(true);
    expect(lines.some((line) => line.startsWith(`music: ${music} (aac, 2.0 s`))).toBe(true);
  });

  it("lets the probe decide when the declared name has no extension either", async () => {
    const music = storeWithoutExtension(make("bed.m4a", ["-f", "lavfi", "-i", "sine=duration=1", "-c:a", "aac"]));
    expect((await prepareFootage(filmWithMusic(music, { fileName: "Calm bed" }), run())).ok).toBe(true);
  });

  it("still stops on a stored file without audio", async () => {
    const music = storeWithoutExtension(make("silent.mp4", ["-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-pix_fmt", "yuv420p"]));
    expect(await prepareFootage(filmWithMusic(music), run())).toEqual({ ok: false, error: `music: ${music}: no audio stream`, failure: { kind: "input" } });
  });

  it("checks the declared name and content type of a stored file", async () => {
    const music = storeWithoutExtension(make("bed.m4a", ["-f", "lavfi", "-i", "sine=duration=1", "-c:a", "aac"]));
    const named = await prepareFootage(filmWithMusic(music, { fileName: "notes.pdf" }), run());
    expect(named).toEqual({ ok: false, error: `music: notes.pdf: not a music file (accepted: .mp3, .m4a, .aac, .wav, .ogg, .oga, .opus, .flac, .mp4, .m4v, .mov, .webm)`, failure: { kind: "input" } });
    const mismatched = await prepareFootage(filmWithMusic(music, { fileName: "bed.mp3", contentType: "audio/wav" }), run());
    expect(mismatched).toEqual({ ok: false, error: "music: bed.mp3: content type audio/wav does not match .mp3 (expected audio/mpeg or audio/mp3)", failure: { kind: "input" } });
    const typed = await prepareFootage(filmWithMusic(music, { contentType: "application/pdf" }), run());
    expect(typed).toEqual({ ok: false, error: `music: content type application/pdf is not a music file (accepted: .mp3, .m4a, .aac, .wav, .ogg, .oga, .opus, .flac, .mp4, .m4v, .mov, .webm)`, failure: { kind: "input" } });
  });

  it("renders the music track of a video bed as audio only", () => {
    const clip = make("clip.mp4", ["-f", "lavfi", "-i", "color=c=black:s=64x64:d=1", "-f", "lavfi", "-i", "sine=duration=1", "-shortest", "-pix_fmt", "yuv420p", "-c:a", "aac"]);
    const output = join(dir, "music.mp3");
    const render = spawnSync("ffmpeg", buildMusicArgs({ input: clip, seconds: 2, keyframes: [{ t: 0, volume: 0.35 }], output }), { encoding: "utf8" });
    expect(render.status).toBe(0);
    const streams = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", output], { encoding: "utf8" });
    expect(streams.stdout.trim()).toBe("audio");
  });

  it("logs the probed music and goes on", async () => {
    const music = make("bed.wav", ["-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=2", "-ac", "2"]);
    const result = await prepareFootage(filmWithMusic(music), run());
    expect(result.ok).toBe(true);
    expect(lines).toContain(`music: ${music} (pcm_s16le, 2.0 s, 48000 Hz, 2 channels, 1536 kb/s).`);
  });
});

describe.runIf(hasFfmpeg)("prepareFootage with the shared normalized clips", () => {
  let dir: string;
  let lines: string[];
  let source: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "footage-normalize-cache-"));
    lines = [];
    source = join(dir, "talk.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=blue:s=64x64:d=1", "-pix_fmt", "yuv420p", source], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`ffmpeg could not make the clip: ${made.stderr}`);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function film(clip: Partial<FootageClip> = {}): FootageFilm {
    return {
      id: "street",
      title: "Street",
      format: "9:16",
      language: "en",
      clips: [{ id: "talk", source, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null, ...clip }],
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
      captions: false,
      endCard: null,
    };
  }

  it("never reads a downloaded manifest saved under a video name: it is an input failure (issue #1876)", async () => {
    const manifest = `<?xml version="1.0"?>\n<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="PT1S"><Period><AdaptationSet mimeType="video/mp4"><Representation id="1" bandwidth="1000"><BaseURL>file://${source}</BaseURL></Representation></AdaptationSet></Period></MPD>\n`;
    const fetch = (() => Promise.resolve(new Response(manifest))) as typeof globalThis.fetch;
    const result = await prepareFootage(film({ source: "https://cdn.example.com/talk.mp4" }), {
      buildDir: join(dir, "build"),
      log: (line) => lines.push(line),
      fetch,
      resolveHost: () => Promise.resolve(["93.184.215.14"]),
    });
    expect(result).toEqual({ ok: false, error: 'clip "talk": the download is not an MP4, MOV, Matroska or WebM video', failure: { kind: "input" } });
    expect(readdirSync(join(dir, "build", "sources"))).toEqual([]);
  });

  it("never reads a downloaded playlist as one: a local segment it names stays unread (issue #1876)", async () => {
    const segment = join(dir, "segment.ts");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-pix_fmt", "yuv420p", "-f", "mpegts", segment], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`ffmpeg could not make the segment: ${made.stderr}`);
    const playlist = `#EXTM3U\n#EXT-X-TARGETDURATION:1\n#EXTINF:1,\nfile://${segment}\n#EXT-X-ENDLIST\n`;
    const fetch = (() => Promise.resolve(new Response(playlist))) as typeof globalThis.fetch;
    const result = await prepareFootage(film({ source: "https://cdn.example.com/talk.m3u8" }), {
      buildDir: join(dir, "build"),
      log: (line) => lines.push(line),
      fetch,
      resolveHost: () => Promise.resolve(["93.184.215.14"]),
    });
    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.error).toMatch(/^clip "talk": /);
  });

  /** A normalized clip's picture size, by ffprobe. */
  function probeSize(file: string): { width: number; height: number } {
    const probed = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" });
    const [width, height] = probed.stdout.trim().split(",").map(Number);
    return { width: width ?? 0, height: height ?? 0 };
  }

  const run = (build: string, normalizeCacheDir?: FootageRunOptions["normalizeCacheDir"]) => ({ buildDir: join(dir, build), log: (line: string) => lines.push(line), ...(normalizeCacheDir === undefined ? {} : { normalizeCacheDir }) });

  async function prepare(built: FootageFilm, options: PrepareFootageOptions): Promise<PreparedClip> {
    const result = await prepareFootage(built, options);
    if (!result.ok) throw new Error(result.error);
    const [clip] = result.value;
    if (clip === undefined) throw new Error("expected one clip");
    return clip;
  }

  it("normalizes a clip once and serves a later film's build from the cache, without ffmpeg", async () => {
    const cache = join(dir, "cache");
    const first = await prepare(film(), run("build-1", cache));
    expect(first.normalizeCache?.outcome).toBe("stored");
    const entry = join(cache, `${first.normalizeCache?.key ?? ""}.normalized.mp4`);
    expect(readdirSync(cache)).toEqual([`${first.normalizeCache?.key ?? ""}.normalized.mp4`]);
    expect(statSync(entry).ino).toBe(statSync(first.file).ino);

    const progress: { done: number; total: number }[] = [];
    const second = await prepareFootage(film(), { ...run("build-2", cache), onProgress: ({ done, total }) => progress.push({ done, total }) });
    if (!second.ok) throw new Error(second.error);
    const [hit] = second.value;
    expect(hit?.normalizeCache).toEqual({ key: first.normalizeCache?.key, outcome: "hit" });
    expect(hit?.file).toBe(join(dir, "build-2", "clips", "talk.mp4"));
    expect(statSync(hit?.file ?? "").ino).toBe(statSync(entry).ino);
    expect(readFileSync(join(dir, "build-2", "clips", "talk.json"), "utf8")).toBe(readFileSync(join(dir, "build-1", "clips", "talk.json"), "utf8"));
    expect(lines.filter((line) => line.startsWith("normalize: clip talk from the shared cache"))).toEqual([`normalize: clip talk from the shared cache (${first.normalizeCache?.key ?? ""})`]);
    expect(progress.at(0)?.done).toBe(0);
    expect(progress.at(-1)?.done).toBe(progress.at(-1)?.total);
  });

  it("leaves a clip the build folder already holds alone", async () => {
    const cache = join(dir, "cache");
    await prepare(film(), run("build-1", cache));
    const again = await prepare(film(), run("build-1", cache));
    expect(again.normalizeCache).toBeUndefined();
  });

  it("gives a clip from the shared cache its content key in every run, a changed clip another, and none without the cache", async () => {
    const cache = join(dir, "cache");
    const first = await prepare(film(), run("build-1", cache));
    expect(first.contentKey).toBe(first.normalizeCache?.key);
    // The build folder already holds the clip: no cache work, the noted key.
    const again = await prepare(film(), run("build-1", cache));
    expect(again.contentKey).toBe(first.contentKey);
    // A hasher over prepared clips never reads a clip with a key, and reads one without.
    const hasher = createPreparedClipHasher([again]);
    expect(await hasher.hash(again.file)).toBe(`vouched:${first.contentKey ?? ""}`);
    expect(hasher.reads).toBe(0);
    const trimmed = await prepare(film({ trim: { start: 0, end: 0.5 } }), run("build-1", cache));
    expect(trimmed.contentKey).toBe(trimmed.normalizeCache?.key);
    expect(trimmed.contentKey).not.toBe(first.contentKey);
    // Normalized without the cache: the earlier note goes with the stamp, and the clip's bytes are its key.
    const plain = await prepare(film(), run("build-1"));
    expect(plain.contentKey).toBeUndefined();
    expect(existsSync(join(dir, "build-1", "clips", "talk.key"))).toBe(false);
    const plainHasher = createPreparedClipHasher([plain]);
    expect(await plainHasher.hash(plain.file)).toMatch(/^[0-9a-f]{64}$/);
    expect(plainHasher.reads).toBe(1);
  });

  it("normalizes again under another key when the trim changes, never writing through the restored link", async () => {
    const cache = join(dir, "cache");
    const first = await prepare(film(), run("build-1", cache));
    const entry = join(cache, `${first.normalizeCache?.key ?? ""}.normalized.mp4`);
    const before = readFileSync(entry);
    await prepare(film(), run("build-2", cache));
    const trimmed = await prepare(film({ trim: { start: 0, end: 0.5 } }), run("build-2", cache));
    expect(trimmed.normalizeCache?.outcome).toBe("stored");
    expect(trimmed.normalizeCache?.key).not.toBe(first.normalizeCache?.key);
    expect(readFileSync(entry).equals(before)).toBe(true);
    expect(readdirSync(cache).sort()).toEqual([`${first.normalizeCache?.key ?? ""}.normalized.mp4`, `${trimmed.normalizeCache?.key ?? ""}.normalized.mp4`].sort());
  });

  it("keeps each clip's entries in the folder a function names", async () => {
    const folders: string[] = [];
    const prepared = await prepare(
      film(),
      run("build-1", (clip) => {
        folders.push(clip.id);
        return join(dir, "cache", clip.id);
      }),
    );
    expect(folders).toEqual(["talk"]);
    expect(readdirSync(join(dir, "cache", "talk"))).toEqual([`${prepared.normalizeCache?.key ?? ""}.normalized.mp4`]);
  });

  it("normalizes to a study frame when asked, under its own key beside the film's frame", async () => {
    const cache = join(dir, "cache");
    const study = await prepare(film(), { ...run("build-1", cache), frame: getStudyFrame(film()) });
    expect(probeSize(study.file)).toEqual({ width: 540, height: 960 });
    const full = await prepare(film(), run("build-1", cache));
    expect(full.normalizeCache?.outcome).toBe("stored");
    expect(full.normalizeCache?.key).not.toBe(study.normalizeCache?.key);
    expect(probeSize(full.file)).toEqual({ width: 1080, height: 1920 });
    expect(readdirSync(cache).sort()).toEqual([`${study.normalizeCache?.key ?? ""}.normalized.mp4`, `${full.normalizeCache?.key ?? ""}.normalized.mp4`].sort());
    const again = await prepare(film(), { ...run("build-2", cache), frame: getStudyFrame(film()) });
    expect(again.normalizeCache).toEqual({ key: study.normalizeCache?.key, outcome: "hit" });
  });

  it("refuses a frame ffmpeg cannot encode before it normalizes anything", async () => {
    for (const frame of [{ width: 33, height: 56 }, { width: 0, height: 56 }, { width: 32.5, height: 56 }]) {
      expect(await prepareFootage(film(), { ...run("build-1"), frame })).toEqual({ ok: false, error: `footage film street: the frame ${String(frame.width)}x${String(frame.height)} needs whole, even, positive sides.`, failure: { kind: "input" } });
    }
    expect(existsSync(join(dir, "build-1"))).toBe(false);
  });

  it("normalizes every film on its own without the cache", async () => {
    const prepared = await prepare(film(), run("build-1"));
    expect(prepared.normalizeCache).toBeUndefined();
    expect(existsSync(join(dir, "cache"))).toBe(false);
  });
});

describe("getHyperframesRenderArgs", () => {
  it("passes the quality and the output, and hyperframes' memory settings only when set", () => {
    expect(getHyperframesRenderArgs({ quality: "standard" }, "/b/render.mp4")).toEqual(["render", "--quality", "standard", "-o", "/b/render.mp4"]);
    expect(getHyperframesRenderArgs({ quality: "draft", workers: 1, lowMemory: true }, "r.mp4")).toEqual(["render", "--quality", "draft", "--workers", "1", "--low-memory-mode", "-o", "r.mp4"]);
    expect(getHyperframesRenderArgs({ quality: "high", lowMemory: false }, "r.mp4")).toEqual(["render", "--quality", "high", "--no-low-memory-mode", "-o", "r.mp4"]);
  });

  it("throws on workers that are not a positive whole number", () => {
    expect(() => getHyperframesRenderArgs({ quality: "standard", workers: 0 }, "r.mp4")).toThrow("workers must be a positive whole number, got 0.");
    expect(() => getHyperframesRenderArgs({ quality: "standard", workers: 1.5 }, "r.mp4")).toThrow("workers must be a positive whole number, got 1.5.");
  });

  it("passes the encoder's CRF right after the quality when set", () => {
    expect(getHyperframesRenderArgs({ quality: "draft", crf: 18 }, "r.mp4")).toEqual(["render", "--quality", "draft", "--crf", "18", "-o", "r.mp4"]);
    expect(getHyperframesRenderArgs({ quality: "standard", crf: 0, workers: 1 }, "r.mp4")).toEqual(["render", "--quality", "standard", "--crf", "0", "--workers", "1", "-o", "r.mp4"]);
    expect(getHyperframesRenderArgs({ quality: "high", crf: 51 }, "r.mp4")).toEqual(["render", "--quality", "high", "--crf", "51", "-o", "r.mp4"]);
  });

  it("throws on a CRF that is not a whole number from 0 to 51", () => {
    expect(() => getHyperframesRenderArgs({ quality: "draft", crf: -1 }, "r.mp4")).toThrow("crf must be a whole number from 0 to 51, got -1.");
    expect(() => getHyperframesRenderArgs({ quality: "draft", crf: 52 }, "r.mp4")).toThrow("crf must be a whole number from 0 to 51, got 52.");
    expect(() => getHyperframesRenderArgs({ quality: "draft", crf: 18.5 }, "r.mp4")).toThrow("crf must be a whole number from 0 to 51, got 18.5.");
  });
});

describe("getSpeechChainFiles", () => {
  it("lets the last stage that runs write speech.wav, keeps every stage lossless, and an off declick adds no file (issue #1139)", () => {
    expect(getSpeechChainFiles("/a", { isDeclick: false, isLoudness: false })).toEqual({ rawSpeechFile: "/a/speech.wav", declickedFile: "/a/speech.wav", speechFile: "/a/speech.wav" });
    expect(getSpeechChainFiles("/a", { isDeclick: false, isLoudness: true })).toEqual({ rawSpeechFile: "/a/speech.raw.wav", declickedFile: "/a/speech.raw.wav", speechFile: "/a/speech.wav" });
    expect(getSpeechChainFiles("/a", { isDeclick: true, isLoudness: false })).toEqual({ rawSpeechFile: "/a/speech.raw.wav", declickedFile: "/a/speech.wav", speechFile: "/a/speech.wav" });
    expect(getSpeechChainFiles("/a", { isDeclick: true, isLoudness: true })).toEqual({ rawSpeechFile: "/a/speech.raw.wav", declickedFile: "/a/speech.declicked.wav", speechFile: "/a/speech.wav" });
  });
});
