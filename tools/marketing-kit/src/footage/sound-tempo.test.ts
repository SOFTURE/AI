import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderFootageDraft } from "./draft.js";
import { buildFilmMixArgs } from "./film-mix.js";
import { DEFAULT_TRANSITIONS, MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, SOUND_PITCHES, type FootageFilm } from "./film.js";
import type { PreparedClip } from "./pipeline.js";
import type { FootageProbe } from "./probe.js";
import { FOOTAGE_SAMPLE_RATE } from "./normalize.js";
import * as processModule from "./process.js";
import { runFfmpeg } from "./process.js";
import { buildMusicArgs } from "./render.js";
import type { Edl, EdlSegment } from "./edl.js";
import { sfxSchema } from "./sound-effect-schema.js";
import { planSoundEffects, type FootageSoundEffects } from "./sound-effects.js";
import { buildStretchAudioArgs, findSoundStretch, FOLLOW_SAMPLE_RATE, getSoundTempo, getSoundTempoFilter, resetTempoStretch, stretchAudio } from "./tempo.js";

const segment = (id: string, transition: EdlSegment["transition"], seconds: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clip: "talk", start: 0, end: seconds, transition, motion: "none", ...extra });

const LIBRARY: FootageSoundEffects = { files: { whoosh: { path: "/lib/whoosh.mp3", seconds: 0.9 } }, moments: { whip: "whoosh" }, volume: 0.4, underSpeech: 0.5 };

const edlWith = (sfx: EdlSegment["sfx"]): Edl => ({ version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "whip", 2, sfx === undefined ? {} : { sfx })] });

const FORMAT = `aresample=${String(FOOTAGE_SAMPLE_RATE)},aformat=sample_fmts=fltp:channel_layouts=stereo`;

describe("a sound's pitch and tempo", () => {
  it("are keep or follow, from half to double speed", () => {
    expect(SOUND_PITCHES).toEqual(["keep", "follow"]);
    expect([MIN_CLIP_TEMPO, MAX_CLIP_TEMPO]).toEqual([0.5, 2]);
    expect(FOLLOW_SAMPLE_RATE).toBe(FOOTAGE_SAMPLE_RATE);
  });

  it("answer no filter at tempo 1, whatever the pitch", () => {
    expect(getSoundTempoFilter({ tempo: 1 }, "rubberband")).toBeNull();
    expect(getSoundTempoFilter({ tempo: 1, pitch: "follow" }, "atempo")).toBeNull();
  });

  it("stretch with the pitch kept by default and with keep, by the machine's stretch", () => {
    expect(getSoundTempoFilter({ tempo: 1.25 }, "rubberband")).toBe("rubberband=tempo=1.25:formant=preserved");
    expect(getSoundTempoFilter({ tempo: 0.8, pitch: "keep" }, "atempo")).toBe("atempo=0.8");
  });

  it("change the speed and the pitch together with follow, read back at the footage rate", () => {
    expect(getSoundTempoFilter({ tempo: 1.25, pitch: "follow" }, "rubberband")).toBe("aresample=48000,asetrate=60000,aresample=48000");
    expect(getSoundTempoFilter({ tempo: 1.1, pitch: "follow" }, "atempo")).toBe("aresample=48000,asetrate=52800,aresample=48000");
    expect(getSoundTempoFilter({ tempo: 1.333, pitch: "follow" }, "atempo")).toBe("aresample=48000,asetrate=63984,aresample=48000");
  });

  it("are read off a music or a cue only when they change the speed", () => {
    expect(getSoundTempo({})).toBeUndefined();
    expect(getSoundTempo({ tempo: 1, pitch: "follow" })).toBeUndefined();
    expect(getSoundTempo({ tempo: 1.5 })).toEqual({ tempo: 1.5 });
    expect(getSoundTempo({ tempo: 0.75, pitch: "follow" })).toEqual({ tempo: 0.75, pitch: "follow" });
  });
});

describe("findSoundStretch", () => {
  // Another file in the same worker may have asked this machine's ffmpeg already.
  beforeEach(() => {
    resetTempoStretch();
  });

  afterEach(() => {
    resetTempoStretch();
    vi.restoreAllMocks();
  });

  it("asks ffmpeg nothing when no sound has a tempo, and answers atempo", async () => {
    const run = vi.spyOn(processModule, "runProcess");
    expect(await findSoundStretch([])).toBe("atempo");
    expect(await findSoundStretch([{}, { tempo: 1 }])).toBe("atempo");
    expect(run).not.toHaveBeenCalled();
  });

  it("asks ffmpeg once a sound has a tempo", async () => {
    const run = vi.spyOn(processModule, "runProcess").mockResolvedValue({ kind: "exited", code: 0, stdout: " ..C rubberband        A->A       Apply time-stretching.\n", stderr: "", signal: null });
    expect(await findSoundStretch([{ tempo: 1 }, { tempo: 1.2 }])).toBe("rubberband");
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("buildStretchAudioArgs with a pitch", () => {
  it("keeps the pitch's filter when none is named or keep is, and changes speed and pitch with follow", () => {
    const base = { input: "/in.wav", output: "/out.wav", tempo: 1.5, stretch: "rubberband" as const };
    const filterOf = (args: string[]) => args[args.indexOf("-af") + 1];
    expect(filterOf(buildStretchAudioArgs(base))).toBe("rubberband=tempo=1.5:formant=preserved");
    expect(filterOf(buildStretchAudioArgs({ ...base, pitch: "keep" }))).toBe("rubberband=tempo=1.5:formant=preserved");
    expect(filterOf(buildStretchAudioArgs({ ...base, pitch: "follow" }))).toBe("aresample=48000,asetrate=72000,aresample=48000");
    expect(filterOf(buildStretchAudioArgs({ ...base, tempo: 1, pitch: "follow" }))).toBe("anull");
  });
});

describe("sfxSchema with a tempo", () => {
  it("takes a tempo from half to double speed and a pitch, and leaves both out when absent", () => {
    expect(sfxSchema.parse({ name: "whoosh", tempo: 1.5, pitch: "follow" })).toEqual({ name: "whoosh", tempo: 1.5, pitch: "follow" });
    expect(sfxSchema.parse({ name: "whoosh", tempo: 0.5 })).toEqual({ name: "whoosh", tempo: 0.5 });
    expect(sfxSchema.parse({ name: "whoosh" })).toEqual({ name: "whoosh" });
  });

  it("refuses a tempo outside half to double speed and an unknown pitch", () => {
    for (const value of [{ name: "whoosh", tempo: 0.49 }, { name: "whoosh", tempo: 2.01 }, { name: "whoosh", tempo: Number.NaN }, { name: "whoosh", pitch: "up" }]) {
      expect(sfxSchema.safeParse(value).success).toBe(false);
    }
  });
});

describe("planSoundEffects with a tempo", () => {
  const plan = (edl: Edl, seconds = 20) => planSoundEffects({ edl, overlays: [], words: [], soundEffects: LIBRARY, seconds });

  it("lasts a whoosh at 1.5 for its length divided by 1.5, carrying its tempo", () => {
    const [cue] = plan(edlWith({ name: "whoosh", tempo: 1.5 })).cues;
    expect(cue).toEqual({ src: "/lib/whoosh.mp3", t: 1.95, volume: 0.4, dur: 0.6, tempo: 1.5, name: "whoosh", moment: "whip", source: { kind: "segment", id: "s2" } });
  });

  it("lasts a slowed sound longer and carries a follow pitch", () => {
    const [cue] = plan(edlWith({ name: "whoosh", tempo: 0.5, pitch: "follow" })).cues;
    expect({ dur: cue?.dur, tempo: cue?.tempo, pitch: cue?.pitch }).toEqual({ dur: 1.8, tempo: 0.5, pitch: "follow" });
  });

  it("cuts a stretched sound at the film's end", () => {
    const [cue] = plan(edlWith({ name: "whoosh", tempo: 0.5 }), 3).cues;
    expect(cue?.dur).toBe(1.05);
  });

  it("plays a sound at tempo 1, or without one, as before: no tempo keys", () => {
    const plain = plan(edlWith(undefined)).cues[0];
    const atOne = plan(edlWith({ name: "whoosh", tempo: 1, pitch: "follow" })).cues[0];
    expect(plain).toEqual({ src: "/lib/whoosh.mp3", t: 1.95, volume: 0.4, dur: 0.9, name: "whoosh", moment: "whip", source: { kind: "segment", id: "s2" } });
    expect(atOne).toEqual({ ...plain, source: { kind: "segment", id: "s2" } });
  });
});

describe("buildFilmMixArgs with a stretched cue", () => {
  const speech = { file: "/speech.wav", seconds: 5 };
  const graphOf = (args: string[]) => args[args.indexOf("-filter_complex") + 1] ?? "";

  it("stretches the cue before trimming it to its played length", () => {
    const args = buildFilmMixArgs({ speech, music: null, sfx: [{ src: "/sfx.wav", t: 1, volume: 0.4, dur: 0.6, tempo: 1.5 }], seconds: 5, output: "/mix.wav", stretch: "rubberband" });
    expect(graphOf(args)).toContain(`[1:a]${FORMAT},rubberband=tempo=1.5:formant=preserved,atrim=duration=0.6,${FORMAT},volume=0.4,adelay=delays=1000:all=1[a1]`);
  });

  it("changes a follow cue's speed and pitch, and stretches with atempo when no stretch is named", () => {
    const follow = buildFilmMixArgs({ speech, music: null, sfx: [{ src: "/sfx.wav", t: 0, volume: 1, dur: 1, tempo: 2, pitch: "follow" }], seconds: 5, output: "/mix.wav" });
    expect(graphOf(follow)).toContain(`[1:a]${FORMAT},aresample=48000,asetrate=96000,aresample=48000,atrim=duration=1,`);
    const keep = buildFilmMixArgs({ speech, music: null, sfx: [{ src: "/sfx.wav", t: 0, volume: 1, dur: 1, tempo: 2 }], seconds: 5, output: "/mix.wav" });
    expect(graphOf(keep)).toContain(`${FORMAT},atempo=2,atrim=duration=1,`);
  });

  it("keeps a cue without a tempo, or at 1, exactly as before", () => {
    const before = `[1:a]atrim=duration=0.6,${FORMAT},volume=0.4,adelay=delays=1000:all=1[a1]`;
    for (const cue of [{ src: "/sfx.wav", t: 1, volume: 0.4, dur: 0.6 }, { src: "/sfx.wav", t: 1, volume: 0.4, dur: 0.6, tempo: 1, pitch: "follow" as const }]) {
      expect(graphOf(buildFilmMixArgs({ speech, music: null, sfx: [cue], seconds: 5, output: "/mix.wav", stretch: "rubberband" }))).toContain(before);
    }
  });
});

describe("buildMusicArgs with a tempo", () => {
  const base = { input: "/music.mp3", seconds: 12, keyframes: [{ t: 0, volume: 0.35 }], output: "/music-out.mp3" };
  const filterOf = (args: string[]) => args[args.indexOf("-af") + 1] ?? "";

  it("answers the same arguments without a tempo and at tempo 1", () => {
    const plain = buildMusicArgs(base);
    expect(buildMusicArgs({ ...base, tempo: { tempo: 1 }, stretch: "rubberband" })).toEqual(plain);
    expect(filterOf(plain).startsWith("aformat=")).toBe(true);
  });

  it("stretches the music first, then loops, ducks and fades it in film seconds", () => {
    const keep = buildMusicArgs({ ...base, tempo: { tempo: 1.1 }, stretch: "rubberband" });
    expect(filterOf(keep).startsWith("rubberband=tempo=1.1:formant=preserved,aformat=")).toBe(true);
    expect(keep.slice(keep.indexOf("-stream_loop"), keep.indexOf("-stream_loop") + 2)).toEqual(["-stream_loop", "-1"]);
    expect(keep[keep.indexOf("-t") + 1]).toBe("12");
    expect(filterOf(buildMusicArgs({ ...base, tempo: { tempo: 1.25, pitch: "follow" } })).startsWith("aresample=48000,asetrate=60000,aresample=48000,aformat=")).toBe(true);
    expect(filterOf(buildMusicArgs({ ...base, tempo: { tempo: 0.9 } })).startsWith("atempo=0.9,aformat=")).toBe(true);
  });
});

const hasFfmpeg = spawnSync("ffprobe", ["-version"]).status === 0 && spawnSync("ffmpeg", ["-version"]).status === 0;

function readSeconds(file: string): number {
  const probed = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number(probed.stdout.trim());
}

/** The main frequency of a file's sound over its first half second: zero crossings of its mono samples, halved. */
function readToneHz(file: string): number {
  const raw = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-t", "0.5", "-ac", "1", "-ar", "48000", "-f", "f32le", "-"], { maxBuffer: 16 * 1024 * 1024 });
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

describe.runIf(hasFfmpeg)("a sound at a tempo with ffmpeg", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "sound-tempo-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function makeTone(name: string, seconds: number): string {
    const file = join(dir, name);
    const result = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${String(seconds)}`, file], { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`ffmpeg could not make ${file}: ${result.stderr}`);
    return file;
  }

  it("plays a 2 s tone at 1.25 in 1.6 s, at 440 Hz with keep and 550 Hz with follow", async () => {
    const tone = makeTone("tone.wav", 2);
    const kept = join(dir, "kept.wav");
    const followed = join(dir, "followed.wav");
    await stretchAudio({ input: tone, output: kept, tempo: 1.25, stretch: "atempo" });
    await stretchAudio({ input: tone, output: followed, tempo: 1.25, pitch: "follow" });
    expect(Math.abs(readSeconds(kept) - 1.6)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(readSeconds(followed) - 1.6)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(readToneHz(kept) - 440)).toBeLessThan(440 * 0.02);
    expect(Math.abs(readToneHz(followed) - 550)).toBeLessThan(550 * 0.02);
  });

  it("mixes a follow cue at 2 into the film at twice its pitch", async () => {
    const speech = makeTone("silence.wav", 0.1);
    const tone = makeTone("sfx.wav", 2);
    const output = join(dir, "mix.wav");
    const args = buildFilmMixArgs({ speech: { file: speech, seconds: 0.01 }, music: null, sfx: [{ src: tone, t: 0, volume: 1, dur: 1, tempo: 2, pitch: "follow" }], seconds: 1, output });
    await runFfmpeg("The test mix", args, { output });
    expect(Math.abs(readToneHz(output) - 880)).toBeLessThan(880 * 0.02);
  });

  it("loops a stretched music track to the film's length", async () => {
    const tone = makeTone("music.wav", 2);
    const output = join(dir, "music.mp3");
    await runFfmpeg("The test music", buildMusicArgs({ input: tone, seconds: 3, keyframes: [{ t: 0, volume: 1 }], output, tempo: { tempo: 1.25, pitch: "follow" } }), { output });
    expect(Math.abs(readSeconds(output) - 3)).toBeLessThanOrEqual(0.06);
  });

  it("drafts music and a sound effect at their tempos: the music track and the mix are stretched", async () => {
    resetTempoStretch();
    const talk = join(dir, "talk.mp4");
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=108x192:r=30:d=4", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", talk]);
    if (made.status !== 0) throw new Error(made.stderr.toString());
    const music = makeTone("bed.wav", 2);
    const hit = makeTone("hit.wav", 1);
    const film: FootageFilm = {
      id: "fx",
      title: "Effects",
      format: "9:16",
      language: "pl",
      clips: [],
      isolateVoice: false,
      cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
      transitions: DEFAULT_TRANSITIONS,
      music: { source: { kind: "file", path: music }, volume: 0.35, duckedVolume: 0.1, tempo: 1.25, pitch: "follow" },
      captions: false,
      endCard: null,
    };
    const clip: PreparedClip = { clip: { id: "talk", source: talk, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }, source: talk, probe: {} as FootageProbe, file: talk, duration: 4 };
    const cut: Edl = { version: 2, film: "fx", segments: [segment("s1", "cut", 2), { ...segment("s2", "zoom", 2, { sfx: { name: "hit", tempo: 2 } }), start: 2, end: 4 }] };
    const calls: { label: string; args: readonly string[] }[] = [];
    const original = processModule.runFfmpeg;
    vi.spyOn(processModule, "runFfmpeg").mockImplementation((label, args, options) => {
      calls.push({ label, args });
      return original(label, args, options);
    });
    try {
      const drafted = await renderFootageDraft(film, [clip], { kind: "ready", words: { talk: [] }, speech: { talk } }, cut, {
        buildDir: join(dir, "build"),
        output: join(dir, "draft.mp4"),
        log: () => undefined,
        soundEffects: { files: { hit: { path: hit, seconds: 1 } }, moments: {}, volume: 0.5, underSpeech: 0.5 },
      });
      if (!drafted.ok) throw new Error(drafted.error);
    } finally {
      vi.restoreAllMocks();
    }
    const musicArgs = calls.find((call) => call.label === "The draft's music track")?.args ?? [];
    expect(musicArgs[musicArgs.indexOf("-af") + 1]?.startsWith("aresample=48000,asetrate=60000,aresample=48000,aformat=")).toBe(true);
    const mixArgs = calls.find((call) => call.label === "The draft's mix")?.args ?? [];
    expect(mixArgs[mixArgs.indexOf("-filter_complex") + 1]).toMatch(/(rubberband=tempo=2:formant=preserved|atempo=2),atrim=duration=0\.5,/);
  }, 60_000);
});
