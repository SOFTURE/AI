import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import type { runFfmpeg } from "./process.js";
import { buildSoundMapArgs, describeSoundMap, fitBeatSeconds, mapSoundFile, mapSoundSamples, readMonoFloats, SOUND_MAP_SAMPLE_RATE, toSoundWords, type SoundMap } from "./sound-map.js";

/** The real decode runs where ffmpeg is installed (the unit shards of CI have none). */
const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;

const RATE = SOUND_MAP_SAMPLE_RATE;
/** One frame of a 30 fps film: the beats' tolerance. */
const FRAME = 1 / 30;

const work = mkdtempSync(join(tmpdir(), "sound-map-"));

afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

/** A deterministic noise in -1..1 (a linear congruential generator), so the fixtures are the same on every run. */
function createNoise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return (state / 2_147_483_648) * 2 - 1;
  };
}

/** Adds a click (a 4 ms burst of a 2 kHz tone, decaying) at `time`. */
function addClick(samples: Float32Array, time: number, gain: number): void {
  const start = Math.round(time * RATE);
  const length = Math.round(0.004 * RATE);
  for (let index = 0; index < length && start + index < samples.length; index++) {
    samples[start + index] = (samples[start + index] ?? 0) + gain * Math.sin((2 * Math.PI * 2000 * index) / RATE) * (1 - index / length);
  }
}

/** Adds a kick (a 60 Hz thump falling over 120 ms) at `time`. */
function addKick(samples: Float32Array, time: number, gain: number): void {
  const start = Math.round(time * RATE);
  const length = Math.round(0.12 * RATE);
  for (let index = 0; index < length && start + index < samples.length; index++) {
    samples[start + index] = (samples[start + index] ?? 0) + gain * Math.sin((2 * Math.PI * 60 * index) / RATE) * Math.exp((-index / RATE) * 30);
  }
}

/** A click track: a click every beat from `first`, every fourth one louder (the bar's downbeat). */
function makeClickTrack(options: { bpm: number; seconds: number; first: number; noise?: number }): { samples: Float32Array; beats: number[] } {
  const samples = new Float32Array(Math.round(options.seconds * RATE));
  const noise = createNoise(7);
  if (options.noise !== undefined) for (let index = 0; index < samples.length; index++) samples[index] = options.noise * noise();
  const beats: number[] = [];
  for (let time = options.first, index = 0; time < options.seconds - 0.01; time += 60 / options.bpm, index++) {
    addClick(samples, time, index % 4 === 0 ? 0.9 : 0.45);
    beats.push(time);
  }
  return { samples, beats };
}

function expectBeatsOn(map: SoundMap, truth: readonly number[]): void {
  expect(map.beats.length).toBe(truth.length);
  map.beats.forEach((beat, index) => {
    expect(Math.abs(beat.time - (truth[index] as number))).toBeLessThan(FRAME);
  });
}

describe("mapSoundSamples on click tracks", () => {
  it.each([
    { bpm: 100, first: 0.2 },
    { bpm: 120, first: 0.5 },
    { bpm: 128, first: 0.13 },
    { bpm: 90, first: 0.31 },
    { bpm: 150, first: 0.05 },
  ])("reads $bpm BPM with every beat within one frame and the loud clicks as downbeats", ({ bpm, first }) => {
    const track = makeClickTrack({ bpm, seconds: 12, first });
    const map = mapSoundSamples(track.samples);
    expect(map.tempo?.bpm).toBeCloseTo(bpm, 0);
    expect(map.tempo?.confidence).toBe(1);
    expectBeatsOn(map, track.beats);
    expect(map.beats.filter((beat) => beat.isDownbeat).map((beat) => beat.time)).toEqual(map.beats.filter((_, index) => index % 4 === 0).map((beat) => beat.time));
    expect(map.seconds).toBe(12);
  });

  it("keeps the beats within one frame under a noise floor", () => {
    const track = makeClickTrack({ bpm: 110, seconds: 10, first: 0.4, noise: 0.01 });
    const map = mapSoundSamples(track.samples);
    expect(map.tempo?.bpm).toBeCloseTo(110, 0);
    expectBeatsOn(map, track.beats);
    expect(map.silences).toEqual([]);
  });

  it("puts no beat in the silence before a late start or after an early stop", () => {
    const samples = new Float32Array(12 * RATE);
    const truth: number[] = [];
    for (let time = 3.2; time < 8; time += 0.4) {
      addClick(samples, time, 0.6);
      truth.push(time);
    }
    const map = mapSoundSamples(samples);
    expect(map.tempo?.bpm).toBeCloseTo(150, 0);
    expectBeatsOn(map, truth);
    expect(map.silences[0]).toEqual({ start: 0, end: expect.closeTo(3.2, 1) as number });
  });

  it("follows a tempo that wanders a little onto the real clicks", () => {
    const samples = new Float32Array(10 * RATE);
    const truth: number[] = [];
    for (let time = 0.3, index = 0; time < 9.9; index++) {
      addClick(samples, time, 0.6);
      truth.push(time);
      time += 0.5 + (index % 2 === 0 ? 0.02 : -0.015);
    }
    const map = mapSoundSamples(samples);
    expectBeatsOn(map, truth);
  });
});

describe("mapSoundSamples on a track with a drop", () => {
  /** Four seconds of a soft pad, then kicks and loud noise from `drop` on. */
  function makeDropTrack(drop: number): Float32Array {
    const samples = new Float32Array(10 * RATE);
    const noise = createNoise(3);
    for (let index = 0; index < samples.length; index++) {
      const time = index / RATE;
      samples[index] = time < drop ? 0.02 * Math.sin(2 * Math.PI * 220 * time) : 0.12 * noise();
    }
    for (let time = drop; time < 10; time += 0.5) addKick(samples, time, 0.8);
    return samples;
  }

  it.each([3.9, 4.0, 4.37])("finds the drop at %s s within 0.1 s, the quiet intro and the drop section", (drop) => {
    const map = mapSoundSamples(makeDropTrack(drop));
    expect(map.drop).not.toBeNull();
    expect(Math.abs((map.drop as number) - drop)).toBeLessThan(0.1);
    expect(map.sections.map((section) => section.kind)).toEqual(["quiet", "drop"]);
    expect(map.sections[1]?.start).toBe(map.drop);
    expect(map.hits).toContain(map.drop);
    expect(map.tempo?.bpm).toBeCloseTo(120, 0);
  });

  it("marks a build that grows into the drop", () => {
    const samples = new Float32Array(12 * RATE);
    const noise = createNoise(5);
    for (let index = 0; index < samples.length; index++) {
      const time = index / RATE;
      samples[index] = time < 6 ? 0.02 * 10 ** (time / 12) * noise() : 0.4 * noise();
    }
    const map = mapSoundSamples(samples);
    expect(Math.abs((map.drop as number) - 6)).toBeLessThan(0.1);
    expect(map.sections.map((section) => section.kind)).toContain("build");
    expect(map.sections.at(-1)?.kind).toBe("drop");
  });
});

describe("mapSoundSamples on silence and sparse sound", () => {
  it("answers silence with no beat, no drop and one silent section", () => {
    const map = mapSoundSamples(new Float32Array(3 * RATE));
    expect(map).toEqual({ seconds: 3, tempo: null, beats: [], sections: [{ start: 0, end: 3, kind: "silence", loudnessDb: -80 }], drop: null, hits: [], silences: [{ start: 0, end: 3 }] });
  });

  it("finds silences between sounds and no tempo from three hits", () => {
    const samples = new Float32Array(6 * RATE);
    for (const time of [0.5, 2.5, 4.5]) for (let index = 0; index < 0.8 * RATE; index++) samples[Math.round(time * RATE) + index] = 0.3 * Math.sin((2 * Math.PI * 330 * index) / RATE);
    const map = mapSoundSamples(samples);
    expect(map.tempo).toBeNull();
    expect(map.beats).toEqual([]);
    expect(map.silences.length).toBe(4);
    expect(map.silences[0]?.start).toBe(0);
    expect(Math.abs((map.silences[1]?.start ?? 0) - 1.3)).toBeLessThan(0.03);
    expect(map.silences.at(-1)?.end).toBe(6);
  });

  it("answers an empty sound with an empty map", () => {
    expect(mapSoundSamples(new Float32Array(0))).toEqual({ seconds: 0, tempo: null, beats: [], sections: [], drop: null, hits: [], silences: [] });
  });

  it("reads no tempo from a sound shorter than the slowest beat", () => {
    const samples = new Float32Array(Math.round(0.3 * RATE));
    for (const time of [0.02, 0.09, 0.16, 0.23]) addClick(samples, time, 0.6);
    expect(mapSoundSamples(samples).tempo).toBeNull();
  });

  it("maps a sound too short for any change of loudness", () => {
    const map = mapSoundSamples(new Float32Array(Math.round(0.5 * RATE)).fill(0.1));
    expect(map.sections).toEqual([{ start: 0, end: 0.5, kind: "steady", loudnessDb: -20 }]);
    expect(map.drop).toBeNull();
  });
});

describe("fitBeatSeconds", () => {
  it("fits the beat through the tracked times, and keeps the guess for a single beat", () => {
    expect(fitBeatSeconds([1, 1.5, 2.02, 2.49], 0.5)).toBeCloseTo(0.499, 6);
    expect(fitBeatSeconds([1], 0.5)).toBe(0.5);
  });
});

describe("toSoundWords", () => {
  it("keeps the words inside the span in its time, trimmed, a cut word with its part", () => {
    const words = [
      { text: "intro", start: 0, end: 0.4 },
      { text: " no ", start: 1.2, end: 1.5 },
      { text: " ", start: 1.6, end: 1.7 },
      { text: "yes!", start: 4.8, end: 5.3 },
    ];
    expect(toSoundWords(words, { start: 1, end: 5 })).toEqual([
      { text: "no", start: 0.2, end: 0.5 },
      { text: "yes!", start: 3.8, end: 4 },
    ]);
    expect(toSoundWords([{ text: "early", start: 0.5, end: 1.4 }], { start: 1, end: 3 })).toEqual([{ text: "early", start: 0, end: 0.4 }]);
  });
});

describe("describeSoundMap", () => {
  const map: SoundMap = {
    seconds: 9.1,
    tempo: { bpm: 120.04, beatSeconds: 0.5, confidence: 0.9 },
    beats: [{ time: 3.8, isDownbeat: true }],
    sections: [
      { start: 0, end: 3.8, kind: "quiet", loudnessDb: -30 },
      { start: 3.8, end: 9.1, kind: "drop", loudnessDb: -12 },
    ],
    drop: 3.8,
    hits: [3.8],
    silences: [{ start: 0, end: 0.6 }],
  };

  it("reads the map and its words in one paragraph", () => {
    expect(describeSoundMap(map, [{ text: "No,", start: 1.2, end: 1.4 }, { text: "yes!", start: 3.8, end: 4.1 }, { text: "...", start: 5, end: 5.1 }])).toBe(
      'Sections: 0.0-3.8 s quiet, 3.8-9.1 s drop. Drop at 3.8 s. 120 BPM, a beat every 0.5 s from 3.8 s (downbeats every 2 s). Hits at 3.8 s. Silent 0-0.6 s. Words: "No" at 1.2 s, "yes" at 3.8 s, "..." at 5 s.'.replace(/^/, "9.1 s. "),
    );
  });

  it("says when there is no beat, a loose tempo, and more hits than it lists", () => {
    expect(describeSoundMap({ ...map, tempo: null, beats: [], drop: null, hits: [], silences: [] })).toBe("9.1 s. Sections: 0.0-3.8 s quiet, 3.8-9.1 s drop. No steady beat.");
    const loose = describeSoundMap({ ...map, tempo: { bpm: 97.6, beatSeconds: 0.615, confidence: 0.4 }, hits: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], silences: [] });
    expect(loose).toContain("98 BPM, a beat every 0.615 s from 3.8 s (downbeats every 2.46 s) (loose: cut on the hits and words rather than every beat).");
    expect(loose).toContain("Hits at 1, 2, 3, 4, 5, 6, 7, 8 s and 2 more.");
  });
});

describe("buildSoundMapArgs and readMonoFloats", () => {
  it("decodes the span to mono float PCM at the map's rate", () => {
    expect(buildSoundMapArgs("song.m4a", { start: 2.5, end: 11.6 }, "out.f32")).toEqual(["-v", "error", "-y", "-ss", "2.5", "-t", "9.1", "-i", "song.m4a", "-vn", "-ac", "1", "-ar", "22050", "-f", "f32le", "-c:a", "pcm_f32le", "out.f32"]);
  });

  it("reads little-endian floats and drops a partial sample", () => {
    const bytes = Buffer.alloc(10);
    bytes.writeFloatLE(0.5, 0);
    bytes.writeFloatLE(-0.25, 4);
    expect([...readMonoFloats(bytes)]).toEqual([0.5, -0.25]);
  });
});

describe("mapSoundFile", () => {
  it("maps the decoded span with a fake ffmpeg and removes the decode", async () => {
    const track = makeClickTrack({ bpm: 120, seconds: 6, first: 0.25 });
    const run: typeof runFfmpeg = (_step, args) => {
      const bytes = Buffer.alloc(track.samples.length * 4);
      track.samples.forEach((value, index) => bytes.writeFloatLE(value, index * 4));
      writeFileSync(args.at(-1) as string, bytes);
      return Promise.resolve();
    };
    const map = await mapSoundFile("song.wav", { span: { start: 0, end: 6 }, workDir: work, run });
    expect(map.tempo?.bpm).toBeCloseTo(120, 0);
    expect(readdirSync(work)).toEqual([]);
  });

  it("removes the decode when ffmpeg fails, and passes the abort signal", async () => {
    const controller = new AbortController();
    let signal: AbortSignal | undefined;
    const run: typeof runFfmpeg = (_step, args, options) => {
      signal = options?.signal;
      writeFileSync(args.at(-1) as string, "partial");
      return Promise.reject(new Error("decode the sound for its map failed"));
    };
    await expect(mapSoundFile("song.wav", { span: { start: 0, end: 1 }, workDir: work, run, signal: controller.signal })).rejects.toThrow("decode the sound for its map failed");
    expect(signal).toBe(controller.signal);
    expect(readdirSync(work)).toEqual([]);
  });

  it.runIf(hasFfmpeg)("reads a real file's span with ffmpeg: the beats in the span's time", async () => {
    // A folder of its own: the other tests check that the work folder is left empty, in any order.
    const folder = mkdtempSync(join(tmpdir(), "sound-map-real-"));
    const file = join(folder, "clicks.wav");
    // A 2 kHz blip of 4 ms every 0.5 s from 0.25 s, for 8 s.
    const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc='if(lt(mod(t-0.25+1,0.5),0.004),0.8*sin(2*PI*2000*t),0)':s=44100:d=8", file]);
    expect(made.status).toBe(0);
    expect(existsSync(file)).toBe(true);
    const map = await mapSoundFile(file, { span: { start: 2, end: 6 }, workDir: folder });
    expect(map.seconds).toBe(4);
    expect(map.tempo?.bpm).toBeCloseTo(120, 0);
    expect(map.beats.length).toBe(8);
    map.beats.forEach((beat, index) => {
      expect(Math.abs(beat.time - (0.25 + index * 0.5))).toBeLessThan(FRAME);
    });
    expect(readdirSync(folder)).toEqual(["clicks.wav"]);
    rmSync(folder, { recursive: true, force: true });
  });
});
