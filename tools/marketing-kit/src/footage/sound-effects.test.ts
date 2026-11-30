import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import type { TimedWord } from "../voice/voiceover.js";
import { renderFootageDraft } from "./draft.js";
import { edlSchema, type Edl, type EdlSegment } from "./edl.js";
import { DEFAULT_TRANSITIONS, type FootageFilm } from "./film.js";
import type { PreparedClip } from "./pipeline.js";
import type { FootageProbe } from "./probe.js";
import type { EdlOverlay } from "./overlay-schema.js";
import type { ResolvedOverlay } from "./overlays.js";
import { sfxSchema } from "./sound-effect-schema.js";
import { copySoundEffects, describeSoundEffects, MAX_SOUND_EFFECT_UNDER_SPEECH, planCutSoundEffects, planSoundEffects, SOUND_EFFECT_LEADS, type FootageSoundEffects } from "./sound-effects.js";

const segment = (id: string, transition: EdlSegment["transition"], seconds: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clip: "talk", start: 0, end: seconds, transition, motion: "none", ...extra });

const LIBRARY: FootageSoundEffects = {
  files: {
    whoosh: { path: "/lib/whoosh.mp3", seconds: 0.8 },
    swish: { path: "/lib/swish.mp3", seconds: 0.6 },
    paper: { path: "/lib/paper.mp3", seconds: 1 },
    shutter: { path: "/lib/shutter.mp3", seconds: 0.5 },
    "bass-hit": { path: "/lib/bass-hit.mp3", seconds: 0.8 },
    pop: { path: "/lib/pop.mp3", seconds: 0.5 },
    typing: { path: "/lib/typing.mp3", seconds: 1.5 },
    ding: { path: "/lib/ding.mp3", seconds: 0.8 },
  },
  moments: { whip: "whoosh", card: "swish", paper: "paper", stutter: "shutter", zoom: "bass-hit", punch_in: "bass-hit", keyword: "pop", list: "pop", hook_title: "typing", note_strip: "typing", note_tick: "ding" },
  volume: 0.4,
  underSpeech: 0.5,
};

// Resolved overlays carry far more than the sounds read; the plan reads only the timing fields.
const overlay = (value: Record<string, unknown>): ResolvedOverlay => value as unknown as ResolvedOverlay;

const plan = (edl: Edl, overlays: ResolvedOverlay[] = [], words: TimedWord[] = [], soundEffects: FootageSoundEffects = LIBRARY, seconds = 20) => planSoundEffects({ edl, overlays, words, soundEffects, seconds });

describe("sfxSchema", () => {
  it("takes a named sound with its volume and offset, or none", () => {
    expect(sfxSchema.parse("none")).toBe("none");
    expect(sfxSchema.parse({ name: "bass-hit", volume: 0.5, offset_seconds: -0.2 })).toEqual({ name: "bass-hit", volume: 0.5, offset_seconds: -0.2 });
  });

  it("refuses a name that is not lower-case kebab, a volume over 1, an offset past a second and an unknown field", () => {
    for (const value of [{ name: "Whoosh" }, { name: "" }, { name: "pop", volume: 1.2 }, { name: "pop", offset_seconds: 1.5 }, { name: "pop", gain: 1 }, "silent"]) {
      expect(sfxSchema.safeParse(value).success).toBe(false);
    }
  });

  it("is read on an EDL's segments and overlays", () => {
    const edl = edlSchema.parse({
      version: 2,
      film: "f",
      segments: [segment("s1", "cut", 2), segment("s2", "whip", 2, { sfx: "none" })],
      overlays: [{ kind: "keyword", at: 1, duration: 1.5, text: "Osprey", sfx: { name: "pop", volume: 0.6 } }],
    });
    expect(edl.segments[1]?.sfx).toBe("none");
    expect(edl.overlays?.[0]?.sfx).toEqual({ name: "pop", volume: 0.6 });
  });
});

describe("planSoundEffects", () => {
  it("plays each transition's default sound from its cut, at the film's volume, after its lead, but not on the first segment", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "whip", 2), segment("s2", "whip", 2), segment("s3", "card", 2), segment("s4", "paper", 2), segment("s5", "stutter", 2), segment("s6", "zoom", 2), segment("s7", "cut", 2), segment("s8", "fade", 2)] };
    const { cues, missing } = plan(edl);
    expect(cues.map((cue) => [cue.moment, cue.name, cue.t, cue.volume, cue.dur, cue.source])).toEqual([
      ["whip", "whoosh", 1.95, 0.4, 0.8, { kind: "segment", id: "s2" }],
      ["card", "swish", 4, 0.4, 0.6, { kind: "segment", id: "s3" }],
      ["paper", "paper", 6, 0.4, 1, { kind: "segment", id: "s4" }],
      ["stutter", "shutter", 8.167, 0.4, 0.5, { kind: "segment", id: "s5" }],
      ["zoom", "bass-hit", 10, 0.4, 0.8, { kind: "segment", id: "s6" }],
    ]);
    expect(cues[0]?.src).toBe("/lib/whoosh.mp3");
    expect(missing).toEqual([]);
    expect(SOUND_EFFECT_LEADS.stutter).toBe(0.167);
  });

  it("plays a segment's own sound at its own volume and offset, and nothing on a segment that says none", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "whip", 2, { sfx: { name: "swish", volume: 0.5, offset_seconds: 0.3 } }), segment("s3", "card", 2, { sfx: "none" }), segment("s4", "cut", 2, { sfx: { name: "pop" } })] };
    expect(plan(edl).cues.map((cue) => [cue.name, cue.t, cue.volume])).toEqual([["swish", 2.25, 0.2]]);
  });

  it("ducks a sound that starts inside speech by underSpeech, never above MAX_SOUND_EFFECT_UNDER_SPEECH", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "zoom", 2), segment("s3", "zoom", 2)] };
    const words: TimedWord[] = [{ text: "talking", start: 1.5, end: 2.5 }];
    expect(plan(edl, [], words).cues.map((cue) => [cue.t, cue.volume])).toEqual([
      [2, 0.2],
      [4, 0.4],
    ]);
    const loud = plan(edl, [], words, { ...LIBRARY, volume: 1, underSpeech: 1 }).cues;
    expect(loud.map((cue) => cue.volume)).toEqual([MAX_SOUND_EFFECT_UNDER_SPEECH, 1]);
  });

  it("clamps the volumes into their ranges and drops a sound left at no volume", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "zoom", 2), segment("s3", "zoom", 2, { sfx: { name: "pop", volume: 0 } })] };
    expect(plan(edl, [], [], { ...LIBRARY, volume: 3, underSpeech: -1 }).cues.map((cue) => cue.volume)).toEqual([1]);
    expect(plan(edl, [], [], { ...LIBRARY, volume: -1 }).cues).toEqual([]);
  });

  it("cuts a sound at the film's end, drops one that would start at it, and never starts one before the film", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 0.05), segment("s2", "whip", 2), segment("s3", "paper", 2)] };
    const cues = plan(edl, [], [], LIBRARY, 4.5).cues;
    expect(cues.map((cue) => [cue.t, cue.dur])).toEqual([
      [0, 0.8],
      [2.05, 1],
    ]);
    expect(plan(edl, [], [], LIBRARY, 2.05).cues.map((cue) => cue.t)).toEqual([0]);
  });

  it("lists each name the library lacks once and plays it as silence", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "zoom", 2, { sfx: { name: "gong" } }), segment("s3", "zoom", 2, { sfx: { name: "gong" } }), segment("s4", "whip", 2)] };
    const result = plan(edl, [], [], { ...LIBRARY, files: { ...LIBRARY.files, whoosh: undefined } as unknown as FootageSoundEffects["files"] });
    expect(result).toEqual({ cues: [], missing: ["gong", "whoosh"] });
    expect(describeSoundEffects(result)).toBe("sound effects: 0 cues; no file for gong, whoosh, played as silence.");
    expect(describeSoundEffects(plan({ ...edl, segments: edl.segments.slice(0, 1).concat(segment("s5", "card", 2)) }))).toBe("sound effects: 1 cue.");
  });

  it("plays an overlay's entrance, each later point of a list once per second, and a note's tick", () => {
    const overlays: EdlOverlay[] = [
      { kind: "punch_in", at: 1, duration: 1 },
      { kind: "list", at: 3, duration: 4, items: ["a", "b", "c"], item_at: [3, 4, 4] },
      { kind: "note", at: 8, duration: 3, text: "pack it", style: { note_style: "strip", tick: true } },
      { kind: "note", at: 12, duration: 3, text: "card", style: { tick: true } },
      { kind: "hook_title", at: 0, duration: 4, text: "Hook" },
      { kind: "lower_third", at: 16, duration: 2, text: "Krakow" },
    ];
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 20)], overlays };
    const resolved = [
      overlay({ kind: "hook_title", index: 4, start: 0, end: 4, segment: 0 }),
      overlay({ kind: "punch_in", index: 0, start: 1, end: 2, segment: 0 }),
      overlay({ kind: "list", index: 1, start: 3, end: 7, segment: 0, items: ["a", "b", "c"], itemStarts: [3, 4, 4] }),
      overlay({ kind: "note", index: 2, start: 8, end: 11, segment: 0, noteStyle: "strip", tickAt: 9.5 }),
      overlay({ kind: "note", index: 3, start: 12, end: 15, segment: 0, noteStyle: "card", tickAt: null }),
      overlay({ kind: "lower_third", index: 5, start: 16, end: 18, segment: 0 }),
    ];
    expect(plan(edl, resolved).cues.map((cue) => [cue.moment, cue.name, cue.t, cue.source])).toEqual([
      ["hook_title", "typing", 0, { kind: "overlay", index: 4 }],
      ["punch_in", "bass-hit", 1, { kind: "overlay", index: 0 }],
      ["list", "pop", 3, { kind: "overlay", index: 1 }],
      ["list", "pop", 4, { kind: "overlay", index: 1 }],
      ["note_strip", "typing", 8, { kind: "overlay", index: 2 }],
      ["note_tick", "ding", 9.5, { kind: "overlay", index: 2 }],
    ]);
  });

  it("plays an overlay's own sound on each of its moments but its tick, and silences all of them with none", () => {
    const overlays: EdlOverlay[] = [
      { kind: "list", at: 1, duration: 3, items: ["a", "b"], item_at: [1, 2], sfx: { name: "swish", offset_seconds: 0.1 } },
      { kind: "note", at: 5, duration: 3, text: "x", style: { tick: true }, sfx: { name: "paper" } },
      { kind: "note", at: 10, duration: 3, text: "y", style: { tick: true }, sfx: "none" },
    ];
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 20)], overlays };
    const resolved = [
      overlay({ kind: "list", index: 0, start: 1, end: 4, segment: 0, items: ["a", "b"], itemStarts: [1, 2] }),
      overlay({ kind: "note", index: 1, start: 5, end: 8, segment: 0, noteStyle: "card", tickAt: 7 }),
      overlay({ kind: "note", index: 2, start: 10, end: 13, segment: 0, noteStyle: "card", tickAt: 12 }),
    ];
    expect(plan(edl, resolved).cues.map((cue) => [cue.moment, cue.name, cue.t])).toEqual([
      ["list", "swish", 1.1],
      ["list", "swish", 2.1],
      ["note_card", "paper", 5],
      ["note_tick", "ding", 7],
    ]);
  });
});

describe("planCutSoundEffects", () => {
  it("plans nothing and logs nothing without a library, and logs the plan with one", () => {
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "zoom", 2)] };
    const lines: string[] = [];
    expect(planCutSoundEffects({ edl, overlays: [], words: [], seconds: 4 }, undefined, (line) => lines.push(line))).toEqual([]);
    expect(lines).toEqual([]);
    expect(planCutSoundEffects({ edl, overlays: [], words: [], seconds: 4 }, LIBRARY, (line) => lines.push(line))).toHaveLength(1);
    expect(lines).toEqual(["sound effects: 1 cue."]);
  });
});

describe("copySoundEffects", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  it("copies each library file once next to the composition and points the cues at the copies", () => {
    dir = mkdtempSync(join(tmpdir(), "sound-effects-"));
    const source = join(dir, "Pop.MP3");
    writeFileSync(source, "pop");
    const cue = { src: source, t: 1, volume: 0.4, dur: 0.5, name: "pop", moment: "keyword" as const, source: { kind: "overlay" as const, index: 0 } };
    const copied = copySoundEffects([cue, { ...cue, t: 3 }], join(dir, "assets"));
    expect(copied.map((entry) => entry.src)).toEqual(["assets/sfx/fx-pop.mp3", "assets/sfx/fx-pop.mp3"]);
    expect(readFileSync(join(dir, "assets", "sfx", "fx-pop.mp3"), "utf8")).toBe("pop");
    expect(copySoundEffects([], join(dir, "empty"))).toEqual([]);
    expect(existsSync(join(dir, "empty"))).toBe(false);
  });
});

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

describe.skipIf(!hasFfmpeg)("sound effects under the voice, measured", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  function make(name: string, args: string[]): string {
    const file = join(dir, name);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file]);
    if (made.status !== 0) throw new Error(`making ${name} failed: ${made.stderr.toString()}`);
    return file;
  }

  function readPeakDb(file: string): number {
    const measured = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-af", "astats=measure_overall=Peak_level:measure_perchannel=none", "-f", "null", "-"], { encoding: "utf8" });
    const match = /Peak level dB:\s+(-?[\d.]+|-inf)/.exec(measured.stderr);
    if (match === null) throw new Error(`no peak in ${file}: ${measured.stderr}`);
    return match[1] === "-inf" ? -Infinity : Number(match[1]);
  }

  it("keeps the loudest effect at least 6 dB under the voice wherever someone speaks, at the loudest settings", () => {
    dir = mkdtempSync(join(tmpdir(), "sound-effects-"));
    // A quiet voice for the speech chain (peaking at -6 dBFS) and an effect at the library's -1 dBFS ceiling.
    const voice = make("voice.wav", ["-f", "lavfi", "-i", "aevalsrc=0.501*sin(2*PI*220*t):d=4:s=48000"]);
    const effect = make("bang.wav", ["-f", "lavfi", "-i", "anoisesrc=d=0.5:c=white:a=1:r=48000", "-af", "volume=-1dB,alimiter=limit=0.891:level=false"]);
    const edl: Edl = { version: 2, film: "f", segments: [segment("s1", "cut", 2), segment("s2", "zoom", 2)] };
    const words: TimedWord[] = [{ text: "voice", start: 0, end: 4 }];
    const { cues } = planSoundEffects({ edl, overlays: [], words, seconds: 4, soundEffects: { files: { bang: { path: effect, seconds: 0.5 } }, moments: { zoom: "bang" }, volume: 1, underSpeech: 1 } });
    expect(cues).toHaveLength(1);
    const cue = cues[0] as (typeof cues)[number];
    const effectAlone = make("effect-alone.wav", ["-i", effect, "-af", `volume=${cue.volume}`]);
    const margin = readPeakDb(voice) - readPeakDb(effectAlone);
    expect(margin).toBeGreaterThanOrEqual(6);
  }, 30_000);
});

describe.skipIf(!hasFfmpeg)("renderFootageDraft with sound effects", () => {
  let dir = "";
  afterEach(() => {
    if (dir.length > 0) rmSync(dir, { recursive: true, force: true });
  });

  const film: FootageFilm = {
    id: "fx",
    title: "Effects",
    format: "9:16",
    language: "pl",
    clips: [],
    isolateVoice: false,
    cut: { fillers: [], pauseSeconds: 0.6, padSeconds: 0.1, maxSeconds: null },
    transitions: DEFAULT_TRANSITIONS,
    music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
    captions: false,
    endCard: null,
  };

  function make(name: string, args: string[]): string {
    const file = join(dir, name);
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", ...args, file]);
    if (made.status !== 0) throw new Error(`making ${name} failed: ${made.stderr.toString()}`);
    return file;
  }

  /** The draft's peak in dBFS between two seconds. */
  function readWindowPeakDb(file: string, from: number, to: number): number {
    const measured = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", `atrim=start=${from}:end=${to},astats=measure_overall=Peak_level:measure_perchannel=none`, "-f", "null", "-"], { encoding: "utf8" });
    const match = /Peak level dB:\s+(-?[\d.]+|-inf)/.exec(measured.stderr);
    if (match === null) throw new Error(`no peak in ${file}: ${measured.stderr}`);
    return match[1] === "-inf" ? -Infinity : Number(match[1]);
  }

  async function draftWithEffects(changes: Partial<FootageFilm>, items: string[] = []) {
    // A silent talking clip, so the only sound in the draft is the effect.
    const talk = make("talk.mp4", ["-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=4", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest"]);
    const hit = make("hit.wav", ["-f", "lavfi", "-i", "aevalsrc=0.8*sin(2*PI*440*t):d=0.4:s=48000"]);
    const clip: PreparedClip = { clip: { id: "talk", source: talk, role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }, source: talk, probe: {} as FootageProbe, file: talk, duration: 4 };
    const cut: Edl = { version: 2, film: "fx", segments: [segment("s1", "cut", 2), { ...segment("s2", "zoom", 2), start: 2, end: 4 }] };
    const lines: string[] = [];
    const drafted = await renderFootageDraft({ ...film, ...changes }, [clip], { kind: "ready", words: { talk: [] }, speech: { talk } }, cut, {
      buildDir: join(dir, "build"),
      output: join(dir, "draft.mp4"),
      log: (line) => lines.push(line),
      onProgress: (step) => items.push(step.item),
      soundEffects: { files: { hit: { path: hit, seconds: 0.4 } }, moments: { zoom: "hit" }, volume: 0.5, underSpeech: 0.5 },
    });
    if (!drafted.ok) throw new Error(drafted.error);
    return { output: drafted.value.output, lines };
  }

  it("plays the zoom cut's effect in the draft's mix exactly on its cut, and nothing before it", async () => {
    dir = mkdtempSync(join(tmpdir(), "sound-effects-draft-"));
    const { output, lines } = await draftWithEffects({});
    expect(lines).toContain("sound effects: 1 cue.");
    expect(readWindowPeakDb(output, 0.2, 1.9)).toBeLessThan(-60);
    expect(readWindowPeakDb(output, 2.02, 2.35)).toBeGreaterThan(-20);
    expect(readWindowPeakDb(output, 2.6, 3.9)).toBeLessThan(-60);
  }, 60_000);

  it("mixes the effect under the speech in a step of its own when the film turns the mix stage off", async () => {
    dir = mkdtempSync(join(tmpdir(), "sound-effects-draft-"));
    const items: string[] = [];
    const { output } = await draftWithEffects({ loudness: null, mixLoudness: null }, items);
    expect([...new Set(items)]).toEqual(["speech", "effects", "film"]);
    expect(readWindowPeakDb(output, 0.2, 1.9)).toBeLessThan(-60);
    // The hit at half volume: 0.8 x 0.5 is about -8 dBFS, through the draft's AAC.
    expect(readWindowPeakDb(output, 2.02, 2.35)).toBeGreaterThan(-12);
    expect(existsSync(join(dir, "build", "draft", "sound.wav"))).toBe(true);
  }, 60_000);
});
